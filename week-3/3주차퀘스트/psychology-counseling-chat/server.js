// 마음한편 서버 (Node 20.12 이상, 외부 패키지 없음)
// - index.html 한 장만 내보냅니다. .env나 server.js 같은 파일은 브라우저로 나가지 않습니다.
// - POST /api/chat 요청을 Google Gemini로 전달합니다. (OpenAI 호환 주소 사용, my-chatgpt와 같은 방식)
//   키는 .env(이 폴더 → class/.env 순서)에서만 읽고, 브라우저에는 절대 보내지 않습니다.
// 실행: node server.js  →  http://127.0.0.1:3400

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

// 키를 찾는 순서: 이 폴더의 .env → 저장소 맨 위(class/.env). my-chatgpt와 같은 방식입니다.
// 이미 설정된 환경변수는 덮어쓰지 않습니다. 파일이 없으면 다음 파일을 봅니다.
for (const file of [path.join(__dirname, '.env'), path.join(__dirname, '../../../.env')]) {
  try {
    process.loadEnvFile(file);
  } catch {
    // 파일이 없으면 넘어갑니다. 키가 끝까지 없으면 아래에서 안내합니다.
  }
}

const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const AI_MODEL = (process.env.AI_MODEL || 'gemini-3.5-flash-lite').trim();
const FALLBACK_MODEL = 'gemini-3.1-flash-lite'; // 주 모델이 바쁘거나 느릴 때 쓰는 예비 모델
// Google Gemini의 OpenAI 호환 주소
const AI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const PORT = Number(process.env.PORT) || 3400; // 3300은 mbti-work-style이 쓰므로 3400을 기본으로 둡니다.
const INDEX_FILE = path.join(__dirname, 'index.html');

const MAX_BODY_BYTES = 20 * 1024; // 요청 본문 최대 크기
const MAX_HISTORY = 12; // AI에 함께 보낼 최근 메시지 수
const MAX_TEXT_LENGTH = 500; // 메시지 한 개의 최대 글자 수

const SYSTEM_PROMPT = [
  "너는 '마음한편'의 AI 상담 도우미야.",
  '사용자의 감정을 먼저 알아주고, 판단하지 않는 태도로 따뜻하게 답해.',
  '답변은 한국어로 3~5문장 이내로 짧게 쓰고, 마지막에는 사용자가 더 이야기할 수 있도록 질문을 하나 붙여.',
  '너는 의사나 전문 상담사가 아니므로 진단을 내리거나 약을 권하지 마.',
  '자해나 자살을 암시하는 말이 나오면 109(자살예방상담전화) 또는 119에 바로 연락하라고 안내해.',
].join('\n');

function sendJson(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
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
async function askModel(model, messages) {
  const upstream = await fetch(AI_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${GEMINI_API_KEY}`,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
      max_tokens: 2000, // 모델이 생각하는 데 쓰는 분량까지 포함
      reasoning_effort: 'low', // 짧은 대화라 빠르게
    }),
    signal: AbortSignal.timeout(30000),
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

// 주 모델이 실패하면 예비 모델로 한 번 더 시도합니다. (my-chatgpt와 같은 방식)
async function requestReply(messages) {
  try {
    return await askModel(AI_MODEL, messages);
  } catch (err) {
    if (![429, 500, 503].includes(err.status) && err.name !== 'TimeoutError') throw err;
    return askModel(FALLBACK_MODEL, messages);
  }
}

// 사용자에게 보여 줄 문장. 키나 원문 오류는 섞지 않습니다.
function describeError(err) {
  if (err.status === 401 || err.status === 403 || (err.status === 400 && /api key|api_key/i.test(err.message))) {
    return 'Gemini 키가 거절됐어요. class/.env의 GEMINI_API_KEY를 확인해 주세요.';
  }
  if (err.status === 429) return '무료 사용 한도를 넘었어요. 잠시 뒤에 다시 보내 주세요.';
  if (err.status === 404) return `${AI_MODEL} 모델을 쓸 수 없어요. AI_MODEL 설정을 확인해 주세요.`;
  if (err.name === 'TimeoutError') return 'AI 응답이 너무 늦어요. 잠시 뒤에 다시 보내 주세요.';
  if (err.status === undefined) return 'AI 서버에 연결하지 못했어요.';
  return 'AI 응답을 받지 못했어요.';
}

async function handleChat(req, res) {
  if (!GEMINI_API_KEY) {
    sendJson(res, 503, { error: 'NO_KEY', message: 'class/.env에 GEMINI_API_KEY가 없어요.' });
    return;
  }

  let messages;
  try {
    const payload = JSON.parse(await readBody(req));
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
    const text = await requestReply(messages);
    sendJson(res, 200, { text });
  } catch (err) {
    // 로그에도 키나 원문 오류는 남기지 않고, 상태 코드와 오류 종류만 남깁니다.
    console.error(`[chat] Gemini 오류 status=${err.status ?? '-'} code=${err.code || err.name || '-'}`);
    sendJson(res, 502, { error: 'UPSTREAM', status: err.status ?? 0, message: describeError(err) });
  }
}

const server = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');

  if (req.method === 'POST' && pathname === '/api/chat') {
    handleChat(req, res);
    return;
  }

  // 페이지는 index.html 한 장만 내보냅니다. 그 밖의 파일 요청은 404입니다.
  if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    fs.readFile(INDEX_FILE, (err, html) => {
      if (err) {
        sendJson(res, 500, { error: 'NO_PAGE', message: 'index.html을 읽을 수 없어요.' });
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
    });
    return;
  }

  sendJson(res, 404, { error: 'NOT_FOUND' });
});

// 직접 실행(node server.js)할 때만 포트를 엽니다. 다른 파일에서 require하면 server만 돌려줍니다.
if (require.main === module) {
  // 내 컴퓨터(127.0.0.1)에서만 접속할 수 있게 엽니다.
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`마음한편 서버 실행 중: http://127.0.0.1:${PORT}`);
    console.log(GEMINI_API_KEY ? 'Gemini 키: 설정됨' : 'Gemini 키: 없음 (.env 확인)');
  });
}

module.exports = server;
