# 계산·검사용 JSON 형식

`scripts/quote.py`가 읽는 형식이다. 칸이 없으면 그 검사만 건너뛴다.

## calc (금액 계산) 입력

```json
{
  "product_tid": "3218140",
  "price_source": "departure_price",
  "nights": 3,
  "base_price": 1210000,
  "single_per_night": 40000,
  "twin_pax": 6,
  "single_pax": 1,
  "extras": [{"name": "송영 추가", "per_person": 0}]
}
```

| 칸 | 뜻 |
|---|---|
| `product_tid` | 핀콕골프 상품번호 (상세 주소의 `tid=` 값). 없으면 경고 |
| `price_source` | 기준 요금의 출처: `departure_price`(출발일별 요금) 또는 `manager`(담당자 확정). `list_min`(사이트 최저가)이면 오류 |
| `nights` | 박수 (귀국일 − 출발일) |
| `base_price` | 2인1실 기준 1인 요금 (항공 포함) |
| `single_per_night` | 싱글룸 사용 시 1박·1인 추가요금 |
| `twin_pax` / `single_pax` | 2인 이상 1실 사용 인원 / 1인1실 사용 인원 |
| `extras` | 모두에게 더해지는 1인 추가요금 (선택) |

계산식: 2인 이상 1실 = `base_price + extras`, 싱글 = `base_price + single_per_night × nights + extras`

## check (일정 검증) 입력

```json
{
  "product": {"tid": "3218140", "url": "https://pincokgolf.com/travel/detail.html?tid=3218140"},
  "title": "0324 가고시마 시내 워싱턴 호텔 플라자 2색 골프 3박4일",
  "depart_date": "2027-03-24",
  "return_date": "2027-03-27",
  "stated": {"nights": 3, "days": 4},
  "pax": 3,
  "rooms": [{"label": "3인1실", "pax": 3, "price": 1849000}],
  "room_in_includes": "2인1실",
  "single_per_night": 40000,
  "includes_meals": {"breakfast": null, "lunch": null, "dinner": 1},
  "hotels": ["가고시마 워싱턴프라자"],
  "notes": ["참고사항 한 줄씩"],
  "days": [
    {"day": 1, "date": "2027-03-24", "weekday": "수",
     "meals": {"breakfast": null, "lunch": null, "dinner": null},
     "golf": []}
  ],
  "flights": [
    {"direction": "가는 편", "airline": "대한항공", "no": "KE2179",
     "from": "인천", "dep_date": "2027-03-24", "dep_time": "14:40",
     "to": "가고시마", "arr_date": "2027-03-24", "arr_time": "16:20",
     "stated_minutes": null, "source": "상품 페이지"}
  ],
  "tee_list": [{"date": "2027-03-25", "course": "카모CC", "holes": 18, "tee": "08:30"}],
  "tz": {"가고시마": 9}
}
```

| 칸 | 뜻 |
|---|---|
| `product` | 판매 상품 근거. `tid`(상품번호)가 없으면 오류. 사이트에 없는 상품을 사용자가 확인해 준 경우만 `{"source": "user"}`로 두고 경고로 처리 |
| `stated` | 예약 정보 칸에 적힌 박수·일수 (상품명과 비교) |
| `rooms` | 객실 타입별 인원과 1인 요금. `price`가 없으면(확정서) 금액 검사는 건너뜀 |
| `room_in_includes` | 포함 내역에 적힌 객실 문구 (예: `2인1실`) |
| `includes_meals` | 포함 내역에 적힌 식사 횟수. 안 적었으면 `null` |
| `days[].meals` | 값이 `null`/`""`/`"불포함"`이면 미포함, 그 외(`호텔식`, `클럽식`…)는 포함 |
| `days[].golf` | 그날 라운드 목록 `{"course","holes","tee"}` |
| `flights[]` | 편마다 한 줄. 아래 '항공' 절 참고 |
| `tee_list` | 확정서의 티업 안내표 |
| `tz` | 도시별 시차 보정(UTC+시간). 기본 표에 없는 도시만 적는다 |

- 날짜는 `YYYY-MM-DD`, 시각은 `YYYY-MM-DD HH:MM` (현지 시각)
- 요일은 한 글자 (`월화수목금토일`)

## 항공 (`flights[]`)

편명·출발시간·도착시간을 각각 따로 적는다. `check`와 `make_xlsx.py`가 같은 칸을 읽는다.

