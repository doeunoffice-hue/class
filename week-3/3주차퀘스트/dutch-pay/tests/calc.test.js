const fs = require('fs');
const html = fs.readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
const { settle, buildMessage } = new Function(html.split('// @calc-start')[1].split('// @calc-end')[0] + '; return { settle, buildMessage };')();
let fail = 0;
const check = (n, ok) => { if (!ok) fail++; console.log(ok ? 'PASS' : 'FAIL', n); };
const T = (r) => JSON.stringify(r.transfers.map((t) => [t.from, t.to, t.amount]));
const abc = ['A', 'B', 'C'];
let r = settle(abc, [{ name: 'x', amount: 100000, payer: 'A', members: abc }]);
check('10만원 3명: 33,400원씩 송금', T(r) === JSON.stringify([['B', 'A', 33400], ['C', 'A', 33400]]));
check('결제자 부담 33,200원, 남는 200원', r.share.A === 33200 && r.share.B === 33400 && r.surplus.A === 200 && r.extras === 'A 200원');
const P = ['정실', '서실', '박실', '김실'], two = ['서실', '김실'];
r = settle(P, [{ name: 't', amount: 178000, payer: '서실', members: two }, { name: 'c', amount: 23000, payer: '김실', members: two }]);
check('현재 모임: 김실→서실 77,500, 남는 돈 없음', T(r) === JSON.stringify([['김실', '서실', 77500]]) && r.extras === '' && r.share.서실 === 100500);
r = settle(abc, [{ name: 'x', amount: 90000, payer: 'A', members: abc }]);
check('나누어떨어지면 그대로', r.share.A === 30000 && r.extras === '');
r = settle(abc, [{ name: 'x', amount: 100000, payer: 'A', members: ['B', 'C'] }]);
check('결제자 불참', T(r) === JSON.stringify([['B', 'A', 50000], ['C', 'A', 50000]]) && r.share.A === 0);
r = settle(abc, [{ name: 'x', amount: 33333, payer: 'A', members: ['A'] }]);
check('혼자 먹고 혼자 냄', !r.transfers.length && r.share.A === 33333 && r.extras === '');
r = settle(abc, [{ name: 'x', amount: 100000, payer: '', members: abc }]);
check('결제자 미선택: 1인 33,400 표시, 송금 없음', r.share.B === 33400 && !r.transfers.length && r.problems.length === 1);
let bad = 0, seed = 7; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
for (let k = 0; k < 5000; k++) {
  const people = P.slice(0, 1 + rnd(4));
  const items = Array.from({ length: 1 + rnd(4) }, () => ({ name: 'x', amount: 1 + rnd(500000), payer: people[rnd(people.length)], members: people.filter(() => rnd(2)) }));
  items.forEach((i) => { if (!i.members.length) i.members = [people[0]]; });
  const x = settle(people, items);
  const net = Object.fromEntries(people.map((p) => [p, x.paid[p]]));
  x.transfers.forEach((t) => { net[t.from] += t.amount; net[t.to] -= t.amount; });
  const fair = Object.fromEntries(people.map((p) => [p, items.reduce((s, i) => s + (i.members.includes(p) ? i.amount / i.members.length : 0), 0)]));
  const senders = new Set(x.transfers.map((t) => t.from));
  if (people.reduce((s, p) => s + x.share[p], 0) !== x.total
    || people.some((p) => net[p] !== x.share[p])
    || x.transfers.some((t) => t.amount % 100 !== 0 || t.amount <= 0)
    // 규칙을 결제 건별로 따로 계산한 값과 일치: 남이 낸 건은 올림 금액, 내가 낸 건은 나머지
    || people.some((p) => x.share[p] !== items.reduce((s, i) => {
      const each = Math.ceil(i.amount / i.members.length / 100) * 100;
      if (i.payer !== p) return s + (i.members.includes(p) ? each : 0);
      return s + i.amount - each * i.members.filter((m) => m !== p).length;
    }, 0))
    // 결제가 한 건이면 결제한 사람은 공평한 몫보다 더 내지 않는다
    || (items.length === 1 && x.share[items[0].payer] > fair[items[0].payer] + 1e-6)) bad++;
}
check('무작위 5000건: 합계·건별 규칙 일치, 송금은 100원 단위', bad === 0);
const items = [{ name: 'x', amount: 100000, payer: 'A', members: abc }];
const m = buildMessage({ title: 't', date: '', people: abc, items, result: settle(abc, items), accounts: {} });
check('문구에 규칙과 남는 돈', m.includes('※ 100원 단위로 올림, 남는 돈은 결제한 사람 몫 (A 200원)'));
process.exit(fail ? 1 : 0);
