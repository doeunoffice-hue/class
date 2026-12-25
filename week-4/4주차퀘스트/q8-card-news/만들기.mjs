// 카드뉴스.md 대본을 읽어 cards.html을 만든다.
// 실행: node 만들기.mjs  →  그다음 Playwright로 cards.html의 카드 5장을 캡처한다.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const md = readFileSync(join(here, '카드뉴스.md'), 'utf8');

// "## 1장" 단위로 나누고 "- 키: 값" 줄만 읽는다 (참고·메모 줄은 카드에 넣지 않음).
const cards = [];
for (const block of md.split(/^## /m).slice(1)) {
  const m = block.match(/^(\d)장/);
  if (!m) continue;
  const card = { n: Number(m[1]) };
  for (const line of block.split('\n')) {
    const kv = line.match(/^- (작은 글|제목|본문|번호|마무리): (.+)$/);
    if (kv) card[kv[1]] = kv[2].trim();
  }
  cards.push(card);
}
if (cards.length !== 5) throw new Error(`카드가 ${cards.length}장입니다. 대본의 "## 1장" ~ "## 5장"을 확인하세요.`);

const esc = (s = '') => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  // 숫자와 단위(원, 세, 명)가 다른 줄로 갈라지지 않게 붙인다.
  .replace(/(\d[\d,]*(?:만|억)?) (원|세|명)/g, '$1&nbsp;$2');
// 제목 속 " / " 는 카드에서 줄바꿈이 된다.
const title = (s = '') => esc(s).split(/\s*\/\s*/).join('<br>');
// 문장마다 줄을 바꿔 휴대폰에서 읽기 쉽게 한다.
const sentences = (s = '') => esc(s).split(/(?<=[.!?요])\s+/).map(t => `<p>${t}</p>`).join('');
const dots = n => `<div class="dots">${[1, 2, 3, 4, 5].map(i => `<i class="${i === n ? 'on' : ''}"></i>`).join('')}</div>`;

function render(c) {
  if (c.n === 1) return `
<section class="card cover" id="card${c.n}">
  <div class="cover-text">
    <span class="pill">${esc(c['작은 글'])}</span>
    <h1>${title(c['제목'])}</h1>
    <div class="lead">${sentences(c['본문'])}</div>
  </div>
  <div class="swipe">옆으로 넘겨 보세요 →</div>
</section>`;
  if (c.n === 5) return `
<section class="card last" id="card${c.n}">
  <div class="sprig"></div>
  <h2>${title(c['제목'])}</h2>
  <div class="body">${sentences(c['본문'])}</div>
  <div class="save"><span class="bm"></span>${esc(c['마무리'])}</div>
  <div class="note">${esc(c['작은 글'])}</div>
  ${dots(5)}
</section>`;
  return `
<section class="card point" id="card${c.n}">
  <div class="num">${esc(c['번호'])}</div>
  <div class="kicker">놓치기 쉬운 것</div>
  <h2>${title(c['제목'])}</h2>
  <hr>
  <div class="body">${sentences(c['본문'])}</div>
  ${dots(c.n)}
</section>`;
}

const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<title>카드뉴스: 연말정산에서 놓치기 쉬운 것 3가지</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@700&display=block">
<style>
  :root { --cream:#F6EDDC; --paper:#FFF9EF; --ink:#3B2A1E; --soft:#7A6250; --accent:#C8643B; --gold:#E3B04B; --line:#E4D3B6; }
  * { box-sizing:border-box; margin:0; padding:0; }
  body { background:#d9cdb8; font-family:Pretendard, 'Apple SD Gothic Neo', sans-serif; color:var(--ink);
         padding:40px; }
  .card + .card { margin-top:40px; }
  .card { width:1080px; height:1350px; position:relative; overflow:hidden; background:var(--cream);
          word-break:keep-all; padding:120px 110px; }
  .card p { margin:0; }
  .dots { position:absolute; left:110px; bottom:96px; display:flex; gap:16px; }
  .dots i { width:16px; height:16px; border-radius:50%; background:var(--line); }
  .dots i.on { width:52px; border-radius:8px; background:var(--accent); }

  /* 1장 */
  .cover { background:linear-gradient(to bottom, rgba(246,237,220,.55) 0%, rgba(246,237,220,.35) 45%, rgba(246,237,220,0) 62%), url(cover-bg.png) center/cover no-repeat; padding-top:130px; }
  .cover-text { position:relative; }
  .pill { display:inline-block; font-size:40px; font-weight:700; color:var(--accent);
          border:4px solid var(--accent); border-radius:60px; padding:12px 36px; background:rgba(255,249,239,.85); }
  .cover h1 { font-family:'Gowun Batang', serif; font-weight:700; font-size:112px; line-height:1.28;
              letter-spacing:-2px; margin-top:56px; max-width:860px; }
  .lead { display:inline-block; font-size:46px; font-weight:600; color:var(--ink); margin-top:40px; line-height:1.5;
          background:rgba(255,249,239,.92); padding:12px 30px; border-radius:18px; }
  .swipe { position:absolute; right:110px; top:1200px; font-size:36px; font-weight:700; color:var(--ink);
           background:rgba(255,249,239,.92); padding:14px 30px; border-radius:40px; }

  /* 2~4장 */
  .point { background:var(--paper); }
  .point::after { content:''; position:absolute; right:-140px; bottom:-140px; width:520px; height:520px;
                  border-radius:50%; background:var(--cream); }
  .num { font-family:'Gowun Batang', serif; font-size:200px; line-height:1; color:var(--accent); font-weight:700; }
  .kicker { font-size:40px; font-weight:700; color:var(--soft); margin-top:36px; letter-spacing:2px; }
  .point h2 { font-size:96px; font-weight:800; line-height:1.25; letter-spacing:-2px; margin-top:22px; }
  .point hr { border:0; height:8px; width:120px; background:var(--gold); border-radius:4px; margin:56px 0 52px; }
  .body { font-size:52px; font-weight:500; line-height:1.6; position:relative; z-index:1; }
  .body p + p { margin-top:28px; color:var(--soft); }

  /* 5장 */
  .last { background:var(--cream); padding-top:200px; }
  .last h2 { font-family:'Gowun Batang', serif; font-size:96px; font-weight:700; line-height:1.3; letter-spacing:-2px; }
  .last .body { margin-top:56px; color:var(--soft); }
  .save { display:inline-flex; align-items:center; gap:26px; margin-top:80px; font-size:64px; font-weight:800;
          color:var(--paper); background:var(--accent); padding:30px 60px; border-radius:90px; }
  .bm { width:40px; height:54px; background:var(--paper); clip-path:polygon(0 0,100% 0,100% 100%,50% 74%,0 100%); }
  .note { position:absolute; left:110px; right:110px; bottom:150px; font-size:34px; font-weight:500; color:var(--soft); line-height:1.5; }
  .sprig { position:absolute; right:100px; bottom:250px; width:180px; height:180px; border-radius:50%;
           background:radial-gradient(circle at 35% 35%, var(--gold) 0 28%, transparent 29%),
                      radial-gradient(circle at 70% 55%, #D98A5C 0 18%, transparent 19%),
                      radial-gradient(circle at 40% 75%, var(--gold) 0 14%, transparent 15%); opacity:.75; }
</style>
</head>
<body>
${cards.map(render).join('\n')}
</body>
</html>
`;

writeFileSync(join(here, 'cards.html'), html);
console.log('cards.html 을 만들었어요 (카드 ' + cards.length + '장)');
