// 토이미 서버: index.html 서빙 + Fal 이미지 생성 API
// Fal 키는 이 파일에서만 읽고, 응답이나 로그에 남기지 않는다.

// ── Module imports ───────────────────────────
const express = require('express')
const fs = require('fs')
const path = require('path')
const { parseEnv } = require('util')

// ── App init & config ────────────────────────
const app = express()
const PORT = process.env.PORT || 3000
// 기본은 이 컴퓨터에서만 접속. 같은 Wi-Fi 의 다른 기기가 내 크레딧을 쓰지 못하게 한다.
const HOST = process.env.HOST || '127.0.0.1'
const MODEL_URL = 'https://fal.run/fal-ai/nano-banana-2/edit'
const TIMEOUT_MS = 180_000
const MAX_RUNNING = 2 // 연타로 크레딧이 새지 않게

// 프롬프트는 서버에만 둔다. 브라우저는 스타일 id 와 과장 정도만 보낸다.
const BASE_PROMPT =
  'Turn this photo into a 3D rendered character portrait of the same subject. ' +
  'Keep them clearly recognizable: preserve face shape, hairstyle, hair color, skin tone, facial hair, glasses, expression, pose and clothing. ' +
  'If there are several people or a pet, keep all of them. ' +
  'Head-and-shoulders composition, centered, clean studio backdrop. Original character design. No text, no watermark.'

const STYLE_PROMPTS = {
  classic:
    'Style: classic 3D animated feature film. Smooth soft skin shading, expressive eyes, detailed stylized hair, warm key light with a cool rim light, pastel blue-to-pink backdrop.',
  clay:
    'Style: handmade claymation. Matte plasticine figure with subtle fingerprints and tool marks, chunky rounded shapes, soft studio light, warm yellow-to-orange backdrop.',
  vinyl:
    'Style: collectible designer vinyl toy. Glossy smooth plastic, simplified rounded features, product photography, teal-to-blue backdrop.',
  hero:
    'Style: mobile strategy game hero. Bold chunky stylized 3D, dramatic lighting with strong contrast, saturated colors, confident heroic mood, deep purple backdrop.',
}

// ── In-memory store ──────────────────────────
let running = 0 // 지금 생성 중인 요청 수

// ── Helpers ──────────────────────────────────
class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

// 요청 때마다 읽어서, .env 에 키를 넣은 뒤 서버를 다시 켜지 않아도 되게 한다
function readKey() {
  if (process.env.FAL_KEY) return process.env.FAL_KEY.trim()
  try {
    const env = parseEnv(fs.readFileSync(path.join(__dirname, '.env'), 'utf8'))
    return (env.FAL_KEY || env.FAL_API_KEY || '').trim()
  } catch {
    return ''
  }
}

// 이 컴퓨터(또는 ALLOWED_HOST 로 지정한 배포 주소)의 같은 출처 요청만 받는다
function isAllowed(req) {
  const host = req.headers.host || ''
  const name = host.replace(/:\d+$/, '')
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(name)
  if (!local && name !== (process.env.ALLOWED_HOST || '').trim()) return false
  const { origin } = req.headers
  return !origin || origin === `${local ? 'http' : 'https'}://${host}`
}

function buildPrompt(styleId, amount) {
  const proportions =
    amount < 34
      ? 'Proportions stay close to the real subject, with subtle stylization.'
      : amount < 67
        ? 'Moderately stylized proportions: slightly larger head and eyes.'
        : 'Strongly exaggerated cute proportions: very big head and eyes, small body.'
  return `${BASE_PROMPT} ${STYLE_PROMPTS[styleId]} ${proportions}`
}

function falError(status, detail) {
  if (/balance|locked/i.test(detail)) return new ApiError(402, 'Fal 잔액이 부족해요. fal.ai 대시보드에서 충전해 주세요.')
  if (status === 401 || status === 403) return new ApiError(502, 'Fal API 키가 거절됐어요. .env 의 FAL_KEY 를 확인해 주세요.')
  if (status === 422) return new ApiError(422, 'AI가 이 사진은 처리하지 못했어요. 다른 사진으로 해 주세요.')
  if (status === 429) return new ApiError(429, '요청이 몰려 있어요. 잠시 후 다시 해 주세요.')
  return new ApiError(502, `생성 서비스에 문제가 있어요 (오류 ${status}). 잠시 후 다시 해 주세요.`)
}

