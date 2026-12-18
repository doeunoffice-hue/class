#!/usr/bin/env python3
"""골프여행 견적 계산·검증 도구 (표준 라이브러리만 사용)

  python3 quote.py calc  입력.json   인원별 금액 계산
  python3 quote.py check 일정.json   일정·금액 불일치 검사

JSON 형식은 ../references/trip-schema.md 에 있습니다.
핀콕골프(pincokgolf.com) 판매 상품만 견적 대상이라, 상품번호(product.tid)가 없으면 check가 오류를 냅니다.
오류(✖)가 하나라도 있으면 종료 코드 1을 돌려줍니다.
"""
import json
import re
import sys
from datetime import date, datetime

WEEK = "월화수목금토일"

# 도시별 시차(UTC+시간). 목록에 없는 도시는 JSON의 "tz"에 적습니다.
TZ = {
    "인천": 9, "서울": 9, "김포": 9,
    "가고시마": 9, "후쿠오카": 9, "오사카": 9, "도쿄": 9, "나리타": 9, "오키나와": 9,
    "나가사키": 9, "구마모토": 9, "미야자키": 9, "사가": 9, "오이타": 9, "삿포로": 9,
    "하이커우": 8, "해구": 8, "하이난": 8, "위해": 8, "웨이하이": 8, "칭다오": 8, "청도": 8,
    "상하이": 8, "베이징": 8, "북경": 8, "연길": 8, "심양": 8, "대련": 8, "다롄": 8,
    "타이베이": 8, "대만": 8, "세부": 8, "마닐라": 8, "클락": 8,
    "방콕": 7, "치앙마이": 7, "푸켓": 7, "파타야": 7, "다낭": 7, "하노이": 7, "호치민": 7, "나트랑": 7,
    "괌": 10, "사이판": 10,
}

errors, warns, oks = [], [], []
flight_rows = []  # check가 출력하는 항공 시간표


def err(topic, msg):
    errors.append((topic, msg))


def warn(topic, msg):
    warns.append((topic, msg))


def ok(topic, msg):
    oks.append((topic, msg))


def won(n):
    return f"{int(n):,}"


def tz_of(city, override):
    if city in override:
        return override[city]
    for name, h in TZ.items():
        if name in city or city in name:
            return h
    return None


def included(v):
    return v not in (None, "", "불포함")


# ───────────────────────── calc ─────────────────────────
def calc(d):
    nights = d["nights"]
    base = d["base_price"]
    single_pn = d.get("single_per_night", 0)
    twin_pax = d.get("twin_pax", 0)
    single_pax = d.get("single_pax", 0)
    extras = d.get("extras", [])
    extra_sum = sum(e.get("per_person", 0) for e in extras)

    twin = base + extra_sum
    single = base + single_pn * nights + extra_sum
    total = twin * twin_pax + single * single_pax
    pax = twin_pax + single_pax

    notes = []
    if not re.fullmatch(r"\d{5,}", str(d.get("product_tid") or "")):
        notes.append("⚠ 판매 상품 확인 전 계산입니다. product_tid(핀콕골프 상품번호)를 확인하세요.")
    ps = d.get("price_source")
    if ps == "list_min":
        notes.append("✖ 사이트의 '~원부터' 최저가는 견적 금액이 아닙니다. 출발일별 요금이나 담당자 확정 금액을 쓰세요.")
    elif ps not in ("departure_price", "manager"):
        notes.append("⚠ 기준 요금의 출처(price_source: departure_price 또는 manager)가 없습니다.")
    for n in notes:
        print(n)
    if notes:
        print()
    print("■ 금액 계산")
    print(f"  박수: {nights}박 / 인원: {pax}명 (2인 이상 1실 {twin_pax}명, 1인1실 {single_pax}명)")
    print(f"  기준 1인 요금: {won(base)}원" + (f" + 추가 {won(extra_sum)}원" if extra_sum else ""))
    for e in extras:
        print(f"    · {e.get('name', '추가')}: {won(e.get('per_person', 0))}원/인")
    if single_pax:
        print(f"  싱글 추가: {won(single_pn)}원 × {nights}박 = {won(single_pn * nights)}원/인")
    print()
    print("| 객실 | 인원 | 1인 요금 | 소계 |")
    print("|---|---|---|---|")
    if twin_pax:
        print(f"| 2인 이상 1실 | {twin_pax}명 | {won(twin)}원 | {won(twin * twin_pax)}원 |")
    if single_pax:
        print(f"| 1인1실(싱글) | {single_pax}명 | {won(single)}원 | {won(single * single_pax)}원 |")
    print(f"| **합계** | **{pax}명** | | **{won(total)}원** |")
    print()
    print("■ 카톡용 금액 줄")
    both = twin_pax and single_pax
    if twin_pax:
        print(f"금액{won(twin)}원/인 ({twin_pax}명)" + (" - 2인1실" if both else ""))
    if single_pax:
        print(f"금액{won(single)}원/인 ({single_pax}명)" + (" - 1인1실(싱글)" if both else ""))


