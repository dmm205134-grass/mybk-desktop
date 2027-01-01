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

  // 1. Try parsing the raw response directly first (prevents inner ```code``` blocks in JSON strings from breaking parse)
  try {
    return JSON.parse(text);
  } catch {
    // Fall through to fence / outer brace extraction
  }

  // 2. Only strip outer ```json ... ``` wrapper when the whole text is wrapped
  const outerFence = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = outerFence ? outerFence[1].trim() : text;

  try {
    return JSON.parse(candidate);
  } catch {
    // 3. Extract outermost JSON object or array
    const firstObj = candidate.indexOf('{');
    const lastObj = candidate.lastIndexOf('}');
    if (firstObj !== -1 && lastObj > firstObj) {
      try {
        return JSON.parse(candidate.slice(firstObj, lastObj + 1));
      } catch {
        // Continue to array fallback
      }
    }
    const firstArr = candidate.indexOf('[');
    const lastArr = candidate.lastIndexOf(']');
    if (firstArr !== -1 && lastArr > firstArr) {
      try {
        return JSON.parse(candidate.slice(firstArr, lastArr + 1));
      } catch {
        // Fall through
      }
    }
    // 4. Last resort: inner ```json ... ``` block
    const innerFence = text.match(/```json\s*([\s\S]*?)```/i);
    if (innerFence) {
      return JSON.parse(innerFence[1].trim());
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
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': cleanKey,
        },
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
        // Retry next fallback model on rate-limit, timeout, overload, gateway, or model not found
        if (status === 408 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504 || status === 404) {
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

function extractCandidateText(payload) {
  const parts =
    payload &&
    payload.candidates &&
    payload.candidates[0] &&
    payload.candidates[0].content &&
    Array.isArray(payload.candidates[0].content.parts)
      ? payload.candidates[0].content.parts
      : [];
  return parts.map((p) => (p && typeof p.text === 'string' ? p.text : '')).join('');
}

async function callGeminiStream({
  apiKey,
  contents = [],
  systemInstruction = '',
  temperature = 0.4,
  maxOutputTokens = 4096,
  timeoutMs = 60000,
  models = MODEL_FALLBACKS,
  fetchImpl = global.fetch,
  signal = null,
  onChunk = () => {},
} = {}) {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) {
    throw new Error('Chưa cài đặt Gemini API Key.');
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('Fetch API không khả dụng.');
  }

  const normalizedContents = Array.isArray(contents) && contents.length > 0 ? contents : [];
  if (normalizedContents.length === 0) {
    throw new Error('Nội dung trò chuyện không được để trống.');
  }

  const modelList = Array.isArray(models) && models.length > 0 ? models : MODEL_FALLBACKS;
  let lastError = null;

  for (const model of modelList) {
    if (signal && signal.aborted) {
      return { ok: false, aborted: true, model, text: '' };
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(cleanKey)}`;
    const body = {
      contents: normalizedContents,
      generationConfig: {
        temperature,
        maxOutputTokens,
      },
    };
    if (systemInstruction) {
      body.systemInstruction = { parts: [{ text: String(systemInstruction) }] };
    }

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const onExternalAbort = () => {
      if (controller) controller.abort();
    };
    if (signal && typeof signal.addEventListener === 'function') {
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const timer = controller && timeoutMs > 0
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;

    let fullText = '';
    try {
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          'x-goog-api-key': cleanKey,
        },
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
        if (status === 408 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504 || status === 404) {
          continue;
        }
        throw lastError;
      }

      const processSseBuffer = (chunkText, state) => {
        state.buffer += chunkText;
        const lines = state.buffer.split(/\r?\n/);
        state.buffer = lines.pop() || '';
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr || jsonStr === '[DONE]') continue;
          try {
            const parsed = JSON.parse(jsonStr);
            const delta = extractCandidateText(parsed);
            if (delta) {
              fullText += delta;
              try {
                onChunk(delta, fullText);
              } catch {
                // Ignore listener errors
              }
            }
          } catch {
            // Ignore partial/malformed SSE frames
          }
        }
      };

      const sseState = { buffer: '' };
      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            processSseBuffer(decoder.decode(value, { stream: true }), sseState);
          }
        }
        const tail = decoder.decode();
        if (tail) processSseBuffer(tail, sseState);
        if (sseState.buffer.trim()) processSseBuffer('\n', sseState);
      } else if (typeof res.text === 'function') {
        const raw = await res.text();
        if (raw.includes('data:')) {
          processSseBuffer(`${raw}\n`, sseState);
        } else {
          try {
            const parsed = JSON.parse(raw);
            const arr = Array.isArray(parsed) ? parsed : [parsed];
            for (const item of arr) {
              const delta = extractCandidateText(item);
              if (delta) {
                fullText += delta;
                onChunk(delta, fullText);
              }
            }
          } catch {
            // Ignore
          }
        }
      }

      if (!fullText.trim()) {
        throw new Error(`Gemini (${model}) trả về nội dung rỗng.`);
      }
      return { ok: true, model, text: fullText };
    } catch (err) {
      if (signal && signal.aborted) {
        return { ok: false, aborted: true, model, text: fullText };
      }
      lastError = err;
      if (err && err.name === 'AbortError') {
        lastError = new Error(`Gemini (${model}) quá thời gian chờ (${timeoutMs}ms).`);
        continue;
      }
      if (err && /fetch|network|ECONN|ETIMEDOUT/i.test(String(err.message || ''))) {
        continue;
      }
      throw lastError;
    } finally {
      if (timer) clearTimeout(timer);
      if (signal && typeof signal.removeEventListener === 'function') {
        signal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  throw lastError || new Error('Tất cả model Gemini đều không phản hồi.');
}

module.exports = {
  DEFAULT_MODEL,
  MODEL_FALLBACKS,
  parseJsonResponse,
  callGeminiJson,
  callGeminiStream,
};
