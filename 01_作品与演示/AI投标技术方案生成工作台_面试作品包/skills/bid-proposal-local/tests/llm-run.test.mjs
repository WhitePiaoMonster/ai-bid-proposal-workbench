import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, parseEnvFile } from '../scripts/llm-config.mjs';
import { callChatJson } from '../scripts/llm-client.mjs';
import { buildExtractionMessages, parseJsonContent } from '../scripts/llm-prompt.mjs';
import { runExtraction } from '../scripts/llm-run.mjs';

const SKILL_DIR = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const CACHE_ROOT = process.env.BID_TEST_TMP
  ? path.resolve(process.env.BID_TEST_TMP)
  : path.join(SKILL_DIR, '.tests-tmp');
const RUN_ROOT = path.join(CACHE_ROOT, `llm-run-${process.pid}-${Date.now().toString(36)}`);
fs.mkdirSync(RUN_ROOT, { recursive: true });

after(() => {
  fs.rmSync(RUN_ROOT, { recursive: true, force: true });
});

let seq = 0;
function tempDir(label) {
  seq += 1;
  const dir = path.join(RUN_ROOT, `${String(seq).padStart(2, '0')}-${label}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function makeConfig(overrides = {}) {
  return {
    baseUrl: 'https://api.deepseek.com/v1',
    baseUrlHost: 'api.deepseek.com',
    model: 'deepseek-chat',
    apiKey: 'test-key',
    timeoutMs: 5000,
    maxTokens: 1000,
    ...overrides,
  };
}

function makeProject({ totalScore = 100, source = '评分表：技术方案 100 分。' } = {}) {
  const dir = tempDir('project');
  fs.mkdirSync(path.join(dir, 'source'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'source', 'source.txt'), source, 'utf8');
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({
    kind: 'bid-proposal-local/project',
    version: 1,
    name: '测试项目',
    mode: 'real',
    totalScore,
    source: {
      file: 'source/source.txt',
      originalName: 'tender.md',
    },
  }), 'utf8');
  return dir;
}

function validContent() {
  return JSON.stringify({
    items: [
      {
        id: 'S1',
        title: '技术方案',
        score: 100,
        criteria: '方案完整、可实施。',
        evidence: '评分表第 1 项。',
        source: '§1 评分表',
        mandatory: true,
      },
    ],
  });
}

function jsonResponse(content, { status = 200, usage = { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 } } = {}) {
  const ok = status >= 200 && status < 300;
  const payload = ok
    ? JSON.stringify({
      model: 'deepseek-chat',
      choices: [{ message: { content }, finish_reason: 'stop' }],
      usage,
    })
    : JSON.stringify({ error: { message: 'invalid api key test-key' } });
  return {
    ok,
    status,
    text: async () => payload,
  };
}

const quietLogger = { log() {}, error() {} };

test('parseEnvFile 读取键值、引号与注释', () => {
  const values = parseEnvFile([
    '# comment',
    'BID_LLM_API_KEY="sk-test"',
    "BID_LLM_MODEL='deepseek-chat'",
    'IGNORED LINE',
    'BID_LLM_TIMEOUT_MS=30000',
  ].join('\n'));
  assert.equal(values.BID_LLM_API_KEY, 'sk-test');
  assert.equal(values.BID_LLM_MODEL, 'deepseek-chat');
  assert.equal(values.BID_LLM_TIMEOUT_MS, '30000');
});

test('loadConfig 读取 .env，进程环境变量优先', () => {
  const dir = tempDir('env');
  fs.writeFileSync(path.join(dir, '.env'), 'BID_LLM_API_KEY=file-key\nBID_LLM_MODEL=file-model\n', 'utf8');

  const fromFile = loadConfig({ env: {}, cwd: dir, scriptDir: dir });
  assert.equal(fromFile.apiKey, 'file-key');
  assert.equal(fromFile.model, 'file-model');

  const fromEnv = loadConfig({
    env: { BID_LLM_API_KEY: 'env-key', BID_LLM_MODEL: 'env-model' },
    cwd: dir,
    scriptDir: dir,
  });
  assert.equal(fromEnv.apiKey, 'env-key');
  assert.equal(fromEnv.model, 'env-model');
});

test('loadConfig 在 requireApiKey=false 时允许空 Key', () => {
  const dir = tempDir('no-key');
  const config = loadConfig({ env: {}, cwd: dir, scriptDir: dir, requireApiKey: false });
  assert.equal(config.apiKey, '');
  assert.equal(config.model, 'deepseek-chat');
});

test('buildExtractionMessages 包含总分、来源与 JSON 约束', () => {
  const messages = buildExtractionMessages({
    sourceText: '评分表正文',
    sourceName: 'tender.md',
    totalScore: 100,
  });
  assert.equal(messages.length, 2);
  assert.match(messages[0].content, /JSON/);
  assert.match(messages[0].content, /100/);
  assert.match(messages[0].content, /待人工补充/);
  assert.match(messages[1].content, /tender\.md/);
  assert.match(messages[1].content, /评分表正文/);
});

test('parseJsonContent 支持纯 JSON 和代码块包裹', () => {
  assert.deepEqual(parseJsonContent('{"items":[]}'), { items: [] });
  assert.deepEqual(
    parseJsonContent('说明文字\n```json\n{"items":[{"id":"S1"}]}\n```\n结束'),
    { items: [{ id: 'S1' }] },
  );
  assert.throws(() => parseJsonContent('不是 JSON'), /不是有效的 JSON/);
});

test('callChatJson 发送 OpenAI 兼容请求并解析用量', async () => {
  let captured = null;
  const fetchImpl = async (url, init) => {
    captured = { url, init };
    return jsonResponse(validContent());
  };
  const result = await callChatJson({
    config: makeConfig(),
    system: 'system',
    user: 'user',
    fetchImpl,
    sleepImpl: async () => {},
  });

  assert.equal(captured.url, 'https://api.deepseek.com/v1/chat/completions');
  const body = JSON.parse(captured.init.body);
  assert.equal(body.model, 'deepseek-chat');
  assert.equal(body.response_format.type, 'json_object');
  assert.equal(body.messages[0].role, 'system');
  assert.equal(captured.init.headers.Authorization, 'Bearer test-key');
  assert.equal(result.usage.total_tokens, 30);
  assert.equal(result.attempts, 1);
});

test('callChatJson 遇到 429 会退避重试', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return calls === 1 ? jsonResponse('', { status: 429 }) : jsonResponse(validContent());
  };
  const result = await callChatJson({
    config: makeConfig(),
    system: 'system',
    user: 'user',
    fetchImpl,
    sleepImpl: async () => {},
  });
  assert.equal(calls, 2);
  assert.equal(result.attempts, 2);
});

test('callChatJson 遇到 401 不重试且不泄露 Key', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return jsonResponse('', { status: 401 });
  };
  await assert.rejects(
    callChatJson({
      config: makeConfig(),
      system: 'system',
      user: 'user',
      fetchImpl,
      sleepImpl: async () => {},
    }),
    (error) => {
      assert.match(error.message, /401/);
      assert.equal(error.message.includes('test-key'), false);
      return true;
    },
  );
  assert.equal(calls, 1);
});

test('runExtraction 生成候选 JSON 与用量记录，不写 Key', async () => {
  const project = makeProject();
  const result = await runExtraction({
    projectDir: project,
    config: makeConfig(),
    fetchImpl: async () => jsonResponse(validContent()),
    logger: quietLogger,
  });

  assert.equal(result.normalized.items.length, 1);
  assert.ok(fs.existsSync(path.join(project, 'extraction.draft.json')));
  const draft = JSON.parse(fs.readFileSync(path.join(project, 'extraction.draft.json'), 'utf8'));
  assert.equal(draft.items[0].id, 'S1');
  assert.equal(draft.items[0].score, 100);

  const usage = JSON.parse(fs.readFileSync(path.join(project, 'llm-usage.json'), 'utf8'));
  assert.equal(usage.runs.length, 1);
  assert.equal(usage.runs[0].status, 'valid');
  assert.equal(usage.runs[0].baseUrlHost, 'api.deepseek.com');
  assert.equal(JSON.stringify(usage).includes('test-key'), false);
});

test('runExtraction 校验失败时保留未通过候选与原始响应', async () => {
  const project = makeProject();
  const invalid = JSON.stringify({
    items: [{ id: 'S1', title: '技术方案', score: 90 }],
  });
  await assert.rejects(
    runExtraction({
      projectDir: project,
      config: makeConfig(),
      fetchImpl: async () => jsonResponse(invalid),
      logger: quietLogger,
    }),
    /不一致/,
  );
  assert.ok(fs.existsSync(path.join(project, 'extraction.draft.invalid.json')));
  assert.ok(fs.existsSync(path.join(project, 'llm-raw-response.txt')));
  assert.equal(fs.existsSync(path.join(project, 'extraction.draft.json')), false);
});

test('runExtraction 解析失败时保存原始响应', async () => {
  const project = makeProject();
  await assert.rejects(
    runExtraction({
      projectDir: project,
      config: makeConfig(),
      fetchImpl: async () => jsonResponse('这不是 JSON'),
      logger: quietLogger,
    }),
    /无法解析为 JSON/,
  );
  assert.ok(fs.existsSync(path.join(project, 'llm-raw-response.txt')));
  assert.equal(fs.existsSync(path.join(project, 'extraction.draft.json')), false);
});
