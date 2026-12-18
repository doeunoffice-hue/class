#!/usr/bin/env python3
"""손님 전달용 견적서(HTML 한 파일) 만들기

  python3 make_html.py 견적.json 출력.html --xlsx 작성한견적.xlsx   엑셀에 적은 값·문구로 만든다 (--xlsx는 openpyxl 필요)
  python3 make_html.py 견적.json 출력.html                          JSON만으로 만든다
  --estimate   확정 요금이 아닐 때 필요. '예상 견적(확정 전)' 표시가 붙는다

원칙
- 손님에게 보여도 되는 칸만 쓴다. 확인 필요 목록, 시간 출처, 재확인 칸, 메모(memo)는 넣지 않는다.
- 출발일·요금을 모르면 지어내지 않고 '협의'·'별도 안내'로 적는다.
- check에서 오류(✖)가 나오면 만들지 않는다.
"""
import json
import sys
from datetime import date, datetime, time, timedelta
from html import escape

import quote  # 같은 폴더의 quote.py

WEEK = quote.WEEK
CONFIRMED_SOURCES = ("출발일별 요금", "담당자 확정", "departure_price", "manager")
MEALS = (("breakfast", "조식"), ("lunch", "중식"), ("dinner", "석식"))
SECTIONS = {"포함 내역": "inclusions", "불포함 내역": "exclusions", "참고 사항": "notes",
            "예약·잔금": "payment", "취소·환불 규정 (특별약관)": "cancellation"}


def fail(msg):
    sys.exit(f"✖ {msg}")


# ───────────────────────── 엑셀에서 읽기 ─────────────────────────
def text_of(v):
    return "" if v is None else str(v).strip()


