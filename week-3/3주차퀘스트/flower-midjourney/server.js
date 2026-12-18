// 꽃이미지 모음 미드저니 — 서버
// 실행: node server.js  →  http://localhost:3200

// ── Imports ─────────────────────────────────
// 설치할 패키지 없이 Node 내장 모듈만 쓴다 (Node 20.12 이상)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ── Config ──────────────────────────────────
// 로컬: 이 폴더의 .env 또는 class/.env / Vercel: 프로젝트 환경변수
for (const file of [path.join(__dirname, '.env'), path.join(__dirname, '../../../.env')]) {
  try { process.loadEnvFile(file); } catch { /* 없으면 넘어간다 */ }
}
const PORT = process.env.PORT || 3200;
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();

// 그림 AI: Pollinations (가입·키 없이 무료, 45초에 1장)
const IMAGE_API = 'https://image.pollinations.ai/prompt/';
// 번역 AI: Gemini 무료 등급 (그림 AI가 한글을 못 알아들어서 영어로 바꿔 보낸다)
const TRANSLATE_API = 'https://generativelanguage.googleapis.com/v1beta/models/';
const TRANSLATE_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];

const SIZES = { '1:1': [768, 768], '2:3': [512, 768], '3:2': [768, 512], '16:9': [768, 432] };
const MAX_PROMPT = 200;
const MAX_IMAGES = 50;

// ── In-memory store ──────────────────────────
// 서버를 끄면 사라진다
let gallery = [];            // 최신 그림이 앞
const images = new Map();    // id → { type, buffer }

// ── Helpers ─────────────────────────────────
class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  // 다른 웹사이트가 몰래 요청하지 못하도록 JSON 요청만 받는다
  if (!/^application\/json/i.test(req.headers['content-type'] || '')) {
    throw new HttpError(415, 'Content-Type은 application/json 이어야 합니다.');
  }
  if (req.body !== undefined) return req.body; // Vercel은 본문을 미리 읽어 준다
  let text = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 10_000) throw new HttpError(413, '요청이 너무 큽니다.');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'JSON 형식이 아닙니다.');
  }
}