# ───────────────────────── check ─────────────────────────
def parse_dt(s):
    return datetime.strptime(s, "%Y-%m-%d %H:%M")


STOP_HOTEL_WORDS = {"다른", "동급", "동급의", "시내", "현지", "본", "해당", "상기", "같은", "인근", "기준", "해당호텔"}


def _product(d):
    prod = d.get("product") or {}
    tid = str(prod.get("tid") or "")
    url = prod.get("url") or ""
    if url and not url.startswith("https://pincokgolf.com/"):
        err("상품", f"핀콕골프 사이트 주소가 아님: {url}")
    elif re.fullmatch(r"\d{5,}", tid):
        ok("상품", f"핀콕골프 상품번호 {tid} 기준")
    elif prod.get("source") == "user":
        warn("상품", "사이트에서 확인하지 못해 사용자 확인 기준으로 진행 (안내문 맨 위에 '사이트 미확인' 표기)")
    else:
        err("상품", "핀콕골프 판매 상품 근거(product.tid)가 없음 — 사이트에서 상품을 확인하거나 사용자에게 상품 주소를 요청")


def _notes(d):
    hotels = " ".join(d.get("hotels", []))
    for line in d.get("notes", []):
        text = line.strip()
        for token in re.findall(r"([가-힣A-Za-z0-9]{2,})\s?호텔", text):
            if hotels and token not in hotels and token not in STOP_HOTEL_WORDS:
                warn("문구", f"참고 사항에 일정에 없는 호텔 이름 '{token} 호텔': {text[:40]}…")
        if re.search(r"[은는을를이가의에로과와]$", text) and not text.endswith(("입니다", "습니다", "문의", "협의", "상의", "플레이")):
            warn("문구", f"문장이 끊긴 것 같음: '{text}'")


# ───────────────────────── 항공 ─────────────────────────
TIME_PAT = r"(?:[01]?\d|2[0-3]):[0-5]\d"
FLNO_PAT = r"(?:[A-Z]{2}|[A-Z]\d|\d[A-Z])"


def pad_time(s):
    """'9:05' → '09:05'. 24시간제 HH:MM이 아니면 None."""
    s = str(s or "").strip()
    if not re.fullmatch(TIME_PAT, s):
        return None
    h, m = s.split(":")
    return f"{int(h):02d}:{m}"


def minutes_of(t):
    h, m = t.split(":")
    return int(h) * 60 + int(m)


def hm(minutes):
    return f"{minutes // 60}:{minutes % 60:02d}"


def flight_fields(f):
    """편명·출발시간·도착시간을 나눈 형식(dep_date/dep_time …)으로 맞춘다. 옛 형식 'dep': 'YYYY-MM-DD HH:MM'도 받는다."""
    out = dict(f)
    for side in ("dep", "arr"):
        old = str(f.get(side) or "").split()
        if old:
            out.setdefault(f"{side}_time", old[-1])
            if len(old) == 2:
                out.setdefault(f"{side}_date", old[0])
    return out


def norm_no(no):
    return re.sub(r"\s", "", str(no or "")).upper()


def direction_of(f, i, n):
    if f.get("direction"):
        return f["direction"]
    if i == 0:
        return "가는 편"
    return "오는 편" if i == n - 1 else "연결편"


