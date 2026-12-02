#!/usr/bin/env node
// 可选的 DeepSeek / OpenAI 兼容抽取适配层。
// 只生成候选 JSON，不导入、不确认；bid-tool.mjs 仍然离线且负责校验与人工门。

import fs from 'node:fs';
import path from 'node:path';
import { TextDecoder } from 'node:util';
import { fileURLToPath } from 'node:url';
import { normalizeExtraction } from './bid-tool.mjs';
import { loadConfig, LlmConfigError } from './llm-config.mjs';
import { callChatJson, LlmRequestError } from './llm-client.mjs';
import { buildExtractionMessages, parseJsonContent } from './llm-prompt.mjs';

const MAX_SOURCE_BYTES = 5 * 1024 * 1024;
const DEFAULT_MAX_CHARS = 40000;
const HARD_MAX_CHARS = 50000;
const PROJECT_KIND = 'bid-proposal-local/project';

class LlmRunError extends Error {
  constructor(message, exitCode = 1) {
    super(message);
    this.name = 'LlmRunError';
    this.exitCode = exitCode;
  }
}

function fail(message, exitCode = 1) {
  throw new LlmRunError(message, exitCode);
}

function samePath(left, right) {
  const a = path.normalize(path.resolve(left));
  const b = path.normalize(path.resolve(right));
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

function atomicWrite(filePath, content) {
  const dir = path.dirname(filePath);
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    fail(`无法创建目录：${dir}`);
  }
  const tempPath = path.join(dir, `.tmp-${process.pid}-${Date.now().toString(36)}-${Math.random().toString(16).slice(2)}`);
  try {
    fs.writeFileSync(tempPath, content, { flag: 'wx', mode: 0o600 });
    fs.renameSync(tempPath, filePath);
  } catch {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // 清理失败不覆盖原始错误
    }
    fail(`写入文件失败：${filePath}`);
  }
}

function writeJson(filePath, value) {
  atomicWrite(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function readProjectState(dir) {
  const statePath = path.join(dir, 'project.json');
  let stat;
  try {
    stat = fs.statSync(statePath);
  } catch {
    fail(`项目状态文件不存在：${statePath}`);
  }
  if (!stat.isFile()) fail(`项目状态路径不是文件：${statePath}`);

  let state;
  try {
    state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  } catch {
    fail('项目状态文件不是有效 JSON。');
  }

  if (!state || typeof state !== 'object' || Array.isArray(state) || state.kind !== PROJECT_KIND) {
    fail('不是有效的项目目录（project.json kind 不匹配）。');
  }
  if (state.mode !== 'real') {
    fail('演示模式项目不能调用真实 API；请先用 bid-tool.mjs init 建立真实项目。');
  }
  if (!Number.isFinite(state.totalScore) || state.totalScore <= 0) {
    fail('项目总分无效。');
  }
  if (!state.source || typeof state.source.file !== 'string' || !state.source.file.trim()) {
    fail('项目来源信息缺失。');
  }
  return state;
}

function resolveInside(dir, relativePath) {
  const resolved = path.resolve(dir, relativePath);
  const rel = path.relative(dir, resolved);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    fail('项目来源路径越界，已停止。');
  }
  return resolved;
}

function readSourceText(filePath) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    fail(`来源文本不存在：${filePath}`);
  }
  if (!stat.isFile()) fail(`来源路径不是文件：${filePath}`);
  if (stat.size === 0) fail('来源文本为空。');
  if (stat.size > MAX_SOURCE_BYTES) fail('来源文本过大（上限 5 MiB）。');

  let buffer;
  try {
    buffer = fs.readFileSync(filePath);
  } catch {
    fail('无法读取来源文本。');
  }
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    fail('来源文本不是有效 UTF-8。');
  }
  if (!text.trim()) fail('来源文本为空（或仅含空白）。');
  return text;
}

function appendUsage(dir, record) {
  const usagePath = path.join(dir, 'llm-usage.json');
  let data = { kind: 'bid-proposal-local/llm-usage', version: 1, runs: [] };
  if (fs.existsSync(usagePath)) {
    try {
      const existing = JSON.parse(fs.readFileSync(usagePath, 'utf8'));
      if (existing && existing.kind === 'bid-proposal-local/llm-usage' && Array.isArray(existing.runs)) {
        data = existing;
      }
    } catch {
      // 旧文件损坏时重建，不阻塞本次调用
    }
  }
  data.runs.push(record);
  writeJson(usagePath, data);
  return usagePath;
}

