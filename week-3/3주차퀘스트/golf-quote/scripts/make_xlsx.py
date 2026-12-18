#!/usr/bin/env python3
"""견적 JSON → 엑셀(.xlsx) 변환 (openpyxl 필요: pip install openpyxl)

  python3 make_xlsx.py 견적.json 출력.xlsx            내부 확인용 (확인 필요 시트 포함)
  python3 make_xlsx.py 견적.json 출력.xlsx --customer  손님 전달용 (내부 시트·메모 제외)

원칙
- 모르는 값(출발일, 요금)은 빈 노란 칸으로 둔다. 지어서 채우지 않는다.
- 금액·도착일·요일·일정 날짜는 모두 수식이라, 노란 칸을 채우면 자동 계산된다.
- JSON 형식은 ../references/trip-schema.md 의 "엑셀 내보내기" 절을 본다.
"""
import json
import sys
from datetime import date, time

from quote import direction_of, flight_fields, pad_time, tz_of  # 같은 폴더의 quote.py

try:
    from openpyxl import Workbook
    from openpyxl.formatting.rule import FormulaRule
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.worksheet.datavalidation import DataValidation
except ImportError:
    sys.exit("openpyxl이 필요합니다: pip install openpyxl")

FONT = "맑은 고딕"
BLUE = "0000FF"
F_BASE = Font(name=FONT, size=10)
F_BOLD = Font(name=FONT, size=10, bold=True)
F_TITLE = Font(name=FONT, size=14, bold=True)
F_GRAY = Font(name=FONT, size=9, color="666666")
F_INPUT = Font(name=FONT, size=10, color=BLUE)
F_HEAD = Font(name=FONT, size=10, bold=True, color="FFFFFF")
FILL_HEAD = PatternFill("solid", start_color="1F4E78")
FILL_SEC = PatternFill("solid", start_color="D9E1F2")
FILL_IN = PatternFill("solid", start_color="FFFF00")
FILL_TOTAL = PatternFill("solid", start_color="F2F2F2")
THIN = Side(style="thin", color="BFBFBF")
BOX = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
WRAP = Alignment(wrap_text=True, vertical="top")
CENTER = Alignment(horizontal="center", vertical="center", wrap_text=True)
WON = '#,##0"원"'
DATE = "yyyy-mm-dd"
WD = '"월","화","수","목","금","토","일"'


def put(ws, ref, value=None, font=F_BASE, fill=None, fmt=None, align=None, border=True):
    c = ws[ref]
    if value is not None:
        c.value = value
    c.font = font
    if fill:
        c.fill = fill
    if fmt:
        c.number_format = fmt
    c.alignment = align or Alignment(vertical="center", wrap_text=True)
    if border:
        c.border = BOX
    return c


def inp(ws, ref, value=None, fmt=None):
    """입력 칸: 파란 글씨 + 노란 바탕"""
    return put(ws, ref, value, F_INPUT, FILL_IN, fmt)


def section(ws, row, text, last="E"):
    ws.merge_cells(f"A{row}:{last}{row}")
    put(ws, f"A{row}", text, F_BOLD, FILL_SEC, border=False)


def head(ws, row, labels):
    for i, t in enumerate(labels):
        put(ws, f"{chr(65 + i)}{row}", t, F_HEAD, FILL_HEAD, align=CENTER)


def weekday_formula(cell):
    return f'=IF({cell}="","",CHOOSE(WEEKDAY({cell},2),{WD}))'


def to_date(s):
    return date.fromisoformat(s) if s else None


def to_time(s, label):
    t = pad_time(s)
    if s and not t:
        print(f"⚠ {label} '{s}'은(는) HH:MM이 아니라서 빈 칸으로 둠", file=sys.stderr)
    return time(*map(int, t.split(":"))) if t else None


