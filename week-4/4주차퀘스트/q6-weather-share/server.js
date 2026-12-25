// 설치할 패키지 없이 Node 내장 모듈만 쓴다 (Node 20.12 이상)
const http = require('http');
const fs = require('fs');
const path = require('path');

// 로컬: class/.env / Vercel: 프로젝트 환경변수. 키는 이 파일 밖으로 나가지 않는다
try { process.loadEnvFile(path.join(__dirname, '../../../.env')); } catch { /* 없으면 넘어간다 */ }
const API_KEY = (process.env.OPENWEATHER_API_KEY || '').trim();
const PORT = process.env.PORT || 3600;

const PLACE = { name: '서대문구 연희동', lat: 37.5723, lon: 126.9308 };
const CACHE_MS = 10 * 60 * 1000;
let cache = null;

// ── 내 옷장 ─────────────────────────────────
// "영하", "0~10도", "23도 이상", "5도 이하" → [이상, 미만)
function parseRange(text) {
  const n = '(-?\\d+(?:\\.\\d+)?)\\s*도?';
  let m;
  if ((m = text.match(new RegExp(`${n}\\s*~\\s*${n}`)))) return [Number(m[1]), Number(m[2])];
  if ((m = text.match(new RegExp(`${n}\\s*이상`)))) return [Number(m[1]), Infinity];
  if ((m = text.match(new RegExp(`${n}\\s*(이하|미만)`)))) return [-Infinity, Number(m[1])];
  if (text.includes('영하')) return [-Infinity, 0];
  return null;
}

function parseCloset(markdown) {
  return markdown.split('\n').flatMap((line) => {
    const m = line.match(/^\s*[-*]\s*([^:：]+)[:：]\s*(.+)$/);
    const range = m && parseRange(m[2]);
    return range ? [{ name: m[1].trim(), from: range[0], to: range[1], dryOnly: /비·눈 피하기/.test(m[2]) }] : [];
  }).sort((a, b) => a.from - b.from);
}

const hasBatchim = (word) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0;
};
const eul = (word) => word + (hasBatchim(word) ? '을' : '를');
const eun = (word) => word + (hasBatchim(word) ? '은' : '는');

// 옷 이름에 든 낱말로 캐릭터가 입을 그림(images/looks/날씨-옷.svg)을 고른다
const LOOKS = [['패딩', 'padding'], ['양털', 'fleece'], ['가죽', 'leather'], ['코트', 'coat'], ['후드', 'hoodie'], ['반팔', 'tee']];
const lookOf = (name = '') => (LOOKS.find(([word]) => name.includes(word)) || [])[1] || null;

// wet: 비나 눈이 오는 날, worn: 앞날에 추천한 옷 이름들
function pickClothes(closet, temp, day = '오늘', wet = false, worn = []) {
  if (!closet.length) return { names: [], line: '내옷장.md에 옷을 적으면 여기서 골라 드려요.' };
  const matches = closet.filter((c) => temp >= c.from && temp < c.to);
  const dry = matches.filter((c) => !c.dryOnly);
  const usable = wet && dry.length ? dry : matches;
  if (usable.length) {
    const count = (c) => worn.filter((name) => name === c.name).length;
    const [best, other] = [...usable].sort((x, y) => count(x) - count(y)); // 같으면 더 따뜻한 옷
    return {
      names: [best.name],
      line: `${eun(day)} ${eul(best.name)} 입으세요.`,
      other: other ? `${other.name}도 잘 맞아요.` : '',
    };
  }
  // 옷장에 딱 맞는 옷이 없는 기온 (예: 18~23도)
  const cooler = closet.filter((c) => c.to <= temp).at(-1);
  const warmer = closet.find((c) => c.from > temp);
  if (cooler && warmer) {
    return { names: [warmer.name, cooler.name], line: `${eul(warmer.name)} 입고 ${eul(cooler.name)} 챙기세요.` };
  }
  const nearest = cooler || warmer;
  return { names: [nearest.name], line: `옷장에서 가장 가까운 ${eul(nearest.name)} 입으세요.` };
}

const isWet = (d) => d.code === 'rain' || d.code === 'snow' || d.pop >= 50;

// 날짜 순서대로 고르면서, 앞날에 입은 옷은 뒤로 미룬다
function dress(closet, days) {
  const worn = [];
  return days.map((d, i) => {
    const name = i === 0 ? '오늘' : i === 1 ? '내일' : `${Number(d.date.slice(8))}일`;
    const wear = pickClothes(closet, d.temp, name, isWet(d), worn);
    worn.push(...wear.names);
    return { ...d, wear: { ...wear, look: lookOf(wear.names[0]) }, umbrella: umbrella(d.code, d.pop, d.isToday) };
  });
}

function umbrella(code, pop, isNow = true) {
  if (isNow && (code === 'rain' || code === 'snow')) return { need: true, line: `지금 ${code === 'rain' ? '비가' : '눈이'} 와요. 우산을 챙기세요.` };
  if (pop >= 50) return { need: true, line: `강수확률이 ${pop}%예요. 우산을 챙기세요.` };
  return { need: false, line: `우산은 없어도 돼요. 강수확률 ${pop}%` };
}

// ── 날씨 ────────────────────────────────────
async function getJson(url, label) {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw Object.assign(new Error(`${label} ${res.status}`), { status: res.status });
  return res.json();
}
const openWeather = (endpoint) => getJson(
  `https://api.openweathermap.org/data/2.5/${endpoint}?lat=${PLACE.lat}&lon=${PLACE.lon}&units=metric&appid=${API_KEY}`,
  `OpenWeather ${endpoint}`,
);
// OpenWeather 무료 예보에는 이미 지난 시간이 없어서, 날짜별 최고·최저는 Open-Meteo(키 없음)에서 받는다
const dailyRange = () => getJson(
  `https://api.open-meteo.com/v1/forecast?latitude=${PLACE.lat}&longitude=${PLACE.lon}&daily=temperature_2m_max,temperature_2m_min&timezone=Asia%2FSeoul&forecast_days=6`,
  'Open-Meteo',
);

