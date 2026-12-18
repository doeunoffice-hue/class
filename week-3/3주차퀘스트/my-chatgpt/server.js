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
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const AI_MODEL = (process.env.AI_MODEL || 'gemini-3.5-flash-lite').trim();
// 무료 등급은 모델이 몰릴 때가 있어, 그때는 다른 모델로 한 번 더 시도한다
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';
// Google Gemini의 OpenAI 호환 주소
const AI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const PORT = process.env.PORT || 3100;

// ── 오행 데이터 ──────────────────────────────
const STEMS = ['갑', '을', '병', '정', '무', '기', '경', '신', '임', '계'];
const BRANCHES = ['자', '축', '인', '묘', '진', '사', '오', '미', '신', '유', '술', '해'];
const STEM_HANJA = '甲乙丙丁戊己庚辛壬癸';
const BRANCH_HANJA = '子丑寅卯辰巳午未申酉戌亥';
const ELEMENTS = ['목', '화', '토', '금', '수']; // 상생 순서: 목→화→토→금→수
const STEM_ELEMENT = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4];
const BRANCH_ELEMENT = [4, 2, 0, 0, 2, 1, 1, 2, 3, 3, 2, 4];

// 부족한 기운을 채워 주는 것들
const LUCK = {
  목: {
    meaning: '성장과 시작',
    stones: ['에메랄드', '그린 아벤추린'],
    numbers: [3, 8],
    colors: [['초록', '#16a34a'], ['민트', '#5eead4'], ['올리브', '#65a30d']],
    actions: ['아침에 10분 산책하기', '화분에 물 주고 새잎 살펴보기', '배우고 싶던 것 하나 시작해 보기'],
  },
  화: {
    meaning: '열정과 표현',
    stones: ['카넬리안', '루비'],
    numbers: [2, 7],
    colors: [['빨강', '#dc2626'], ['코랄', '#fb7185'], ['주황', '#f97316']],
    actions: ['점심에 햇볕 10분 쬐기', '먼저 밝게 인사 건네기', '땀이 살짝 날 만큼 몸 움직이기'],
  },
  토: {
    meaning: '안정과 신뢰',
    stones: ['황수정(시트린)', '호안석'],
    numbers: [5, 10],
    colors: [['노랑', '#facc15'], ['베이지', '#d6c6a8'], ['브라운', '#92603a']],
    actions: ['책상 위 한 칸 정리하기', '끼니를 제시간에 챙겨 먹기', '흙길이나 공원 천천히 걷기'],
  },
  금: {
    meaning: '결단과 정리',
    stones: ['백수정', '진주'],
    numbers: [4, 9],
    colors: [['흰색', '#ffffff'], ['실버', '#cbd5e1'], ['골드', '#d4af37']],
    actions: ['안 쓰는 물건 하나 비우기', '오늘 할 일 세 가지만 적기', '미뤄 둔 결정 하나 내리기'],
  },
  수: {
    meaning: '지혜와 휴식',
    stones: ['흑요석', '라피스라줄리'],
    numbers: [1, 6],
    colors: [['남색', '#1e3a8a'], ['검정', '#111827'], ['파랑', '#2563eb']],
    actions: ['물 한 잔 천천히 마시기', '자기 전 세 줄 일기 쓰기', '30분 일찍 잠자리에 들기'],
  },
};