def flight_sheet(wb, d, flights, customer):
    """항공 시트: 편명·출발시간·도착시간을 칸마다 나누고, 다시 확인한 시간과 대조한다."""
    ws = wb.create_sheet("항공")
    labels = ["구분", "항공사", "편명", "출발지", "출발일", "출발시간", "도착지", "도착일", "도착시간", "이동시간"]
    widths = [10, 14, 10, 12, 13, 10, 12, 13, 10, 10]
    if not customer:
        labels += ["재확인 출발시간", "재확인 도착시간", "검토 결과", "시간 출처"]
        widths += [16, 16, 18, 34]
    for i, (t, w) in enumerate(zip(labels, widths)):
        ws.column_dimensions[chr(65 + i)].width = w
    head(ws, 1, labels)
    tv = DataValidation(type="time", operator="between", formula1="0", formula2="0.999988", allow_blank=True,
                        showErrorMessage=True, errorTitle="시간 형식", error="15:35처럼 24시간제로 입력하세요.")
    ws.add_data_validation(tv)
    cell = (lambda ref, v, fmt=None: put(ws, ref, v, fmt=fmt, align=CENTER)) if customer else (lambda ref, v, fmt=None: inp(ws, ref, v, fmt))
    for i, f in enumerate(flights):
        r = i + 2
        side = direction_of(f, i, len(flights))
        a, b = (tz_of(f[k], d.get("tz", {})) if f.get(k) else None for k in ("from", "to"))
        known = a is not None and b is not None
        shift = (b - a) * 60 if known else 0
        both = f'OR(F{r}="",I{r}="")'
        dur_min = f"MOD(ROUND((I{r}-F{r})*1440-({shift}),0),1440)"
        offset = f"IF({both},0,INT((ROUND(F{r}*1440,0)+{dur_min}+({shift}))/1440))"
        put(ws, f"A{r}", side, F_BOLD, align=CENTER)
        put(ws, f"B{r}", f.get("airline", ""), align=CENTER)
        cell(f"C{r}", f.get("no") or None)
        put(ws, f"D{r}", f.get("from", ""), align=CENTER)
        if f.get("dep_date"):
            cell(f"E{r}", to_date(f["dep_date"]), DATE)
        elif i == 0:
            put(ws, f"E{r}", '=IF(견적!$B$10="","",견적!$B$10)', fmt=DATE, align=CENTER)
        elif i == len(flights) - 1:
            put(ws, f"E{r}", f'=IF(견적!$B$11="","",견적!$B$11-{offset})', fmt=DATE, align=CENTER)
        else:
            cell(f"E{r}", None, DATE)
        cell(f"F{r}", to_time(f.get("dep_time"), f"{side} 출발시간"), "hh:mm")
        put(ws, f"G{r}", f.get("to", ""), align=CENTER)
        put(ws, f"H{r}", f'=IF(E{r}="","",E{r}+{offset})', fmt=DATE, align=CENTER)
        cell(f"I{r}", to_time(f.get("arr_time"), f"{side} 도착시간"), "hh:mm")
        put(ws, f"J{r}", f'=IF({both},"확인 필요",{dur_min}/1440)' if known else "시차 확인", fmt="h:mm", align=CENTER)
        tv.add(f"F{r}")
        tv.add(f"I{r}")
        if not customer:
            inp(ws, f"K{r}", None, "hh:mm")
            inp(ws, f"L{r}", None, "hh:mm")
            tv.add(f"K{r}")
            tv.add(f"L{r}")
            put(ws, f"M{r}", f'=IF({both},"시간 확인 필요",IF(OR(AND(K{r}<>"",ROUND(K{r}*1440,0)<>ROUND(F{r}*1440,0)),AND(L{r}<>"",ROUND(L{r}*1440,0)<>ROUND(I{r}*1440,0))),"불일치: 확인",IF(OR(K{r}="",L{r}=""),"재확인 전","일치")))', F_BOLD, align=CENTER)
            put(ws, f"N{r}", f.get("source", "확인 필요"), F_GRAY)
        ws.row_dimensions[r].height = 30
    last = len(flights) + 1
    if not customer:
        rng = f"M2:M{last}"
        ws.conditional_formatting.add(rng, FormulaRule(formula=['ISNUMBER(SEARCH("불일치",M2))'], fill=PatternFill("solid", start_color="F4B6B6", end_color="F4B6B6")))
        ws.conditional_formatting.add(rng, FormulaRule(formula=['M2="일치"'], fill=PatternFill("solid", start_color="C6EFCE", end_color="C6EFCE")))
        for k, text in enumerate((
                "※ 항공사 홈페이지·e티켓에서 본 시간을 '재확인' 칸에 넣으면 일치 여부가 표시됩니다. 시간은 모두 현지 시각입니다.",
                "※ 시간을 고치면 견적 시트의 항공 줄과 이 시트의 이동시간은 자동 반영됩니다. 일정표 시트의 문구는 직접 고쳐야 합니다.")):
            put(ws, f"A{last + 2 + k}", text, F_GRAY, align=Alignment(vertical="center"), border=False)
    ws.freeze_panes = "D2"


