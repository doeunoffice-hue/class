#!/bin/bash
# fal.ai의 Meta Muse Image 모델로 비 오는 날의 술상 사진을 한 장 만듭니다.
# API 키는 이 파일에 저장하지 않습니다. 실행할 때 직접 입력하세요.
# 이미 만든 사진은 건너뜁니다. 다시 만들려면 images의 PNG 파일을 지우고 실행하세요.
set -euo pipefail
cd "$(dirname "$0")"

model="meta/muse-image/text-to-image"
out="images/rainy_day_table_muse.png"

command -v jq >/dev/null || { echo "jq가 필요해요." >&2; exit 1; }

prompt='Photorealistic food photograph of a cozy Korean drinking table on a rainy evening. On a worn wooden table beside a large window covered with raindrops: a big crispy golden seafood and green onion pancake (haemul pajeon) cut into pieces, a dented brass kettle of makgeolli with two brass bowls filled with milky rice wine, a steaming pot of fish cake soup, a plate of sliced tofu with stir-fried pork kimchi, a small dish of soy vinegar dipping sauce, a bowl of kimchi, two sets of chopsticks and spoons. Warm amber lamp light inside, cool blue rainy street lights blurred outside, gentle steam, high 45-degree angle, shallow depth of field, appetizing and nostalgic mood. No people, no text, no logos, no watermark.'

mkdir -p images
if [ -s "$out" ]; then
  echo "사진이 이미 있어요: $out (다시 만들려면 파일을 지우고 실행하세요)"
  exit 0
fi

echo "사진 1장을 만듭니다. 비용은 입력한 키의 fal 계정에 청구돼요."
key="${FAL_KEY:-}"
if [ -z "$key" ]; then
  read -rsp "fal API 키를 붙여넣고 Enter를 누르세요 (화면에는 보이지 않아요): " key
  echo
fi
[ -n "$key" ] || { echo "키가 비어 있어요." >&2; exit 1; }

body=$(jq -n --arg prompt "$prompt" \
  '{prompt: $prompt, aspect_ratio: "4:3", num_images: 1, output_format: "png"}')
response=$(mktemp)
trap 'rm -f "$response"' EXIT

echo "Muse Image: 만드는 중... (몇 분 걸릴 수 있어요)"
# 키가 프로세스 목록에 보이지 않도록 curl 설정을 표준 입력으로 전달합니다.
status=$(printf 'header = "Authorization: Key %s"\n' "$key" |
  curl -sS --max-time 600 --config - \
    -H "Content-Type: application/json" \
    -d "$body" \
    -o "$response" -w '%{http_code}' \
    "https://fal.run/${model}") || status="000"
unset key

if [ "$status" != "200" ]; then
  echo "생성 실패 (HTTP ${status})" >&2
  cat "$response" >&2
  echo >&2
  exit 1
fi

url=$(jq -r '.images[0].url // empty' "$response")
case "$url" in
  https://*.fal.media/* | https://storage.googleapis.com/falserverless/*) ;;
  *) echo "응답에서 이미지 주소를 찾지 못했어요." >&2; exit 1 ;;
esac

if curl -sS -f -L --max-time 120 -o "${out}.part" "$url" &&
  [[ "$(file -b --mime-type "${out}.part")" == image/* ]]; then
  mv "${out}.part" "$out"
  echo "완료! 저장했어요: week-2/비오는날_술상/${out}"
else
  rm -f "${out}.part"
  echo "이미지를 내려받지 못했어요." >&2
  exit 1
fi
