const RETRYABLE_STATUS = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

export class LlmRequestError extends Error {
  constructor(message, { status = 0, retryable = false, details = '' } = {}) {
    super(message);
    this.name = 'LlmRequestError';
    this.status = status;
    this.retryable = retryable;
    this.details = details;
    this.exitCode = 1;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clip(text, max = 400) {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function redact(text, secret) {
  const value = String(text || '');
  if (!secret) return value;
  return value.split(secret).join('[REDACTED]');
}

function apiErrorDetail(text) {
  try {
    const data = JSON.parse(text);
    const message = data?.error?.message || data?.message || data?.error || '';
    return clip(message);
  } catch {
    return clip(text);
  }
}

function statusMessage(status, details) {
  if (status === 401) return 'API Key 无效或已过期（401）。请检查 .env 或环境变量。';
  if (status === 402) return '账户余额不足（402）。请到模型服务商控制台充值。';
  if (status === 403) return '请求被拒绝（403）。请检查 Key 权限或模型开通状态。';
  if (status === 429) return '请求过于频繁（429），重试后仍失败。请稍后再试。';
  if (status === 400) return `请求参数被拒绝（400）：${details || '请检查模型名称与请求格式。'}`;
  return `模型服务返回错误（${status}）：${details || '未知错误'}`;
}

export async function callChatJson({
  config,
  system,
  user,
  fetchImpl = globalThis.fetch,
  maxAttempts = 3,
  sleepImpl = sleep,
  onRetry = () => {},
}) {
  if (typeof fetchImpl !== 'function') {
    throw new LlmRequestError('当前 Node.js 不支持 fetch，请升级到 18 或更高版本。');
  }
  if (!config || !config.apiKey) {
    throw new LlmRequestError('缺少 API 配置，未调用模型。');
  }

  const url = `${config.baseUrl}/chat/completions`;
  const body = {
    model: config.model,
    temperature: 0.1,
    max_tokens: config.maxTokens,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  };

  const started = Date.now();
  let lastError = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);
    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const text = await response.text();

      if (!response.ok) {
        const details = redact(apiErrorDetail(text), config.apiKey);
        const retryable = RETRYABLE_STATUS.has(response.status);
        if (retryable && attempt < maxAttempts) {
          lastError = new LlmRequestError(statusMessage(response.status, details), {
            status: response.status,
            retryable,
            details,
          });
          onRetry({ attempt, status: response.status, message: lastError.message });
          await sleepImpl(500 * 2 ** (attempt - 1));
          continue;
        }
        throw new LlmRequestError(statusMessage(response.status, details), {
          status: response.status,
          retryable,
          details,
        });
      }

      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new LlmRequestError('模型服务返回的不是 JSON。', { status: response.status });
      }

      const content = data?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) {
        throw new LlmRequestError('模型返回内容为空。', { status: response.status });
      }

      return {
        content,
        usage: data.usage && typeof data.usage === 'object' ? data.usage : null,
        model: typeof data.model === 'string' && data.model ? data.model : config.model,
        attempts: attempt,
        durationMs: Date.now() - started,
        finishReason: data?.choices?.[0]?.finish_reason || '',
      };
    } catch (error) {
      if (error instanceof LlmRequestError) {
        if (!error.retryable) throw error;
        lastError = error;
        if (attempt < maxAttempts) {
          await sleepImpl(500 * 2 ** (attempt - 1));
          continue;
        }
        throw error;
      }

      const message = error?.name === 'AbortError'
        ? `请求超时（${config.timeoutMs}ms）。`
        : `网络请求失败：${redact(clip(error?.message, 200), config.apiKey)}`;
      lastError = new LlmRequestError(message, { retryable: true });
      if (attempt < maxAttempts) {
        await sleepImpl(500 * 2 ** (attempt - 1));
        continue;
      }
      throw lastError;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError || new LlmRequestError('模型调用失败。');
}
