const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');

process.env.GEMINI_API_KEY = 'test-key';
process.env.AI_MODEL = 'gemini-3.5-flash-lite'; // loadEnvFile은 이미 있는 값을 덮지 않는다
const DIR = require('node:path').join(__dirname, '..');
const app = require(`${DIR}/server.js`);
const { fortune, isValidBirth } = app;

const names = (birth) => fortune(birth, '2026-12-18').pillars.map((p) => p.name);

test('사주 기둥이 알려진 값과 같다', () => {
  assert.deepEqual(names('2000-01-01'), ['기묘', '병자', '무오']);
  assert.deepEqual(names('2024-02-10'), ['갑진', '병인', '갑진']);
  assert.equal(names('1900-01-01')[2], '갑술');
  assert.deepEqual(names('1984-02-02').slice(0, 2), ['계해', '을축']); // 입춘 전
  assert.deepEqual(names('1984-02-05').slice(0, 2), ['갑자', '병인']); // 입춘 후
});

test('2024년 절기일에는 경계 안내가 켜지고 다른 날은 꺼진다', () => {
  for (const d of ['01-06', '02-04', '03-05', '04-04', '05-05', '06-05', '07-06', '08-07', '09-07', '10-08', '11-07']) {
    assert.equal(fortune(`2024-${d}`).boundary, true, d);
  }
  // 대설은 0시 17분이라 근사식 오차 범위 안이다
  assert.ok(fortune('2024-12-07').boundary || fortune('2024-12-06').boundary);
  assert.equal(fortune('2024-03-15').boundary, false);
});

test('모든 날짜에서 값이 온전하고 22장이 모두 나온다', () => {
  const cards = new Set();
  for (let t = Date.UTC(1900, 0, 1); t < Date.UTC(2026, 11, 1); t += 86400000 * 11) {
    const birth = new Date(t).toISOString().slice(0, 10);
    const f = fortune(birth, '2026-12-18');
    assert.equal(Object.values(f.counts).reduce((a, b) => a + b), 6, birth);
    assert.ok(f.lacking.includes(f.element), birth);
    assert.ok(f.stone && f.color.hex && f.action && f.numbers.length === 2, birth);
    assert.ok(f.card.number >= 0 && f.card.number < 22, birth);
    cards.add(f.card.name);
  }
  assert.equal(cards.size, 22);
});

test('행운석·숫자는 고정, 카드는 날마다 바뀐다', () => {
  const days = Array.from({ length: 30 }, (_, i) => fortune('1990-03-15', `2026-11-${String(i + 1).padStart(2, '0')}`));
  assert.equal(new Set(days.map((f) => f.stone + f.numbers)).size, 1);
  assert.ok(new Set(days.map((f) => f.card.name)).size > 5);
  assert.deepEqual(fortune('1990-03-15', '2026-12-18'), fortune('1990-03-15', '2026-12-18'));
});

test('생년월일 검증', () => {
  for (const ok of ['1900-01-01', '2000-02-29']) assert.equal(isValidBirth(ok), true, ok);
  for (const bad of ['1899-12-31', '1990-02-30', '1990-13-01', '2999-01-01', '1990-3-5', '', null, 19900101]) {
    assert.equal(isValidBirth(bad), false, String(bad));
  }
});

test('화면의 생일 알아듣기', () => {
  const html = fs.readFileSync(`${DIR}/index.html`, 'utf8');
  const src = html.slice(html.indexOf('const todayKST'), html.indexOf('function loadBirth'));
  const parseBirth = new Function(`${src}; return parseBirth;`)();
  for (const [text, want] of [
    ['1990-03-15', '1990-03-15'],
    ['1990.3.5 생이야', '1990-03-05'],
    ['1990년 3월 15일생', '1990-03-15'],
    ['나 1990년 3월 15일에 태어났어', '1990-03-15'],
    ['내 생일은 1990/03/15 야', '1990-03-15'],
    ['내 생년월일은 1990-03-15이야. 오늘의 행운을 알려줘', '1990-03-15'],
    ['생일 1990-03-15', '1990-03-15'],
    ['2024년 3월 2일에 입사했어', null],
    ['2024년 3월 2일 생각나', null],
    ['2024-01-05 친구 생일 선물 뭐가 좋아?', null],
    ['1990-02-30 생', null],
    ['안녕', null],
  ]) assert.equal(parseBirth(text), want, text);
});

