# 토이미 - 내 사진을 3D 캐릭터로

사진을 넣고 스타일을 고르면 3D 캐릭터 이미지를 만드는 웹앱입니다.

## 실행

`.env` 의 `FAL_KEY=` 뒤에 [Fal API 키](https://fal.ai/dashboard/keys)를 넣고 실행합니다.

```bash
npm install
npm start
```

브라우저에서 http://localhost:3000 을 엽니다.

- 키가 있으면 **AI 생성**: `fal-ai/nano-banana-2/edit` (1K, 2026-12 기준 1장 $0.08)
- 키가 없으면 **데모 모드**: 브라우저 필터로 흉내 냅니다. 사진이 밖으로 나가지 않습니다.

## 구조

| 파일 | 역할 |
| --- | --- |
| `index.html` | 화면 전체. CDN 의 React 18 + Babel + Tailwind, 빌드 없음 |
| `server.js` | `index.html` 서빙, API, 프롬프트. Fal 키는 여기서만 읽습니다 |
| `vercel.json` | Vercel 배포 설정 |

## API

| 메서드 | 경로 | 요청 | 응답 |
| --- | --- | --- | --- |
| GET | `/api/status` | 없음 | `{ success, data: { ai } }` |
| POST | `/api/generate` | `{ image, styleId, amount }` | `{ success, data: { image } }` 또는 `{ success: false, message }` |

## 배포와 보안

- 서버는 기본으로 `127.0.0.1` 에서만 받습니다. 같은 Wi-Fi 의 폰에서는 접속되지 않습니다.
- Vercel 에 올리면 기본은 데모 모드입니다. AI 를 켜려면 환경변수 `FAL_KEY` 와 `ALLOWED_HOST`(배포 도메인, `https://` 제외)를 넣어야 합니다.
- **`ALLOWED_HOST` 를 넣으면 그 주소에 접속하는 누구나 내 크레딧을 쓸 수 있습니다.** 로그인과 사용량 제한을 먼저 넣으세요.
- 사진은 긴 변 1536px JPEG 로 줄여 보내며, Fal 요청 기록 저장은 끄고(`X-Fal-Store-IO: 0`) 보냅니다.
