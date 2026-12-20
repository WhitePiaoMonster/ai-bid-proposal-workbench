#!/usr/bin/env node
'use strict';

/**
 * 作品包发布前自测：按顺序执行链接检查、全部 CLI 单元测试（bid-tool + llm-run mock）、UI smoke。
 *
 * 只使用 Node 内置模块；从本文件位置推导作品包根目录。
 * 所有子进程都通过 spawnSync(process.execPath, [绝对路径...]) 启动，
 * 不拼接 shell 命令，也不使用 shell: true。
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const DEFAULT_OUT = path.join(ROOT, '.review', 'validation');
const RESULT_FILE = 'validation-result.json';

const USAGE = [
  '用法: node source/scripts/verify-release.js [选项]',
  '',
  '选项:',
  '  --out <dir>    输出目录（日志、缓存、结果 JSON）',
  '                 默认: <作品包>/.review/validation',
  '  --links-only   只跑链接与必需文件检查，scope 标记为 links-only',
  '  --help, -h     显示本帮助',
  '',
  '退出码:',
  '  0  选中的检查全部通过',
  '  1  功能失败（存在未通过且非环境阻塞的检查）',
  '  2  环境阻塞（如 spawn EPERM、无可用浏览器、缺 playwright）或无法开始检查',
  '',
  '说明: --links-only 不是完整验收，不能替代 CLI 单元测试与 UI smoke。',
].join('\n');

const CHECKS = [
  {
    id: 'links',
    label: '链接与必需文件',
    file: path.join(ROOT, 'source', 'scripts', 'verify-links.js'),
    nodeTest: false,
    logBase: '01-verify-links',
  },
  {
    id: 'bid-tool-tests',
    label: 'bid-tool 单元测试',
    file: path.join(ROOT, 'skills', 'bid-proposal-local', 'tests', 'bid-tool.test.mjs'),
    nodeTest: true,
    logBase: '02-bid-tool-tests',
  },
  {
    id: 'llm-run-tests',
    label: 'llm-run 适配层单元测试（mock，不联网）',
    file: path.join(ROOT, 'skills', 'bid-proposal-local', 'tests', 'llm-run.test.mjs'),
    nodeTest: true,
    logBase: '03-llm-run-tests',
  },
  {
    id: 'demo-smoke',
    label: 'demo UI smoke',
    file: path.join(ROOT, 'source', 'scripts', 'demo-smoke.js'),
    nodeTest: false,
    logBase: '04-demo-smoke',
  },
];

const KEY_SOURCE_FILES = [
  'source/scripts/verify-release.js',
  'source/scripts/verify-links.js',
  'source/scripts/demo-smoke.js',
  'skills/bid-proposal-local/tests/bid-tool.test.mjs',
  'skills/bid-proposal-local/tests/llm-run.test.mjs',
  'skills/bid-proposal-local/scripts/bid-tool.mjs',
  'skills/bid-proposal-local/scripts/llm-run.mjs',
  'skills/bid-proposal-local/scripts/llm-client.mjs',
  'skills/bid-proposal-local/scripts/llm-config.mjs',
  'skills/bid-proposal-local/scripts/llm-prompt.mjs',
  'index.html',
  'demo.html',
];

const BLOCKED_PATTERNS = [
  { name: 'spawn EPERM', re: /\bspawn(?:Sync)?\b[^\n]*\bEPERM\b/i },
  { name: '无可用浏览器', re: /没有可用浏览器|无可用浏览器|no usable browser/i },
  {
    name: '缺少 playwright',
    re: /无法加载\s*playwright|缺(?:少)?\s*playwright|Cannot find module ['"]playwright|playwright[^\n]*(?:未安装|not found)|Executable doesn't exist/i,
  },
];

function utcNow() {
  return new Date().toISOString();
}

function quoteArg(value) {
  return /^[A-Za-z0-9_./:\\-]+$/.test(value) ? value : JSON.stringify(value);
}

function displayCommand(file, args) {
  return [file, ...args].map(quoteArg).join(' ');
}

function argsFor(check) {
  return check.nodeTest ? ['--test', check.file] : [check.file];
}

function sha256File(absPath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(absPath));
  return hash.digest('hex');
}

function writeJsonAtomic(file, value) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(file)}.tmp-${process.pid}-${Date.now()}`);
  const text = `${JSON.stringify(value, null, 2)}\n`;
  try {
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, file);
  } catch (err) {
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      // 清理临时文件失败不覆盖原始错误。
    }
    throw err;
  }
}

function classify(result, combined, spawnErrorText) {
  if (!result.error && result.status === 0) {
    return { status: 'passed', blockedReason: null };
  }
  const haystack = `${combined}\n${spawnErrorText}`;
  for (const item of BLOCKED_PATTERNS) {
    if (item.re.test(haystack)) {
      return { status: 'blocked', blockedReason: item.name };
    }
  }
  return { status: 'failed', blockedReason: null };
}

function runCheck(check, outDir, env) {
  const startedAt = utcNow();
  const startedMs = Date.now();
  const args = argsFor(check);
  const command = {
    check_id: check.id,
    file: process.execPath,
    args,
    cwd: ROOT,
    shell: false,
    display: displayCommand(process.execPath, args),
  };
  const stdoutLog = path.join(outDir, 'logs', `${check.logBase}.stdout.log`);
  const stderrLog = path.join(outDir, 'logs', `${check.logBase}.stderr.log`);
  const logFile = path.join(outDir, 'logs', `${check.logBase}.log`);

  const stdoutFd = fs.openSync(stdoutLog, 'w');
  const stderrFd = fs.openSync(stderrLog, 'w');
  let result;
  try {
    // 用普通文件承接 stdio，避免受限环境把 pipe 误判为沙箱越界。
    result = spawnSync(process.execPath, args, {
      cwd: ROOT,
      env,
      stdio: ['ignore', stdoutFd, stderrFd],
      windowsHide: true,
      shell: false,
    });
  } finally {
    fs.closeSync(stdoutFd);
    fs.closeSync(stderrFd);
  }

  const stdout = fs.readFileSync(stdoutLog, 'utf8');
  const stderr = fs.readFileSync(stderrLog, 'utf8');
  const spawnErrorText = result.error
    ? `spawnSync error: ${result.error.code || 'UNKNOWN'} ${result.error.message}`
    : '';
  const classified = classify(result, `${stdout}\n${stderr}`, spawnErrorText);
  const finishedAt = utcNow();
  const durationMs = Date.now() - startedMs;

  const logText = [
    `# check: ${check.id} (${check.label})`,
    `# command: ${command.display}`,
    `# cwd: ${ROOT}`,
    `# started_at_utc: ${startedAt}`,
    `# finished_at_utc: ${finishedAt}`,
    `# duration_ms: ${durationMs}`,
    `# exit_code: ${result.status === null ? 'null' : result.status}`,
    `# signal: ${result.signal || 'null'}`,
    `# status: ${classified.status}`,
    `# blocked_reason: ${classified.blockedReason || 'null'}`,
    '',
    '===== stdout =====',
    stdout,
    '===== stderr =====',
    stderr,
    '===== spawn error =====',
    spawnErrorText || '(none)',
    '',
  ].join('\n');
  fs.writeFileSync(logFile, logText, 'utf8');

  const toolError = result.error
    ? {
        check_id: check.id,
        code: result.error.code || null,
        message: result.error.message,
      }
    : null;

  return {
    command,
    check: {
      id: check.id,
      label: check.label,
      status: classified.status,
      exit_code: result.status === null ? null : result.status,
      signal: result.signal || null,
      started_at_utc: startedAt,
      finished_at_utc: finishedAt,
      duration_ms: durationMs,
      blocked_reason: classified.blockedReason,
      tool_error: toolError,
      log_file: logFile,
      stdout_log: stdoutLog,
      stderr_log: stderrLog,
    },
    toolError,
  };
}

function parseArgs(argv) {
  const options = { out: DEFAULT_OUT, linksOnly: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }
    if (arg === '--links-only') {
      options.linksOnly = true;
      continue;
    }
    if (arg === '--out') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error('--out 需要一个目录参数');
      }
      options.out = path.resolve(process.cwd(), value);
      i += 1;
      continue;
    }
    if (arg.startsWith('--out=')) {
      const value = arg.slice('--out='.length);
      if (!value) {
        throw new Error('--out 需要一个目录参数');
      }
      options.out = path.resolve(process.cwd(), value);
      continue;
    }
    throw new Error(`未知参数: ${arg}`);
  }
  return options;
}

function main(argv) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (err) {
    console.error(`[verify-release] 参数错误: ${err.message}`);
    console.error('');
    console.error(USAGE);
    return 2;
  }

  if (options.help) {
    console.log(USAGE);
    return 0;
  }

  const outDir = path.resolve(options.out);
  const linkOnly = options.linksOnly;
  const selected = linkOnly ? CHECKS.slice(0, 1) : CHECKS.slice();
  const scope = linkOnly ? 'links-only' : 'full';
  const env = {
    ...process.env,
    BID_TEST_TMP: path.join(outDir, 'bid-test-tmp'),
    DEMO_SMOKE_CACHE: path.join(outDir, 'demo-smoke-cache'),
  };
  // NODE_PATH 原样继承自 process.env；这里只做显式记录，不改写。
  const nodePath = process.env.NODE_PATH || null;

  try {
    fs.mkdirSync(path.join(outDir, 'logs'), { recursive: true });
    fs.mkdirSync(env.BID_TEST_TMP, { recursive: true });
    fs.mkdirSync(env.DEMO_SMOKE_CACHE, { recursive: true });
  } catch (err) {
    console.error(`[verify-release] 无法创建输出目录 ${outDir}: ${err.message}`);
    return 2;
  }

  const startedAt = utcNow();
  const startedMs = Date.now();
  const sourceFiles = KEY_SOURCE_FILES.map((rel) => {
    const abs = path.join(ROOT, rel);
    try {
      const stat = fs.statSync(abs);
      return {
        path: rel,
        sha256: sha256File(abs),
        bytes: stat.size,
        error: null,
      };
    } catch (err) {
      return {
        path: rel,
        sha256: null,
        bytes: null,
        error: err.message,
      };
    }
  });

  const commands = [];
  const checks = [];
  const toolErrors = [];

  console.log(`[verify-release] 作品包: ${ROOT}`);
  console.log(`[verify-release] scope: ${scope}`);
  console.log(`[verify-release] 输出: ${outDir}`);

  for (const check of selected) {
    console.log(`\n[verify-release] 执行 ${check.id}: ${displayCommand(process.execPath, argsFor(check))}`);
    const run = runCheck(check, outDir, env);
    commands.push(run.command);
    checks.push(run.check);
    if (run.toolError) {
      toolErrors.push(run.toolError);
      console.error(`[verify-release] 工具错误 (${check.id}): ${run.toolError.code || ''} ${run.toolError.message}`);
    }
    const reason = run.check.blocked_reason ? ` [${run.check.blocked_reason}]` : '';
    console.log(
      `[verify-release] ${check.id}: ${run.check.status.toUpperCase()} ` +
        `(exit ${run.check.exit_code === null ? 'null' : run.check.exit_code})${reason}`,
    );
  }

  const passed = checks.filter((item) => item.status === 'passed').length;
  const failed = checks.filter((item) => item.status === 'failed').length;
  const blocked = checks.filter((item) => item.status === 'blocked').length;
  const overallStatus = failed > 0 ? 'failed' : blocked > 0 ? 'blocked' : 'passed';
  const exitCode = overallStatus === 'passed' ? 0 : overallStatus === 'failed' ? 1 : 2;
  const finishedAt = utcNow();
  const resultPath = path.join(outDir, RESULT_FILE);

  const scopeNote = linkOnly
    ? 'links-only: 仅执行链接与必需文件自测；未执行 CLI 单元测试和 UI smoke，不能视为完整验收。'
    : 'full: 顺序执行链接、CLI 单元测试（bid-tool + llm-run mock）和 UI smoke；自动检查通过不替代真实招标文件的人工评测。';

  const report = {
    generated_by: 'source/scripts/verify-release.js',
    scope,
    scope_note: scopeNote,
    full_run: !linkOnly,
    started_at_utc: startedAt,
    finished_at_utc: finishedAt,
    duration_ms: Date.now() - startedMs,
    node_version: process.version,
    node_executable: process.execPath,
    platform: process.platform,
    arch: process.arch,
    package_root: ROOT,
    output_dir: outDir,
    result_file: resultPath,
    environment: {
      BID_TEST_TMP: env.BID_TEST_TMP,
      DEMO_SMOKE_CACHE: env.DEMO_SMOKE_CACHE,
      NODE_PATH: nodePath,
    },
    commands,
    checks,
    passed,
    failed,
    blocked,
    overall_status: overallStatus,
    exit_code: exitCode,
    tool_errors: toolErrors,
    source_files: sourceFiles,
  };

  try {
    writeJsonAtomic(resultPath, report);
  } catch (err) {
    console.error(`[verify-release] 无法写入结果 JSON ${resultPath}: ${err.message}`);
    return 2;
  }

  console.log('\n[verify-release] 汇总:');
  console.log(`  passed=${passed} failed=${failed} blocked=${blocked}`);
  console.log(`  overall=${overallStatus} exit=${exitCode}`);
  console.log(`  结果: ${resultPath}`);
  for (const check of checks) {
    console.log(`  - ${check.id}: ${check.status}`);
    if (check.status !== 'passed') {
      console.log(`    日志: ${check.log_file}`);
    }
  }
  if (linkOnly) {
    console.log('\n[verify-release] 注意: 本次 scope=links-only，不代表完整验收。');
  }

  return exitCode;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (err) {
  console.error(`[verify-release] 未预期错误: ${err && err.stack ? err.stack : String(err)}`);
  process.exitCode = 2;
}