test('API: 정적 파일, 입력 검증, AI 호출, 오류 처리', async (t) => {
  const realFetch = global.fetch;
  let sent;
  let ai = () => Response.json({ choices: [{ message: { content: ' 좋은 하루! ' } }] });
  global.fetch = (url, options) => {
    if (String(url) !== 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions') return realFetch(url, options);
    sent = { options, body: JSON.parse(options.body) };
    return Promise.resolve(ai());
  };
  const server = http.createServer(app).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => { server.close(); global.fetch = realFetch; });
  t.mock.method(console, 'error', () => {});

  const post = async (path, body, type = 'application/json') => {
    const res = await realFetch(base + path, {
      method: 'POST', headers: { 'Content-Type': type }, body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    return { status: res.status, ...(await res.json()) };
  };

  const home = await realFetch(`${base}/`);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /My ChatGPT/);
  for (const p of ['/.env', '/server.js', '/%2e%2e/.env', '/package.json']) {
    assert.equal((await realFetch(base + p)).status, 404, p);
  }

  assert.equal((await post('/api/fortune', { birth: '1990-03-15' })).data.birth, '1990-03-15');
  assert.equal((await post('/api/fortune', {})).status, 400);
  assert.equal((await post('/api/fortune', { birth: '1990-02-30' })).status, 400);
  assert.equal((await post('/api/fortune', '{bad')).status, 400);
  assert.equal((await post('/api/fortune', 'null')).status, 400);
  assert.equal((await post('/api/fortune', { birth: '1990-03-15' }, 'text/plain')).status, 415);
  assert.equal((await post('/api/nope', {})).status, 404);
  assert.equal((await post('/api/fortune', 'x'.repeat(1_100_000))).status, 413);

  for (const messages of [undefined, [], [{ role: 'system', content: 'x' }], [{ role: 'assistant', content: 'x' }],
    [{ role: 'user', content: '  ' }], [{ role: 'user', content: 'a'.repeat(2001) }], [null]]) {
    assert.equal((await post('/api/chat', { messages })).status, 400, JSON.stringify(messages)?.slice(0, 60));
  }

  const chat = { birth: '1990-03-15', messages: [{ role: 'assistant', content: '안녕' }, { role: 'user', content: '타로 알려줘' }] };
  const ok = await post('/api/chat', chat);
  assert.deepEqual([ok.status, ok.data.reply], [200, '좋은 하루!']);
  assert.equal(sent.options.headers.Authorization, 'Bearer test-key');
  assert.deepEqual(sent.body.messages.map((m) => m.role), ['system', 'user']);
  const f = fortune('1990-03-15');
  for (const value of [f.stone, f.card.name, f.color.name, f.action]) assert.ok(sent.body.messages[0].content.includes(value), value);

  for (const tag of ['서울 표준말', '중년 여성', '[순화]', '[설득]', '[기억]', '[확인]']) assert.ok(sent.body.messages[0].content.includes(tag), tag);

  const long = Array.from({ length: 81 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `말 ${i}` }));
  await post('/api/chat', { messages: long });
  assert.deepEqual([sent.body.messages.length, sent.body.messages[1].content, sent.body.messages.at(-1).content], [60, '말 22', '말 80']);

  await post('/api/chat', { messages: chat.messages });
  assert.match(sent.body.messages[0].content, /아직 사용자의 생년월일을 모릅니다/);

  for (const [status, pattern] of [[401, /GEMINI_API_KEY/], [403, /GEMINI_API_KEY/], [404, /gemini-3.5-flash-lite/], [429, /무료 사용 한도/], [500, /가져오지 못했어요/]]) {
    ai = () => Response.json({ detail: 'nope' }, { status });
    const res = await post('/api/chat', chat);
    assert.equal(res.status, 502);
    assert.match(res.message, pattern);
  }
  ai = () => Response.json([{ error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } }], { status: 400 });
  assert.match((await post('/api/chat', chat)).message, /GEMINI_API_KEY/);
  assert.deepEqual(Object.keys(sent.body).sort(), ['max_tokens', 'messages', 'model', 'reasoning_effort']);
  const tried = [];
  ai = () => {
    tried.push(sent.body.model);
    return tried.length === 1
      ? Response.json({ error: { code: 503 } }, { status: 503 })
      : Response.json({ choices: [{ message: { content: '대신 답해요' } }] });
  };
  assert.equal((await post('/api/chat', chat)).data.reply, '대신 답해요');
  assert.deepEqual(tried, ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
  let calls = 0;
  ai = () => {
    if (++calls === 1) throw new DOMException('timed out', 'TimeoutError');
    return Response.json({ choices: [{ message: { content: '늦었지만 답해요' } }] });
  };
  assert.equal((await post('/api/chat', chat)).data.reply, '늦었지만 답해요');
  ai = () => Response.json({ choices: [{ message: { content: '' } }] });
  assert.equal((await post('/api/chat', chat)).status, 502);
});