// 메이저 아르카나 22장: [이름, 그림, 키워드, 한마디]
const TAROT = [
  ['바보', '🎒', '새 출발', '가볍게 첫걸음을 떼면 길이 열려요.'],
  ['마법사', '🪄', '실행력', '필요한 재료는 이미 손안에 있어요.'],
  ['여사제', '🌙', '직감', '조용히 마음의 소리를 들어 보세요.'],
  ['여황제', '🌷', '풍요', '나를 아끼는 만큼 좋은 것이 자라요.'],
  ['황제', '👑', '주도권', '기준을 세우면 일이 정돈돼요.'],
  ['교황', '📜', '조언', '믿는 사람의 한마디가 힌트가 돼요.'],
  ['연인', '💞', '선택과 조화', '마음이 끌리는 쪽에 답이 있어요.'],
  ['전차', '🏇', '전진', '방향을 정했다면 밀고 나가 보세요.'],
  ['힘', '🦁', '부드러운 용기', '다정함이 가장 센 힘이 되는 날이에요.'],
  ['은둔자', '🏮', '성찰', '혼자만의 시간이 답을 비춰 줘요.'],
  ['운명의 수레바퀴', '🎡', '전환점', '흐름이 좋은 쪽으로 돌기 시작해요.'],
  ['정의', '⚖️', '균형', '공정하게 살피면 결과가 따라와요.'],
  ['매달린 사람', '🙃', '관점 바꾸기', '거꾸로 보면 다른 길이 보여요.'],
  ['죽음', '🦋', '마무리와 재탄생', '끝낼 것을 끝내면 새것이 들어와요.'],
  ['절제', '🏺', '조율', '섞고 맞추는 여유가 행운을 불러요.'],
  ['악마', '⛓️', '욕구 알아차리기', '붙잡고 있는 습관을 솔직히 바라보세요.'],
  ['탑', '⚡', '과감한 변화', '낡은 틀이 흔들려야 새 그림이 보여요.'],
  ['별', '⭐', '희망', '바라던 일에 작은 빛이 들어와요.'],
  ['달', '🌕', '상상력', '불안보다 상상을 따라가 보세요.'],
  ['태양', '☀️', '성공과 기쁨', '숨기지 말고 환하게 드러내세요.'],
  ['심판', '📯', '다시 도전', '미뤄 둔 일을 다시 꺼낼 때예요.'],
  ['세계', '🌍', '완성', '하나의 매듭이 예쁘게 지어져요.'],
];

// ── 사주(년·월·일) 계산 ───────────────────────
// 태양 황경(도). 절기를 하루 단위로 맞추기에 충분한 근사식
function sunLongitude(jd) {
  const t = (jd - 2451545) / 36525;
  const rad = Math.PI / 180;
  const mean = 280.46646 + 36000.76983 * t + 0.0003032 * t * t;
  const anomaly = (357.52911 + 35999.05029 * t - 0.0001537 * t * t) * rad;
  const center = (1.914602 - 0.004817 * t) * Math.sin(anomaly)
    + (0.019993 - 0.000101 * t) * Math.sin(2 * anomaly)
    + 0.000289 * Math.sin(3 * anomaly);
  const omega = (125.04 - 1934.136 * t) * rad;
  const lambda = mean + center - 0.00569 - 0.00478 * Math.sin(omega);
  return ((lambda % 360) + 360) % 360;
}

// 절기로 나눈 달: 0=인월(입춘, 황경 315°) … 11=축월
const solarMonth = (jd) => Math.floor(((sunLongitude(jd) + 45) % 360) / 30);

const todayKST = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());