export async function runExtraction({
  projectDir,
  outFile,
  maxChars = DEFAULT_MAX_CHARS,
  config,
  fetchImpl = globalThis.fetch,
  cwd = process.cwd(),
  logger = console,
  dryRun = false,
} = {}) {
  if (!projectDir) fail('缺少 --project。', 2);
  if (!Number.isInteger(maxChars) || maxChars < 1000 || maxChars > HARD_MAX_CHARS) {
    fail(`--max-chars 必须是 1000–${HARD_MAX_CHARS} 的整数。`, 2);
  }
  if (!config) fail('缺少 API 配置。', 2);

  const dir = path.resolve(cwd, projectDir);
  let stat;
  try {
    stat = fs.statSync(dir);
  } catch {
    fail(`项目目录不存在：${dir}`);
  }
  if (!stat.isDirectory()) fail(`项目路径不是目录：${dir}`);

  const state = readProjectState(dir);
  const sourcePath = resolveInside(dir, state.source.file);
  const sourceText = readSourceText(sourcePath);

  if (sourceText.length > maxChars) {
    fail(
      `来源文本 ${sourceText.length} 字符，超过单次调用上限 ${maxChars}。`
      + ' 当前版本不会自动分块；请按章节或评分表拆分后分别建项目，'
      + `或把 --max-chars 调到不超过 ${HARD_MAX_CHARS}。`,
    );
  }

  const sourceName = state.source.originalName || path.basename(sourcePath);
  const messages = buildExtractionMessages({
    sourceText,
    sourceName,
    totalScore: state.totalScore,
  });
  const summary = {
    projectDir: dir,
    sourcePath,
    sourceName,
    sourceChars: sourceText.length,
    totalScore: state.totalScore,
    model: config.model,
    baseUrlHost: config.baseUrlHost,
  };

  if (dryRun) {
    return { dryRun: true, summary };
  }

  const call = await callChatJson({
    config,
    system: messages[0].content,
    user: messages[1].content,
    fetchImpl,
    onRetry: (info) => {
      if (logger.error) logger.error(`模型服务暂时不可用（${info.status}），正在重试 ${info.attempt}/3……`);
    },
  });

  let parsed;
  try {
    parsed = parseJsonContent(call.content);
  } catch (error) {
    const rawPath = path.join(dir, 'llm-raw-response.txt');
    atomicWrite(rawPath, call.content);
    const truncated = call.finishReason === 'length' ? ' 输出可能被 max_tokens 截断。' : '';
    fail(`模型输出无法解析为 JSON：${error.message}${truncated}\n原始响应已保存：${rawPath}`);
  }

  let normalized;
  try {
    normalized = normalizeExtraction(parsed, state.totalScore);
  } catch (error) {
    const invalidPath = path.join(dir, 'extraction.draft.invalid.json');
    atomicWrite(invalidPath, `${JSON.stringify(parsed, null, 2)}\n`);
    const rawPath = path.join(dir, 'llm-raw-response.txt');
    atomicWrite(rawPath, call.content);
    fail(
      `候选抽取未通过校验：${error.message}\n`
      + `未通过的候选已保存：${invalidPath}\n`
      + `原始响应已保存：${rawPath}\n`
      + '不会自动导入。',
    );
  }

  const out = path.resolve(cwd, outFile || path.join(dir, 'extraction.draft.json'));
  if (samePath(out, path.join(dir, 'extraction.json'))) {
    fail('不要直接覆盖 extraction.json；请生成 draft，再用 bid-tool.mjs extraction 导入。', 2);
  }
  writeJson(out, normalized);

  const total = normalized.items.reduce((sum, item) => sum + item.score, 0);
  const usagePath = appendUsage(dir, {
    at: new Date().toISOString(),
    stage: 'extraction',
    provider: 'openai-compatible',
    baseUrlHost: config.baseUrlHost,
    model: call.model,
    sourceChars: sourceText.length,
    attempts: call.attempts,
    durationMs: call.durationMs,
    usage: call.usage,
    out: path.basename(out),
    items: normalized.items.length,
    totalScore: total,
    status: 'valid',
  });

  return { out, normalized, call, usagePath, summary };
}

function printUsage() {
  console.log(`用法：
  node scripts/llm-run.mjs extraction --project <目录> [选项]

说明：
  调用 OpenAI 兼容的 DeepSeek 接口，生成候选抽取 JSON。
  只写 extraction.draft.json，不会自动导入，也不会自动确认。

选项：
  --project <目录>       必填，bid-tool.mjs init 建立的项目目录
  --out <文件>           候选输出（默认 <项目>/extraction.draft.json）
  --max-chars <n>        单次调用最大字符数（默认 ${DEFAULT_MAX_CHARS}，上限 ${HARD_MAX_CHARS}）
  --base-url <url>       覆盖 BID_LLM_BASE_URL
  --model <名称>         覆盖 BID_LLM_MODEL
  --dry-run              只检查配置和输入，不调用 API
  --help                 显示本帮助

配置（环境变量或 .env）：
  BID_LLM_API_KEY        必填
  BID_LLM_BASE_URL       默认 https://api.deepseek.com/v1
  BID_LLM_MODEL          默认 deepseek-chat
  BID_LLM_TIMEOUT_MS     默认 180000
  BID_LLM_MAX_TOKENS     默认 8192

安全：
  不支持 --api-key；Key 只从环境变量或 .env 读取，不会打印。`);
}

