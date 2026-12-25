# 4주차 작업 기록

이번 주에 한 작업을 날짜별로 적어 둡니다.

---

## 2026-12-19 · Vercel CLI 설치

**목표:** Vercel CLI(`vercel` 명령)가 설치되어 있는지 확인하고, 없으면 설치하기

**진행 순서**

1. 확인: `vercel` 명령을 찾을 수 없었습니다. Node.js(v24.21.0)와 npm(11.19.0)은 설치되어 있었습니다.
2. 전역 설치 시도: `npm install -g vercel`
   - 결과: 권한 오류 (`/usr/local/lib`에 쓸 권한 없음)
3. 사용자 폴더에 설치 (관리자 권한 불필요):

   ```bash
   mkdir -p "$HOME/.npm-global" && npm install -g --prefix "$HOME/.npm-global" vercel
   ```

   - 결과: Vercel CLI 69.5.1 설치 완료 (`~/.npm-global/bin/vercel`)
4. 터미널 PATH 등록 (`~/.zshrc`에 한 줄 추가):

   ```bash
   echo 'export PATH="$HOME/.npm-global/bin:$PATH"' >> ~/.zshrc
   ```

5. 확인: 새 zsh 세션에서 `vercel --version` → `69.5.1`
6. 로그인: `vercel login` 실행 → 브라우저에서 승인 → 로그인 완료 (`vercel whoami`로 확인)

**아직 하지 않은 것**

- Vercel 계정 2단계 인증(2FA) 설정 (계정 설정 화면에서 직접 진행)

---

## 2026-12-19 · 이미지가 있는 간단한 웹사이트 배포

**목표:** 그림이 들어 있는 간단한 웹사이트를 만들고 Vercel에 배포하기

**만든 것:** [`simple-site/`](simple-site/)

- [`index.html`](simple-site/index.html): 한 페이지짜리 소개 페이지 (CSS는 파일 안에 포함)
- [`images/hero.svg`](simple-site/images/hero.svg): 언덕 위의 집을 그린 그림 (SVG 파일)

**배포 명령:**

```bash
cd ~/Desktop/class && vercel deploy week-4/simple-site --prod --yes
```

**결과**

- 공개 주소: https://simple-site-mauve.vercel.app/
- 로그인하지 않은 상태에서 페이지와 그림 모두 HTTP 200으로 응답 (브라우저에서도 그림 표시 확인)
- GitHub 저장소 자동 연결은 실패했습니다. 그래서 파일을 고친 뒤에는 위 명령을 다시 실행해야 새 내용이 올라갑니다.
- 배포 설정 폴더 `simple-site/.vercel/`은 Vercel 연결 정보가 들어 있어서 커밋하지 않았습니다.

---

## 2026-12-19 · single-react-dev 스킬로 만든 웹사이트 배포

**목표:** `single-react-dev` 스킬 방식(HTML 파일 하나 + React·Tailwind CDN)으로 그림이 있는 웹사이트를 만들고 배포하기

**만든 것:** [`react-site/`](react-site/)

- [`index.html`](react-site/index.html): 파일 하나에 React 18.3.1, Tailwind CSS 3.4.16, Babel 7.25.9를 CDN으로 불러와 작성 (버전 고정)
- 그림은 별도 파일로 두지 않고 SVG 코드를 `index.html` 안에 넣었습니다.
- 상호작용: 단계별 "완료 체크" 버튼으로 진행 수를 바꿉니다 (`useState`).

**배포 명령:**

```bash
vercel deploy week-4/react-site --prod --yes
```

**결과**

- 공개 주소: https://react-site-umber-three.vercel.app/
- 브라우저에서 React 화면, 그림, "완료 체크" 버튼 동작을 확인했습니다 (1 / 3 완료로 바뀜).
- 앞에서 만든 HTML 버전(`simple-site/`)은 그대로 두었습니다: https://simple-site-mauve.vercel.app/

---

## 2026-12-19 · 두 사이트 그대로 재배포

**목표:** 파일을 바꾸지 않고, 현재 내용을 Vercel에 다시 배포하기

**명령:**

```bash
vercel deploy week-4/react-site --prod --yes
vercel deploy week-4/simple-site --prod --yes
```

**결과**

- react-site: 새 배포 완료 (Ready), 공개 주소 https://react-site-umber-three.vercel.app/ 응답 HTTP 200
- simple-site: 새 배포 완료 (Ready), 공개 주소 https://simple-site-mauve.vercel.app/ 응답 HTTP 200, 그림(`images/hero.svg`)도 HTTP 200
- 파일 내용은 바뀌지 않았습니다. 재배포 후에도 주소는 같습니다.

