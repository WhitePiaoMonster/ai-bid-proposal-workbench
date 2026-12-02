#!/usr/bin/env node
// bid-proposal-local: 本地投标技术方案工作流 CLI
// 仅使用 Node.js 内置模块。不联网、不调用模型、不持有凭据。
// 抽取与起草由调用本工具的 AI 完成；本工具负责状态、校验、确认门、来源记录与导出。

import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { TextDecoder } from 'node:util';
import { fileURLToPath } from 'node:url';

const PROJECT_KIND = 'bid-proposal-local/project';
const TOOL_VERSION = 1;
const PROJECT_FILE = 'project.json';
const EXTRACTION_FILE = 'extraction.json';
const OUTLINE_FILE = 'outline.json';
const DRAFTS_FILE = 'drafts.json';
const SOURCE_FILE = path.join('source', 'source.txt');
const MAX_SOURCE_BYTES = 5 * 1024 * 1024;
const MAX_JSON_BYTES = 20 * 1024 * 1024;
const MAX_TEXT_LENGTH = 500000;
const COVERAGE_THRESHOLD = 0.95;
const DEMO_REVIEWER = '模拟确认（演示模式，非真人审核）';

class CliError extends Error {
  constructor(message, exitCode = 1) {
    super(message);
    this.name = 'CliError';
    this.exitCode = exitCode;
  }
}

function fail(message, exitCode = 1) {
  throw new CliError(message, exitCode);
}

function nowIso() {
  return new Date().toISOString();
}

function sha256Buffer(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function sha256Text(text) {
  return sha256Buffer(Buffer.from(text, 'utf8'));
}

function canonicalHash(value) {
  return sha256Text(JSON.stringify(value));
}

function toJsonText(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function formatNumber(value) {
  if (Number.isInteger(value)) return String(value);
  return String(Number(value.toFixed(4)));
}

function formatPercent(ratio) {
  if (!Number.isFinite(ratio)) return '0%';
  const percent = Math.floor(ratio * 10000 + 1e-9) / 100;
  return `${percent}%`;
}

function uniqueTempPath(dir) {
  return path.join(dir, `.tmp-${process.pid}-${randomBytes(6).toString('hex')}`);
}

function atomicWrite(filePath, content) {
  const dir = path.dirname(filePath);
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    fail('无法创建项目目录，请检查路径与权限');
  }
  const tempPath = uniqueTempPath(dir);
  try {
    fs.writeFileSync(tempPath, content, { flag: 'wx', mode: 0o600 });
    fs.renameSync(tempPath, filePath);
  } catch {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // 清理失败不覆盖原始错误
    }
    fail('写入文件失败，请检查目录权限与磁盘空间');
  }
}

function atomicWriteMany(dir, entries) {
  const staged = [];
  try {
    for (const [name, content] of entries) {
      const tempPath = uniqueTempPath(dir);
      fs.writeFileSync(tempPath, content, { flag: 'wx', mode: 0o600 });
      staged.push({ tempPath, targetPath: path.join(dir, name) });
    }
    for (const item of staged) {
      fs.renameSync(item.tempPath, item.targetPath);
    }
  } catch {
    for (const item of staged) {
      try {
        if (fs.existsSync(item.tempPath)) fs.unlinkSync(item.tempPath);
      } catch {
        // 清理失败不覆盖原始错误
      }
    }
    fail('导出文件写入失败，请检查目录权限与磁盘空间');
  }
}

function assertObject(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(`${label} 必须是 JSON 对象`);
  }
}

function requireSingleLine(value, label, maxLength) {
  if (typeof value !== 'string') fail(`${label} 必须是字符串`);
  const text = value.trim();
  if (!text) fail(`${label} 不能为空`);
  if (text.length > maxLength) fail(`${label} 过长（上限 ${maxLength} 字符）`);
  if (/[\u0000-\u001f\u007f]/.test(text)) fail(`${label} 不能包含控制字符或换行`);
  return text;
}

function optionalText(value, label, fallback, maxLength) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string') fail(`${label} 必须是字符串`);
  if (value.length > maxLength) fail(`${label} 过长（上限 ${maxLength} 字符）`);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
    fail(`${label} 包含不允许的控制字符`);
  }
  return value;
}

function validateProjectName(value) {
  return requireSingleLine(value, '--name 项目名称', 200);
}

function validateReviewer(value) {
  return requireSingleLine(value, '--reviewer 确认者', 100);
}

function readJsonFile(filePath, label) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    fail(`${label}文件不存在：${filePath}`);
  }
  if (!stat.isFile()) fail(`${label}路径不是文件：${filePath}`);
  if (stat.size > MAX_JSON_BYTES) fail(`${label}文件过大（上限 ${MAX_JSON_BYTES} 字节）`);
  let text;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch {
    fail(`无法读取${label}文件`);
  }
  try {
    return JSON.parse(text);
  } catch {
    fail(`${label}不是有效 JSON`);
  }
}

function readSourceText(inputPath) {
  const resolved = path.resolve(process.cwd(), inputPath);
  const extension = path.extname(resolved).toLowerCase();
  if (!['.txt', '.md', '.markdown'].includes(extension)) {
    fail('真实导入仅支持 UTF-8 TXT/Markdown；PDF/DOCX 请先可靠解析为带来源的文本', 2);
  }
  let stat;
  try {
    stat = fs.statSync(resolved);
  } catch {
    fail('来源文本文件不存在', 2);
  }
  if (!stat.isFile()) fail('来源文本路径不是文件', 2);
  if (stat.size === 0) fail('来源文本为空');
  if (stat.size > MAX_SOURCE_BYTES) fail(`来源文本过大（上限 ${MAX_SOURCE_BYTES} 字节）`);
  let buffer;
  try {
    buffer = fs.readFileSync(resolved);
  } catch {
    fail('无法读取来源文本');
  }
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    fail('来源文本不是有效 UTF-8');
  }
  if (!text.trim()) fail('来源文本为空（或仅含空白）');
  return { buffer, text, base: path.basename(resolved) };
}

export function normalizeExtraction(data, totalScore) {
  assertObject(data, '抽取结果');
  if (!Array.isArray(data.items) || data.items.length === 0) {
    fail('抽取结果的 items 必须是非空数组');
  }
  const seen = new Set();
  const items = data.items.map((raw, index) => {
    const label = `items[${index}]`;
    assertObject(raw, label);
    const id = requireSingleLine(raw.id, `${label}.id`, 100);
    if (seen.has(id)) fail(`评分项 ID 重复：${id}`);
    seen.add(id);
    const title = requireSingleLine(raw.title, `${label}.title`, 500);
    if (typeof raw.score !== 'number' || !Number.isFinite(raw.score) || raw.score < 0) {
      fail(`评分项 ${id} 的 score 必须是有限非负数`);
    }
    let mandatory = false;
    if (raw.mandatory !== undefined) {
      if (typeof raw.mandatory !== 'boolean') fail(`评分项 ${id} 的 mandatory 必须是布尔值`);
      mandatory = raw.mandatory;
    }
    const criteria = optionalText(raw.criteria, `评分项 ${id} 的 criteria`, '', 20000);
    const evidence = optionalText(raw.evidence, `评分项 ${id} 的 evidence`, '【待人工补充】', 10000);
    const source = optionalText(raw.source, `评分项 ${id} 的 source`, '', 500);
    return { id, title, score: raw.score, criteria, evidence, source, mandatory };
  });
  const sum = items.reduce((total, item) => total + item.score, 0);
  if (Math.abs(sum - totalScore) > 1e-6) {
    fail(`评分项总分（${formatNumber(sum)}）与项目总分（${formatNumber(totalScore)}）不一致`);
  }
  return { items };
}

