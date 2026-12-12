// ── Imports ─────────────────────────────────
// 설치할 패키지 없이 Node 내장 모듈만 쓴다 (Node 20.12 이상)
const http = require('http');
const fs = require('fs');
const path = require('path');

// ── Config ──────────────────────────────────
// 로컬: class/.env 또는 이 폴더의 .env / Vercel: 프로젝트 환경변수
for (const file of [path.join(__dirname, '.env'), path.join(__dirname, '../../.env')]) {
  try { process.loadEnvFile(file); } catch { /* 없으면 넘어간다 */ }
}
const API_KEY = (process.env.OPENWEATHER_API_KEY || '').trim();
const PORT = process.env.PORT || 3000;
const BASE = 'https://api.openweathermap.org/data/2.5';

const CITIES = {
  seoul: [37.5665, 126.978],
  incheon: [37.4563, 126.7052],
  gangneung: [37.7519, 128.8761],
  daejeon: [36.3504, 127.3845],
  daegu: [35.8714, 128.6014],
  gwangju: [35.1595, 126.8526],
  busan: [35.1796, 129.0756],
  jeju: [33.4996, 126.5312],
};

// ── In-memory cache (도시별 10분) ─────────────
const cache = new Map();
const CACHE_MS = 10 * 60 * 1000;

// ── OpenWeather ─────────────────────────────
async function call(endpoint, [lat, lon]) {
  const url = `${BASE}/${endpoint}?lat=${lat}&lon=${lon}&units=metric&appid=${API_KEY}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    const error = new Error(`OpenWeather ${endpoint} ${res.status}`);
    error.status = res.status;
    throw error;
  }
  return res.json();
}

const conditionOf = (id) => {
  if (id >= 200 && id < 600) return 'rain';
  if (id >= 600 && id < 700) return 'snow';
  if (id >= 700 && id < 800) return 'fog';
  if (id === 800) return 'sunny';
  return id <= 802 ? 'partly' : 'cloudy';
};

// 도시의 현지 시각 (offset: UTC와의 차이, 초)
const local = (unix, offset) => new Date((unix + offset) * 1000).toISOString();
const dateOf = (unix, offset) => local(unix, offset).slice(0, 10);
const timeOf = (unix, offset) => local(unix, offset).slice(11, 16);

function shape(now, forecast, air) {
  const offset = now.timezone;
  const entries = forecast.list.map((e) => ({
    unix: e.dt,
    date: dateOf(e.dt, offset),
    hour: Number(timeOf(e.dt, offset).slice(0, 2)),
    temp: e.main.temp,
    code: conditionOf(e.weather[0].id),
    pop: Math.round((e.pop || 0) * 100),
    night: e.sys.pod === 'n',
  }));

  const today = dateOf(now.dt, offset);
  const current = {
    temp: now.main.temp,
    feels: now.main.feels_like,
    code: conditionOf(now.weather[0].id),
    humidity: now.main.humidity,
    wind: Math.round(now.wind.speed * 10) / 10,
    night: now.weather[0].icon.endsWith('n'),
  };

  // 날짜별로 묶는다. 오늘은 현재 관측값도 포함한다
  const groups = new Map([[today, []]]);
  for (const e of entries) {
    if (!groups.has(e.date)) groups.set(e.date, []);
    groups.get(e.date).push(e);
  }

  const daily = [...groups]
    // 마지막 날처럼 3시간 값이 몇 개 없는 날은 최고·최저가 왜곡되므로 뺀다
    .filter(([date, list]) => date === today || list.length >= 6)
    .map(([date, list]) => {
      const temps = list.map((e) => e.temp);
      if (date === today) temps.push(current.temp);
      const noon = list.reduce((best, e) => (!best || Math.abs(e.hour - 13) < Math.abs(best.hour - 13) ? e : best), null);
      const wet = list.find((e) => e.code === 'snow') || list.find((e) => e.code === 'rain' && e.pop >= 50);
      return {
        date,
        code: date === today ? current.code : (wet || noon).code,
        hi: Math.max(...temps),
        lo: Math.min(...temps),
        pop: list.length ? Math.max(...list.map((e) => e.pop)) : entries[0].pop,
      };
    });

  return {
    observedAt: timeOf(now.dt, offset),
    current,
    hourly: [
      { key: now.dt, label: '지금', temp: current.temp, code: current.code, pop: entries[0].pop, night: current.night },
      ...entries.filter((e) => e.unix > now.dt).slice(0, 8)
        .map((e) => ({ key: e.unix, label: `${e.hour}시`, temp: e.temp, code: e.code, pop: e.pop, night: e.night })),
    ],
    daily,
    air: air ? { pm10: Math.round(air.list[0].components.pm10), pm25: Math.round(air.list[0].components.pm2_5) } : null,
    sunrise: timeOf(now.sys.sunrise, offset),
    sunset: timeOf(now.sys.sunset, offset),
  };
}

async function getWeather(id) {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;

  const coords = CITIES[id];
  const [now, forecast, air] = await Promise.all([
    call('weather', coords),
    call('forecast', coords),
    call('air_pollution', coords).catch(() => null), // 대기질만 실패하면 날씨는 보여준다
  ]);
  const data = shape(now, forecast, air);
  cache.set(id, { at: Date.now(), data });
  return data;
}

// ── Routes ──────────────────────────────────
function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

async function app(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (req.method !== 'GET') return send(res, 405, { success: false, message: 'GET만 지원해요' });

    if (url.pathname.endsWith('/api/weather')) {
      const id = url.searchParams.get('city') || '';
      if (!Object.hasOwn(CITIES, id)) return send(res, 400, { success: false, message: '지원하지 않는 도시예요' });
      if (!API_KEY) return send(res, 500, { success: false, message: '서버에 OPENWEATHER_API_KEY가 없어요' });
      return send(res, 200, { success: true, data: await getWeather(id) });
    }

    // 정적 파일은 index.html 하나만 내보낸다 (.env 같은 파일이 노출되지 않도록)
    if (url.pathname === '/' || url.pathname === '/index.html') {
      return send(res, 200, fs.readFileSync(path.join(__dirname, 'index.html')), 'text/html; charset=utf-8');
    }
    return send(res, 404, { success: false, message: 'Not found' });
  } catch (err) {
    console.error(err.message); // 요청 URL에는 키가 있으므로 메시지만 남긴다
    const message = err.status === 401 ? 'API 키가 거절됐어요 (새 키는 활성화에 시간이 걸려요)'
      : err.status === 429 ? '호출 한도를 넘었어요'
      : '날씨를 가져오지 못했어요';
    return send(res, 502, { success: false, message });
  }
}

// ── Startup & export ────────────────────────
if (require.main === module) {
  http.createServer(app).listen(PORT, '127.0.0.1', () => console.log(`Server running on http://localhost:${PORT}`));
}
module.exports = app;