const conditionOf = (id) => {
  if (id >= 200 && id < 600) return 'rain';
  if (id >= 600 && id < 700) return 'snow';
  if (id >= 700 && id < 800) return 'fog';
  if (id === 800) return 'sunny';
  return id <= 802 ? 'partly' : 'cloudy';
};
const round1 = (v) => Math.round(v * 10) / 10 + 0;

const popOf = (e) => Math.round((e.pop || 0) * 100);

// 날짜별로 묶는다: 오늘은 지금 날씨, 다른 날은 낮(9~18시) 예보를 기준으로 한다
function shape(now, forecast, range) {
  const local = (unix) => new Date((unix + now.timezone) * 1000).toISOString();
  const dateOf = (unix) => local(unix).slice(0, 10);
  const hourOf = (unix) => Number(local(unix).slice(11, 13));
  const today = dateOf(now.dt);
  const list = forecast.list.filter((e) => e.dt > now.dt);
  const toHour = (e) => ({ hour: hourOf(e.dt), temp: Math.round(e.main.temp) + 0, code: conditionOf(e.weather[0].id), pop: popOf(e) });

  const build = (date, entries, main) => {
    const temps = [main.temp, ...entries.map((e) => e.main.temp)];
    const i = range ? range.daily.time.indexOf(date) : -1;
    if (i >= 0) temps.push(range.daily.temperature_2m_max[i], range.daily.temperature_2m_min[i]);
    return {
      date,
      ...main,
      temp: round1(main.temp),
      feels: round1(main.feels),
      hi: round1(Math.max(...temps)),
      lo: round1(Math.min(...temps)),
      wholeDay: i >= 0, // false면 최고·최저가 예보에 남은 시간 기준
    };
  };

  const rest = list.filter((e) => dateOf(e.dt) === today);
  const days = [build(today, rest, {
    isToday: true,
    temp: now.main.temp,
    feels: now.main.feels_like,
    code: conditionOf(now.weather[0].id),
    pop: Math.max(0, ...(rest.length ? rest : list.slice(0, 1)).map(popOf)),
    hourly: list.slice(0, 8).map(toHour),
  })];

  for (const date of new Set(list.map((e) => dateOf(e.dt)))) {
    const entries = list.filter((e) => dateOf(e.dt) === date);
    const daytime = entries.filter((e) => hourOf(e.dt) >= 9 && hourOf(e.dt) <= 18);
    if (date === today || daytime.length < 4) continue; // 낮 예보가 다 없는 마지막 날은 뺀다
    const average = (key) => daytime.reduce((sum, e) => sum + e.main[key], 0) / daytime.length;
    const codes = entries.filter((e) => popOf(e) >= 50).map((e) => conditionOf(e.weather[0].id));
    const noon = daytime.find((e) => hourOf(e.dt) >= 12);
    days.push(build(date, entries, {
      isToday: false,
      temp: average('temp'),
      feels: average('feels_like'),
      code: ['snow', 'rain'].find((c) => codes.includes(c)) || conditionOf(noon.weather[0].id),
      pop: Math.max(...entries.map(popOf)),
      hourly: entries.map(toHour),
    }));
  }
  return { place: PLACE.name, observedAt: local(now.dt).slice(11, 16), days };
}

async function getWeather() {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.data;
  const [now, forecast, range] = await Promise.all([
    openWeather('weather'),
    openWeather('forecast'),
    dailyRange().catch(() => null),
  ]);
  cache = { at: Date.now(), data: shape(now, forecast, range) };
  return cache.data;
}

// ── 응답 ────────────────────────────────────
function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

// 정해 둔 파일만 내보낸다 (.env 같은 파일이 노출되지 않도록)
const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
};
for (const weather of ['sunny', 'rain', 'snow']) {
  for (const file of [`images/${weather}.svg`, ...LOOKS.map(([, look]) => `images/looks/${weather}-${look}.svg`)]) {
    FILES[`/${file}`] = [file, 'image/svg+xml'];
  }
}

async function app(req, res) {
  try {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (req.method !== 'GET') return send(res, 405, { success: false, message: 'GET만 지원해요' });
    if (pathname === '/api/weather') {
      if (!API_KEY) return send(res, 500, { success: false, message: '서버에 날씨 키가 없어요' });
      const weather = await getWeather();
      const closet = parseCloset(fs.readFileSync(path.join(__dirname, '내옷장.md'), 'utf8'));
      return send(res, 200, {
        success: true,
        data: {
          ...weather,
          days: dress(closet, weather.days),
        },
      });
    }
    if (Object.hasOwn(FILES, pathname)) {
      const [file, type] = FILES[pathname];
      return send(res, 200, fs.readFileSync(path.join(__dirname, file)), type);
    }
    return send(res, 404, { success: false, message: 'Not found' });
  } catch (err) {
    console.error(err.message); // 요청 URL에는 키가 있으므로 메시지만 남긴다
    return send(res, 502, { success: false, message: '날씨를 가져오지 못했어요' });
  }
}

if (require.main === module) {
  http.createServer(app).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`));
}
module.exports = app;
module.exports.parseCloset = parseCloset;
module.exports.pickClothes = pickClothes;
module.exports.umbrella = umbrella;
module.exports.shape = shape;
module.exports.dress = dress;
