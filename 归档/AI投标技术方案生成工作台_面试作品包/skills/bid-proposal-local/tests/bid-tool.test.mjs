import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCli } from '../scripts/bid-tool.mjs';

const SKILL_DIR = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const CLI = path.join(SKILL_DIR, 'scripts', 'bid-tool.mjs');

// 测试缓存只能落在 BID_TEST_TMP 或项目内 .tests-tmp；绝不默认使用系统临时目录。
const DEFAULT_CACHE = path.join(SKILL_DIR, '.tests-tmp');
const CACHE_ROOT = process.env.BID_TEST_TMP
  ? path.resolve(process.env.BID_TEST_TMP)
  : DEFAULT_CACHE;
const RUN_ROOT = path.join(CACHE_ROOT, `run-${process.pid}-${Date.now().toString(36)}`);
fs.mkdirSync(RUN_ROOT, { recursive: true });

let workspaceSeq = 0;
let inputSeq = 0;
let logSeq = 0;
const LOG_DIR = path.join(RUN_ROOT, 'logs');
fs.mkdirSync(LOG_DIR, { recursive: true });

function workspace(label) {
  workspaceSeq += 1;
  const safeLabel = label.replace(/[^a-zA-Z0-9-]/g, '-');
  const dir = path.join(RUN_ROOT, `${String(workspaceSeq).padStart(2, '0')}-${safeLabel}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function run(args) {
  return runCli(args);
}

function runProcess(args) {
  logSeq += 1;
  const stdoutPath = path.join(LOG_DIR, `stdout-${logSeq}.log`);
  const stderrPath = path.join(LOG_DIR, `stderr-${logSeq}.log`);
  const stdoutFd = fs.openSync(stdoutPath, 'w');
  const stderrFd = fs.openSync(stderrPath, 'w');
  try {
    // 使用普通文件承接输出，避免 sandbox 下 pipe stdio 的 EPERM 边界。
    const result = spawnSync(process.execPath, [CLI, ...args], {
      cwd: SKILL_DIR,
      stdio: ['ignore', stdoutFd, stderrFd],
      windowsHide: true,
    });
    return {
      status: result.status,
      stdout: fs.readFileSync(stdoutPath, 'utf8'),
      stderr: fs.readFileSync(stderrPath, 'utf8'),
      error: result.error,
    };
  } finally {
    fs.closeSync(stdoutFd);
    fs.closeSync(stderrFd);
  }
}

function assertOk(result, label) {
  assert.equal(
    result.status,
    0,
    `${label} 意外失败（exit ${result.status}）\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
  );
}