def check_flights(d, dep=None, ret=None):
    """편명·출발시간·도착시간을 따로 검사한다. 출발일이 없어도 시간 검사는 한다."""
    flights = [flight_fields(f) for f in d.get("flights", [])]
    if not flights:
        if d.get("flight_text"):
            warn("항공", "항공이 한 줄 글(flight_text)로만 있음 — flights에 편명·출발시간·도착시간을 나눠 적어야 시간을 검사할 수 있음")
        return
    tz_over = d.get("tz", {})
    code = re.match(rf"\s*\[({FLNO_PAT})[\s\]]", d.get("title", ""))
    for i, f in enumerate(flights):
        side_name = direction_of(f, i, len(flights))
        no, frm, to = f.get("no") or "", f.get("from") or "", f.get("to") or ""
        label = f"{side_name} {no or '(편명 없음)'} {frm}→{to}"
        if not no:
            warn("항공", f"{label}: 편명 확인 필요")
        elif not re.fullmatch(rf"{FLNO_PAT}\d{{1,4}}", norm_no(no)):
            warn("항공", f"{label}: 편명 '{no}' 형식 확인 (예: ZE651)")
        elif code and not norm_no(no).startswith(code.group(1)):
            warn("항공", f"{label}: 상품명 항공사는 {code.group(1)}인데 편명은 {no}")
        if not (frm and to):
            warn("항공", f"{label}: 출발지·도착지 확인 필요")

        times, bad = {}, False
        for side, word in (("dep", "출발시간"), ("arr", "도착시간")):
            raw = f.get(f"{side}_time")
            times[side] = pad_time(raw)
            if not raw:
                warn("항공", f"{label}: {word} 확인 필요")
            elif not times[side]:
                err("항공", f"{label}: {word} '{raw}'은(는) 24시간제 HH:MM이 아님")
                bad = True

        minutes = None
        tz_a, tz_b = tz_of(frm, tz_over) if frm else None, tz_of(to, tz_over) if to else None
        a, b = times["dep"], times["arr"]
        if a and b and (tz_a is None or tz_b is None):
            warn("항공", f"{label}: 시차를 모르는 도시라 이동시간 검사를 건너뜀 (JSON의 tz에 추가)")
        elif a and b:
            shift = (tz_b - tz_a) * 60
            dd, ad = f.get("dep_date"), f.get("arr_date")
            if dd and ad:
                minutes = int((parse_dt(f"{ad} {b}") - parse_dt(f"{dd} {a}")).total_seconds() / 60) - shift
            else:
                minutes = (minutes_of(b) - minutes_of(a) - shift) % 1440
                if (minutes_of(a) + minutes + shift) // 1440:
                    warn("항공", f"{label}: 도착이 출발 다음 날로 계산됨 ({a} → {b}) — 야간편이 맞는지 확인")
            if a == b and dd == ad:
                warn("항공", f"{label}: 출발·도착 시각이 {a}으로 같음 (항공 변경 후 시간 미수정 의심)")
            if minutes <= 0 or minutes > 18 * 60:
                err("항공", f"{label}: {a} → {b}의 이동시간 {hm(minutes % 1440)}이 비정상 (출발·도착이 바뀌지 않았는지 확인)")
                bad = True
            elif minutes < 45:
                warn("항공", f"{label}: 이동시간 {minutes}분은 너무 짧음")
            sm = f.get("stated_minutes")
            if sm is not None and sm != minutes:
                err("항공", f"{label}: 서류의 이동시간 {hm(sm)} ≠ 시차 반영 계산 {hm(minutes)}")
                bad = True
            if not bad:
                ok("항공", f"{label}: {a} 출발 → {b} 도착, 이동 {hm(minutes)}" + (" (서류 표기와 일치)" if sm is not None else ""))
        f["_dep"], f["_arr"], f["_minutes"] = a, b, minutes
        flight_rows.append((side_name, no, frm, f.get("dep_date"), a, to, f.get("arr_date"), b, minutes))

    first, last = flights[0], flights[-1]
    if dep and first.get("dep_date") and first["dep_date"] != dep.isoformat():
        err("항공", f"첫 항공 출발일 {first['dep_date']} ≠ 출발일 {dep}")
    if ret and last.get("arr_date") and last["arr_date"] != ret.isoformat():
        err("항공", f"마지막 항공 도착일 {last['arr_date']} ≠ 귀국일 {ret}")
    if len(flights) == 2:
        if first.get("to") and last.get("from") and first["to"] != last["from"]:
            warn("항공", f"가는 편 도착지({first['to']})와 오는 편 출발지({last['from']})가 다름")
        x, y = first["_minutes"], last["_minutes"]
        if x and y and abs(x - y) >= 60 and first.get("from") == last.get("to") and first.get("to") == last.get("from"):
            warn("항공", f"같은 구간인데 가는 편 {hm(x)} / 오는 편 {hm(y)} — 시간 오타 확인")
    check_flight_lines(d, flights)