function normalizeOutline(data, extraction) {
  assertObject(data, '大纲');
  if (!Array.isArray(data.chapters) || data.chapters.length === 0) {
    fail('大纲的 chapters 必须是非空数组');
  }
  const known = new Map(extraction.items.map((item) => [item.id, item]));
  const seen = new Set();
  const unknown = new Set();
  const chapters = data.chapters.map((raw, index) => {
    const label = `chapters[${index}]`;
    assertObject(raw, label);
    const id = requireSingleLine(raw.id, `${label}.id`, 100);
    if (seen.has(id)) fail(`大纲章节 ID 重复：${id}`);
    seen.add(id);
    const title = requireSingleLine(raw.title, `${label}.title`, 500);
    if (!Array.isArray(raw.scoring_refs)) fail(`${label}.scoring_refs 必须是数组`);
    const seenRefs = new Set();
    const scoringRefs = [];
    for (let refIndex = 0; refIndex < raw.scoring_refs.length; refIndex += 1) {
      const ref = requireSingleLine(raw.scoring_refs[refIndex], `${label}.scoring_refs[${refIndex}]`, 100);
      if (!known.has(ref)) unknown.add(ref);
      if (!seenRefs.has(ref)) {
        seenRefs.add(ref);
        scoringRefs.push(ref);
      }
    }
    if (typeof raw.word_budget !== 'number' || !Number.isInteger(raw.word_budget) || raw.word_budget <= 0) {
      fail(`${label}.word_budget 必须是正整数`);
    }
    if (raw.word_budget > 1000000) fail(`${label}.word_budget 过大`);
    return { id, title, scoring_refs: scoringRefs, word_budget: raw.word_budget };
  });
  if (unknown.size > 0) {
    fail(`大纲引用了未知评分项：${[...unknown].join('、')}`);
  }
  return { chapters };
}

function normalizeDrafts(data, outline) {
  assertObject(data, '正文');
  if (!Array.isArray(data.chapters)) fail('正文的 chapters 必须是数组');
  const outlineIds = outline.chapters.map((chapter) => chapter.id);
  const known = new Set(outlineIds);
  const seen = new Set();
  const byId = new Map();
  for (let index = 0; index < data.chapters.length; index += 1) {
    const raw = data.chapters[index];
    const label = `chapters[${index}]`;
    assertObject(raw, label);
    const id = requireSingleLine(raw.id, `${label}.id`, 100);
    if (!known.has(id)) fail(`正文包含未知章节：${id}`);
    if (seen.has(id)) fail(`正文章节 ID 重复：${id}`);
    seen.add(id);
    if (typeof raw.text !== 'string') fail(`章节 ${id} 的 text 必须是字符串`);
    if (!raw.text.trim()) fail(`章节 ${id} 的 text 不能为空`);
    if (raw.text.length > MAX_TEXT_LENGTH) fail(`章节 ${id} 的 text 过长（上限 ${MAX_TEXT_LENGTH} 字符）`);
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(raw.text)) {
      fail(`章节 ${id} 的 text 包含不允许的控制字符`);
    }
    byId.set(id, raw.text);
  }
  const missing = outlineIds.filter((id) => !seen.has(id));
  if (missing.length > 0) fail(`正文缺少已确认大纲章节：${missing.join('、')}`);
  const chapters = outline.chapters.map((chapter) => ({ id: chapter.id, text: byId.get(chapter.id) }));
  return { chapters };
}

function computeCoverage(extraction, outline) {
  const referenced = new Set();
  for (const chapter of outline.chapters) {
    for (const id of chapter.scoring_refs) referenced.add(id);
  }
  const denominator = extraction.items.reduce((total, item) => total + item.score, 0);
  let numerator = 0;
  for (const item of extraction.items) {
    if (referenced.has(item.id)) numerator += item.score;
  }
  const mandatoryMissing = extraction.items
    .filter((item) => item.mandatory && !referenced.has(item.id))
    .map((item) => item.id);
  const ratio = denominator > 0 ? numerator / denominator : 0;
  return { numerator, denominator, ratio, percent: formatPercent(ratio), mandatoryMissing, referenced };
}

function meetsCoverage(coverage) {
  return coverage.denominator > 0 && coverage.ratio >= COVERAGE_THRESHOLD - 1e-9;
}

function projectPath(dir, relative) {
  return path.join(dir, relative);
}

function sourcePath(dir) {
  return projectPath(dir, SOURCE_FILE);
}

function loadProject(dir) {
  if (!fs.existsSync(dir)) fail('项目目录不存在');
  const statePath = projectPath(dir, PROJECT_FILE);
  if (!fs.existsSync(statePath)) fail('不是已初始化项目（缺少 project.json）');
  const state = readJsonFile(statePath, '项目状态');
  assertObject(state, '项目状态');
  if (state.kind !== PROJECT_KIND) fail('项目状态文件格式无效（kind 不匹配）');
  if (typeof state.name !== 'string' || !state.name.trim()) fail('项目状态文件格式无效（name）');
  if (state.mode !== 'real' && state.mode !== 'demo') fail('项目状态文件格式无效（mode）');
  if (typeof state.totalScore !== 'number' || !Number.isFinite(state.totalScore) || state.totalScore <= 0) {
    fail('项目状态文件格式无效（totalScore）');
  }
  if (!state.source || typeof state.source !== 'object') fail('项目状态文件格式无效（source）');
  if (typeof state.source.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(state.source.sha256)) {
    fail('项目状态文件格式无效（source.sha256）');
  }
  if (typeof state.source.originalName !== 'string' || !state.source.originalName.trim()) {
    fail('项目状态文件格式无效（source.originalName）');
  }
  return state;
}

function saveProject(dir, state) {
  state.updatedAt = nowIso();
  atomicWrite(projectPath(dir, PROJECT_FILE), toJsonText(state));
}

function currentSourceHash(dir) {
  try {
    return sha256Buffer(fs.readFileSync(sourcePath(dir)));
  } catch {
    return null;
  }
}

function assertSourceIntact(dir, state) {
  const hash = currentSourceHash(dir);
  if (hash === null) {
    fail('来源文本缺失：确认和导出已拒绝，请重新创建项目');
  }
  if (hash !== state.source.sha256) {
    fail('来源文本已在磁盘上变化：确认和导出已拒绝，请重新创建项目');
  }
  return hash;
}

function loadNormalizedExtraction(dir, state) {
  const data = readJsonFile(projectPath(dir, EXTRACTION_FILE), '抽取结果');
  return normalizeExtraction(data, state.totalScore);
}

function loadNormalizedOutline(dir, state, extraction) {
  const data = readJsonFile(projectPath(dir, OUTLINE_FILE), '大纲');
  return normalizeOutline(data, extraction);
}

function loadNormalizedDrafts(dir, state, outline) {
  const data = readJsonFile(projectPath(dir, DRAFTS_FILE), '正文');
  return normalizeDrafts(data, outline);
}

