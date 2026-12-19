// 마음한편 AI 상담 API (Vercel 서버 함수)
// - week-3의 server.js와 같은 동작을 Vercel용으로 옮긴 파일입니다.
// - 요청 주소: POST /api/chat
// - 키는 Vercel 프로젝트의 환경변수 GEMINI_API_KEY에서만 읽습니다. 코드와 브라우저에는 키가 없습니다.

const AI_MODEL = (process.env.AI_MODEL || 'gemini-3.5-flash-lite').trim();
const FALLBACK_MODEL = 'gemini-3.1-flash-lite'; // 주 모델이 바쁘거나 느릴 때 쓰는 예비 모델
// Google Gemini의 OpenAI 호환 주소
const AI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';

const MAX_BODY_BYTES = 20 * 1024; // 요청 본문 최대 크기
const MAX_HISTORY = 12; // AI에 함께 보낼 최근 메시지 수
const MAX_TEXT_LENGTH = 500; // 메시지 한 개의 최대 글자 수

// 요청 횟수 제한: IP마다 10분에 20번까지. 서버 인스턴스 메모리에만 기록하는 간단한 방식입니다.
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 20;
const rateStore = new Map(); // IP -> 최근 요청 시각 목록

// 손님이 직접 넣은 헤더로 IP를 바꿔 제한을 피하지 못하도록, Vercel이 붙이는 값을 우선 씁니다.
function clientIp(req) {
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) return realIp.trim();

  // x-forwarded-for는 앞쪽 값을 손님이 조작할 수 있으니, 맨 뒤(프록시가 붙인 값)를 씁니다.
  const forwarded = req.headers['x-forwarded-for'];
  const parts = typeof forwarded === 'string' ? forwarded.split(',').map((s) => s.trim()).filter(Boolean) : [];
  return parts[parts.length - 1] || req.socket?.remoteAddress || 'unknown';
}

// true면 허용, false면 제한 초과
function allowRequest(ip) {
  const now = Date.now();
  const recent = (rateStore.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    rateStore.set(ip, recent);
    return false;
  }
  recent.push(now);
  rateStore.set(ip, recent);

  // 기록이 너무 많이 쌓이면 오래된 IP를 지웁니다.
  if (rateStore.size > 5000) {
    for (const [key, times] of rateStore) {
      if (!times.some((t) => now - t < RATE_WINDOW_MS)) rateStore.delete(key);
    }
  }
  return true;
}

const SYSTEM_PROMPT = [
  "너는 '마음한편'의 AI 상담 도우미야.",
  '사용자의 감정을 먼저 알아주고, 판단하지 않는 태도로 따뜻하게 답해.',
  '답변은 한국어로 3~5문장 이내로 짧게 쓰고, 마지막에는 사용자가 더 이야기할 수 있도록 질문을 하나 붙여.',
  '너는 의사나 전문 상담사가 아니므로 진단을 내리거나 약을 권하지 마.',
  '자해나 자살을 암시하는 말이 나오면 109(자살예방상담전화) 또는 119에 바로 연락하라고 안내해.',
].join('\n');

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

// Vercel은 JSON 본문을 미리 읽어 req.body에 넣습니다. 없으면 직접 읽습니다.
async function readPayload(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');

  const raw = await new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('BODY_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
  return JSON.parse(raw || '{}');
}

// 브라우저가 보낸 대화를 모델 형식으로 바꿉니다. (역할 검사, 길이 제한)
function toChatMessages(history) {
  return history
    .filter((m) => m && (m.role === 'user' || m.role === 'ai') && typeof m.text === 'string' && m.text.trim() !== '')
    .slice(-MAX_HISTORY)
    .map((m) => ({
      role: m.role === 'ai' ? 'assistant' : 'user',
      content: m.text.slice(0, MAX_TEXT_LENGTH),
    }));
}

// 모델 한 번 호출. 실패하면 상태 코드를 붙인 오류를 던집니다.
async function askModel(apiKey, model, messages) {
  const upstream = await fetch(AI_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
      max_tokens: 2000, // 모델이 생각하는 데 쓰는 분량까지 포함
      reasoning_effort: 'low', // 짧은 대화라 빠르게
    }),
    signal: AbortSignal.timeout(25000),
  });
  const data = await upstream.json().catch(() => ({}));

  if (!upstream.ok) {
    const err = new Error(data?.error?.message || `HTTP ${upstream.status}`);
    err.status = upstream.status;
    err.code = data?.error?.status || data?.error?.code || '';
    throw err;
  }

  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) {
    const err = new Error('EMPTY');
    err.status = 502;
    err.code = 'EMPTY';
    throw err;
  }
  return text;
}