def check_flight_lines(d, flights):
    """일정표 문구에 적힌 항공 시간이 항공 정보와 같은지 대조한다."""
    days = d.get("days") or d.get("itinerary") or []
    by_no = {norm_no(f.get("no")): f for f in flights if f.get("no")}
    first, last = flights[0], flights[-1]
    matched = wrong = 0
    for i, day in enumerate(days):
        n = day.get("day", i + 1)
        for line in day.get("schedule") or []:
            times = [pad_time(t) for t in re.findall(rf"(?<!\d){TIME_PAT}(?!\d)", line)]
            if not times:
                continue
            leaving, arriving = "출발" in line, "도착" in line
            # 'CC 18' 같은 글자는 편명이 아니므로, 띄어 쓴 편명은 숫자 3자리부터만 인정
            nos = [norm_no(x) for x in re.findall(rf"(?<![A-Za-z0-9])({FLNO_PAT}(?:\d{{2,4}}|\s\d{{3,4}}))(?![A-Za-z0-9])", line)]
            for x in nos:
                if x not in by_no:
                    err("항공", f"{n}일차 일정의 편명 {x}이(가) 항공 정보에 없음: '{line}'")
                    wrong += 1
            hits = [by_no[x] for x in nos if x in by_no]
            if hits:
                allowed = set()
                for f in hits:
                    if not (arriving and not leaving):
                        allowed.add(f["_dep"])
                    if not (leaving and not arriving):
                        allowed.add(f["_arr"])
                if None in allowed:
                    continue
                off = [t for t in times if t not in allowed]
                if off:
                    want = " / ".join(f"{f.get('no')} {f['_dep']}→{f['_arr']}" for f in hits)
                    err("항공", f"{n}일차 일정 '{line}'의 {', '.join(off)}이(가) 항공 정보({want})와 다름")
                    wrong += 1
                else:
                    matched += 1
                continue
            if nos or "공항" not in line or "호텔" in line or "이동" in line or leaving == arriving:
                continue
            f = None
            if arriving:
                if i <= 1 and first.get("to") and first["to"] in line:
                    f, want = first, first["_arr"]
                elif i == len(days) - 1 and last.get("to") and last["to"] in line:
                    f, want = last, last["_arr"]
            else:
                if i == 0 and first.get("from") and first["from"] in line:
                    f, want = first, first["_dep"]
                elif i >= len(days) - 2 and last.get("from") and last["from"] in line:
                    f, want = last, last["_dep"]
            if f is None or want is None:
                continue
            if want in times:
                matched += 1
            else:
                warn("항공", f"{n}일차 일정 '{line}'의 시간이 {f.get('no') or '항공'} {'도착' if arriving else '출발'}시간 {want}과 다름")
                wrong += 1
    if matched and not wrong:
        ok("항공", f"일정표에 적힌 항공 시간 {matched}건이 항공 정보와 일치")


def check_undated(d):
    """출발일·귀국일이 아직 없는 견적(상담 초기)용 검사: 날짜가 필요 없는 항목만 본다."""
    warn("날짜", "출발일·귀국일이 없어 날짜·요일 검사는 건너뜀, 항공 시간은 검사함 (날짜가 정해지면 다시 검사)")
    _product(d)
    title = d.get("title", "")
    nights = d.get("nights")
    m = re.search(r"(\d+)\s*박\s*(\d+)\s*일", title)
    days = d.get("days") or d.get("itinerary") or []
    if m and nights is not None:
        tn, td = int(m.group(1)), int(m.group(2))
        if (tn, td) != (nights, nights + 1):
            err("박수", f"상품명은 {tn}박{td}일인데 nights={nights}")
        else:
            ok("박수", f"상품명 {tn}박{td}일 = nights와 일치")
    if days and nights is not None:
        if len(days) != nights + 1:
            err("일정표", f"일정표는 {len(days)}일치인데 {nights}박이면 {nights + 1}일")
        else:
            ok("일정표", f"일정표 {len(days)}일치 = {nights}박{nights + 1}일")
    names = {"breakfast": "조식", "lunch": "중식", "dinner": "석식"}
    stated = d.get("includes_meals") or {}
    for key, label in names.items():
        got = sum(1 for day in days if included((day.get("meals") or {}).get(key)))
        want = stated.get(key)
        if want is not None:
            if got != want:
                err("식사", f"포함 내역에는 {label} {want}회인데 일정표에서 센 {label}은 {got}회")
            else:
                ok("식사", f"{label} {want}회 일치")
    pax, rooms = d.get("pax"), (d.get("pricing") or {}).get("rooms") or d.get("rooms") or []
    if pax is not None and rooms:
        s = sum(r.get("pax", 0) for r in rooms)
        (ok if s == pax else err)("인원", f"객실별 인원 합 {s}명 {'=' if s == pax else '≠'} 여행인원 {pax}명")
    check_flights(d)
    _notes(d)


