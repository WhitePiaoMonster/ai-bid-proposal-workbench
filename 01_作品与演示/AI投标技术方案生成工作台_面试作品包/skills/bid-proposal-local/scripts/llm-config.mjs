import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_BASE_URL = 'https://api.deepseek.com/v1';
const DEFAULT_MODEL = 'deepseek-chat';
const DEFAULT_TIMEOUT_MS = 180000;
const DEFAULT_MAX_TOKENS = 8192;

export class LlmConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LlmConfigError';
    this.exitCode = 2;
  }
}

export function parseEnvFile(text) {
  const values = {};
  const source = String(text || '').replace(/^﻿/, '');
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = line.slice(eq + 1).trim();
    if (value.length >= 2) {
      const first = value[0];
      const last = value[value.length - 1];
      if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
        value = value.slice(1, -1);
      }
    }
    values[key] = value;
  }
  return values;
}

function envFileCandidates({ cwd, scriptDir, env }) {
  const candidates = [];
  if (env.BID_LLM_ENV_FILE) candidates.push(path.resolve(cwd, env.BID_LLM_ENV_FILE));
  candidates.push(path.resolve(cwd, '.env'));
  candidates.push(path.resolve(scriptDir, '..', '.env'));
  candidates.push(path.resolve(scriptDir, '..', '..', '..', '.env'));
  return candidates;
}

export function findEnvFile({ cwd = process.cwd(), scriptDir, env = process.env } = {}) {
  const dir = scriptDir || path.dirname(fileURLToPath(import.meta.url));
  for (const file of envFileCandidates({ cwd, scriptDir: dir, env })) {
    try {
      if (fs.statSync(file).isFile()) return file;
    } catch {
      // 继续找下一个候选位置
    }
  }
  return null;
}

export function loadConfig({
  env = process.env,
  cwd = process.cwd(),
  scriptDir,
  overrides = {},
  requireApiKey = true,
} = {}) {
  const dir = scriptDir || path.dirname(fileURLToPath(import.meta.url));
  const envFile = findEnvFile({ cwd, scriptDir: dir, env });
  let fileValues = {};
  if (envFile) {
    try {
      fileValues = parseEnvFile(fs.readFileSync(envFile, 'utf8'));
    } catch {
      throw new LlmConfigError(`无法读取配置文件：${envFile}`);
    }
  }

  // 进程环境变量优先于 .env；命令行覆盖优先于两者。
  const merged = { ...fileValues, ...env };
  const baseUrl = String(overrides.baseUrl || merged.BID_LLM_BASE_URL || DEFAULT_BASE_URL)
    .trim()
    .replace(/\/+$/, '');
  const model = String(overrides.model || merged.BID_LLM_MODEL || DEFAULT_MODEL).trim();
  const apiKey = String(merged.BID_LLM_API_KEY || '').trim();

  if (requireApiKey && !apiKey) {
    throw new LlmConfigError(
      '未找到 BID_LLM_API_KEY。请在 skills/bid-proposal-local/.env 或环境变量中设置；不要把 Key 写在命令行。',
    );
  }
  if (!model) throw new LlmConfigError('BID_LLM_MODEL 不能为空。');

  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new LlmConfigError('BID_LLM_BASE_URL 不是有效 URL。');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new LlmConfigError('BID_LLM_BASE_URL 只支持 http/https。');
  }

  const timeoutMs = Number(merged.BID_LLM_TIMEOUT_MS || DEFAULT_TIMEOUT_MS);
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1000 || timeoutMs > 600000) {
    throw new LlmConfigError('BID_LLM_TIMEOUT_MS 必须是 1000–600000 之间的数字。');
  }
  const maxTokens = Number(merged.BID_LLM_MAX_TOKENS || DEFAULT_MAX_TOKENS);
  if (!Number.isInteger(maxTokens) || maxTokens < 256 || maxTokens > 32768) {
    throw new LlmConfigError('BID_LLM_MAX_TOKENS 必须是 256–32768 之间的整数。');
  }

  const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
  const insecure = url.protocol === 'http:' && !isLocalHost;

  return {
    baseUrl,
    baseUrlHost: url.host,
    model,
    apiKey,
    timeoutMs,
    maxTokens,
    envFile,
    insecure,
  };
}