def flight_formula(flights, note):
    """견적 시트의 항공 한 줄: 항공 시트의 값을 그대로 따라가는 수식"""
    q = lambda s: str(s).replace('"', "'")
    parts = []
    for i, f in enumerate(flights):
        r = i + 2
        name = q(f"{f.get('airline', '')} " if f.get("airline") and i == 0 else "")
        dep = f'IF(항공!F{r}="","(시간 확인)",TEXT(항공!F{r},"hh:mm"))'
        arr = f'IF(항공!I{r}="","(시간 확인)",TEXT(항공!I{r},"hh:mm"))'
        parts.append(f'"{name}"&IF(항공!C{r}="","(편명 확인)",항공!C{r})&" {q(f.get("from", ""))} "&{dep}&" → {q(f.get("to", ""))} "&{arr}')
    tail = f'&" ({q(note)})"' if note else ""
    return "=" + '&" / "&'.join(parts) + tail


def build(d, customer):
    wb = Workbook()
    pr = d.get("pricing", {})
    prod = d.get("product", {})
    nights = d["nights"]
    ref = bool(pr.get("reference_only"))  # 사이트 노출가로 만든 참고 견적 (확정 아님)
    tag = "[참고·미확정] " if ref else ""
    flights = [flight_fields(f) for f in d.get("flights", [])]

    # ───────── 시트1: 견적 ─────────
    ws = wb.active
    ws.title = "견적"
    for col, w in zip("ABCDE", (24, 20, 20, 20, 46)):
        ws.column_dimensions[col].width = w
    ws.merge_cells("A1:E1")
    put(ws, "A1", d["title"], F_TITLE, border=False)
    ws.row_dimensions[1].height = 26
    ws.merge_cells("A2:E2")
    sub = "※ 사이트 노출가 기준 참고 견적 — 확정 금액 아님" if ref else f"핀콕골프 견적 {'안내' if customer else '초안(내부 확인용)'}"
    if prod.get("tid"):
        sub += f" · 상품번호 {prod['tid']}"
    if d.get("checked_on"):
        sub += f" · 사이트 확인일 {d['checked_on']}"
    put(ws, "A2", sub, Font(name=FONT, size=11, bold=True, color="C00000") if ref else F_GRAY, border=False)
    put(ws, "A3", "범례", F_BOLD)
    inp(ws, "B3", "노란 칸 = 직접 입력")
    put(ws, "C3", "검정 글씨 = 자동 계산", F_BASE)
    ws.merge_cells("C3:D3")

    section(ws, 5, "1. 예약 정보")
    rows = [
        (6, "상품명", d["title"]),
        (7, "상품 주소", prod.get("url", "")),
        (8, "항공", flight_formula(flights, d.get("flight_note")) if flights else d.get("flight_text", "확인 필요")),
    ]
    for r, k, v in rows:
        put(ws, f"A{r}", k, F_BOLD, FILL_TOTAL)
        ws.merge_cells(f"B{r}:E{r}")
        put(ws, f"B{r}", v)
    put(ws, "A9", "박수", F_BOLD, FILL_TOTAL)
    put(ws, "B9", nights, F_INPUT, fmt='0"박"')
    put(ws, "C9", "상품 기준 (3박4일)", F_GRAY, border=False)
    put(ws, "A10", "출발일", F_BOLD, FILL_TOTAL)
    inp(ws, "B10", to_date(d.get("depart_date")), DATE)
    ws.merge_cells("C10:E10")
    put(ws, "C10", d.get("depart_hint", "출발일 입력 (예: 2027-01-17)"), F_GRAY, border=False)
    put(ws, "A11", "도착일", F_BOLD, FILL_TOTAL)
    put(ws, "B11", '=IF(B10="","",B10+B9)', fmt=DATE)
    put(ws, "A12", "요일 (출발 → 도착)", F_BOLD, FILL_TOTAL)
    put(ws, "B12", f'=IF(B10="","",CHOOSE(WEEKDAY(B10,2),{WD})&" → "&CHOOSE(WEEKDAY(B11,2),{WD}))')
    put(ws, "A13", "여행 일수", F_BOLD, FILL_TOTAL)
    put(ws, "B13", "=B9+1", fmt='0"일"')
    put(ws, "A14", "상담 인원", F_BOLD, FILL_TOTAL)
    inp(ws, "B14", d.get("pax"), '0"명"')

    section(ws, 16, "2. 요금 입력")
    put(ws, "A17", "기준 1인 요금 (2인1실)", F_BOLD, FILL_TOTAL)
    inp(ws, "B17", pr.get("base_price"), WON)
    ws.merge_cells("C17:E17")
    put(ws, "C17", "지금 값은 사이트 노출 최저가(참고). 확정 요금을 받으면 바꿔 입력" if ref else "출발일별 요금 또는 담당자 확정 금액만 입력 (사이트의 '~원부터' 최저가 아님)", F_GRAY, border=False)
    put(ws, "A18", "요금 출처", F_BOLD, FILL_TOTAL)
    inp(ws, "B18", pr.get("price_source"))
    dv = DataValidation(type="list", formula1='"출발일별 요금,담당자 확정,사이트 노출가(참고)"', allow_blank=True)
    ws.add_data_validation(dv)
    dv.add("B18")
    put(ws, "A19", "싱글 추가요금 (1박·1인)", F_BOLD, FILL_TOTAL)
    inp(ws, "B19", pr.get("single_per_night"), WON)
    ws.merge_cells("C19:E19")
    put(ws, "C19", pr.get("single_hint", ""), F_GRAY, border=False)
    put(ws, "A20", "기타 1인 추가요금", F_BOLD, FILL_TOTAL)
    inp(ws, "B20", pr.get("extra_per_person", 0), WON)
    ws.merge_cells("C20:E20")
    put(ws, "C20", pr.get("extra_hint", "2~3인 출발 송영비 등 해당 시 입력"), F_GRAY, border=False)

    section(ws, 22, "3. 객실별 금액")
    head(ws, 23, ["객실", "인원", "1인 요금", "소계", "비고"])
    rooms = pr.get("rooms", [])
    r0 = 24
    kinds = [rooms[0] if rooms else {"label": "2인1실", "pax": 0}, rooms[1] if len(rooms) > 1 else {"label": "1인1실(싱글)", "pax": 0}]
    put(ws, "A24", kinds[0]["label"])
    inp(ws, "B24", kinds[0].get("pax", 0), '0"명"')
    put(ws, "C24", '=IF($B$17="","",$B$17+$B$20)', fmt=WON)
    put(ws, "D24", '=IF(B24=0,0,IF(C24="","",C24*B24))', fmt=WON)
    put(ws, "E24", kinds[0].get("note", ""), F_GRAY)
    put(ws, "A25", kinds[1]["label"])
    inp(ws, "B25", kinds[1].get("pax", 0), '0"명"')
    # 참고 견적에서 싱글 추가요금을 모르면: 0으로 확정하지 않고 '미포함'으로 표시한 채 합계를 낸다
    excl = ref and bool(pr.get("single_excluded"))
    put(ws, "C25", '=IF($B$17="","",$B$17+IF($B$19="",0,$B$19*$B$9)+$B$20)' if excl else '=IF(OR($B$17="",$B$19=""),"",$B$17+$B$19*$B$9+$B$20)', fmt=WON)
    put(ws, "D25", '=IF(B25=0,0,IF(C25="","",C25*B25))', fmt=WON)
    put(ws, "E25", kinds[1].get("note", ""), F_GRAY)
    put(ws, "A26", "합계", F_BOLD, FILL_TOTAL)
    put(ws, "B26", "=B24+B25", F_BOLD, FILL_TOTAL, '0"명"')
    put(ws, "C26", None, fill=FILL_TOTAL)
    put(ws, "D26", '=IF(OR(D24="",D25=""),"입력 대기",D24+D25)', F_BOLD, FILL_TOTAL, WON)
    put(ws, "E26", '=IF(ISNUMBER(D26),"' + ("참고 계산 (확정 아님)" if ref else "계산 완료") + ('"&IF(AND(B25>0,B19=""),", 싱글 추가요금 미포함","")&"' if excl else "") + '","입력 대기: 출발일·기준 요금(·싱글 추가요금)")', F_BASE, FILL_TOTAL)
    put(ws, "A27", "인원 확인", F_BOLD, FILL_TOTAL)
    put(ws, "B27", '=IF(B14="","상담 인원 입력",IF(B26=B14,"OK","불일치: 객실 인원 합 "&B26&"명 ≠ 상담 "&B14&"명"))')
    ws.merge_cells("B27:E27")
    if pr.get("room_assumption") and not customer:
        ws.merge_cells("A28:E28")
        put(ws, "A28", "※ " + pr["room_assumption"], F_GRAY, border=False)

    section(ws, 30, "4. 카톡 안내문용 금액 줄")
    ws.merge_cells("A31:E31")
    sfx = [str(k.get("money_suffix", "")).replace('"', "'") for k in kinds]
    put(ws, "A31", f'=IF(C24="","금액 확인 필요","{tag}금액"&TEXT(C24,"#,##0")&"원/인 ("&B24&"명)"&IF(B25>0," - 2인1실","")&"{sfx[0]}")')
    ws.merge_cells("A32:E32")
    put(ws, "A32", f'=IF(B25=0,"",IF(C25="","금액 확인 필요 (싱글 추가요금 입력 필요)","{tag}금액"&TEXT(C25,"#,##0")&"원/인 ("&B25&"명) - 1인1실(싱글){sfx[1]}"' + ('&IF($B$19=""," + 싱글 추가요금 별도","")' if excl else "") + '))')
    if pr.get("not_in_total"):
        ws.merge_cells("A33:E33")
        put(ws, "A33", "원화 합계에 포함 안 된 비용: " + " / ".join(pr["not_in_total"]), Font(name=FONT, size=10, color="C00000"), border=False)
        ws.row_dimensions[33].height = 32
    if d.get("source_note") and not customer:
        ws.merge_cells("A34:E34")
        put(ws, "A34", d["source_note"], F_GRAY, border=False)

    # ───────── 시트2: 항공 ─────────
    if flights:
        flight_sheet(wb, d, flights, customer)

    # ───────── 시트3: 포함·불포함·참고 ─────────
    w2 = wb.create_sheet("포함·불포함·참고")
    w2.column_dimensions["A"].width = 16
    w2.column_dimensions["B"].width = 100
    r = 1
    for title, items in (("포함 내역", d.get("inclusions", [])), ("불포함 내역", d.get("exclusions", [])), ("참고 사항", d.get("notes", []))):
        w2.merge_cells(f"A{r}:B{r}")
        put(w2, f"A{r}", title, F_BOLD, FILL_SEC, border=False)
        r += 1
        for t in items:
            put(w2, f"A{r}", "")
            put(w2, f"B{r}", t, align=WRAP)
            w2.row_dimensions[r].height = 15 * (1 + len(t) // 70)
            r += 1
        r += 1
    w2.merge_cells(f"A{r}:B{r}")
    put(w2, f"A{r}", "예약·잔금", F_BOLD, FILL_SEC, border=False)
    r += 1
    for t in d.get("payment", []):
        put(w2, f"A{r}", "")
        put(w2, f"B{r}", t, align=WRAP)
        r += 1
    r += 1
    w2.merge_cells(f"A{r}:B{r}")
    put(w2, f"A{r}", "취소·환불 규정 (특별약관)", F_BOLD, FILL_SEC, border=False)
    r += 1
    head(w2, r, ["통보 시점", "취소 비용"])
    r += 1
    for when, fee in d.get("cancellation", []):
        put(w2, f"A{r}", when)
        put(w2, f"B{r}", fee, align=WRAP)
        r += 1

    # ───────── 시트4: 일정표 ─────────
    w3 = wb.create_sheet("일정표")
    for col, w in zip("ABCDEF", (8, 13, 7, 24, 26, 70)):
        w3.column_dimensions[col].width = w
    head(w3, 1, ["일차", "날짜", "요일", "숙소", "식사", "일정"] + ([] if customer else ["내부 메모"]))
    if not customer:
        w3.column_dimensions["G"].width = 34
    for i, day in enumerate(d.get("itinerary", []), start=2):
        n = day["day"]
        put(w3, f"A{i}", f"{n}일차", F_BOLD, align=CENTER)
        put(w3, f"B{i}", f'=IF(견적!$B$10="","",견적!$B$10+{n - 1})', fmt=DATE, align=CENTER)
        put(w3, f"C{i}", weekday_formula(f"B{i}"), align=CENTER)
        put(w3, f"D{i}", day.get("lodging", ""), align=WRAP)
        m = day.get("meals", {})
        put(w3, f"E{i}", f"조식 {m.get('breakfast') or '-'}\n중식 {m.get('lunch') or '-'}\n석식 {m.get('dinner') or '-'}", align=WRAP)
        lines = "\n".join(day.get("schedule", []))
        put(w3, f"F{i}", lines, align=WRAP)
        if not customer:
            put(w3, f"G{i}", "\n".join(day.get("memo", [])), F_GRAY, align=WRAP)
        w3.row_dimensions[i].height = max(48, 15 * (len(day.get("schedule", [])) + 1))

    # ───────── 시트5: 확인 필요 (내부용) ─────────
    if not customer:
        w4 = wb.create_sheet("확인 필요")
        for col, w in zip("ABCD", (14, 40, 70, 14)):
            w4.column_dimensions[col].width = w
        head(w4, 1, ["구분", "항목", "내용", "상태"])
        dv2 = DataValidation(type="list", formula1='"미확인,확인 완료"', allow_blank=False)
        w4.add_data_validation(dv2)
        for i, it in enumerate(d.get("open_items", []), start=2):
            put(w4, f"A{i}", it["type"], F_BOLD, align=CENTER)
            put(w4, f"B{i}", it["item"], align=WRAP)
            put(w4, f"C{i}", it["detail"], align=WRAP)
            inp(w4, f"D{i}", "미확인")
            dv2.add(f"D{i}")
            w4.row_dimensions[i].height = max(30, 15 * (1 + len(it["detail"]) // 55))
        w4.freeze_panes = "A2"

    for sh in wb.worksheets:
        sh.sheet_view.showGridLines = False
        sh.page_setup.orientation = "landscape"
        sh.page_setup.fitToWidth = 1
        sh.page_setup.fitToHeight = 0
        sh.sheet_properties.pageSetUpPr.fitToPage = True
    return wb


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) != 2:
        print(__doc__)
        sys.exit(2)
    with open(args[0], encoding="utf-8") as fh:
        d = json.load(fh)
    if "--customer" in sys.argv and d.get("pricing", {}).get("reference_only"):
        sys.exit("참고 견적(reference_only)은 손님 전달용으로 만들 수 없습니다. 확정 요금을 받은 뒤 다시 만드세요.")
    wb = build(d, "--customer" in sys.argv)
    wb.save(args[1])
    print(f"저장: {args[1]}  (시트: {', '.join(wb.sheetnames)})")


if __name__ == "__main__":
    main()