def check(d):
    if not (d.get("depart_date") and d.get("return_date")):
        check_undated(d)
        return
    dep = date.fromisoformat(d["depart_date"])
    ret = date.fromisoformat(d["return_date"])
    nights = (ret - dep).days
    ndays = nights + 1
    tz_over = d.get("tz", {})

    # 0) 판매 상품 근거
    _product(d)

    # 1) 박수·일수
    title = d.get("title", "")
    m = re.search(r"(\d+)\s*박\s*(\d+)\s*일", title)
    if m:
        tn, td = int(m.group(1)), int(m.group(2))
        if (tn, td) != (nights, ndays):
            err("박수", f"상품명은 {tn}박{td}일인데 날짜로 계산하면 {nights}박{ndays}일 ({dep}~{ret})")
        else:
            ok("박수", f"상품명 {tn}박{td}일 = 날짜 계산과 일치")
    stated = d.get("stated")
    if stated:
        sn, sd = stated.get("nights"), stated.get("days")
        if sn is not None and sn != nights:
            err("박수", f"예약 정보에 {sn}박으로 적혀 있는데 날짜로는 {nights}박")
        if sd is not None and sd != ndays:
            err("박수", f"예약 정보에 {sd}일로 적혀 있는데 날짜로는 {ndays}일")

    # 2) 일정표 날짜·요일
    days = d.get("days") or d.get("itinerary") or []
    if days:
        if len(days) != ndays:
            err("일정표", f"일정표는 {len(days)}일치인데 날짜로는 {ndays}일")
        wd_bad = 0
        for i, day in enumerate(days):
            exp = date.fromordinal(dep.toordinal() + i)
            if day.get("date") and date.fromisoformat(day["date"]) != exp:
                err("일정표", f"{day.get('day', i + 1)}일차 날짜 {day['date']} (연속이면 {exp})")
            real = WEEK[date.fromisoformat(day["date"]).weekday()] if day.get("date") else None
            if day.get("weekday") and real and day["weekday"] != real:
                wd_bad += 1
                err("요일", f"{day['date']}은 {real}요일인데 {day['weekday']}요일로 적혀 있음")
        if not wd_bad and any(x.get("weekday") for x in days):
            ok("요일", "일정표 요일이 모두 달력과 일치")
    if dep.weekday() is not None and d.get("depart_weekday") and d["depart_weekday"] != WEEK[dep.weekday()]:
        err("요일", f"출발일 {dep}은 {WEEK[dep.weekday()]}요일")

    # 3) 객실·금액
    rooms = d.get("rooms", [])
    pax = d.get("pax")
    if rooms and pax is not None:
        s = sum(r.get("pax", 0) for r in rooms)
        if s != pax:
            err("인원", f"객실별 인원 합 {s}명 ≠ 여행인원 {pax}명")
        else:
            ok("인원", f"객실별 인원 합 {s}명 = 여행인원")
    room_txt = d.get("room_in_includes")
    if room_txt and rooms:
        want = set(re.findall(r"(\d)\s*인\s*1\s*실", room_txt))
        have = set()
        for r in rooms:
            have |= set(re.findall(r"(\d)\s*인\s*1\s*실", r.get("label", "")))
            if "싱글" in r.get("label", ""):
                have.add("1")
        if want and have and not want <= have:
            err("객실", f"포함 내역은 '{room_txt}'인데 예약 정보의 룸타입은 {', '.join(r['label'] for r in rooms)}")
        elif want:
            ok("객실", f"포함 내역 '{room_txt}'이(가) 룸타입과 일치")
    spn = d.get("single_per_night")
    if spn is not None and len(rooms) == 2 and all(r.get("price") for r in rooms):
        diff = abs(rooms[1]["price"] - rooms[0]["price"])
        if diff != spn * nights:
            err("금액", f"객실 간 요금 차이 {won(diff)}원 ≠ 싱글 {won(spn)}원 × {nights}박 = {won(spn * nights)}원")
        else:
            ok("금액", f"싱글 추가 {won(spn)}원 × {nights}박 = {won(diff)}원, 요금 차이와 일치")

    # 4) 식사 횟수
    stated_meals = d.get("includes_meals") or {}
    names = {"breakfast": "조식", "lunch": "중식", "dinner": "석식"}
    if days:
        for key, label in names.items():
            want = stated_meals.get(key)
            if want is None:
                continue
            got = sum(1 for day in days if included((day.get("meals") or {}).get(key)))
            if got != want:
                err("식사", f"포함 내역에는 {label} {want}회인데 일정표에서 센 {label}은 {got}회")
            else:
                ok("식사", f"{label} {want}회 일치")

    # 5) 골프 일정 중복 / 티업표
    sched = {}
    for day in days:
        seen = []
        for g in day.get("golf") or []:
            key = (g.get("course"), g.get("holes"), g.get("tee"))
            if key in seen:
                err("골프", f"{day.get('day')}일차에 같은 라운드({g.get('course')} {g.get('holes')}홀)가 두 번 적혀 있음")
            seen.append(key)
            sched[day["date"]] = g
    tee = d.get("tee_list")
    if tee is not None and days:
        tee_by_date = {t["date"]: t for t in tee}
        bad = False
        for dt_, t in sorted(tee_by_date.items()):
            if not (dep <= date.fromisoformat(dt_) <= ret):
                err("티업표", f"{dt_} 티업({t.get('course')})이 여행 기간({dep}~{ret}) 밖")
                bad = True
        for dt_, g in sorted(sched.items()):
            t = tee_by_date.get(dt_)
            if not t:
                err("티업표", f"일정표엔 {dt_} 라운드({g.get('course')})가 있는데 티업표에 없음")
                bad = True
                continue
            if t.get("holes") != g.get("holes"):
                # 티업표의 27홀은 '27홀 코스'라는 뜻일 수도 있어서 오류가 아닌 확인 사항으로 둔다
                warn("티업표", f"{dt_} 홀 수: 일정표 {g.get('holes')}홀 / 티업표 {t.get('holes')}홀 (코스 규모를 적은 거라면 무시)")
            if g.get("tee") and t.get("tee") and g["tee"] != t["tee"]:
                err("티업표", f"{dt_} 티업 시간: 일정표 {g['tee']} / 티업표 {t['tee']}")
                bad = True
        if not bad:
            ok("티업표", "티업표와 일정표의 날짜·홀 수·시간이 일치")

    # 6) 항공
    check_flights(d, dep, ret)

    # 7) 문구 점검
    _notes(d)