function parseFlags(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }
    if (arg === '--dry-run') {
      options.dryRun = true;
      continue;
    }
    if (!arg.startsWith('--')) fail(`未知参数：${arg}`, 2);

    const eq = arg.indexOf('=');
    let name;
    let value;
    if (eq >= 0) {
      name = arg.slice(2, eq);
      value = arg.slice(eq + 1);
    } else {
      name = arg.slice(2);
      value = args[index + 1];
      index += 1;
    }
    if (value === undefined || value === '') fail(`参数 --${name} 缺少值。`, 2);
    if (name === 'api-key') {
      fail('安全原因：不支持 --api-key。请把 Key 放到 .env 或环境变量。', 2);
    }
    if (!['project', 'out', 'max-chars', 'base-url', 'model'].includes(name)) {
      fail(`未知参数：--${name}`, 2);
    }
    options[name] = value;
  }
  return options;
}

export async function runMain(argv = process.argv.slice(2), {
  fetchImpl = globalThis.fetch,
  env = process.env,
  cwd = process.cwd(),
  logger = console,
} = {}) {
  try {
    if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h' || argv[0] === 'help') {
      printUsage();
      return 0;
    }

    const command = argv[0];
    if (command !== 'extraction') {
      logger.error(`未知命令：${command}`);
      printUsage();
      return 2;
    }

    const options = parseFlags(argv.slice(1));
    if (options.help) {
      printUsage();
      return 0;
    }
    if (!options.project) fail('缺少 --project。', 2);

    const maxChars = options['max-chars'] === undefined ? DEFAULT_MAX_CHARS : Number(options['max-chars']);
    if (!Number.isInteger(maxChars) || maxChars < 1000 || maxChars > HARD_MAX_CHARS) {
      fail(`--max-chars 必须是 1000–${HARD_MAX_CHARS} 的整数。`, 2);
    }

    const dryRun = Boolean(options.dryRun);
    const config = loadConfig({
      env,
      cwd,
      overrides: {
        baseUrl: options['base-url'],
        model: options.model,
      },
      requireApiKey: !dryRun,
    });

    if (config.envFile) logger.log(`配置文件：${config.envFile}`);
    logger.log(`模型服务：${config.baseUrlHost} / ${config.model}`);
    if (config.insecure) {
      logger.error('警告：BID_LLM_BASE_URL 使用 http，Key 可能以明文传输；建议改用 https。');
    }

    const result = await runExtraction({
      projectDir: options.project,
      outFile: options.out,
      maxChars,
      config,
      fetchImpl,
      cwd,
      logger,
      dryRun,
    });

    if (result.dryRun) {
      logger.log(`项目：${result.summary.projectDir}`);
      logger.log(`来源：${result.summary.sourceName}（${result.summary.sourceChars} 字符，总分 ${result.summary.totalScore}）`);
      logger.log('检查通过，未调用 API。去掉 --dry-run 即可生成候选抽取。');
      return 0;
    }

    const { normalized, call, out, summary } = result;
    const total = normalized.items.reduce((sum, item) => sum + item.score, 0);
    const usage = call.usage || {};
    const missingEvidence = normalized.items.filter((item) => item.evidence.trim() === '【待人工补充】').length;
    const missingSource = normalized.items.filter((item) => !item.source.trim()).length;

    logger.log(`已生成候选抽取：${out}`);
    logger.log(`评分项：${normalized.items.length} 个，总分 ${total}/${summary.totalScore}`);
    logger.log(
      `模型：${call.model}（${config.baseUrlHost}），`
      + `token：输入 ${usage.prompt_tokens ?? '未知'} / 输出 ${usage.completion_tokens ?? '未知'} / 合计 ${usage.total_tokens ?? '未知'}，`
      + `耗时 ${(call.durationMs / 1000).toFixed(1)}s`,
    );
    if (missingEvidence > 0) logger.log(`提醒：${missingEvidence} 个评分项的 evidence 仍为【待人工补充】。`);
    if (missingSource > 0) logger.log(`提醒：${missingSource} 个评分项缺少 source，请人工核对。`);
    logger.log('');
    logger.log('下一步（需你手动执行）：');
    logger.log(`  node scripts/bid-tool.mjs extraction --project "${summary.projectDir}" --file "${out}"`);
    logger.log(`  node scripts/bid-tool.mjs confirm-extraction --project "${summary.projectDir}" --reviewer <真人姓名>`);
    logger.log('候选结果不会自动导入，也不会自动确认。');
    return 0;
  } catch (error) {
    if (error instanceof LlmConfigError || error instanceof LlmRunError || error instanceof LlmRequestError) {
      logger.error(`错误：${error.message}`);
      if (error.exitCode === 2) logger.error('使用 --help 查看用法。');
      return error.exitCode === 2 ? 2 : 1;
    }
    logger.error(`错误：${error?.message || '未预期的内部错误，操作未完成。'}`);
    return 1;
  }
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const selfPath = fileURLToPath(import.meta.url);
const isDirectRun = entryPath && (process.platform === 'win32'
  ? entryPath.toLowerCase() === selfPath.toLowerCase()
  : entryPath === selfPath);

if (isDirectRun) {
  try {
    process.exitCode = await runMain();
  } catch {
    console.error('错误：未预期的内部错误，操作未完成。');
    process.exitCode = 1;
  }
}
