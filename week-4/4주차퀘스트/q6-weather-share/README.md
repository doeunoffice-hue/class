# 연희동 오늘 뭐 입지? (날씨앱 업그레이드)

2026-12-25 · 3주차에 만든 [날씨앱](../../../week-3/weather-app/)을 복사해 업그레이드했습니다. 원본은 그대로 있습니다.

공개 주소: https://yeonhui-weather.vercel.app/

## 들어 있는 것

- **서대문구 연희동 날씨:** 지금 기온, 체감, 오늘 최고·최저, 앞으로 24시간
- **오늘 뭐 입지?:** [내옷장.md](내옷장.md)를 읽고 지금 기온에 맞는 옷을 한 줄로 추천합니다. 비나 눈이 오거나 강수확률이 50% 이상이면 우산을 챙기라고 합니다.
- **날씨 캐릭터:** 내 네이비 롱패딩 사진을 보고 그린 그림 3장입니다. [맑음](images/sunny.svg), [비](images/rain.svg), [눈](images/snow.svg). 흐림과 안개에는 맑음 그림이 나옵니다.

## 캡처

- [앱 화면](screenshots/01-앱화면.png)
- [에이전트와의 대화](screenshots/02-대화.png)

## 키 검사

2026-12-25에 배포 주소를 브라우저로 열어 페이지 소스, 네트워크 기록, 날씨 응답을 확인했습니다. 날씨 API 키는 보이지 않았습니다. Vercel에는 날씨 키만 넣었습니다.

## 실행

```bash
node week-4/4주차퀘스트/q6-weather-share/server.js
```

브라우저에서 http://localhost:3600 을 엽니다. 서버가 있어야 하므로 index.html만 열면 날씨가 나오지 않습니다.

## 다시 배포

```bash
cd ~/Desktop/class/week-4/4주차퀘스트/q6-weather-share && vercel deploy --prod --yes
```

`내옷장.md`를 고치면 다시 배포해야 공개 주소에도 반영됩니다. 날씨 키는 Vercel 환경변수 `OPENWEATHER_API_KEY`(Secret)에 들어 있습니다.

## 알아 둘 것

- 날씨 키(`OPENWEATHER_API_KEY`)는 `class/.env`에만 있고 `server.js`만 읽습니다. 화면 코드와 서버 응답에 키가 없는 것을 검사했습니다.
- 옷장에 18~23도 옷이 없어서, 그때는 「반팔을 입고 후드티를 챙기세요」라고 나옵니다.
- OpenWeather 무료 예보에는 지난 시간이 없어서, 오늘 최고·최저는 키가 필요 없는 Open-Meteo에서 받습니다.
- 그림 키 3개(Gemini, OpenAI, fal)는 한도나 잔액이 없어 그림을 만들지 못했습니다. 무료 Pollinations 그림은 해·비·눈이 나오지 않아 쓰지 않고, 캐릭터를 SVG로 직접 그렸습니다.