# ───────────────────────── 출력 ─────────────────────────
def report():
    if flight_rows:
        print("■ 항공 시간표 (항공사 안내·e티켓과 대조하세요)")
        print("| 구분 | 편명 | 출발지 | 출발시간 | 도착지 | 도착시간 | 이동시간 |")
        print("|---|---|---|---|---|---|---|")
        for side, no, frm, dd, a, to, ad, b, minutes in flight_rows:
            when_a = f"{dd[5:]} {a}" if dd and a else a or "확인 필요"
            when_b = f"{ad[5:]} {b}" if ad and b else b or "확인 필요"
            dur = hm(minutes) if minutes is not None and minutes > 0 else "-"
            print(f"| {side} | {no or '확인 필요'} | {frm} | {when_a} | {to} | {when_b} | {dur} |")
        print()
    for icon, title, rows in (("✖", "오류 (고친 뒤 보내세요)", errors), ("⚠", "확인 필요", warns), ("✔", "맞는 것", oks)):
        if not rows:
            continue
        print(f"{icon} {title} — {len(rows)}건")
        for topic, msg in rows:
            print(f"  [{topic}] {msg}")
        print()
    print(f"결과: 오류 {len(errors)}건 · 확인 {len(warns)}건 · 일치 {len(oks)}건")
    print("※ '출발/도착' 표기, 항공 변경 반영 여부, 말로 쓴 내용의 일치는 사람이 직접 읽어서 확인하세요.")


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in ("calc", "check"):
        print(__doc__)
        sys.exit(2)
    with open(sys.argv[2], encoding="utf-8") as fh:
        data = json.load(fh)
    if sys.argv[1] == "calc":
        calc(data)
        sys.exit(1 if data.get("price_source") == "list_min" else 0)
    else:
        check(data)
        report()
        sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