function initProject({ dir, name, total, sourceBuffer, sourceName, mode }) {
  if (mode !== 'real' && mode !== 'demo') fail('内部错误：项目模式无效');
  const projectName = validateProjectName(name);
  if (typeof total !== 'number' || !Number.isFinite(total) || total <= 0 || total > 1e9) {
    fail('项目总分必须是大于 0 的有限数值', 2);
  }
  if (!Buffer.isBuffer(sourceBuffer) || sourceBuffer.length === 0) fail('来源文本为空');
  const originalName = requireSingleLine(sourceName, '来源文件名', 255);
  if (fs.existsSync(dir)) {
    let stat;
    try {
      stat = fs.statSync(dir);
    } catch {
      fail('无法检查项目目录');
    }
    if (!stat.isDirectory()) fail('项目路径已存在且不是目录，拒绝覆盖', 2);
    let entries;
    try {
      entries = fs.readdirSync(dir);
    } catch {
      fail('无法读取项目目录');
    }
    if (entries.length > 0) fail('项目目录已存在且非空，拒绝覆盖（请指定新目录）', 2);
  }
  try {
    fs.mkdirSync(path.dirname(sourcePath(dir)), { recursive: true });
  } catch {
    fail('无法创建项目目录');
  }
  atomicWrite(sourcePath(dir), sourceBuffer);
  const timestamp = nowIso();
  const state = {
    kind: PROJECT_KIND,
    version: TOOL_VERSION,
    name: projectName,
    mode,
    totalScore: total,
    createdAt: timestamp,
    updatedAt: timestamp,
    source: {
      file: 'source/source.txt',
      originalName,
      sha256: sha256Buffer(sourceBuffer),
      bytes: sourceBuffer.length,
    },
    extraction: null,
    outline: null,
    drafts: null,
    lastExport: null,
  };
  saveProject(dir, state);
  return state;
}

function importExtraction({ dir, data }) {
  const state = loadProject(dir);
  assertSourceIntact(dir, state);
  const extraction = normalizeExtraction(data, state.totalScore);
  const hash = canonicalHash(extraction);
  atomicWrite(projectPath(dir, EXTRACTION_FILE), toJsonText(extraction));
  state.extraction = {
    file: EXTRACTION_FILE,
    hash,
    importedAt: nowIso(),
    confirmation: null,
  };
  state.outline = null;
  state.drafts = null;
  state.lastExport = null;
  saveProject(dir, state);
  return { state, extraction, hash };
}

function confirmExtraction({ dir, reviewer }) {
  const state = loadProject(dir);
  assertSourceIntact(dir, state);
  const confirmedBy = validateReviewer(reviewer);
  if (!state.extraction) fail('尚未导入抽取结果，不能确认');
  const extraction = loadNormalizedExtraction(dir, state);
  const hash = canonicalHash(extraction);
  if (hash !== state.extraction.hash) {
    fail('抽取文件在导入后被修改，请重新导入抽取结果');
  }
  const confirmedAt = nowIso();
  state.extraction.confirmation = {
    hash,
    reviewer: confirmedBy,
    confirmedAt,
    sourceHash: state.source.sha256,
  };
  saveProject(dir, state);
  return { state, extraction, reviewer: confirmedBy, confirmedAt, hash };
}

function evaluateExtraction(dir, state) {
  const sourceHash = currentSourceHash(dir);
  const sourceValid = sourceHash !== null && sourceHash === state.source.sha256;
  const base = { sourceHash, sourceValid };
  if (!state.extraction) {
    return { status: 'missing', message: '尚未导入抽取结果', ...base };
  }
  let extraction;
  try {
    extraction = loadNormalizedExtraction(dir, state);
  } catch (error) {
    const message = error instanceof CliError ? error.message : '抽取结果文件无法读取';
    return { status: 'invalid', message, ...base };
  }
  const hash = canonicalHash(extraction);
  if (hash !== state.extraction.hash) {
    return {
      status: 'invalid',
      message: '抽取文件在导入后被修改，需重新导入抽取结果',
      extraction,
      hash,
      ...base,
    };
  }
  if (!sourceValid) {
    return {
      status: 'invalid',
      message: sourceHash === null ? '来源文本缺失，抽取确认失效' : '来源文本已变化，抽取确认失效',
      extraction,
      hash,
      ...base,
    };
  }
  const confirmation = state.extraction.confirmation;
  if (!confirmation) {
    return { status: 'unconfirmed', message: '抽取结果尚未确认', extraction, hash, ...base };
  }
  if (confirmation.hash !== hash) {
    return {
      status: 'stale',
      message: '抽取确认与当前内容不一致，需重新确认',
      extraction,
      hash,
      ...base,
    };
  }
  if (confirmation.sourceHash !== state.source.sha256) {
    return {
      status: 'stale',
      message: '抽取确认绑定的来源已变化，需重新建项目',
      extraction,
      hash,
      ...base,
    };
  }
  return {
    status: 'confirmed',
    message: '抽取确认有效',
    extraction,
    hash,
    confirmation,
    ...base,
  };
}

function importOutline({ dir, data }) {
  const state = loadProject(dir);
  assertSourceIntact(dir, state);
  const extractionState = evaluateExtraction(dir, state);
  if (extractionState.status !== 'confirmed') {
    fail(`导入大纲前需要有效的抽取确认：${extractionState.message}`);
  }
  const outline = normalizeOutline(data, extractionState.extraction);
  const hash = canonicalHash(outline);
  atomicWrite(projectPath(dir, OUTLINE_FILE), toJsonText(outline));
  state.outline = {
    file: OUTLINE_FILE,
    hash,
    importedAt: nowIso(),
    confirmation: null,
  };
  state.drafts = null;
  state.lastExport = null;
  saveProject(dir, state);
  return { state, outline, hash };
}

function evaluateOutline(dir, state, extractionState) {
  if (!state.outline) {
    return { status: 'missing', message: '尚未导入大纲' };
  }
  if (extractionState.status !== 'confirmed') {
    return { status: 'invalid', message: '抽取确认无效，无法验证大纲' };
  }
  let outline;
  try {
    outline = loadNormalizedOutline(dir, state, extractionState.extraction);
  } catch (error) {
    const message = error instanceof CliError ? error.message : '大纲文件无法读取';
    return { status: 'invalid', message };
  }
  const hash = canonicalHash(outline);
  const coverage = computeCoverage(extractionState.extraction, outline);
  const base = { outline, hash, coverage };
  if (hash !== state.outline.hash) {
    return { status: 'invalid', message: '大纲文件在导入后被修改，需重新导入大纲', ...base };
  }
  const confirmation = state.outline.confirmation;
  if (!confirmation) {
    return { status: 'unconfirmed', message: '大纲尚未确认', ...base };
  }
  if (confirmation.hash !== hash) {
    return { status: 'stale', message: '大纲确认与当前内容不一致，需重新确认', ...base };
  }
  if (confirmation.extractionHash !== extractionState.confirmation.hash) {
    return { status: 'stale', message: '抽取内容已变化，大纲确认失效', ...base };
  }
  if (!meetsCoverage(coverage) || coverage.mandatoryMissing.length > 0) {
    return { status: 'stale', message: '大纲已不满足 95% 加权覆盖或 mandatory 全覆盖', ...base };
  }
  return { status: 'confirmed', message: '大纲确认有效', confirmation, ...base };
}

function confirmOutline({ dir, reviewer }) {
  const state = loadProject(dir);
  assertSourceIntact(dir, state);
  const confirmedBy = validateReviewer(reviewer);
  const extractionState = evaluateExtraction(dir, state);
  if (extractionState.status !== 'confirmed') {
    fail(`确认大纲前需要有效的抽取确认：${extractionState.message}`);
  }
  if (!state.outline) fail('尚未导入大纲，不能确认');
  const outline = loadNormalizedOutline(dir, state, extractionState.extraction);
  const hash = canonicalHash(outline);
  if (hash !== state.outline.hash) {
    fail('大纲文件在导入后被修改，请重新导入大纲');
  }
  const coverage = computeCoverage(extractionState.extraction, outline);
  const problems = [];
  if (!meetsCoverage(coverage)) {
    problems.push(`加权覆盖率 ${coverage.percent}（要求 ≥95%，按唯一评分项 ID 去重）`);
  }
  if (coverage.mandatoryMissing.length > 0) {
    problems.push(`mandatory 未覆盖：${coverage.mandatoryMissing.join('、')}`);
  }
  if (problems.length > 0) fail(`大纲确认失败：${problems.join('；')}`);
  const confirmedAt = nowIso();
  state.outline.confirmation = {
    hash,
    extractionHash: extractionState.confirmation.hash,
    reviewer: confirmedBy,
    confirmedAt,
    coverage: {
      numerator: coverage.numerator,
      denominator: coverage.denominator,
      percent: coverage.percent,
    },
  };
  state.drafts = null;
  state.lastExport = null;
  saveProject(dir, state);
  return { state, outline, reviewer: confirmedBy, confirmedAt, coverage };
}