// ── AI ──────────────────────────────────────
async function toEnglish(prompt) {
  if (!/[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(prompt)) return prompt;
  if (!GEMINI_API_KEY) throw new HttpError(500, '번역에 쓸 GEMINI_API_KEY가 없습니다. 영어로 적어 주세요.');

  for (const model of TRANSLATE_MODELS) {
    try {
      const response = await fetch(`${TRANSLATE_API}${model}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': GEMINI_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: 'Translate the Korean image description into one short English prompt for an image generator. Keep every subject, color, place, mood and art style. Reply with the English prompt only.' }] },
          contents: [{ parts: [{ text: prompt }] }],
        }),
        signal: AbortSignal.timeout(20_000),
      });
      const body = await response.json();
      const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
      if (response.ok && text) return text.slice(0, 500);
      console.error(`번역 실패 (${model}): ${response.status} ${body.error?.message || ''}`);
    } catch (err) {
      console.error(`번역 실패 (${model}): ${err.message}`);
    }
  }
  throw new HttpError(502, '한글을 영어로 바꾸지 못했어요. 잠시 뒤 다시 하거나 영어로 적어 주세요.');
}

async function createImage(english, ratio, seed, canRetry = true) {
  const [width, height] = SIZES[ratio];
  const query = new URLSearchParams({ width, height, seed, nologo: 'true', private: 'true', safe: 'true' });
  let response;
  try {
    response = await fetch(`${IMAGE_API}${encodeURIComponent(english)}?${query}`, { signal: AbortSignal.timeout(90_000) });
  } catch (err) {
    console.error(`그림 AI 연결 실패: ${err.message}`);
    throw new HttpError(502, '그림 AI가 응답하지 않아요. 잠시 뒤 다시 해 주세요.');
  }

  const type = response.headers.get('content-type') || '';
  if (response.ok && type.startsWith('image/')) {
    return { type, buffer: Buffer.from(await response.arrayBuffer()) };
  }

  const detail = await response.text();
  console.error(`그림 AI 오류: ${response.status} ${detail.slice(0, 200)}`);
  if (response.status === 503) {
    // 무료 서버가 붐빌 때: 안내한 시간만큼 기다려 한 번만 더 해 본다
    const wait = Number(detail.match(/Retry after (\d+)\s*s/i)?.[1]) || 10;
    if (canRetry && wait <= 15) {
      await new Promise((resolve) => setTimeout(resolve, wait * 1000));
      return createImage(english, ratio, seed, false);
    }
    throw new HttpError(503, `무료 그림 AI가 지금 붐벼요. ${wait}초 뒤에 다시 눌러 주세요.`, { retryAfter: wait });
  }
  if (response.status === 402 || response.status === 429) {
    const retryAfter = Number(detail.match(/Retry after (\d+)\s*s/i)?.[1]) || 45;
    throw new HttpError(429, `무료 그림 AI는 45초에 1장이에요. ${retryAfter}초 뒤에 다시 눌러 주세요.`, { retryAfter });
  }
  throw new HttpError(502, '그림을 받아 오지 못했어요. 잠시 뒤 다시 해 주세요.');
}

// ── API routes ───────────────────────────────
async function imagine(req, res) {
  const body = await readJson(req);
  const { prompt, ratio = '1:1' } = body || {};

  if (typeof prompt !== 'string' || !prompt.trim()) throw new HttpError(400, '프롬프트를 적어 주세요.');
  if (prompt.trim().length > MAX_PROMPT) throw new HttpError(400, `프롬프트는 ${MAX_PROMPT}자까지예요.`);
  if (!Object.hasOwn(SIZES, ratio)) throw new HttpError(400, `ratio는 ${Object.keys(SIZES).join(', ')} 중 하나여야 합니다.`);

  const clean = prompt.trim();
  const seed = crypto.randomInt(1, 1_000_000);
  // 스타일 버튼이 붙인 문구(예: ", 수채화 스타일")는 프롬프트의 일부라서 함께 번역된다
  const english = await toEnglish(clean);
  const image = await createImage(english, ratio, seed);

  const id = `ai-${crypto.randomUUID()}`;
  const item = { id, prompt: clean, english, ratio, seed, url: `/api/images/${id}`, createdAt: new Date().toISOString() };
  images.set(id, image);
  gallery.unshift(item);
  for (const old of gallery.splice(MAX_IMAGES)) images.delete(old.id);

  sendJson(res, 201, { success: true, data: item });
}

function sendImage(res, id) {
  const image = images.get(id);
  if (!image) throw new HttpError(404, '그림을 찾을 수 없어요.');
  res.writeHead(200, { 'Content-Type': image.type, 'Content-Length': image.buffer.length, 'Cache-Control': 'private, max-age=86400' });
  res.end(image.buffer);
}

// ── Static & router ──────────────────────────
// index.html 하나만 내보낸다 (server.js나 .env는 절대 내보내지 않는다)
function sendPage(res) {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'));
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}

async function app(req, res) {
  try {
    const { pathname } = new URL(req.url, 'http://localhost');
    const isRead = req.method === 'GET' || req.method === 'HEAD';

    if (isRead && pathname === '/api/gallery') return sendJson(res, 200, { success: true, data: gallery });
    if (isRead && pathname.startsWith('/api/images/')) return sendImage(res, pathname.slice('/api/images/'.length));
    if (req.method === 'POST' && pathname === '/api/imagine') return await imagine(req, res);
    if (pathname.startsWith('/api/')) throw new HttpError(404, '없는 주소입니다.');
    if (isRead) return sendPage(res);
    throw new HttpError(405, '지원하지 않는 요청입니다.');
  } catch (err) {
    // ── Error handler ──────────────────────
    if (!(err instanceof HttpError)) console.error(err);
    const status = err instanceof HttpError ? err.status : 500;
    const message = err instanceof HttpError ? err.message : '서버에서 문제가 생겼어요.';
    return sendJson(res, status, { success: false, message, ...err.extra });
  }
}

// ── Startup & export ─────────────────────────
// Local: 서버 시작 (이 컴퓨터에서만 접속) / Vercel: app export
if (require.main === module) {
  http.createServer(app).listen(PORT, '127.0.0.1', () => console.log(`Server running on http://localhost:${PORT}`));
}
module.exports = app;
