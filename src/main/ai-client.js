/**
 * Shared Gemini REST JSON Client with automatic model fallback (429 / 503 / 404),
 * AbortController timeout, and dependency-injected fetchImpl for unit/E2E tests.
 */

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const MODEL_FALLBACKS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-2.5-flash',
];

function parseJsonResponse(rawText) {
  const text = String(rawText || '').trim();
  if (!text) {
    throw new Error('AI trả về nội dung rỗng.');
  }

  // Strip optional ```json ... ``` fences
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : text;

  try {
    return JSON.parse(candidate);
  } catch {
    // Fallback: extract outermost JSON object or array
    const firstObj = candidate.indexOf('{');
    const lastObj = candidate.lastIndexOf('}');
    if (firstObj !== -1 && lastObj > firstObj) {
      return JSON.parse(candidate.slice(firstObj, lastObj + 1));
    }
    const firstArr = candidate.indexOf('[');
    const lastArr = candidate.lastIndexOf(']');
    if (firstArr !== -1 && lastArr > firstArr) {
      return JSON.parse(candidate.slice(firstArr, lastArr + 1));
    }
    throw new Error('Không thể phân tích JSON từ phản hồi AI.');
  }
}

async function callGeminiJson({
  apiKey,
  parts = [],
  systemInstruction = '',
  temperature = 0.2,
  maxOutputTokens = 8192,
  timeoutMs = 45000,
  models = MODEL_FALLBACKS,
  fetchImpl = global.fetch,
} = {}) {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) {
    throw new Error('Chưa cài đặt Gemini API Key.');
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('Fetch API không khả dụng.');
  }

  const modelList = Array.isArray(models) && models.length > 0 ? models : MODEL_FALLBACKS;
  let lastError = null;

  for (const model of modelList) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cleanKey)}`;
    const body = {
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature,
        maxOutputTokens,
        responseMimeType: 'application/json',
      },
    };
    if (systemInstruction) {
      body.systemInstruction = { parts: [{ text: String(systemInstruction) }] };
    }

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller && timeoutMs > 0
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;

    try {
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller ? controller.signal : undefined,
      });

      if (!res.ok) {
        const status = Number(res.status) || 0;
        let errDetail = `HTTP ${status}`;
        try {
          const errJson = await res.json();
          if (errJson && errJson.error && errJson.error.message) {
            errDetail = errJson.error.message;
          }
        } catch {
          // Ignore parse errors
        }
        lastError = new Error(`Gemini (${model}): ${errDetail}`);
        // Retry next fallback model on rate-limit, overload, or model not found
        if (status === 429 || status === 503 || status === 404 || status === 500) {
          continue;
        }
        throw lastError;
      }

      const payload = await res.json();
      const text =
        payload &&
        payload.candidates &&
        payload.candidates[0] &&
        payload.candidates[0].content &&
        Array.isArray(payload.candidates[0].content.parts)
          ? payload.candidates[0].content.parts.map((p) => p.text || '').join('\n')
          : '';

      const data = parseJsonResponse(text);
      return { ok: true, model, data };
    } catch (err) {
      lastError = err;
      if (err && err.name === 'AbortError') {
        lastError = new Error(`Gemini (${model}) quá thời gian chờ (${timeoutMs}ms).`);
        continue;
      }
      // If network error, try next fallback
      if (err && /fetch|network|ECONN|ETIMEDOUT/i.test(String(err.message || ''))) {
        continue;
      }
      throw lastError;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  throw lastError || new Error('Tất cả model Gemini đều không phản hồi.');
}

module.exports = {
  DEFAULT_MODEL,
  MODEL_FALLBACKS,
  parseJsonResponse,
  callGeminiJson,
};