function importDrafts({ dir, data }) {
  const state = loadProject(dir);
  assertSourceIntact(dir, state);
  const extractionState = evaluateExtraction(dir, state);
  if (extractionState.status !== 'confirmed') {
    fail(`导入正文前需要有效的抽取确认：${extractionState.message}`);
  }
  const outlineState = evaluateOutline(dir, state, extractionState);
  if (outlineState.status !== 'confirmed') {
    fail(`导入正文前需要有效的大纲确认：${outlineState.message}`);
  }
  const drafts = normalizeDrafts(data, outlineState.outline);
  const hash = canonicalHash(drafts);
  atomicWrite(projectPath(dir, DRAFTS_FILE), toJsonText(drafts));
  state.drafts = {
    file: DRAFTS_FILE,
    hash,
    importedAt: nowIso(),
  };
  state.lastExport = null;
  saveProject(dir, state);
  return { state, drafts, hash };
}

function evaluateDrafts(dir, state, outlineState) {
  if (!state.drafts) {
    return { status: 'missing', message: '尚未导入正文草稿' };
  }
  if (outlineState.status !== 'confirmed') {
    return { status: 'invalid', message: '大纲确认无效，无法验证草稿' };
  }
  let drafts;
  try {
    drafts = loadNormalizedDrafts(dir, state, outlineState.outline);
  } catch (error) {
    const message = error instanceof CliError ? error.message : '正文文件无法读取';
    return { status: 'invalid', message };
  }
  const hash = canonicalHash(drafts);
  if (hash !== state.drafts.hash) {
    return { status: 'invalid', message: '正文文件在导入后被修改，需重新导入正文', drafts, hash };
  }
  return { status: 'imported', message: '正文草稿已导入', drafts, hash };
}

function evaluateExportReadiness(extractionState, outlineState, draftsState) {
  if (extractionState.status !== 'confirmed') {
    return { ok: false, reason: extractionState.message };
  }
  if (outlineState.status !== 'confirmed') {
    return { ok: false, reason: outlineState.message };
  }
  if (draftsState.status !== 'imported') {
    return { ok: false, reason: draftsState.message };
  }
  return { ok: true, reason: '可导出' };
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return character;
    }
  });
}

function mdInline(value) {
  let text = String(value);
  text = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  text = text.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\|/g, '\\|');
  return text.replace(/\r\n|\r|\n/g, '<br>');
}

function buildExportModel(state, extractionState, outlineState, draftsState, exportedAt) {
  const extraction = extractionState.extraction;
  const outline = outlineState.outline;
  const drafts = draftsState.drafts;
  const coverage = computeCoverage(extraction, outline);
  const itemById = new Map(extraction.items.map((item) => [item.id, item]));
  return {
    state,
    extraction,
    outline,
    drafts,
    coverage,
    itemById,
    exportedAt,
    demo: state.mode === 'demo',
  };
}

function renderMarkdown(model) {
  const { state, extraction, outline, drafts, coverage, itemById, exportedAt, demo } = model;
  const lines = [];
  lines.push(`# ${mdInline(state.name)}`);
  lines.push('');
  if (demo) {
    lines.push('> **演示模式（模拟数据）**：本文件由内置模拟样本生成，仅用于演示本地 CLI 流程；确认记录为模拟，不是真人审核，内容不代表真实企业资料。');
  } else {
    lines.push('> **本地工作流导出**：抽取与起草由调用本工具的 AI 辅助完成，确认记录见下；工具不承诺判断全部事实真伪，须人工终审。');
  }
  lines.push('');
  lines.push('## 项目信息');
  lines.push('');
  lines.push(`- 项目总分：${formatNumber(state.totalScore)}`);
  lines.push(`- 来源文件：${mdInline(state.source.originalName)}（SHA256：\`${state.source.sha256}\`）`);
  if (state.extraction && state.extraction.confirmation) {
    const confirmation = state.extraction.confirmation;
    lines.push(`- 抽取确认：${mdInline(confirmation.reviewer)} · ${confirmation.confirmedAt} · 内容 hash \`${confirmation.hash}\``);
  }
  if (state.outline && state.outline.confirmation) {
    const confirmation = state.outline.confirmation;
    lines.push(`- 大纲确认：${mdInline(confirmation.reviewer)} · ${confirmation.confirmedAt} · 加权覆盖率 ${coverage.percent}（按唯一评分项 ID 去重）`);
  }
  lines.push(`- 加权覆盖率：${coverage.percent}（覆盖 ${formatNumber(coverage.numerator)} / ${formatNumber(coverage.denominator)} 分，按唯一评分项 ID 去重）`);
  lines.push(`- mandatory：${coverage.mandatoryMissing.length === 0 ? '全部覆盖' : `缺失 ${coverage.mandatoryMissing.map(mdInline).join('、')}`}`);
  lines.push(`- 正文章节：${drafts.chapters.length} 章`);
  lines.push(`- 导出时间：${exportedAt}`);
  lines.push('');
  lines.push('## 评分响应矩阵');
  lines.push('');
  lines.push('| 评分项 ID | 标题 | 分值 | 评分标准 | 来源 | 响应章节 | 证据 / 待补充 |');
  lines.push('| --- | --- | ---: | --- | --- | --- | --- |');
  for (const item of extraction.items) {
    const responseChapters = outline.chapters
      .filter((chapter) => chapter.scoring_refs.includes(item.id))
      .map((chapter) => `${chapter.id} ${chapter.title}`);
    lines.push(
      `| ${mdInline(item.id)} | ${mdInline(item.title)} | ${formatNumber(item.score)} | ${mdInline(item.criteria || '—')} | ${mdInline(item.source || '未标注')} | ${responseChapters.length > 0 ? responseChapters.map(mdInline).join('<br>') : '未覆盖'} | ${mdInline(item.evidence || '【待人工补充】')} |`,
    );
  }
  lines.push('');
  lines.push('## 技术方案正文');
  lines.push('');
  outline.chapters.forEach((chapter, index) => {
    const draft = drafts.chapters[index];
    const refs = chapter.scoring_refs.map((id) => {
      const item = itemById.get(id);
      return item ? `${item.id} ${item.title}` : id;
    });
    const sources = [...new Set(chapter.scoring_refs.map((id) => itemById.get(id)?.source).filter(Boolean))];
    lines.push(`### ${mdInline(chapter.id)} ${mdInline(chapter.title)}`);
    lines.push('');
    lines.push(`- 对应评分项：${refs.length > 0 ? refs.map(mdInline).join('、') : '未映射'}`);
    lines.push(`- 目标字数：${chapter.word_budget}`);
    lines.push(`- 来源：${sources.length > 0 ? sources.map(mdInline).join('；') : '未标注'}`);
    lines.push('');
    lines.push(draft.text);
    lines.push('');
    lines.push('---');
    lines.push('');
  });
  if (demo) {
    lines.push('> **模拟声明**：本文全文来自内置模拟样本与模拟草稿，不是真实投标文件，也不代表任何真实企业、案例、人员或资质。');
  } else {
    lines.push('> **终审提示**：本工具只做结构与引用校验，不能判断全部事实真伪；真实企业资质、案例、人员、证书、金额必须来自已提供证据，缺失内容不得编造。');
  }
  lines.push('');
  return `${lines.join('\n')}`;
}