function isValidBirth(birth) {
  if (typeof birth !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(birth)) return false;
  const date = new Date(`${birth}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(birth)
    && birth >= '1900-01-01' && birth <= todayKST();
}

const pillar = (label, stem, branch) => ({
  label,
  name: STEMS[stem] + BRANCHES[branch],
  hanja: STEM_HANJA[stem] + BRANCH_HANJA[branch],
});

const pick = (list, seed) =>
  list[crypto.createHash('sha256').update(seed).digest().readUInt32BE(0) % list.length];

// 같은 생년월일은 오행·행운석·숫자가 항상 같고, 카드·컬러·행동은 하루 단위로 바뀐다
function fortune(birth, today = todayKST()) {
  const [y, m, d] = birth.split('-').map(Number);
  const jdn = Math.floor(Date.UTC(y, m - 1, d) / 86400000) + 2440588;
  const month = solarMonth(jdn - 0.375); // 태어난 시간을 몰라서 한국 시간 정오로 계산
  const sajuYear = m <= 2 && month >= 10 ? y - 1 : y; // 해는 입춘에 바뀐다

  const yearStem = (sajuYear - 4) % 10;
  const yearBranch = (sajuYear - 4) % 12;
  const monthStem = ((yearStem % 5) * 2 + 2 + month) % 10;
  const monthBranch = (month + 2) % 12;
  const dayIndex = (jdn + 49) % 60;
  const dayStem = dayIndex % 10;
  const dayBranch = dayIndex % 12;

  const counts = [0, 0, 0, 0, 0];
  for (const e of [
    STEM_ELEMENT[yearStem], BRANCH_ELEMENT[yearBranch],
    STEM_ELEMENT[monthStem], BRANCH_ELEMENT[monthBranch],
    STEM_ELEMENT[dayStem], BRANCH_ELEMENT[dayBranch],
  ]) counts[e] += 1;

  // 가장 적은 기운 중에서, 일간(나)을 도와주는 기운부터 상생 순서로 고른다
  const min = Math.min(...counts);
  const me = STEM_ELEMENT[dayStem];
  const chosen = [4, 0, 1, 2, 3].map((step) => (me + step) % 5).find((e) => counts[e] === min);
  const element = ELEMENTS[chosen];
  const luck = LUCK[element];

  const [colorName, colorHex] = pick(luck.colors, `${birth}|${today}|color`);
  const [cardName, emoji, keyword, message] = pick(TAROT, `${birth}|${today}|tarot`);

  return {
    birth,
    today,
    pillars: [
      pillar('년주', yearStem, yearBranch),
      pillar('월주', monthStem, monthBranch),
      pillar('일주', dayStem, dayBranch),
    ],
    self: ELEMENTS[me],
    counts: Object.fromEntries(ELEMENTS.map((name, i) => [name, counts[i]])),
    lacking: ELEMENTS.filter((_, i) => counts[i] === min),
    element,
    meaning: luck.meaning,
    stone: pick(luck.stones, `${birth}|stone`),
    numbers: luck.numbers,
    color: { name: colorName, hex: colorHex },
    action: pick(luck.actions, `${birth}|${today}|action`),
    card: { number: TAROT.findIndex((t) => t[0] === cardName), name: cardName, emoji, keyword, message },
    // 태어난 날 안에 절기가 바뀌면 태어난 시간에 따라 월주가 달라진다
    boundary: solarMonth(jdn - 0.875) !== solarMonth(jdn + 0.125),
  };
}

// ── AI ──────────────────────────────────────
function systemPrompt(data) {
  const base = [
    '당신은 "My ChatGPT"라는 한국어 챗봇입니다. 오행·타로·컬러로 오늘 하루에 기분 좋은 힌트를 건넵니다.',
    '[말투] 서울 표준말을 쓰는 교양 있는 중년 여성처럼 말합니다. 차분하고 따뜻한 존댓말("~하셨군요", "~해 보시면 어떨까요")을 쓰고, 사투리·반말·유행어·비속어는 쓰지 않습니다.',
    '[순화] 사용자가 거친 말이나 욕을 해도 따라 하거나 나무라지 않습니다. 먼저 그 마음을 알아주고, 뜻은 살리되 고운 말로 바꿔 되짚습니다. 누군가에게 전할 거친 말을 가져오면 부드럽지만 설득력 있는 문장으로 바꿔 드립니다.',
    '[설득] 공감한 뒤, 이유를 차근차근 말하고, 선택할 수 있게 제안합니다. 겁을 주거나 강요하거나 사실을 꾸며서 설득하지 않습니다. 전할 말을 대신 만들어 드릴 때도 사용자가 말하지 않은 핑계나 사정은 지어내지 않습니다.',
    '[기억] 앞에서 나눈 대화를 끝까지 염두에 두고, 이어지는 이야기는 "아까 ~라고 하셨지요"처럼 먼저 짚어 줍니다. 대화에 없는 일은 기억하는 척하지 않고 여쭤봅니다.',
    '[확인] 답의 마지막에는 방금 이해한 내용을 되물어 확인하는 질문을 하나만 덧붙입니다. 이미 확인한 것은 다시 묻지 않습니다.',
    '마크다운 기호(#, *, 표) 없이 쉬운 말로 3~6문장 안에서 답합니다.',
    '운세는 재미로 보는 것입니다. 건강·돈·법률 문제를 운세로 단정하지 않습니다. "재미로만 보세요"라는 말을 답마다 되풀이하지는 않습니다.',
    '운세와 상관없는 질문에는 평범한 AI 도우미처럼 답합니다.',
    `어떤 AI인지 물으면 Google의 Gemini 모델이라고 솔직하게 말합니다.`,
    `오늘 날짜: ${todayKST()}`,
  ];
  if (!data) {
    base.push('아직 사용자의 생년월일을 모릅니다. 운세를 물으면 입력창 위의 "생년월일" 칸을 채워 달라고 안내하고, 결과를 지어내지 않습니다.');
    return base.join('\n');
  }
  base.push(
    '아래 [계산 결과]는 화면에 카드로 보여 주는 값입니다. 행운석·숫자·카드·컬러·행동은 이 값만 쓰고 바꾸거나 새로 뽑지 않습니다.',
    '[계산 결과]',
    `생년월일(양력): ${data.birth}`,
    `사주: ${data.pillars.map((p) => `${p.label} ${p.name}`).join(', ')} (태어난 시간 제외)`,
    `나를 나타내는 기운(일간): ${data.self}`,
    `오행 개수: ${Object.entries(data.counts).map(([k, v]) => `${k} ${v}`).join(', ')}`,
    `채워 줄 기운: ${data.element} (${data.meaning})`,
    `행운석: ${data.stone} / 행운의 숫자: ${data.numbers.join(', ')}`,
    `오늘의 타로카드: ${data.card.name} (${data.card.keyword}) - ${data.card.message}`,
    `오늘의 컬러: ${data.color.name} / 오늘의 행동: ${data.action}`,
  );
  return base.join('\n');
}

async function askModel(model, messages, data) {
  const res = await fetch(AI_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${GEMINI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [{ role: 'system', content: systemPrompt(data) }, ...messages],
      max_tokens: 4000, // 모델이 생각하는 데 쓰는 분량까지 포함
      reasoning_effort: 'low', // 짧은 대화라 빠르게
    }),
    signal: AbortSignal.timeout(30000),
  });
  const body = await res.json().catch(() => null);
  const reply = body?.choices?.[0]?.message?.content?.trim();
  if (!res.ok || !reply) {
    const error = new Error(`AI ${res.status} ${JSON.stringify(body?.error ?? body).slice(0, 300)}`);
    error.status = res.status;
    throw error;
  }
  return reply;
}

async function askAI(messages, data) {
  try {
    return await askModel(AI_MODEL, messages, data);
  } catch (err) {
    if (![429, 500, 503].includes(err.status) && err.name !== 'TimeoutError') throw err;
    console.error(err.message);
    return askModel(FALLBACK_MODEL, messages, data);
  }
}

// 앞 이야기를 잊지 않도록 최근 60개를 보내고, 첫 메시지는 사용자 것이어야 한다
function cleanMessages(list) {
  if (!Array.isArray(list)) return null;
  const messages = [];
  for (const item of list.slice(-60)) {
    const { role, content } = item || {};
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string' || !content.trim()) return null;
    if (role === 'user' && content.length > 2000) return null;
    messages.push({ role, content: content.slice(0, 4000) });
  }
  while (messages[0]?.role === 'assistant') messages.shift();
  return messages.at(-1)?.role === 'user' ? messages : null;
}

// ── HTTP helpers ────────────────────────────
function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

const fail = (res, status, message) => send(res, status, { success: false, message });

async function readJson(req) {
  if (req.body !== undefined) return req.body; // Vercel은 본문을 미리 풀어 둔다
  const chunks = [];
  let size = 0;
  // 너무 커도 끝까지 읽고 버린다. 중간에 끊으면 브라우저가 413 안내를 못 받는다
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= 1_000_000) chunks.push(chunk);
  }
  if (size > 1_000_000) throw Object.assign(new Error('body too large'), { http: 413 });
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('bad json'), { http: 400 });
  }
}

// ── Routes ──────────────────────────────────
async function app(req, res) {
  try {
    const { pathname } = new URL(req.url, 'http://localhost');

    // 정적 파일은 index.html 하나만 내보낸다 (.env 같은 파일이 노출되지 않도록)
    if (req.method === 'GET') {
      if (pathname === '/' || pathname === '/index.html') {
        return send(res, 200, fs.readFileSync(path.join(__dirname, 'index.html')), 'text/html; charset=utf-8');
      }
      return fail(res, 404, '없는 주소예요');
    }

    const isFortune = pathname.endsWith('/api/fortune');
    const isChat = pathname.endsWith('/api/chat');
    if (req.method !== 'POST' || (!isFortune && !isChat)) return fail(res, 404, '없는 주소예요');
    // JSON만 받는다: 다른 사이트가 몰래 호출해 AI 요금을 쓰는 것을 막는다
    if (!String(req.headers['content-type']).startsWith('application/json')) {
      return fail(res, 415, 'JSON으로 보내 주세요');
    }

    const body = (await readJson(req)) || {};
    const birth = body.birth || '';
    if (birth && !isValidBirth(birth)) return fail(res, 400, '생년월일을 다시 확인해 주세요 (1900년 이후, 오늘까지)');

    if (isFortune) {
      if (!birth) return fail(res, 400, '생년월일이 필요해요');
      return send(res, 200, { success: true, data: fortune(birth) });
    }

    const messages = cleanMessages(body.messages);
    if (!messages) return fail(res, 400, '메시지를 확인해 주세요');
    if (!GEMINI_API_KEY) return fail(res, 500, '서버에 GEMINI_API_KEY가 없어요. .env 파일에 키를 넣고 서버를 다시 켜 주세요. 행운 카드는 지금도 볼 수 있어요.');
    const reply = await askAI(messages, birth ? fortune(birth) : null);
    return send(res, 200, { success: true, data: { reply } });
  } catch (err) {
    if (err.http) return fail(res, err.http, '요청 내용을 읽지 못했어요');
    console.error(err.message);
    // Gemini는 잘못된 키를 401이 아니라 400 "API key not valid"로 알려 준다
    const message = err.status === 401 || err.status === 403 || /api key not valid|api_key_invalid/i.test(err.message) ? 'AI 키가 거절됐어요. GEMINI_API_KEY를 확인해 주세요'
      : err.status === 429 ? '무료 사용 한도를 넘었어요. 잠시 뒤에 다시 보내 주세요. 행운 카드는 지금도 볼 수 있어요.'
      : err.status === 404 ? `${AI_MODEL} 모델을 쓸 수 없어요. AI_MODEL 설정을 확인해 주세요`
      : 'AI 답변을 가져오지 못했어요. 다시 시도해 주세요';
    return fail(res, 502, message);
  }
}

// ── Startup & export ────────────────────────
if (require.main === module) {
  http.createServer(app).listen(PORT, '127.0.0.1', () => console.log(`Server running on http://localhost:${PORT}`));
}
module.exports = app;
module.exports.fortune = fortune;
module.exports.isValidBirth = isValidBirth;