async function generateImage(key, { image, styleId, amount }) {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  const res = await fetch(MODEL_URL, {
    method: 'POST',
    signal,
    headers: {
      Authorization: `Key ${key}`,
      'Content-Type': 'application/json',
      'X-Fal-Store-IO': '0', // 사진과 결과를 Fal 요청 기록에 남기지 않는다
    },
    body: JSON.stringify({
      prompt: buildPrompt(styleId, amount),
      image_urls: [image],
      num_images: 1,
      aspect_ratio: '4:5',
      resolution: '1K',
      output_format: 'jpeg', // Vercel 함수의 응답 크기 제한 안에 들어오게
      sync_mode: true, // 결과를 CDN 링크 대신 data URI 로 받는다
    }),
  })

  if (!res.ok) {
    const detail = (await res.text()).slice(0, 500)
    console.error(`[fal] ${res.status} ${detail.replaceAll(key, '***')}`)
    throw falError(res.status, detail)
  }

  const url = (await res.json()).images?.[0]?.url
  if (!url) throw new ApiError(502, 'AI가 이미지를 돌려주지 않았어요. 다시 해 주세요.')
  if (url.startsWith('data:')) return url

  // 링크로 온 경우에도 저장 버튼이 동작하도록 data URI 로 바꾼다
  const file = await fetch(url, { signal })
  if (!file.ok) throw new ApiError(502, '결과 이미지를 받아오지 못했어요.')
  const type = file.headers.get('content-type') || 'image/jpeg'
  return `data:${type};base64,${Buffer.from(await file.arrayBuffer()).toString('base64')}`
}

const fail = (res, status, message) => res.status(status).json({ success: false, message })

// ── Middleware ───────────────────────────────
// 정적 폴더 전체를 열지 않는다. server.js 나 .env 가 내려가지 않도록 index.html 만 보낸다.
app.disable('x-powered-by')
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
app.use('/api', express.json({ limit: '8mb' }))

// ── API routes ───────────────────────────────
app.get('/api/status', (req, res) => {
  res.json({ success: true, data: { ai: isAllowed(req) && Boolean(readKey()) } })
})

app.post('/api/generate', async (req, res) => {
  if (!isAllowed(req)) return fail(res, 403, '이 주소에서는 AI 생성을 쓸 수 없어요.')
  if (!req.is('application/json')) return fail(res, 415, '잘못된 요청이에요.')

  const key = readKey()
  if (!key) return fail(res, 503, 'Fal 키가 없어요. .env 에 FAL_KEY 를 넣어 주세요.')

  const { image, styleId, amount } = req.body || {}
  if (typeof image !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(image)) {
    return fail(res, 400, '사진을 읽지 못했어요.')
  }
  if (!Object.hasOwn(STYLE_PROMPTS, styleId) || !(amount >= 0 && amount <= 100)) {
    return fail(res, 400, '잘못된 요청이에요.')
  }
  if (running >= MAX_RUNNING) return fail(res, 429, '이미 만들고 있어요. 끝난 뒤 다시 눌러 주세요.')

  running++
  try {
    res.json({ success: true, data: { image: await generateImage(key, { image, styleId, amount }) } })
  } catch (err) {
    if (err instanceof ApiError) return fail(res, err.status, err.message)
    if (err.name === 'TimeoutError') return fail(res, 504, '생성이 너무 오래 걸려 멈췄어요. 다시 해 주세요.')
    console.error('[api]', err.message)
    fail(res, 502, '생성 서비스에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.')
  } finally {
    running--
  }
})

app.use('/api', (_req, res) => fail(res, 404, '없는 주소예요.'))

// ── SPA fallback (Express 5 문법) ─────────────
app.get('/{*splat}', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'))
})

// ── Error handler ────────────────────────────
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.too.large') return fail(res, 413, '사진 용량이 너무 커요.')
  if (err.type === 'entity.parse.failed') return fail(res, 400, '잘못된 요청이에요.')
  console.error(err.message)
  fail(res, 500, '서버에 문제가 생겼어요.')
})

// Local: 서버 시작 / Vercel: app export
if (require.main === module) {
  app.listen(PORT, HOST, (err) => {
    if (err) throw err
    console.log(`Server running on http://localhost:${PORT}`)
  })
}
module.exports = app