def time_of(v):
    if isinstance(v, (datetime, time)):
        return v.strftime("%H:%M")
    if isinstance(v, timedelta):
        m = int(v.total_seconds() // 60)
        return f"{m // 60:02d}:{m % 60:02d}"
    return text_of(v) or None


def number_of(v, label):
    if v is None or v == "":
        return None
    if isinstance(v, (int, float)):
        return int(v)
    s = str(v).replace(",", "").replace("원", "").replace("명", "").strip()
    if not s.isdigit():
        fail(f"엑셀의 {label} 칸이 숫자가 아님: '{v}'")
    return int(s)


def apply_xlsx(d, path):
    """엑셀에 사람이 적거나 고친 값을 JSON 위에 덮어쓴다. 수식 칸은 읽지 않는다."""
    try:
        from openpyxl import load_workbook
    except ImportError:
        sys.exit("openpyxl이 필요합니다: pip install openpyxl")
    wb = load_workbook(path)
    ws = wb["견적"]
    if text_of(ws["A1"].value) != d["title"].strip():
        fail(f"엑셀과 JSON의 상품명이 다름: '{ws['A1'].value}' / '{d['title']}'")

    v = ws["B10"].value
    if isinstance(v, (datetime, date)):
        d["depart_date"] = v.strftime("%Y-%m-%d")
    elif text_of(v):
        try:
            d["depart_date"] = date.fromisoformat(text_of(v)).isoformat()
        except ValueError:
            fail(f"엑셀의 출발일(B10)을 날짜로 읽을 수 없음: '{v}' (예: 2027-01-17)")
    else:
        d["depart_date"] = None

    pr = d.setdefault("pricing", {})
    d["pax"] = number_of(ws["B14"].value, "상담 인원(B14)")
    pr["base_price"] = number_of(ws["B17"].value, "기준 요금(B17)")
    pr["price_source"] = text_of(ws["B18"].value) or None
    pr["single_per_night"] = number_of(ws["B19"].value, "싱글 추가요금(B19)")
    pr["extra_per_person"] = number_of(ws["B20"].value, "기타 추가요금(B20)") or 0
    old = pr.get("rooms") or []
    rooms = []
    for i, r in enumerate((24, 25)):
        room = dict(old[i]) if i < len(old) else {}
        room["label"] = text_of(ws[f"A{r}"].value)
        room["pax"] = number_of(ws[f"B{r}"].value, f"객실 인원(B{r})") or 0
        rooms.append(room)
    pr["rooms"] = rooms

    if "항공" in wb.sheetnames:
        h, flights, r = wb["항공"], [], 2
        while text_of(h[f"A{r}"].value) and not text_of(h[f"A{r}"].value).startswith("※"):
            f = {"direction": text_of(h[f"A{r}"].value), "airline": text_of(h[f"B{r}"].value),
                 "no": text_of(h[f"C{r}"].value) or None, "from": text_of(h[f"D{r}"].value),
                 "dep_time": time_of(h[f"F{r}"].value), "to": text_of(h[f"G{r}"].value),
                 "arr_time": time_of(h[f"I{r}"].value)}
            for col, key, word in (("K", "dep_time", "출발"), ("L", "arr_time", "도착")):
                again = time_of(h[f"{col}{r}"].value)
                if again and again != f[key]:
                    fail(f"{f['direction']} {word}시간이 재확인 시간과 다름: {f[key]} ≠ {again} (항공 시트를 먼저 바로잡으세요)")
            flights.append(f)
            r += 1
        d["flights"] = flights

    if "포함·불포함·참고" in wb.sheetnames:
        s, key, found = wb["포함·불포함·참고"], None, {k: [] for k in SECTIONS.values()}
        for row in range(1, s.max_row + 1):
            a, b = text_of(s[f"A{row}"].value), text_of(s[f"B{row}"].value)
            if a in SECTIONS:
                key = SECTIONS[a]
            elif key == "cancellation":
                if a and a != "통보 시점":
                    found[key].append([a, b])
            elif key and b:
                found[key].append(b)
        d.update(found)

    if "일정표" in wb.sheetnames:
        s, days = wb["일정표"], []
        memo = {x for day in d.get("itinerary", []) for x in day.get("memo", [])}
        for row in range(2, s.max_row + 1):
            head = text_of(s[f"A{row}"].value)
            if not head.endswith("일차"):
                continue
            meals = {}
            for line in text_of(s[f"E{row}"].value).splitlines():
                for key, label in MEALS:
                    if line.strip().startswith(label):
                        meals[key] = line.strip()[len(label):].strip(" -:") or None
            days.append({"day": int(head[:-2]), "lodging": text_of(s[f"D{row}"].value), "meals": meals,
                         "schedule": [x.strip() for x in text_of(s[f"F{row}"].value).splitlines()
                                      if x.strip() and x.strip() not in memo]})
        d["itinerary"] = days
        d.pop("days", None)
    return d


# ───────────────────────── 계산 ─────────────────────────
def prices(d):
    """객실별 금액. 모르는 값은 None으로 두고 화면에서 '별도'로 적는다."""
    pr = d.get("pricing", {})
    base, extra = pr.get("base_price"), pr.get("extra_per_person") or 0
    single_pn = pr.get("single_per_night")
    rows, total, single_open = [], 0, False
    for i, room in enumerate(pr.get("rooms", [])):
        pax = room.get("pax") or 0
        if not pax:
            continue
        is_single = i == 1 or "싱글" in room.get("label", "")
        per = None if base is None else base + extra
        unknown = is_single and single_pn is None
        if per is not None and is_single and single_pn is not None:
            per += single_pn * d["nights"]
        single_open = single_open or unknown
        sub = None if per is None else per * pax
        total += sub or 0
        rows.append({"label": room.get("label", ""), "pax": pax, "per": per, "sub": sub,
                     "unknown": unknown, "suffix": room.get("money_suffix", "")})
    return rows, (None if base is None or not rows else total), single_open


# ───────────────────────── HTML ─────────────────────────
def won(n):
    return f"{n:,}원"


def day_label(dt):
    return f"{dt.year}년 {dt.month}월 {dt.day}일({WEEK[dt.weekday()]})"


def flight_cards(d, depart):
    cards = []
    flights = [quote.flight_fields(f) for f in d.get("flights", [])]
    for i, f in enumerate(flights):
        a, b = quote.pad_time(f.get("dep_time")), quote.pad_time(f.get("arr_time"))
        frm, to = f.get("from", ""), f.get("to", "")
        tz_a, tz_b = (quote.tz_of(c, d.get("tz", {})) if c else None for c in (frm, to))
        dur, offset = "", 0
        if a and b and tz_a is not None and tz_b is not None:
            shift = (tz_b - tz_a) * 60
            m = (quote.minutes_of(b) - quote.minutes_of(a) - shift) % 1440
            offset = (quote.minutes_of(a) + m + shift) // 1440
            dur = f"{m // 60}시간 {m % 60:02d}분" if m >= 60 else f"{m}분"
        side = quote.direction_of(f, i, len(flights))
        when = ""
        if depart:
            if i == 0:
                when = day_label(depart)
            elif i == len(flights) - 1:
                when = day_label(depart + timedelta(days=d["nights"] - offset))
        no = " ".join(x for x in (f.get("airline"), f.get("no")) if x) or "편명 추후 안내"
        cards.append(f"""<div class="flight">
  <div class="flight-top"><span class="tag">{escape(side)}</span><strong>{escape(no)}</strong><span class="muted">{escape(when)}</span></div>
  <div class="route">
    <div><b>{a or "미정"}</b><span>{escape(frm)} 출발</span></div>
    <div class="line"><span>{dur}</span></div>
    <div class="end"><b>{b or "미정"}{"<sup>+1</sup>" if offset > 0 else ""}</b><span>{escape(to)} 도착</span></div>
  </div>
</div>""")
    return "\n".join(cards)


def day_cards(d, depart):
    cards = []
    for i, day in enumerate(d.get("itinerary") or d.get("days") or []):
        n = day.get("day", i + 1)
        dt = day_label(depart + timedelta(days=n - 1)) if depart else ""
        chips = []
        for key, label in MEALS:
            v = (day.get("meals") or {}).get(key)
            if v:
                on = quote.included(v)
                chips.append(f'<span class="chip{"" if on else " off"}">{label} {escape(str(v))}</span>')
        lines = "".join(f"<li>{escape(x)}</li>" for x in day.get("schedule", []))
        stay = f'<div class="stay">숙소 · {escape(day["lodging"])}</div>' if day.get("lodging") else ""
        cards.append(f"""<div class="day">
  <div class="day-head"><span class="num">{n}일차</span><span class="muted">{dt}</span></div>
  <ul>{lines}</ul>
  <div class="chips">{"".join(chips)}</div>{stay}
</div>""")
    return "\n".join(cards)


def bullet_list(items, cls):
    return f'<ul class="{cls}">' + "".join(f"<li>{escape(str(x).lstrip('*·• ').strip())}</li>" for x in items) + "</ul>"


def section(title, body):
    return f"<section><h2>{title}</h2>\n{body}\n</section>" if body.strip() else ""


CSS = """
:root{--green:#14513f;--green-soft:#e8f1ed;--ink:#1d2321;--muted:#6b7672;--line:#e3e7e4;--bg:#f4f3ee;--warn:#8a4b00;--warn-bg:#fff4df}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--ink);font:15px/1.65 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Pretendard","Noto Sans KR","Malgun Gothic",sans-serif;word-break:keep-all;overflow-wrap:break-word}
.sheet{max-width:760px;margin:0 auto;background:#fff;min-height:100vh}
header{background:var(--green);color:#fff;padding:28px 24px 26px}
.brand{display:flex;justify-content:space-between;gap:12px;font-size:13px;letter-spacing:.04em;opacity:.85;margin-bottom:18px}
.badge{display:inline-block;background:#fff;color:var(--green);border-radius:999px;padding:2px 12px;font-size:12px;font-weight:700;margin-bottom:10px}
.badge.est{background:var(--warn-bg);color:var(--warn)}
h1{font-size:22px;line-height:1.4;font-weight:800}
.summary{display:grid;grid-template-columns:repeat(2,1fr);gap:1px;background:var(--line);border-bottom:1px solid var(--line)}
.summary div{background:#fff;padding:14px 24px}
.summary span{display:block;color:var(--muted);font-size:12px}
.summary b{font-size:16px}
.notice{margin:20px 24px 0;background:var(--warn-bg);color:var(--warn);border-radius:10px;padding:14px 16px;font-size:13.5px}
section{padding:28px 24px 0}
h2{font-size:17px;color:var(--green);border-bottom:2px solid var(--green);padding-bottom:6px;margin-bottom:14px}
.row{display:flex;justify-content:space-between;gap:16px;padding:12px 2px;border-bottom:1px solid var(--line)}
.row .amt{text-align:right;font-variant-numeric:tabular-nums;font-weight:700;white-space:nowrap}
.row small{display:block;color:var(--muted);font-weight:400;font-size:12.5px}
.total{display:flex;justify-content:space-between;align-items:center;gap:12px;background:var(--green-soft);border-radius:10px;padding:16px 18px;margin-top:14px}
.total b{font-size:26px;color:var(--green);font-variant-numeric:tabular-nums;white-space:nowrap}
.total div:last-child{text-align:right}
.total small,.foot-note{display:block;color:var(--muted);font-size:12.5px}
.foot-note{margin-top:8px}
.flight,.day{border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin-bottom:10px}
.flight-top,.day-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:10px}
.tag,.num{background:var(--green);color:#fff;border-radius:6px;padding:1px 9px;font-size:12.5px;font-weight:700}
.muted{color:var(--muted);font-size:12.5px;margin-left:auto}
.route{display:flex;align-items:center;gap:12px}
.route b{display:block;font-size:24px;line-height:1.2;font-variant-numeric:tabular-nums}
.route sup{font-size:12px}
.route span{color:var(--muted);font-size:12.5px}
.route .line{flex:1;text-align:center;border-bottom:1px dashed #b7c3be;padding-bottom:4px}
.route .end{text-align:right}
.day ul,.plain{list-style:none}
.day li{position:relative;padding-left:16px}
.day li::before{content:"";position:absolute;left:2px;top:.72em;width:6px;height:6px;border-radius:50%;background:var(--green)}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.chip{background:var(--green-soft);color:var(--green);border-radius:6px;padding:1px 8px;font-size:12.5px}
.chip.off{background:#f1f1f1;color:#7a807e}
.stay{margin-top:8px;font-size:13px;color:var(--muted)}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.box{border:1px solid var(--line);border-radius:12px;padding:14px 16px}
.box h3{font-size:14px;margin-bottom:8px}
.yes,.no,.dots{list-style:none;font-size:14px}
.yes li,.no li,.dots li{position:relative;padding-left:20px;margin-bottom:4px}
.yes li::before{content:"✓";position:absolute;left:0;color:var(--green);font-weight:800}
.no li::before{content:"✕";position:absolute;left:0;color:#b0503f}
.dots li{color:#3d4542;font-size:13.5px;padding-left:14px}
.dots li::before{content:"·";position:absolute;left:2px;font-weight:800}
table{width:100%;border-collapse:collapse;font-size:13.5px}
th,td{border-bottom:1px solid var(--line);padding:8px 6px;text-align:left;vertical-align:top}
th{background:var(--green-soft);color:var(--green)}
td:first-child{width:34%;font-weight:600}
footer{margin-top:32px;padding:22px 24px 30px;background:var(--bg);color:var(--muted);font-size:13px;text-align:center}
footer b{display:block;color:var(--green);font-size:15px}
a{color:var(--green)}
@media (max-width:520px){.cols{grid-template-columns:1fr}.summary div{padding:12px 16px}header,section,footer{padding-left:16px;padding-right:16px}.notice{margin-left:16px;margin-right:16px}.total b{font-size:22px}}
@page{size:A4;margin:12mm}
@media print{body{background:#fff;font-size:12.5px;-webkit-print-color-adjust:exact;print-color-adjust:exact}.sheet{max-width:none;min-height:0}.flight,.day,.box,.row,.total,.notice,tr{break-inside:avoid}h2,h3{break-after:avoid}.cols{grid-template-columns:1fr 1fr}}
"""


def render(d, estimate):
    depart = date.fromisoformat(d["depart_date"]) if d.get("depart_date") else None
    nights = d["nights"]
    rows, total, single_open = prices(d)
    badge = '<span class="badge est">예상 견적 · 확정 전</span>' if estimate else '<span class="badge">견적서</span>'

    if depart:
        when = [("출발", day_label(depart)), ("도착", day_label(depart + timedelta(days=nights)))]
    else:
        window = d.get("depart_window")
        when = [("출발일", "협의 후 확정"), ("출발 가능 기간", window or "담당자 안내")]
    rooms_text = ", ".join(f"{r['label']} {r['pax']}명" for r in rows) or "협의"
    pax = d.get("pax")
    cells = when + [("여행 기간", f"{nights}박 {nights + 1}일"), ("인원", f"{pax}명" if pax else "협의")]
    summary = "".join(f"<div><span>{k}</span><b>{escape(str(v))}</b></div>" for k, v in cells)

    notice = ""
    if estimate:
        notice = ('<div class="notice"><strong>예상 견적입니다.</strong> 아래 금액은 확정 요금이 아니며 '
                  '출발일, 객실 구성, 항공 좌석 상황에 따라 달라질 수 있습니다. 확정 금액은 담당자가 다시 안내해 드립니다.</div>')

    body = []
    for r in rows:
        plus = " + 싱글 추가요금" if r["unknown"] else ""
        per = "별도 안내" if r["per"] is None else won(r["per"]) + plus
        suffix = f" {r['suffix'].strip()}" if r["suffix"] else ""
        sub = "별도 안내" if r["sub"] is None else won(r["sub"])
        small = "<small>+ 싱글 추가요금 별도</small>" if r["unknown"] and r["sub"] is not None else ""
        body.append(f'<div class="row"><div><strong>{escape(r["label"])}</strong> · {r["pax"]}명'
                    f'<small>1인 {escape(per + suffix)}</small></div><div class="amt">{sub}{small}</div></div>')
    note = "싱글 추가요금 별도" if single_open else ""
    body.append(f'<div class="total"><div><strong>{"예상 합계" if estimate else "총 금액"}</strong>'
                f'<small>{escape(rooms_text)}</small></div><div><b>{"별도 안내" if total is None else won(total)}</b>'
                f'{"<small>" + note + "</small>" if note else ""}</div></div>')
    extra = d.get("pricing", {}).get("not_in_total") or []
    if extra:
        body.append('<span class="foot-note">원화 합계에 포함되지 않은 비용: ' + escape(" / ".join(extra)) + "</span>")

    cols = ""
    if d.get("inclusions") or d.get("exclusions"):
        cols = (f'<div class="cols"><div class="box"><h3>포함 내역</h3>{bullet_list(d.get("inclusions", []), "yes")}</div>'
                f'<div class="box"><h3>불포함 내역</h3>{bullet_list(d.get("exclusions", []), "no")}</div></div>')
    cancel = ""
    if d.get("cancellation"):
        cancel = "<table><tr><th>통보 시점</th><th>취소 비용</th></tr>" + "".join(
            f"<tr><td>{escape(str(a))}</td><td>{escape(str(b))}</td></tr>" for a, b in d["cancellation"]) + "</table>"
    url = (d.get("product") or {}).get("url", "")
    link = f'<a href="{escape(url)}">상품 상세 보기</a><br>' if url.startswith("https://pincokgolf.com/") else ""

    parts = [
        section("요금 안내", "".join(body)),
        section("항공 일정", flight_cards(d, depart) + ('<span class="foot-note">현지 시각 기준이며 항공사 사정에 따라 변경될 수 있습니다.</span>' if d.get("flights") else "")),
        section("포함 · 불포함", cols),
        section("여행 일정", day_cards(d, depart)),
        section("참고 사항", bullet_list(d["notes"], "dots") if d.get("notes") else ""),
        section("예약 · 잔금", bullet_list(d["payment"], "dots") if d.get("payment") else ""),
        section("취소 · 환불 규정", cancel),
    ]
    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>핀콕골프 {"예상 " if estimate else ""}견적서 · {escape(d["title"])}</title>
<style>{CSS}</style>
</head>
<body>
<main class="sheet">
<header>
  <div class="brand"><span>여행을 아는 핀콕골프</span><span>작성일 {date.today():%Y.%m.%d}</span></div>
  {badge}
  <h1>{escape(d["title"])}</h1>
</header>
<div class="summary">{summary}</div>
{notice}
{"".join(parts)}
<footer><b>핀콕골프</b>{link}궁금한 점은 담당자에게 카톡으로 남겨 주세요.</footer>
</main>
</body>
</html>
"""


def main():
    argv = sys.argv[1:]
    xlsx = None
    if "--xlsx" in argv:
        i = argv.index("--xlsx")
        if i + 1 >= len(argv):
            fail("--xlsx 뒤에 엑셀 파일 경로가 필요합니다")
        xlsx = argv[i + 1]
        del argv[i:i + 2]
    args = [a for a in argv if not a.startswith("--")]
    if len(args) != 2:
        print(__doc__)
        sys.exit(2)
    with open(args[0], encoding="utf-8") as fh:
        d = json.load(fh)
    if xlsx:
        d = apply_xlsx(d, xlsx)

    pr = d.get("pricing", {})
    estimate = not (pr.get("base_price") is not None and pr.get("price_source") in CONFIRMED_SOURCES)
    if estimate and "--estimate" not in argv:
        fail("확정 요금이 아닙니다 (요금 출처가 '출발일별 요금'이나 '담당자 확정'이 아님). "
             "확정 금액을 넣거나, 손님에게 '예상 견적'으로 보낼 때만 --estimate를 붙이세요.")

    quote.check(d)
    if quote.errors:
        for topic, msg in quote.errors:
            print(f"✖ [{topic}] {msg}")
        fail("오류가 있어 손님용 견적서를 만들지 않았습니다. 고친 뒤 다시 실행하세요.")

    with open(args[1], "w", encoding="utf-8") as fh:
        fh.write(render(d, estimate))
    print(f"저장: {args[1]}  ({'예상 견적' if estimate else '견적서'}{', 엑셀 값 반영' if xlsx else ''})")
    for topic, msg in quote.warns:
        print(f"  ⚠ [{topic}] {msg}")


if __name__ == "__main__":
    main()
