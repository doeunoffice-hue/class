# 3주차 퀘스트

| 번호 | 퀘스트 결과물 | 폴더 | 바로 보기 |
|---|---|---|---|
| 1 | 〈환승역의 비밀〉 영화 포스터 갤러리 | [q1-drama-posters](q1-drama-posters/README.md) | [웹에서 열기](https://doeunoffice-hue.github.io/class/week-3/3%EC%A3%BC%EC%B0%A8%ED%80%98%EC%8A%A4%ED%8A%B8/q1-drama-posters/) |
| 2 | 골프여행 견적 스킬 golf-quote | [golf-quote](golf-quote/SKILL.md) | [손님용 견적서 예시](https://doeunoffice-hue.github.io/class/week-3/3%EC%A3%BC%EC%B0%A8%ED%80%98%EC%8A%A4%ED%8A%B8/golf-quote/assets/examples/best_quote_7pax_customer.html) |

---

# 스킬 사용 설명서

스킬은 Claude Code에게 "이 일은 이렇게 해 줘"를 미리 적어 둔 안내서입니다. 한 번 설치하면 평소 말하듯이 부탁하면 됩니다.

## 들어 있는 스킬

| 번호 | 스킬 | 하는 일 | 이렇게 말하세요 |
|---|---|---|---|
| 1 | [golf-quote](golf-quote/SKILL.md) | 핀콕골프 골프여행 견적서 만들기 | "가고시마 7명 견적 만들어줘" |
| 2 | [single-react-dev](../../.claude/skills/single-react-dev/SKILL.md) | `index.html` 파일 하나로 웹앱 만들기 | "할 일 관리 앱 만들어줘" |
| 3 | [single-server-specialist](../../.claude/skills/single-server-specialist/SKILL.md) | `server.js` 파일 하나로 서버 만들기 | "할 일 목록 API 만들어줘" |

---

## 설치하기 (처음 한 번만)

**1.** [Claude Code](https://claude.com/claude-code)를 설치합니다.

**2.** 이 저장소를 내려받습니다. 터미널에 아래 한 줄을 붙여 넣으세요.

```bash
git clone https://github.com/doeunoffice-hue/class.git
```

> 터미널이 어려우면 저장소 첫 화면에서 초록색 **Code** 버튼 → **Download ZIP**을 누르고 압축을 풉니다.

**3.** 스킬을 내 컴퓨터의 스킬 폴더로 복사합니다. (Mac 기준, 2번을 실행한 그 자리에서. ZIP으로 받았다면 폴더 이름 `class`를 `class-main`으로 바꿔 입력합니다.)

```bash
mkdir -p ~/.claude/skills && cp -R class/week-3/3주차퀘스트/golf-quote class/.claude/skills/single-react-dev class/.claude/skills/single-server-specialist ~/.claude/skills/
```

**4.** 견적서 **엑셀 기능**을 쓰려면 아래도 실행합니다. (Python 3 필요)

```bash
python3 -m pip install openpyxl
```

> 오류가 나면 Claude Code에게 "openpyxl 설치해줘"라고 말하세요.

**5.** Claude Code를 껐다가 다시 켭니다.

**6.** 입력창에 `/`를 눌러 `golf-quote`가 목록에 보이면 설치가 끝난 것입니다.

---

## 1. golf-quote — 골프여행 견적서

> 핀콕골프(pincokgolf.com)에서 파는 상품만 견적을 만듭니다.

### 사용 순서

**1. 상담 내용을 말하거나 붙여 넣습니다.**

```
/golf-quote 가고시마 렉스턴 3박4일, 7명, 6명은 2인1실이고 1명은 싱글. 견적 만들어줘
```

**2. Claude가 물어보는 빠진 정보에 답합니다.** 보통 이런 것들입니다.
- 출발일
- 인원과 객실 (2인1실 몇 명, 1인1실 몇 명)
- 확정 1인 요금, 싱글룸 추가요금

**3. 결과를 확인합니다.** 금액표, 항공 시간표, 검사 결과가 나옵니다. **✖ 표시는 틀린 곳**이니 먼저 고칩니다.

**4. 엑셀로 만듭니다.**

```
엑셀로 만들어줘
```

**5. 엑셀의 `견적` 시트에서 노란 칸을 채우고 저장합니다.**

| 칸 | 넣을 값 |
|---|---|
| `B10` | 출발일 (예: 2027-01-17) |
| `B14` | 상담 인원 |
| `B17` | 1인 요금 |
| `B18` | 요금 출처 (`출발일별 요금` 또는 `담당자 확정`) |
| `B19` | 싱글 추가요금 (1박 기준) |
| `B24`, `B25` | 2인1실 인원, 1인1실 인원 |

**6. 항공 시간을 대조합니다.** `항공` 시트의 **재확인** 칸에 e티켓의 시간을 넣으면 `일치` / `불일치`가 표시됩니다.

**7. 손님용 견적서를 만듭니다.**

```
손님용 만들어줘
```

보기 좋은 HTML 파일이 만들어집니다. 확정 요금이 아니면 **`예상 견적 · 확정 전`** 표시가 붙습니다.

**8. 손님에게 보냅니다.** HTML 파일을 브라우저로 열고 → 인쇄(`⌘ + P`) → **PDF로 저장** → 카톡으로 전송합니다.

**9. 카톡 안내 문구가 필요하면** "카톡 안내문 써줘"라고 말합니다. `{링크}` 자리에는 시스템에서 받은 링크를 직접 붙입니다.

### 꼭 기억할 것

1. 사이트의 "~원부터" 최저가는 확정 금액이 아닙니다.
2. 손님 이름, 연락처, 계좌번호는 스킬 파일이나 GitHub에 넣지 않습니다.
3. 항공 시간은 실제 운항표를 조회하지 않으니 e티켓과 꼭 대조합니다.
4. 파일을 만들 뿐, 손님에게 자동으로 보내지 않습니다.

---

## 2. single-react-dev — 파일 하나짜리 웹앱

**1.** 빈 폴더를 만들고 그 폴더에서 Claude Code를 켭니다.

**2.** 원하는 앱을 말합니다.

```
/single-react-dev 한국형 만나이 계산기 만들어줘
```

**3.** `index.html` 파일 하나가 만들어집니다.

**4.** 터미널에서 실행하고, 화면에 나오는 주소를 브라우저로 엽니다.

```bash
npx serve .
```

**5.** 고치고 싶은 점은 그대로 말합니다. (예: "버튼을 더 크게 해줘")

---

## 3. single-server-specialist — 파일 하나짜리 서버

**1.** `index.html`, `client.js`가 있는 폴더에서 Claude Code를 켭니다. (없으면 새 폴더에서 시작해도 됩니다.)

**2.** 원하는 기능을 말합니다.

```
/single-server-specialist 할 일 목록 API 만들어줘
```

**3.** `server.js` 파일이 만들어집니다.

**4.** 필요한 도구를 설치합니다. (Node.js 필요)

```bash
npm install express
```

**5.** 서버를 켭니다.

```bash
node server.js
```

**6.** 브라우저에서 `http://localhost:3000`을 엽니다.

---

## 잘 안 될 때

| 증상 | 해결 |
|---|---|
| 스킬이 목록에 없어요 | 1) `~/.claude/skills/golf-quote/SKILL.md` 파일이 있는지 확인 2) Claude Code 다시 켜기 |
| 엑셀이 안 만들어져요 | 설치하기 4번(`openpyxl`) 실행 |
| 손님용 파일이 안 만들어져요 | 화면에 나온 ✖ 항목을 고친 뒤 다시 요청 |