| 칸 | 뜻 |
|---|---|
| `direction` | `가는 편` / `오는 편` / `연결편`. 없으면 순서로 판단 |
| `airline` | 항공사 이름 |
| `no` | 편명 (`ZE651`). 모르면 `null` |
| `from`, `to` | 출발지·도착지 (시차 표의 도시 이름) |
| `dep_time`, `arr_time` | 출발·도착 시각 `HH:MM` (현지, 24시간제). 모르면 `null` |
| `dep_date`, `arr_date` | 날짜. 출발일이 미정이면 비운다. 도착이 출발보다 이르면 다음 날로 계산하고 확인 표시 |
| `stated_minutes` | 서류에 적힌 이동시간(분). 없으면 `null` |
| `source` | 시간을 어디서 봤는지 (내부용) |

`check`는 다음을 본다: 편명 누락·형식, 상품명 항공사 코드(`[ZE …]`)와 편명, 시간 누락·형식, 시차 반영 이동시간, 왕복 이동시간 차이 1시간 이상, 가는 편 도착지와 오는 편 출발지, 일정표(`schedule`) 문구에 적힌 시간과의 일치. 출발일이 없어도 시간 검사는 한다.
예전 형식 `"dep": "YYYY-MM-DD HH:MM"`, `"arr": …`도 읽는다.

## 엑셀 내보내기 (`make_xlsx.py`) 입력

`check` 입력과 같은 파일에 아래 칸을 더한다. (`check`가 쓰는 칸은 그대로 두면 됨. `itinerary`는 `days` 대신 써도 `check`가 읽는다.)
예시: `assets/examples/lexton_5pax_quote.json`

| 칸 | 뜻 |
|---|---|
| `title`, `nights`, `pax` | 상품명, 박수, 상담 인원 |
| `product` | `{"tid", "url"}` 핀콕골프 상품 근거 |
| `checked_on` | 사이트에서 상품을 확인한 날짜 |
| `flights` | 위 '항공' 절의 형식. `항공` 시트가 만들어지고, `견적` 시트의 항공 줄은 그 시트를 따라가는 수식 |
| `flight_note` | 항공 줄 뒤에 붙는 말 (`석석패턴, 그룹항공`) |
| `flight_text` | `flights`가 없을 때만 쓰는 한 줄 글 (시간 검사 불가) |
| `depart_date` | 출발일 `YYYY-MM-DD`. 모르면 `null` (엑셀에서 빈 노란 칸) |
| `pricing.base_price` | 기준 1인 요금. 모르면 `null` |
| `pricing.price_source` | `출발일별 요금` 또는 `담당자 확정` |
| `pricing.single_per_night` | 싱글 추가요금(1박·1인). 상품 페이지에 없으면 `null`과 `single_hint` |
| `pricing.extra_per_person` | 모두에게 더해지는 1인 추가요금 (송영비 등) |
| `pricing.rooms` | 객실 두 줄 `[{"label","pax","note"}]` (2인1실, 1인1실) |
| `pricing.reference_only` | `true`면 노출가 기준 참고 견적 (확정 아님, 손님용 생성 불가) |
| `pricing.single_excluded` | 참고 견적에서 싱글 추가요금을 모를 때 `true`. 합계는 내되 '싱글 추가요금 미포함'으로 표시, 단가를 입력하면 자동 반영 |
| `pricing.not_in_total` | 원화 합계에 못 넣는 비용 목록 (엔화 차지 등) |
| `pricing.rooms[].money_suffix` | 카톡 금액 줄 뒤에 붙는 말 |
| `pricing.room_assumption` | 객실 구성이 가정이면 그 설명 (내부용에만 표시) |
| `inclusions` / `exclusions` / `notes` / `payment` | 상품 페이지 문구 목록 |
| `cancellation` | `[["통보 시점","취소 비용"], ...]` |
| `itinerary` | `[{"day","lodging","meals":{"breakfast","lunch","dinner"},"schedule":[줄...]}]` |
| `open_items` | `[{"type","item","detail"}]` 입력 필요/확인 필요/사이트 오류 의심/안내 (내부용 시트) |
| `source_note` | 출처 한 줄 (내부용에만 표시) |
| `days[].memo` / `itinerary[].memo` | 내부 메모 줄 목록. 엑셀 내부용 `내부 메모` 열에만 나오고 손님용에는 없음 |
| `depart_window` | 출발일 미정일 때 손님용 HTML에 적는 출발 가능 기간 |

엑셀의 노란 칸은 `견적` 시트의 B10(출발일), B14(상담 인원), B17(기준 요금), B18(출처), B19(싱글 추가요금), B20(기타 추가), B24·B25(객실별 인원)이다.
`항공` 시트는 C(편명), F(출발시간), I(도착시간)가 입력 칸이고, 내부용에는 K·L(재확인 출발·도착시간)과 M(일치/불일치 결과), N(시간 출처)이 더 있다.