---

## 2026-12-19 · 심리상담 채팅앱(마음한편) Vercel 배포

**목표:** `week-3/3주차퀘스트/psychology-counseling-chat`(Node 서버 + Gemini)을 Vercel에 배포하기

**week-3 원본과 달라진 점:** [`psychology-counseling-chat/`](psychology-counseling-chat/)

- [`index.html`](psychology-counseling-chat/index.html): week-3 파일과 같은 내용 (복사)
- [`api/chat.js`](psychology-counseling-chat/api/chat.js): week-3 `server.js`의 `/api/chat` 기능을 Vercel 서버 함수로 옮김
- [`vercel.json`](psychology-counseling-chat/vercel.json): 서버 함수 최대 실행 시간 30초
- 키는 파일에 넣지 않았습니다. Vercel 프로젝트의 환경변수 `GEMINI_API_KEY`(Secret)로만 설정했고, 값은 `class/.env`에서 옮겼으며 화면에는 출력하지 않았습니다.

**명령**

```bash
vercel deploy week-4/psychology-counseling-chat --prod --yes
```

**결과**

- 공개 주소: https://psychology-counseling-chat.vercel.app/
- 상담 화면에 메시지를 보내면 AI 답변이 돌아오는 것을 브라우저에서 확인했습니다.
- 주의: 주소를 아는 누구나 이 AI를 쓸 수 있고, 사용량은 키 주인의 Gemini 무료 한도에서 차감됩니다. (요청 횟수 제한은 아래에 추가했습니다.)

---

## 2026-12-19 · 심리상담 채팅 요청 횟수 제한 추가

- **규칙:** IP마다 10분에 20번까지. 넘으면 429와 "요청이 너무 많아요" 안내를 보냅니다.
- **구현:** [`api/chat.js`](psychology-counseling-chat/api/chat.js)의 `allowRequest()`
- **IP 판단:** 손님이 직접 넣을 수 있는 헤더 대신 Vercel이 붙이는 `x-real-ip`를 먼저 쓰고, 없으면 `x-forwarded-for`의 맨 뒤 값을 씁니다.
- **한계:** 서버 메모리에만 기록하므로 완벽하지 않습니다. 서버가 여러 개로 나뉘거나 다시 시작되면 횟수가 초기화될 수 있습니다. 정확한 전체 제한이 필요하면 Vercel KV 같은 저장소가 필요합니다.
- **확인:** 같은 IP로 21번째 요청이 429가 되고, 앞쪽 헤더를 바꿔도 우회되지 않는 것을 로컬 모의 요청으로 확인했습니다 (Gemini는 호출하지 않음). 배포 후 실제 요청 1회는 정상 응답(HTTP 200)이었습니다.
- **아직 없는 것:** 하루 전체 사용량 제한

## 2026-12-25 · 날씨앱 업그레이드 (연희동 오늘 뭐 입지?)

- 결과물: [진행 기록](4주차퀘스트/q6-weather-share/README.md), [내옷장.md](4주차퀘스트/q6-weather-share/내옷장.md)
- 연희동 날씨, 내 옷장 추천, 우산 안내, 날짜 선택, 겨울 여왕 캐릭터 3장을 넣었습니다. 날씨 키는 서버에서만 씁니다.
- Vercel 공개 주소: https://yeonhui-weather.vercel.app/ (프로젝트 `yeonhui-weather`). 배포된 화면, 서버 응답, 그림에 키가 없는 것을 검사했습니다.

## 2026-12-25 · 영상 3편 공부 노트 (일본어 잘하는 방법)

- 결과물: [진행 기록](4주차퀘스트/study-note/README.md), [note.html](4주차퀘스트/study-note/note.html), [note.md](4주차퀘스트/study-note/note.md)
- 유튜브 영상 3편(66분 36초)을 약 7분 노트로 줄였습니다. 학습 내용은 주제 6개 중에서 골라 볼 수 있고, 맨 아래에 쪽지시험 5문제가 있습니다. 자막이 비어 있던 1편은 OpenAI `gpt-transcribe`로 받아썼습니다.
- 자막 전체는 싣지 않고 요약과 출처만 적었습니다. 장면 링크 5개는 유튜브에서 열어 확인했습니다.
- 화면에 글로만 보여 준 장면(해날이 14:26)도 글로 풀어 넣었습니다.
- 남은 일: 대화 스크린샷 넣기, 단톡방에 올리기.