function assertFail(result, expectedStatus, label) {
  assert.equal(
    result.status,
    expectedStatus,
    `${label} 退出码不符合预期（期望 ${expectedStatus}，实际 ${result.status}）\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
  );
}

function assertIncludes(text, needle, label) {
  assert.ok(text.includes(needle), `${label} 未包含 ${JSON.stringify(needle)}`);
}

function assertNotIncludes(text, needle, label) {
  assert.ok(!text.includes(needle), `${label} 不应包含 ${JSON.stringify(needle)}`);
}

function writeJsonFile(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return filePath;
}

function readJsonFile(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function projectState(projectDir) {
  return readJsonFile(path.join(projectDir, 'project.json'));
}

function inputFile(projectDir, prefix) {
  inputSeq += 1;
  return path.join(path.dirname(projectDir), `${prefix}-${inputSeq}.json`);
}

function walkFiles(dir) {
  const result = [];
  if (!fs.existsSync(dir)) return result;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...walkFiles(full));
    else result.push(full);
  }
  return result;
}

function assertNoTempArtifacts(...dirs) {
  for (const dir of dirs) {
    const leftovers = walkFiles(dir)
      .filter((file) => path.basename(file).startsWith('.tmp-'));
    assert.deepEqual(leftovers, [], `发现临时文件残留：${leftovers.join(', ')}`);
  }
}

const SOURCE_TEXT = `# 招标文件（测试）

## §1 需求

投标人应完整响应需求，不出现负偏离。

## §2 技术方案

方案应说明架构、技术路线、关键取舍与风险控制。
`;

function makeItem(id, score, overrides = {}) {
  return {
    id,
    title: `评分项 ${id}`,
    score,
    criteria: `评分标准 ${id}`,
    evidence: '【待人工补充】',
    source: `§${id}`,
    mandatory: false,
    ...overrides,
  };
}

function makeExtraction(items) {
  return { items };
}

function makeChapter(id, refs, wordBudget = 1000) {
  return {
    id,
    title: `章节 ${id}`,
    scoring_refs: refs,
    word_budget: wordBudget,
  };
}

function makeOutline(chapters) {
  return { chapters };
}

function makeDraft(id, text) {
  return { id, text };
}

function makeDrafts(chapters) {
  return { chapters };
}

const DEFAULT_EXTRACTION = makeExtraction([
  makeItem('S1', 60, { mandatory: true }),
  makeItem('S2', 40),
]);
const DEFAULT_OUTLINE = makeOutline([
  makeChapter('C1', ['S1']),
  makeChapter('C2', ['S2']),
]);
const DEFAULT_DRAFTS = makeDrafts([
  makeDraft('C1', '第一章正文。[来源 §S1] 缺失：【待人工补充】'),
  makeDraft('C2', '第二章正文。[来源 §S2]'),
]);

function initProject(label, options = {}) {
  const root = workspace(label);
  const projectDir = path.join(root, 'project');
  const sourcePath = path.join(root, 'source-input.md');
  fs.writeFileSync(sourcePath, options.sourceText ?? SOURCE_TEXT, 'utf8');
  const result = run([
    'init',
    '--project', projectDir,
    '--input', sourcePath,
    '--name', options.name ?? `测试项目 ${label}`,
    '--total', String(options.total ?? 100),
  ]);
  assertOk(result, `init ${label}`);
  return { root, projectDir, sourcePath };
}

function importExtraction(projectDir, data) {
  const file = writeJsonFile(inputFile(projectDir, 'extraction'), data);
  return run(['extraction', '--project', projectDir, '--file', file]);
}

function confirmExtraction(projectDir, reviewer = '张三（抽取确认）') {
  return run(['confirm-extraction', '--project', projectDir, '--reviewer', reviewer]);
}

function importOutline(projectDir, data) {
  const file = writeJsonFile(inputFile(projectDir, 'outline'), data);
  return run(['outline', '--project', projectDir, '--file', file]);
}

function confirmOutline(projectDir, reviewer = '李四（大纲确认）') {
  return run(['confirm-outline', '--project', projectDir, '--reviewer', reviewer]);
}

function importDrafts(projectDir, data) {
  const file = writeJsonFile(inputFile(projectDir, 'drafts'), data);
  return run(['drafts', '--project', projectDir, '--file', file]);
}

function exportProject(projectDir, outDir) {
  return run(['export', '--project', projectDir, '--out', outDir]);
}

function statusProject(projectDir) {
  return run(['status', '--project', projectDir]);
}

function prepareExtractionConfirmed(label, options = {}) {
  const ctx = initProject(label, options);
  assertOk(importExtraction(ctx.projectDir, options.extraction ?? DEFAULT_EXTRACTION), 'extraction');
  assertOk(confirmExtraction(ctx.projectDir, options.extractionReviewer), 'confirm-extraction');
  return ctx;
}

function prepareConfirmed(label, options = {}) {
  const ctx = initProject(label, options);
  assertOk(importExtraction(ctx.projectDir, options.extraction ?? DEFAULT_EXTRACTION), 'extraction');
  assertOk(confirmExtraction(ctx.projectDir, options.extractionReviewer), 'confirm-extraction');
  assertOk(importOutline(ctx.projectDir, options.outline ?? DEFAULT_OUTLINE), 'outline');
  assertOk(confirmOutline(ctx.projectDir, options.outlineReviewer), 'confirm-outline');
  if (options.withDrafts !== false) {
    assertOk(importDrafts(ctx.projectDir, options.drafts ?? DEFAULT_DRAFTS), 'drafts');
  }
  return ctx;
}

after(() => {
  fs.rmSync(RUN_ROOT, { recursive: true, force: true });
  if (CACHE_ROOT === DEFAULT_CACHE) {
    try {
      if (fs.readdirSync(CACHE_ROOT).length === 0) fs.rmdirSync(CACHE_ROOT);
    } catch {
      // 缓存目录清理失败不影响测试结论。
    }
  }
});

test('init 拒绝覆盖非空目录，退出码 2 且保留原文件', () => {
  const root = workspace('init-overwrite');
  const projectDir = path.join(root, 'project');
  fs.mkdirSync(projectDir, { recursive: true });
  const keepPath = path.join(projectDir, 'keep.txt');
  fs.writeFileSync(keepPath, 'keep', 'utf8');
  const sourcePath = path.join(root, 'source.md');
  fs.writeFileSync(sourcePath, SOURCE_TEXT, 'utf8');

  const result = run([
    'init',
    '--project', projectDir,
    '--input', sourcePath,
    '--name', '覆盖测试',
    '--total', '100',
  ]);

  assertFail(result, 2, 'init 覆盖');
  assert.equal(fs.readFileSync(keepPath, 'utf8'), 'keep');
  assert.deepEqual(fs.readdirSync(projectDir), ['keep.txt']);
  assert.equal(fs.existsSync(path.join(projectDir, 'project.json')), false);
  assert.equal(fs.existsSync(path.join(projectDir, 'source', 'source.txt')), false);
});

test('非 100 总分也必须与抽取合计一致', () => {
  const ctx = initProject('total-120', { total: 120 });

  const mismatch = importExtraction(ctx.projectDir, makeExtraction([
    makeItem('S1', 60),
    makeItem('S2', 40),
  ]));
  assertFail(mismatch, 1, '总分 120 但抽取合计 100');
  assert.equal(fs.existsSync(path.join(ctx.projectDir, 'extraction.json')), false);
  assert.equal(projectState(ctx.projectDir).extraction, null);

  const matched = importExtraction(ctx.projectDir, makeExtraction([
    makeItem('S1', 70),
    makeItem('S2', 50),
  ]));
  assertOk(matched, '总分 120 且抽取合计 120');
  assert.ok(fs.existsSync(path.join(ctx.projectDir, 'extraction.json')));
  assert.equal(projectState(ctx.projectDir).extraction.hash.length, 64);
});

test('抽取未确认时拒绝导入大纲', () => {
  const ctx = initProject('outline-gate');
  assertOk(importExtraction(ctx.projectDir, DEFAULT_EXTRACTION), 'extraction');

  const result = importOutline(ctx.projectDir, DEFAULT_OUTLINE);
  assertFail(result, 1, '未确认抽取导入大纲');
  assert.equal(fs.existsSync(path.join(ctx.projectDir, 'outline.json')), false);
  assert.equal(projectState(ctx.projectDir).outline, null);
});

test('大纲未确认时拒绝导入草稿与导出', () => {
  const ctx = initProject('draft-export-gate');
  assertOk(importExtraction(ctx.projectDir, DEFAULT_EXTRACTION), 'extraction');
  assertOk(confirmExtraction(ctx.projectDir), 'confirm-extraction');
  assertOk(importOutline(ctx.projectDir, DEFAULT_OUTLINE), 'outline');

  const draftsResult = importDrafts(ctx.projectDir, DEFAULT_DRAFTS);
  assertFail(draftsResult, 1, '未确认大纲导入草稿');
  assert.equal(fs.existsSync(path.join(ctx.projectDir, 'drafts.json')), false);
  assert.equal(projectState(ctx.projectDir).drafts, null);

  const outDir = path.join(ctx.root, 'out');
  const exportResult = exportProject(ctx.projectDir, outDir);
  assertFail(exportResult, 1, '未确认大纲导出');
  assert.equal(fs.existsSync(path.join(outDir, 'bid-proposal.md')), false);
  assert.equal(projectState(ctx.projectDir).lastExport, null);
});

test('95% 加权覆盖率边界：95% 通过，94% 拒绝', () => {
  const passCtx = initProject('coverage-95');
  assertOk(importExtraction(passCtx.projectDir, makeExtraction([
    makeItem('S1', 95, { mandatory: true }),
    makeItem('S2', 5),
  ])), 'extraction 95');
  assertOk(confirmExtraction(passCtx.projectDir), 'confirm-extraction 95');
  assertOk(importOutline(passCtx.projectDir, makeOutline([
    makeChapter('C1', ['S1']),
  ])), 'outline 95');
  assertOk(confirmOutline(passCtx.projectDir), 'confirm-outline 95');

  const passState = projectState(passCtx.projectDir);
  assert.equal(passState.outline.confirmation.coverage.percent, '95%');
  assert.equal(passState.outline.confirmation.coverage.numerator, 95);
  assert.equal(passState.outline.confirmation.coverage.denominator, 100);

  const failCtx = initProject('coverage-94');
  assertOk(importExtraction(failCtx.projectDir, makeExtraction([
    makeItem('S1', 94, { mandatory: true }),
    makeItem('S2', 6),
  ])), 'extraction 94');
  assertOk(confirmExtraction(failCtx.projectDir), 'confirm-extraction 94');
  assertOk(importOutline(failCtx.projectDir, makeOutline([
    makeChapter('C1', ['S1']),
  ])), 'outline 94');

  const failConfirm = confirmOutline(failCtx.projectDir);
  assertFail(failConfirm, 1, 'confirm-outline 94');
  assert.equal(projectState(failCtx.projectDir).outline.confirmation, null);
});

test('跨章节重复评分映射不重复增分', () => {
  const ctx = initProject('coverage-dedupe');
  assertOk(importExtraction(ctx.projectDir, makeExtraction([
    makeItem('S1', 95, { mandatory: true }),
    makeItem('S2', 5),
  ])), 'extraction dedupe');
  assertOk(confirmExtraction(ctx.projectDir), 'confirm-extraction dedupe');
  assertOk(importOutline(ctx.projectDir, makeOutline([
    makeChapter('C1', ['S1', 'S1']),
    makeChapter('C2', ['S1']),
  ])), 'outline dedupe');

  const result = confirmOutline(ctx.projectDir);
  assertOk(result, 'confirm-outline dedupe');
  assertIncludes(result.stdout, '95 / 100', 'confirm-outline stdout');

  const state = projectState(ctx.projectDir);
  assert.equal(state.outline.confirmation.coverage.numerator, 95);
  assert.equal(state.outline.confirmation.coverage.percent, '95%');

  const savedOutline = readJsonFile(path.join(ctx.projectDir, 'outline.json'));
  assert.deepEqual(savedOutline.chapters[0].scoring_refs, ['S1']);
  assert.deepEqual(savedOutline.chapters[1].scoring_refs, ['S1']);
});

test('mandatory 未覆盖时即使覆盖率达到 95% 也拒绝确认', () => {
  const ctx = initProject('mandatory-missing');
  assertOk(importExtraction(ctx.projectDir, makeExtraction([
    makeItem('S1', 95, { mandatory: false }),
    makeItem('S2', 5, { mandatory: true }),
  ])), 'extraction mandatory');
  assertOk(confirmExtraction(ctx.projectDir), 'confirm-extraction mandatory');
  assertOk(importOutline(ctx.projectDir, makeOutline([
    makeChapter('C1', ['S1']),
  ])), 'outline mandatory');

  const result = confirmOutline(ctx.projectDir);
  assertFail(result, 1, 'confirm-outline mandatory 缺失');
  assert.equal(projectState(ctx.projectDir).outline.confirmation, null);
});

test('非法抽取数据被拒绝：重复 ID、非有限分值、空字段', () => {
  const cases = [
    {
      name: 'duplicate-id',
      data: makeExtraction([
        makeItem('S1', 50),
        makeItem('S1', 50),
      ]),
    },
    {
      name: 'empty-title',
      data: makeExtraction([
        makeItem('S1', 100, { title: '' }),
      ]),
    },
    {
      name: 'empty-id',
      data: makeExtraction([
        makeItem('', 100),
      ]),
    },
    {
      name: 'null-score',
      data: makeExtraction([
        { id: 'S1', title: '标题', score: null },
      ]),
    },
    {
      name: 'infinity-score',
      raw: '{"items":[{"id":"S1","title":"标题","score":1e999}]}',
    },
    {
      name: 'nan-literal',
      raw: '{"items":[{"id":"S1","title":"标题","score":NaN}]}',
    },
  ];

  for (const item of cases) {
    const ctx = initProject(`bad-extraction-${item.name}`);
    const file = inputFile(ctx.projectDir, `bad-${item.name}`);
    if (item.raw !== undefined) {
      fs.writeFileSync(file, item.raw, 'utf8');
    } else {
      writeJsonFile(file, item.data);
    }

    const result = run(['extraction', '--project', ctx.projectDir, '--file', file]);
    assertFail(result, 1, `非法抽取 ${item.name}`);
    assert.equal(
      fs.existsSync(path.join(ctx.projectDir, 'extraction.json')),
      false,
      `非法抽取 ${item.name} 不应写出 extraction.json`,
    );
    assert.equal(projectState(ctx.projectDir).extraction, null, item.name);
  }
});

test('大纲引用未知评分项或章节 ID 重复时拒绝', () => {
  const ctx = prepareExtractionConfirmed('bad-outline');

  const unknownRef = importOutline(ctx.projectDir, makeOutline([
    makeChapter('C1', ['S1', 'S9']),
  ]));
  assertFail(unknownRef, 1, '未知评分引用');
  assert.equal(fs.existsSync(path.join(ctx.projectDir, 'outline.json')), false);
  assert.equal(projectState(ctx.projectDir).outline, null);

  const duplicateChapter = importOutline(ctx.projectDir, makeOutline([
    makeChapter('C1', ['S1']),
    makeChapter('C1', ['S2']),
  ]));
  assertFail(duplicateChapter, 1, '重复章节 ID');
  assert.equal(fs.existsSync(path.join(ctx.projectDir, 'outline.json')), false);
  assert.equal(projectState(ctx.projectDir).outline, null);
});

test('修改抽取结果会撤销大纲确认、草稿与导出状态', () => {
  const ctx = prepareConfirmed('revoke-downstream');
  const firstOut = path.join(ctx.root, 'export-1');
  assertOk(exportProject(ctx.projectDir, firstOut), '首次导出');
  assert.ok(fs.existsSync(path.join(firstOut, 'bid-proposal.md')));

  // 直接修改磁盘上的 extraction.json，不重新导入：确认和导出都应失效。
  const extractionPath = path.join(ctx.projectDir, 'extraction.json');
  const edited = readJsonFile(extractionPath);
  edited.items[0].title = '磁盘修改后的标题';
  writeJsonFile(extractionPath, edited);

  const statusAfterDiskEdit = statusProject(ctx.projectDir);
  assertOk(statusAfterDiskEdit, '磁盘修改后 status');
  assertIncludes(statusAfterDiskEdit.stdout, '抽取确认无效', 'status stdout');
  assertIncludes(statusAfterDiskEdit.stdout, '导出：阻断', 'status stdout');

  const blockedOut = path.join(ctx.root, 'export-blocked');
  const blockedExport = exportProject(ctx.projectDir, blockedOut);
  assertFail(blockedExport, 1, '磁盘修改后导出');
  assert.equal(fs.existsSync(path.join(blockedOut, 'bid-proposal.md')), false);

  // 重新导入一份合法的新抽取，必须清空所有下游状态。
  const modified = makeExtraction([
    makeItem('S1', 60, { mandatory: true, title: '需求理解（修订）' }),
    makeItem('S2', 40),
  ]);
  assertOk(importExtraction(ctx.projectDir, modified), '重新导入抽取');

  const state = projectState(ctx.projectDir);
  assert.equal(state.extraction.confirmation, null);
  assert.equal(state.outline, null);
  assert.equal(state.drafts, null);
  assert.equal(state.lastExport, null);

  const statusAfterReimport = statusProject(ctx.projectDir);
  assertOk(statusAfterReimport, '重新导入后 status');
  assertIncludes(statusAfterReimport.stdout, '抽取已导入（待确认）', 'status stdout');
  assertIncludes(statusAfterReimport.stdout, '导出：阻断', 'status stdout');

  const blockedAfterReimport = path.join(ctx.root, 'export-after-reimport');
  const exportAfterReimport = exportProject(ctx.projectDir, blockedAfterReimport);
  assertFail(exportAfterReimport, 1, '重新导入后导出');
  assert.equal(fs.existsSync(path.join(blockedAfterReimport, 'bid-proposal.md')), false);
});

test('来源在磁盘上变化后拒绝确认与导出', () => {
  const confirmCtx = initProject('source-change-confirm');
  assertOk(importExtraction(confirmCtx.projectDir, DEFAULT_EXTRACTION), 'extraction');
  fs.appendFileSync(path.join(confirmCtx.projectDir, 'source', 'source.txt'), '\n外部修改\n', 'utf8');

  const confirmResult = confirmExtraction(confirmCtx.projectDir, '王五');
  assertFail(confirmResult, 1, '来源变化后 confirm-extraction');
  assert.equal(projectState(confirmCtx.projectDir).extraction.confirmation, null);

  const exportCtx = prepareConfirmed('source-change-export');
  const firstOut = path.join(exportCtx.root, 'export-1');
  assertOk(exportProject(exportCtx.projectDir, firstOut), '来源变化前导出');
  fs.appendFileSync(path.join(exportCtx.projectDir, 'source', 'source.txt'), '\n外部修改\n', 'utf8');

  const secondOut = path.join(exportCtx.root, 'export-2');
  const exportResult = exportProject(exportCtx.projectDir, secondOut);
  assertFail(exportResult, 1, '来源变化后 export');
  assert.equal(fs.existsSync(path.join(secondOut, 'bid-proposal.md')), false);

  const outlineConfirm = confirmOutline(exportCtx.projectDir, '赵六');
  assertFail(outlineConfirm, 1, '来源变化后 confirm-outline');
});

test('重启后 status 从磁盘恢复完整阶段与导出就绪', () => {
  const ctx = prepareConfirmed('status-restart');

  const statusBefore = statusProject(ctx.projectDir);
  assertOk(statusBefore, 'status before export');
  assertIncludes(statusBefore.stdout, '阶段：草稿就绪（可导出）', 'status before');
  assertIncludes(statusBefore.stdout, '导出：可导出', 'status before');
  assertIncludes(statusBefore.stdout, '覆盖率：100%', 'status before');
  assertIncludes(statusBefore.stdout, '草稿：已导入（2 章', 'status before');

  const outDir = path.join(ctx.root, 'export');
  assertOk(exportProject(ctx.projectDir, outDir), 'export');

  const statusAfter = statusProject(ctx.projectDir);
  assertOk(statusAfter, 'status after export');
  assertIncludes(statusAfter.stdout, '上次导出：', 'status after');
  assertIncludes(statusAfter.stdout, '与当前状态一致', 'status after');
});

test('草稿章节与已确认大纲不匹配时拒绝', () => {
  const ctx = prepareConfirmed('draft-mismatch', { withDrafts: false });
  const cases = [
    {
      name: 'missing-chapter',
      data: makeDrafts([makeDraft('C1', '只有第一章。')]),
    },
    {
      name: 'unknown-chapter',
      data: makeDrafts([
        makeDraft('C1', '第一章。'),
        makeDraft('C2', '第二章。'),
        makeDraft('C9', '未知章节。'),
      ]),
    },
    {
      name: 'duplicate-chapter',
      data: makeDrafts([
        makeDraft('C1', '第一章。'),
        makeDraft('C1', '重复第一章。'),
        makeDraft('C2', '第二章。'),
      ]),
    },
    {
      name: 'empty-text',
      data: makeDrafts([
        makeDraft('C1', '   '),
        makeDraft('C2', '第二章。'),
      ]),
    },
  ];

  for (const item of cases) {
    const result = importDrafts(ctx.projectDir, item.data);
    assertFail(result, 1, `草稿不匹配 ${item.name}`);
    assert.equal(fs.existsSync(path.join(ctx.projectDir, 'drafts.json')), false, item.name);
    assert.equal(projectState(ctx.projectDir).drafts, null, item.name);
  }
});

test('真实模式导出 MD/HTML 含来源、待补充、终审与正确模式标记', () => {
  const ctx = initProject('real-export', { name: '真实模式测试项目' });
  assertOk(importExtraction(ctx.projectDir, makeExtraction([
    makeItem('S1', 60, {
      mandatory: true,
      title: '需求理解',
      criteria: '完整响应',
      source: '§1 招标需求',
    }),
    makeItem('S2', 40, {
      title: '技术方案',
      criteria: '架构合理',
      source: '§2 技术需求',
    }),
  ])), 'extraction real');
  assertOk(confirmExtraction(ctx.projectDir, '张三（抽取）'), 'confirm-extraction real');
  assertOk(importOutline(ctx.projectDir, DEFAULT_OUTLINE), 'outline real');
  assertOk(confirmOutline(ctx.projectDir, '李四（大纲）'), 'confirm-outline real');
  assertOk(importDrafts(ctx.projectDir, makeDrafts([
    makeDraft('C1', '需求响应正文。[来源 §1 招标需求] 缺失事实：【待人工补充】'),
    makeDraft('C2', '技术方案正文。[来源 §2 技术需求]'),
  ])), 'drafts real');

  const outDir = path.join(ctx.root, 'export');
  assertOk(exportProject(ctx.projectDir, outDir), 'export real');

  const markdown = fs.readFileSync(path.join(outDir, 'bid-proposal.md'), 'utf8');
  const html = fs.readFileSync(path.join(outDir, 'bid-proposal.html'), 'utf8');

  for (const [label, text] of [['markdown', markdown], ['html', html]]) {
    assertIncludes(text, '§1 招标需求', label);
    assertIncludes(text, '【待人工补充】', label);
    assertIncludes(text, '人工终审', label);
    assertIncludes(text, '100%', label);
    assertNotIncludes(text, '演示模式（模拟数据）', label);
  }

  assertIncludes(markdown, '本地工作流导出', 'markdown');
  assertIncludes(markdown, '张三（抽取）', 'markdown');
  assertIncludes(markdown, '李四（大纲）', 'markdown');
  assertIncludes(html, '本地工作流导出', 'html');
  assertIncludes(html, '<!doctype html>', 'html');
  assertIncludes(html, '@media print', 'html');
});

test('HTML 对项目名、评分项、证据和草稿输入进行转义', () => {
  const projectName = '项目 <script>alert("name")</script> & \'quote\'';
  const ctx = initProject('html-escaping', {
    name: projectName,
    sourceText: '# 招标文件\n\n## §1 <b>需求</b> & "quoted"\n',
  });

  assertOk(importExtraction(ctx.projectDir, makeExtraction([
    makeItem('S1', 100, {
      mandatory: true,
      title: '<img src=x onerror=alert(1)>',
      criteria: '<script>alert("criteria")</script>',
      evidence: '<b>证据</b> & 【待人工补充】',
      source: '§<b>1</b> & "quoted"',
    }),
  ])), 'extraction escaping');
  assertOk(confirmExtraction(ctx.projectDir), 'confirm-extraction escaping');
  assertOk(importOutline(ctx.projectDir, makeOutline([
    makeChapter('C1', ['S1']),
  ])), 'outline escaping');
  assertOk(confirmOutline(ctx.projectDir), 'confirm-outline escaping');
  assertOk(importDrafts(ctx.projectDir, makeDrafts([
    makeDraft('C1', '<script>alert("draft")</script> & <img src=x onerror=alert(2)>'),
  ])), 'drafts escaping');

  const outDir = path.join(ctx.root, 'export');
  assertOk(exportProject(ctx.projectDir, outDir), 'export escaping');
  const html = fs.readFileSync(path.join(outDir, 'bid-proposal.html'), 'utf8');

  assertNotIncludes(html, '<script>alert("name")</script>', 'html');
  assertNotIncludes(html, '<script>alert("criteria")</script>', 'html');
  assertNotIncludes(html, '<script>alert("draft")</script>', 'html');
  assertNotIncludes(html, '<img src=x onerror=alert(1)>', 'html');

  assertIncludes(html, '&lt;script&gt;alert(&quot;name&quot;)&lt;/script&gt;', 'html');
  assertIncludes(html, '&lt;script&gt;alert(&quot;criteria&quot;)&lt;/script&gt;', 'html');
  assertIncludes(html, '&lt;script&gt;alert(&quot;draft&quot;)&lt;/script&gt;', 'html');
  assertIncludes(html, '&lt;img src=x onerror=alert(1)&gt;', 'html');
  assertIncludes(html, '&lt;b&gt;证据&lt;/b&gt; &amp; 【待人工补充】', 'html');
  assertIncludes(html, '&#39;quote&#39;', 'html');
  assertIncludes(html, '&amp;', 'html');
  assert.match(html, /<\/html>\s*$/);
});

test('完整 demo 输出为模拟模式并包含来源与待补充标记', () => {
  const root = workspace('demo-output');
  const outDir = path.join(root, 'out');

  const result = run(['demo', '--out', outDir]);
  assertOk(result, 'demo');
  assertIncludes(result.stdout, '演示完成', 'demo stdout');

  const projectDir = path.join(outDir, 'demo-project');
  const markdownPath = path.join(outDir, 'demo-proposal.md');
  const htmlPath = path.join(outDir, 'demo-proposal.html');
  assert.ok(fs.existsSync(path.join(projectDir, 'project.json')));
  assert.ok(fs.existsSync(markdownPath));
  assert.ok(fs.existsSync(htmlPath));

  const state = projectState(projectDir);
  assert.equal(state.mode, 'demo');

  const markdown = fs.readFileSync(markdownPath, 'utf8');
  const html = fs.readFileSync(htmlPath, 'utf8');
  assertIncludes(markdown, '演示模式（模拟数据）', 'demo markdown');
  assertIncludes(markdown, '模拟声明', 'demo markdown');
  assertIncludes(markdown, '【待人工补充】', 'demo markdown');
  assertIncludes(markdown, '§1 项目背景与需求', 'demo markdown');
  assertIncludes(markdown, 'demo-source.md', 'demo markdown');
  assertIncludes(markdown, '100%', 'demo markdown');
  assertIncludes(markdown, '全部覆盖', 'demo markdown');

  assertIncludes(html, '演示模式（模拟数据）', 'demo html');
  assertIncludes(html, '本文件为模拟演示输出', 'demo html');
  assertIncludes(html, '【待人工补充】', 'demo html');
  assertIncludes(html, '§1 项目背景与需求', 'demo html');

  const statusResult = statusProject(projectDir);
  assertOk(statusResult, 'demo status');
  assertIncludes(statusResult.stdout, '演示模式（模拟数据；确认记录为模拟，非真人审核）', 'demo status');
  assertIncludes(statusResult.stdout, '阶段：草稿就绪（可导出）', 'demo status');
  assertIncludes(statusResult.stdout, '导出：可导出', 'demo status');

  assertNoTempArtifacts(outDir, projectDir);
});

test('完整写入流程结束后没有 .tmp- 临时文件残留', () => {
  const ctx = prepareConfirmed('no-temp-residue');
  const outDir = path.join(ctx.root, 'export');
  assertOk(exportProject(ctx.projectDir, outDir), 'export no-temp');

  assertNoTempArtifacts(ctx.projectDir, outDir);

  const relativeFiles = walkFiles(ctx.projectDir)
    .map((file) => path.relative(ctx.projectDir, file));
  assert.ok(relativeFiles.includes('project.json'));
  assert.ok(relativeFiles.includes(path.join('source', 'source.txt')));
  assert.ok(relativeFiles.includes('extraction.json'));
  assert.ok(relativeFiles.includes('outline.json'));
  assert.ok(relativeFiles.includes('drafts.json'));
  assert.ok(fs.existsSync(path.join(outDir, 'bid-proposal.md')));
  assert.ok(fs.existsSync(path.join(outDir, 'bid-proposal.html')));
});

test('CLI 独立进程：--help 退出码 0 且输出用法', () => {
  const result = runProcess(['--help']);
  assertOk(result, 'help');
  assertIncludes(result.stdout, '用法：', 'help stdout');
  assertIncludes(result.stdout, 'bid-proposal-local', 'help stdout');
});

test('CLI 独立进程：未知命令退出码 2', () => {
  const result = runProcess(['not-a-command']);
  assertFail(result, 2, 'unknown command');
  assertIncludes(result.stderr, '未知命令', 'unknown command stderr');
});