// 주 모델이 실패하면 예비 모델로 한 번 더 시도합니다.
async function requestReply(apiKey, messages) {
  try {
    return await askModel(apiKey, AI_MODEL, messages);
  } catch (err) {
    if (![429, 500, 503].includes(err.status) && err.name !== 'TimeoutError') throw err;
    return askModel(apiKey, FALLBACK_MODEL, messages);
  }
}

// 사용자에게 보여 줄 문장. 키나 원문 오류는 섞지 않습니다.
function describeError(err) {
  if (err.status === 401 || err.status === 403 || (err.status === 400 && /api key|api_key/i.test(err.message))) {
    return 'Gemini 키가 거절됐어요. Vercel 프로젝트의 GEMINI_API_KEY 환경변수를 확인해 주세요.';
  }
  if (err.status === 429) return '무료 사용 한도를 넘었어요. 잠시 뒤에 다시 보내 주세요.';
  if (err.status === 404) return `${AI_MODEL} 모델을 쓸 수 없어요. AI_MODEL 설정을 확인해 주세요.`;
  if (err.name === 'TimeoutError') return 'AI 응답이 너무 늦어요. 잠시 뒤에 다시 보내 주세요.';
  if (err.status === undefined) return 'AI 서버에 연결하지 못했어요.';
  return 'AI 응답을 받지 못했어요.';
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'NOT_ALLOWED', message: 'POST 요청만 받을 수 있어요.' });
    return;
  }

  if (!allowRequest(clientIp(req))) {
    sendJson(res, 429, { error: 'RATE_LIMITED', message: '요청이 너무 많아요. 10분쯤 뒤에 다시 보내 주세요.' });
    return;
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    sendJson(res, 503, { error: 'NO_KEY', message: 'Vercel 프로젝트에 GEMINI_API_KEY 환경변수가 없어요.' });
    return;
  }

  let messages;
  try {
    const payload = await readPayload(req);
    if (Buffer.byteLength(JSON.stringify(payload)) > MAX_BODY_BYTES) throw new Error('BODY_TOO_LARGE');
    messages = toChatMessages(Array.isArray(payload.messages) ? payload.messages : []);
  } catch (err) {
    const tooLarge = err.message === 'BODY_TOO_LARGE';
    sendJson(res, tooLarge ? 413 : 400, {
      error: 'BAD_REQUEST',
      message: tooLarge ? '메시지가 너무 길어요.' : '요청 형식이 올바르지 않아요.',
    });
    return;
  }

  if (messages.length === 0 || messages[messages.length - 1].role !== 'user') {
    sendJson(res, 400, { error: 'BAD_REQUEST', message: '보낼 메시지가 없어요.' });
    return;
  }

  try {
    const text = await requestReply(apiKey, messages);
    sendJson(res, 200, { text });
  } catch (err) {
    // 로그에도 키나 원문 오류는 남기지 않고, 상태 코드와 오류 종류만 남깁니다.
    console.error(`[chat] Gemini 오류 status=${err.status ?? '-'} code=${err.code || err.name || '-'}`);
    sendJson(res, 502, { error: 'UPSTREAM', status: err.status ?? 0, message: describeError(err) });
  }
};