function renderHtml(model) {
  const { state, extraction, outline, drafts, coverage, itemById, exportedAt, demo } = model;
  const banner = demo
    ? '<div class="banner demo"><strong>演示模式（模拟数据）</strong>：本文件由内置模拟样本生成，仅用于演示本地 CLI 流程；确认记录为模拟，不是真人审核，内容不代表真实企业资料。</div>'
    : '<div class="banner"><strong>本地工作流导出</strong>：抽取与起草由调用本工具的 AI 辅助完成，确认记录见下；工具不承诺判断全部事实真伪，须人工终审。</div>';
  const metaRows = [
    ['项目总分', formatNumber(state.totalScore)],
    ['来源文件', `${state.source.originalName}（SHA256：${state.source.sha256}）`],
    [
      '抽取确认',
      state.extraction && state.extraction.confirmation
        ? `${state.extraction.confirmation.reviewer} · ${state.extraction.confirmation.confirmedAt}`
        : '无有效记录',
    ],
    [
      '大纲确认',
      state.outline && state.outline.confirmation
        ? `${state.outline.confirmation.reviewer} · ${state.outline.confirmation.confirmedAt}`
        : '无有效记录',
    ],
    ['加权覆盖率', `${coverage.percent}（覆盖 ${formatNumber(coverage.numerator)} / ${formatNumber(coverage.denominator)} 分，按唯一评分项 ID 去重）`],
    ['mandatory', coverage.mandatoryMissing.length === 0 ? '全部覆盖' : `缺失 ${coverage.mandatoryMissing.join('、')}`],
    ['正文章节', `${drafts.chapters.length} 章`],
    ['导出时间', exportedAt],
  ];
  const metaHtml = metaRows
    .map(([term, description]) => `<div class="meta-row"><dt>${escapeHtml(term)}</dt><dd>${escapeHtml(description)}</dd></div>`)
    .join('\n');
  const matrixRows = extraction.items
    .map((item) => {
      const responseChapters = outline.chapters.filter((chapter) => chapter.scoring_refs.includes(item.id));
      const responseHtml = responseChapters.length > 0
        ? responseChapters.map((chapter) => escapeHtml(`${chapter.id} ${chapter.title}`)).join('<br>')
        : '未覆盖';
      return `<tr><td>${escapeHtml(item.id)}</td><td>${escapeHtml(item.title)}</td><td class="num">${escapeHtml(formatNumber(item.score))}</td><td>${escapeHtml(item.criteria || '—')}</td><td>${escapeHtml(item.source || '未标注')}</td><td>${responseHtml}</td><td>${escapeHtml(item.evidence || '【待人工补充】')}</td></tr>`;
    })
    .join('\n');
  const chapterHtml = outline.chapters
    .map((chapter, index) => {
      const draft = drafts.chapters[index];
      const refs = chapter.scoring_refs.map((id) => {
        const item = itemById.get(id);
        return escapeHtml(item ? `${item.id} ${item.title}` : id);
      });
      const sources = [...new Set(chapter.scoring_refs.map((id) => itemById.get(id)?.source).filter(Boolean))];
      return `<section class="chapter">
<h2>${escapeHtml(chapter.id)} ${escapeHtml(chapter.title)}</h2>
<p class="chapter-meta">对应评分项：${refs.length > 0 ? refs.join('、') : '未映射'} ｜ 目标字数：${escapeHtml(formatNumber(chapter.word_budget))} ｜ 来源：${sources.length > 0 ? sources.map(escapeHtml).join('；') : '未标注'}</p>
<div class="chapter-text">${escapeHtml(draft.text)}</div>
</section>`;
    })
    .join('\n');
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(state.name)} · 技术方案</title>
<style>
:root { color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0; background: #eef1f5; color: #1b2430; font-family: "Segoe UI", "Microsoft YaHei", "PingFang SC", Arial, sans-serif; line-height: 1.75; }
main { max-width: 980px; margin: 0 auto; padding: 36px 44px 56px; background: #ffffff; }
h1 { margin: 18px 0 20px; font-size: 30px; line-height: 1.35; }
h2 { margin: 36px 0 14px; padding-bottom: 8px; border-bottom: 2px solid #d9e0e8; font-size: 22px; }
h3 { margin: 0 0 10px; font-size: 18px; }
.banner { padding: 14px 16px; border: 1px solid #b9c6d6; border-left: 5px solid #34557a; background: #f4f7fb; font-size: 13px; }
.banner.demo { border-color: #d8b25a; border-left-color: #b8860b; background: #fff8e1; color: #4d3a00; }
.meta { margin: 0 0 12px; padding: 12px 16px; border: 1px solid #e0e5ec; background: #fafbfd; }
.meta-row { display: flex; gap: 12px; padding: 3px 0; font-size: 13px; }
.meta-row dt { flex: 0 0 88px; color: #56657a; font-weight: 600; }
.meta-row dd { margin: 0; flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th, td { border: 1px solid #cdd6e1; padding: 7px 8px; text-align: left; vertical-align: top; }
th { background: #eef2f7; }
td.num { text-align: right; white-space: nowrap; }
.chapter { margin: 0 0 30px; }
.chapter-meta { margin: 0 0 12px; color: #4f5d70; font-size: 13px; }
.chapter-text { white-space: pre-wrap; overflow-wrap: anywhere; }
footer { margin-top: 40px; padding-top: 14px; border-top: 1px solid #d9e0e8; color: #56657a; font-size: 12px; }
@media print {
  @page { size: A4; margin: 18mm; }
  body { background: #ffffff; font-size: 11pt; }
  main { max-width: none; margin: 0; padding: 0; }
  .banner { border: 1px solid #444444; background: #f2f2f2; color: #111111; }
  .banner.demo { border: 2px solid #8a6d1a; background: #fff6d6; color: #3d2e00; }
  .meta { background: #ffffff; }
  h2 { break-after: avoid; page-break-after: avoid; }
  h3 { break-after: avoid; page-break-after: avoid; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  .chapter { break-inside: auto; }
  a { color: inherit; text-decoration: none; }
}
</style>
</head>
<body>
<main>
<header>
${banner}
<h1>${escapeHtml(state.name)}</h1>
<dl class="meta">
${metaHtml}
</dl>
</header>
<section>
<h2>评分响应矩阵</h2>
<table>
<thead><tr><th>评分项 ID</th><th>标题</th><th>分值</th><th>评分标准</th><th>来源</th><th>响应章节</th><th>证据 / 待补充</th></tr></thead>
<tbody>
${matrixRows}
</tbody>
</table>
</section>
<section>
<h2>技术方案正文</h2>
${chapterHtml}
</section>
<footer>${demo ? '本文件为模拟演示输出，不是真实投标文件，也不代表任何真实企业、案例、人员或资质。' : '本工具只做结构与引用校验，不能判断全部事实真伪；真实企业资质、案例、人员、证书、金额必须来自已提供证据，缺失内容不得编造。'}</footer>
</main>
</body>
</html>
`;
}

function exportProject({ dir, outDir, baseName = 'bid-proposal' }) {
  if (!/^[a-z0-9-]+$/.test(baseName)) fail('内部错误：导出文件名无效');
  const state = loadProject(dir);
  const sourceHash = assertSourceIntact(dir, state);
  const extractionState = evaluateExtraction(dir, state);
  if (extractionState.status !== 'confirmed') {
    fail(`导出被阻断：${extractionState.message}`);
  }
  const outlineState = evaluateOutline(dir, state, extractionState);
  if (outlineState.status !== 'confirmed') {
    fail(`导出被阻断：${outlineState.message}`);
  }
  const draftsState = evaluateDrafts(dir, state, outlineState);
  if (draftsState.status !== 'imported') {
    fail(`导出被阻断：${draftsState.message}`);
  }
  const exportedAt = nowIso();
  const model = buildExportModel(state, extractionState, outlineState, draftsState, exportedAt);
  const markdown = renderMarkdown(model);
  const html = renderHtml(model);

  let outStat = null;
  try {
    outStat = fs.existsSync(outDir) ? fs.statSync(outDir) : null;
  } catch {
    fail('无法检查导出目录');
  }
  if (outStat && !outStat.isDirectory()) fail('导出路径已存在且不是目录');
  try {
    fs.mkdirSync(outDir, { recursive: true });
  } catch {
    fail('无法创建导出目录');
  }

  const markdownName = `${baseName}.md`;
  const htmlName = `${baseName}.html`;
  atomicWriteMany(outDir, [
    [markdownName, markdown],
    [htmlName, html],
  ]);

  state.lastExport = {
    at: exportedAt,
    dir: outDir,
    files: [markdownName, htmlName],
    hashes: {
      source: sourceHash,
      extraction: extractionState.hash,
      outline: outlineState.hash,
      drafts: draftsState.hash,
    },
  };
  saveProject(dir, state);

  return {
    state,
    coverage: model.coverage,
    exportedAt,
    markdownPath: path.join(outDir, markdownName),
    htmlPath: path.join(outDir, htmlName),
  };
}

const DEMO_SOURCE = `# 演示招标文件（内置模拟样本）

> 本文件为 bid-proposal-local 内置模拟文本，不对应任何真实招标项目、单位或评审。

## §1 项目背景与需求

本项目要求投标人理解业务背景，完整响应招标文件中的功能、实施与服务要求，不出现负偏离。
评分关注需求理解的准确性、响应范围的完整性和表达的可核查性。

## §2 总体技术要求

方案应说明总体架构、技术路线、关键设计取舍与风险控制方式。
所有技术论述应可追溯到本文件的章节来源；缺少企业证据时应明确标注待人工补充。

## §3 功能要求

系统应覆盖核心业务功能，并说明评分点对应关系、验收口径与异常处理方式。
本模拟文件不提供真实的企业案例、人员、证书或合同金额。

## §4 实施与项目管理要求

投标人应给出实施阶段、里程碑、质量保障与沟通机制。
实施计划应与项目范围匹配，关键假设和依赖需要显式记录。

## §5 服务与保障要求

应说明服务响应机制、知识转移与持续改进安排。
服务承诺不得虚构真实人员或资质，缺失信息保留待补充标记。
`;

const DEMO_EXTRACTION = {
  items: [
    {
      id: 'S1',
      title: '需求理解与响应',
      score: 20,
      criteria: '对招标需求理解准确，响应完整，无负偏离。',
      evidence: '【待人工补充】',
      source: '§1 项目背景与需求',
      mandatory: true,
    },
    {
      id: 'S2',
      title: '总体技术方案',
      score: 30,
      criteria: '总体架构、技术路线与关键取舍合理，具备可实施性。',
      evidence: '【待人工补充】',
      source: '§2 总体技术要求',
      mandatory: true,
    },
    {
      id: 'S3',
      title: '关键功能设计',
      score: 25,
      criteria: '核心功能覆盖完整，评分点响应清晰，异常处理明确。',
      evidence: '【待人工补充】',
      source: '§3 功能要求',
      mandatory: false,
    },
    {
      id: 'S4',
      title: '实施与项目管理',
      score: 15,
      criteria: '实施阶段、里程碑、质量保障与沟通机制可落地。',
      evidence: '【待人工补充】',
      source: '§4 实施与项目管理要求',
      mandatory: true,
    },
    {
      id: 'S5',
      title: '服务与持续保障',
      score: 10,
      criteria: '服务响应、知识转移与持续改进安排合理。',
      evidence: '【待人工补充】',
      source: '§5 服务与保障要求',
      mandatory: false,
    },
  ],
};

const DEMO_OUTLINE = {
  chapters: [
    { id: 'C1', title: '需求理解与总体响应', scoring_refs: ['S1'], word_budget: 1500 },
    { id: 'C2', title: '总体技术方案', scoring_refs: ['S1', 'S2'], word_budget: 3000 },
    { id: 'C3', title: '关键功能与评分点设计', scoring_refs: ['S2', 'S3'], word_budget: 3500 },
    { id: 'C4', title: '实施计划与项目管理', scoring_refs: ['S4'], word_budget: 2000 },
    { id: 'C5', title: '售后与持续服务', scoring_refs: ['S5'], word_budget: 1000 },
  ],
};

const DEMO_DRAFTS = {
  chapters: [
    {
      id: 'C1',
      text: `【模拟内容】本方案面向演示项目，逐条响应招标文件中的需求。

- 需求理解：以招标文件 §1 的业务背景和响应范围为准，先建立评分项与章节的对应关系。[来源 §1]
- 响应原则：不出现负偏离；无法从材料中确认的内容保留【待人工补充】，不以演示样例冒充企业事实。[来源 §1]
- 后续动作：由人工核验需求边界与响应完整性。`,
    },
    {
      id: 'C2',
      text: `【模拟内容】总体技术方案按“需求—能力—证据”的顺序组织，确保每个评分点都有章节承接。

- 总体架构：围绕业务目标拆分展示层、业务层与支撑层，说明边界与依赖。[来源 §2]
- 技术路线：优先选择可验证、可运维的实现方式，关键取舍记录假设与风险。[来源 §2]
- 风险控制：对集成、数据与进度风险设置检查点。【待人工补充：真实技术栈与约束】`,
    },
    {
      id: 'C3',
      text: `【模拟内容】关键功能按评分项拆分，逐项说明响应方式、验收口径与异常处理。

- 功能覆盖：以 §3 的功能要求为基线，建立功能清单与评分项映射。[来源 §3]
- 评分点响应：每个评分点对应明确章节，避免同一评分项重复计分。[来源 §3]
- 异常处理：记录输入异常、权限异常与流程中断的处理方式。【待人工补充：真实功能清单】`,
    },
    {
      id: 'C4',
      text: `【模拟内容】实施计划按阶段、里程碑和质量门组织。

- 阶段划分：启动、设计、实现、试运行与移交，每阶段设置可检查的交付物。[来源 §4]
- 质量保障：通过评审、测试与问题闭环控制交付质量。[来源 §4]
- 沟通机制：固定例会与风险升级路径并行。【待人工补充：真实团队与排期】`,
    },
    {
      id: 'C5',
      text: `【模拟内容】服务保障聚焦响应机制、知识转移与持续改进。

- 服务响应：按问题级别记录受理、处理与回访过程。[来源 §5]
- 知识转移：交付文档、培训与常见问题清单，降低后续运维成本。[来源 §5]
- 持续改进：定期复盘问题与需求变化。【待人工补充：真实服务承诺与人员】`,
    },
  ],
};

function runDemo(outDir) {
  let createdRoot = false;
  const projectDir = path.join(outDir, 'demo-project');
  if (fs.existsSync(projectDir)) {
    fail('演示项目目录已存在，请更换 --out，或先移除旧的 demo-project 目录');
  }
  try {
    fs.mkdirSync(outDir, { recursive: true });
    createdRoot = true;
  } catch {
    fail('无法创建演示输出目录');
  }
  try {
    initProject({
      dir: projectDir,
      name: '演示项目：某单位技术方案（模拟）',
      total: 100,
      sourceBuffer: Buffer.from(DEMO_SOURCE, 'utf8'),
      sourceName: 'demo-source.md',
      mode: 'demo',
    });
    importExtraction({ dir: projectDir, data: DEMO_EXTRACTION });
    confirmExtraction({ dir: projectDir, reviewer: DEMO_REVIEWER });
    importOutline({ dir: projectDir, data: DEMO_OUTLINE });
    const outlineConfirmed = confirmOutline({ dir: projectDir, reviewer: DEMO_REVIEWER });
    importDrafts({ dir: projectDir, data: DEMO_DRAFTS });
    const exported = exportProject({ dir: projectDir, outDir, baseName: 'demo-proposal' });
    console.log('演示完成（模拟数据，非真实项目）。');
    console.log(`项目状态：${path.join(projectDir, PROJECT_FILE)}`);
    console.log(`加权覆盖率：${outlineConfirmed.coverage.percent}（按唯一评分项 ID 去重；mandatory 全覆盖）`);
    console.log(`Markdown：${exported.markdownPath}`);
    console.log(`HTML（可打印）：${exported.htmlPath}`);
    console.log('注意：演示中的两次确认记录均为模拟，不代表真人审核；输出始终标记“演示模式（模拟数据）”。');
  } catch (error) {
    if (createdRoot && fs.existsSync(projectDir)) {
      // 保留失败现场，避免误删用户目录；仅提示路径。
      console.error(`演示项目目录保留于：${projectDir}`);
    }
    throw error;
  }
}

function printUsage() {
  console.log(`bid-proposal-local — 本地投标技术方案工作流 CLI

用法：
  node scripts/bid-tool.mjs init --project <目录> --input <TXT|MD> --name <名称> --total <总分>
  node scripts/bid-tool.mjs extraction --project <目录> --file <抽取JSON>
  node scripts/bid-tool.mjs confirm-extraction --project <目录> --reviewer <确认者>
  node scripts/bid-tool.mjs outline --project <目录> --file <大纲JSON>
  node scripts/bid-tool.mjs confirm-outline --project <目录> --reviewer <确认者>
  node scripts/bid-tool.mjs drafts --project <目录> --file <正文JSON>
  node scripts/bid-tool.mjs export --project <目录> --out <导出目录>
  node scripts/bid-tool.mjs status --project <目录>
  node scripts/bid-tool.mjs demo --out <目录>

说明：
  - 只支持 UTF-8 TXT/Markdown 真实输入；PDF/DOCX 需先可靠解析为带来源文本。
  - 抽取与起草由 AI 完成；CLI 不联网、不调用模型、不保存凭据。
  - 两道确认必须由真人执行，不得由 AI 冒充确认者。
  - 导出固定写入 bid-proposal.md 与 bid-proposal.html（demo 为 demo-proposal.*）。
  - demo 使用内置模拟样本，确认记录为模拟，不是真人审核。`);
}

function parseFlags(argv) {
  const options = Object.create(null);
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === '--help' || token === '-h') {
      options.help = true;
      continue;
    }
    if (!token.startsWith('--')) fail(`无法识别的参数：${token}`, 2);
    const key = token.slice(2);
    if (!key) fail('无法识别的空参数', 2);
    if (Object.prototype.hasOwnProperty.call(options, key)) fail(`参数重复：--${key}`, 2);
    const value = argv[index + 1];
    if (value === undefined || value.startsWith('--')) fail(`参数 --${key} 缺少值`, 2);
    options[key] = value;
    index += 1;
  }
  return options;
}

function allowFlags(options, allowed) {
  for (const key of Object.keys(options)) {
    if (key === 'help') continue;
    if (!allowed.includes(key)) fail(`未知参数：--${key}`, 2);
  }
}

function requireFlags(options, keys) {
  for (const key of keys) {
    if (typeof options[key] !== 'string' || options[key].trim() === '') {
      fail(`缺少参数 --${key}`, 2);
    }
  }
}

function resolveProjectDir(value) {
  const resolved = path.resolve(process.cwd(), value);
  if (path.parse(resolved).root === resolved) fail('项目目录不能是文件系统根目录', 2);
  return resolved;
}

function resolveOutDir(value) {
  const resolved = path.resolve(process.cwd(), value);
  if (path.parse(resolved).root === resolved) fail('导出目录不能是文件系统根目录', 2);
  return resolved;
}

function cmdInit(options) {
  allowFlags(options, ['project', 'input', 'name', 'total']);
  requireFlags(options, ['project', 'input', 'name', 'total']);
  const dir = resolveProjectDir(options.project);
  const total = Number(options.total);
  if (!Number.isFinite(total) || total <= 0 || total > 1e9) {
    fail('--total 必须是大于 0 的有限数值', 2);
  }
  const source = readSourceText(options.input);
  const state = initProject({
    dir,
    name: options.name,
    total,
    sourceBuffer: source.buffer,
    sourceName: source.base,
    mode: 'real',
  });
  console.log(`已创建项目：${state.name}`);
  console.log(`项目目录：${dir}`);
  console.log(`来源：${state.source.originalName}（SHA256 ${state.source.sha256.slice(0, 16)}…）`);
  console.log('下一步：导入 AI 抽取结果（extraction --file <JSON>），由真人确认后再进入大纲。');
}

function cmdExtraction(options) {
  allowFlags(options, ['project', 'file']);
  requireFlags(options, ['project', 'file']);
  const dir = resolveProjectDir(options.project);
  const data = readJsonFile(path.resolve(process.cwd(), options.file), '抽取结果');
  const result = importExtraction({ dir, data });
  console.log(`已导入抽取结果：${result.extraction.items.length} 个评分项。`);
  console.log('后续大纲、确认与生成状态已清空。请由真人确认后运行 confirm-extraction。');
}

function cmdConfirmExtraction(options) {
  allowFlags(options, ['project', 'reviewer']);
  requireFlags(options, ['project', 'reviewer']);
  const dir = resolveProjectDir(options.project);
  const result = confirmExtraction({ dir, reviewer: options.reviewer });
  console.log(`抽取确认已记录：${result.reviewer}（${result.confirmedAt}）。`);
  console.log(`确认内容 hash：${result.hash}`);
}

function cmdOutline(options) {
  allowFlags(options, ['project', 'file']);
  requireFlags(options, ['project', 'file']);
  const dir = resolveProjectDir(options.project);
  const data = readJsonFile(path.resolve(process.cwd(), options.file), '大纲');
  const result = importOutline({ dir, data });
  console.log(`已导入大纲：${result.outline.chapters.length} 章。`);
  console.log('大纲确认与草稿状态已清空。请检查覆盖率后由真人确认。');
}

function cmdConfirmOutline(options) {
  allowFlags(options, ['project', 'reviewer']);
  requireFlags(options, ['project', 'reviewer']);
  const dir = resolveProjectDir(options.project);
  const result = confirmOutline({ dir, reviewer: options.reviewer });
  console.log(`大纲确认已记录：${result.reviewer}（${result.confirmedAt}）。`);
  console.log(`加权覆盖率：${result.coverage.percent}（覆盖 ${formatNumber(result.coverage.numerator)} / ${formatNumber(result.coverage.denominator)} 分，按唯一评分项 ID 去重）。`);
  console.log('下一步：导入 AI 起草的正文（drafts --file <JSON>）。');
}

function cmdDrafts(options) {
  allowFlags(options, ['project', 'file']);
  requireFlags(options, ['project', 'file']);
  const dir = resolveProjectDir(options.project);
  const data = readJsonFile(path.resolve(process.cwd(), options.file), '正文');
  const result = importDrafts({ dir, data });
  console.log(`已导入正文：${result.drafts.chapters.length} 章，与已确认大纲一一对应。`);
  console.log('工具不会自动补充企业证据；缺失内容应保持【待人工补充】并由人工终审。');
}

function cmdExport(options) {
  allowFlags(options, ['project', 'out']);
  requireFlags(options, ['project', 'out']);
  const dir = resolveProjectDir(options.project);
  const outDir = resolveOutDir(options.out);
  const result = exportProject({ dir, outDir });
  console.log('导出完成：已重验来源、抽取确认、大纲确认与草稿 hash。');
  console.log(`Markdown：${result.markdownPath}`);
  console.log(`HTML（自包含、可打印）：${result.htmlPath}`);
}

function describeConfirmation(state, key, evaluation) {
  if (!state[key]) return '—（尚未导入）';
  if (evaluation.status === 'confirmed' || evaluation.status === 'imported') {
    const confirmation = evaluation.confirmation;
    return `有效（${confirmation.reviewer}，${confirmation.confirmedAt}）`;
  }
  if (evaluation.status === 'unconfirmed') return `未确认（${evaluation.message}）`;
  return `无效（${evaluation.message}）`;
}

function cmdStatus(options) {
  allowFlags(options, ['project']);
  requireFlags(options, ['project']);
  const dir = resolveProjectDir(options.project);
  const state = loadProject(dir);
  const extractionState = evaluateExtraction(dir, state);
  const outlineState = evaluateOutline(dir, state, extractionState);
  const draftsState = evaluateDrafts(dir, state, outlineState);
  const readiness = evaluateExportReadiness(extractionState, outlineState, draftsState);
  const sourceHash = extractionState.sourceHash;
  const sourceStatus = sourceHash === null
    ? '文件缺失（确认与导出被拒绝）'
    : sourceHash === state.source.sha256
      ? '未变化'
      : '已变化（确认与导出被拒绝）';

  let stage = '已初始化（待导入抽取）';
  if (state.extraction) {
    if (extractionState.status === 'unconfirmed') stage = '抽取已导入（待确认）';
    else if (extractionState.status !== 'confirmed') stage = '抽取确认无效（需修复）';
    else if (!state.outline) stage = '抽取已确认（待导入大纲）';
    else if (outlineState.status === 'unconfirmed') stage = '大纲已导入（待确认）';
    else if (outlineState.status !== 'confirmed') stage = '大纲确认无效（需修复）';
    else if (!state.drafts) stage = '大纲已确认（待导入草稿）';
    else if (draftsState.status !== 'imported') stage = '草稿无效（需重新导入）';
    else stage = '草稿就绪（可导出）';
  }

  console.log(`项目：${state.name}`);
  console.log(`模式：${state.mode === 'demo' ? '演示模式（模拟数据；确认记录为模拟，非真人审核）' : '真实导入'}`);
  console.log(`项目目录：${dir}`);
  console.log(`来源：${state.source.originalName}（SHA256 ${state.source.sha256.slice(0, 16)}…）— ${sourceStatus}`);
  console.log(`项目总分：${formatNumber(state.totalScore)}`);
  console.log(`阶段：${stage}`);
  console.log(`抽取确认：${describeConfirmation(state, 'extraction', extractionState)}`);
  console.log(`大纲确认：${describeConfirmation(state, 'outline', outlineState)}`);
  if (outlineState.coverage) {
    console.log(`覆盖率：${outlineState.coverage.percent}（加权，覆盖 ${formatNumber(outlineState.coverage.numerator)} / ${formatNumber(outlineState.coverage.denominator)} 分；分子按唯一评分项 ID 去重）`);
    console.log(`mandatory：${outlineState.coverage.mandatoryMissing.length === 0 ? '全部覆盖' : `缺失 ${outlineState.coverage.mandatoryMissing.join('、')}`}`);
  } else {
    console.log('覆盖率：—（尚无可用大纲）');
  }
  if (!state.drafts) {
    console.log('草稿：未导入');
  } else if (draftsState.status === 'imported') {
    console.log(`草稿：已导入（${draftsState.drafts.chapters.length} 章；内容 hash 与导入时一致）`);
  } else {
    console.log(`草稿：无效（${draftsState.message}）`);
  }
  console.log(`导出：${readiness.ok ? '可导出' : `阻断 — ${readiness.reason}`}`);
  if (state.lastExport) {
    const last = state.lastExport;
    const same = readiness.ok
      && last.hashes
      && last.hashes.source === sourceHash
      && last.hashes.extraction === extractionState.hash
      && last.hashes.outline === outlineState.hash
      && last.hashes.drafts === draftsState.hash;
    console.log(`上次导出：${last.at} → ${last.dir}（${Array.isArray(last.files) ? last.files.join('、') : '—'}）${same ? '；与当前状态一致' : '；当前状态已变化，旧文件不是最新结果'}`);
  } else {
    console.log('上次导出：无');
  }
}

function cmdDemo(options) {
  allowFlags(options, ['out']);
  requireFlags(options, ['out']);
  const outDir = resolveOutDir(options.out);
  runDemo(outDir);
}

function runMain(argv = process.argv.slice(2)) {
  const command = argv[0];
  if (!command) {
    printUsage();
    return 2;
  }
  if (command === '--help' || command === '-h' || command === 'help') {
    printUsage();
    return 0;
  }
  const options = parseFlags(argv.slice(1));
  if (options.help) {
    printUsage();
    return 0;
  }
  const handlers = {
    init: cmdInit,
    extraction: cmdExtraction,
    'confirm-extraction': cmdConfirmExtraction,
    outline: cmdOutline,
    'confirm-outline': cmdConfirmOutline,
    drafts: cmdDrafts,
    export: cmdExport,
    status: cmdStatus,
    demo: cmdDemo,
  };
  const handler = handlers[command];
  if (!handler) fail(`未知命令：${command}`, 2);
  handler(options);
  return 0;
}

function cliErrorLines(error) {
  const lines = [`错误：${error.message}`];
  if (error.exitCode === 2) lines.push('使用 --help 查看命令用法。');
  return lines;
}

// 供测试在进程内调用；不改变 CLI 的输出与退出码语义。
export function runCli(argv = process.argv.slice(2)) {
  const stdout = [];
  const stderr = [];
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (...args) => stdout.push(args.map(String).join(' '));
  console.error = (...args) => stderr.push(args.map(String).join(' '));
  try {
    const status = runMain(argv);
    return { status, stdout: stdout.join('\n'), stderr: stderr.join('\n') };
  } catch (error) {
    if (error instanceof CliError) {
      stderr.push(...cliErrorLines(error));
      return { status: error.exitCode, stdout: stdout.join('\n'), stderr: stderr.join('\n') };
    }
    stderr.push('错误：未预期的内部错误，操作未完成。');
    return { status: 1, stdout: stdout.join('\n'), stderr: stderr.join('\n') };
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const selfPath = fileURLToPath(import.meta.url);
const isDirectRun = entryPath && (process.platform === 'win32'
  ? entryPath.toLowerCase() === selfPath.toLowerCase()
  : entryPath === selfPath);

if (isDirectRun) {
  try {
    process.exitCode = runMain();
  } catch (error) {
    if (error instanceof CliError) {
      console.error(...cliErrorLines(error));
      process.exitCode = error.exitCode;
    } else {
      console.error('错误：未预期的内部错误，操作未完成。');
      process.exitCode = 1;
    }
  }
}
