#!/bin/bash
# 가상의 한국인 인스타그램 인플루언서 인물사진을 GPT Image 2.5와 Z-Image로 한 장씩 만듭니다.
# API 키는 이 파일에 저장하지 않습니다. 실행할 때 직접 입력하세요.
# 이미 만든 사진은 건너뜁니다. 다시 만들려면 해당 PNG 파일을 지우고 실행하세요.
set -euo pipefail
cd "$(dirname "$0")"

command -v jq >/dev/null || { echo "jq가 필요해요." >&2; exit 1; }

prompt='Photorealistic Instagram lifestyle portrait of a fictional Korean woman in her mid twenties, a fashion and lifestyle influencer who does not resemble any real person or celebrity. Vertical 4:5 half-body shot. She sits by a large window in a trendy cafe in Seongsu-dong, Seoul, holding an iced latte, looking at the camera with a relaxed natural smile. Long softly waved dark brown hair, fresh dewy makeup, cream knit cardigan over a white top, light blue wide-leg jeans, small gold hoop earrings. Soft winter afternoon daylight, shallow depth of field, 85mm lens look, natural skin texture, anatomically correct hands. No text, no logos, no watermark, no app interface.'

names=("GPT Image 2.5" "Z-Image Turbo")
models=("openai/gpt-image-2.5/flare/text-to-image" "fal-ai/z-image/turbo")
outs=("images/influencer_gpt-image-2.5.png" "images/influencer_z-image.png")
mkdir -p images

bodies[0]=$(jq -n --arg prompt "$prompt" \
  '{prompt: $prompt, image_size: {width: 1024, height: 1280}, quality: "high", num_images: 1, output_format: "png"}')
bodies[1]=$(jq -n --arg prompt "$prompt" \
  '{prompt: $prompt, image_size: {width: 1024, height: 1280}, num_inference_steps: 8, num_images: 1, output_format: "png"}')

need=0
for i in 0 1; do
  [ -s "${outs[$i]}" ] || need=$((need + 1))
done
if [ "$need" -eq 0 ]; then
  echo "사진 2장이 이미 있어요. 다시 만들려면 PNG 파일을 지우고 실행하세요."
  exit 0
fi

echo "사진 ${need}장을 만듭니다. 비용은 입력한 키의 fal 계정에 청구돼요."
key="${FAL_KEY:-}"
if [ -z "$key" ]; then
  read -rsp "fal API 키를 붙여넣고 Enter를 누르세요 (화면에는 보이지 않아요): " key
  echo
fi
[ -n "$key" ] || { echo "키가 비어 있어요." >&2; exit 1; }

response=$(mktemp)
trap 'rm -f "$response"' EXIT
failed=0

for i in 0 1; do
  name="${names[$i]}"
  out="${outs[$i]}"
  if [ -s "$out" ]; then
    echo "${name}: 이미 있어서 건너뛰어요."
    continue
  fi
  echo "${name}: 만드는 중... (몇 분 걸릴 수 있어요)"
  : > "$response"
  # 키가 프로세스 목록에 보이지 않도록 curl 설정을 표준 입력으로 전달합니다.
  status=$(printf 'header = "Authorization: Key %s"\n' "$key" |
    curl -sS --max-time 600 --config - \
      -H "Content-Type: application/json" \
      -d "${bodies[$i]}" \
      -o "$response" -w '%{http_code}' \
      "https://fal.run/${models[$i]}") || status="000"

  if [ "$status" != "200" ]; then
    echo "${name}: 생성 실패 (HTTP ${status})" >&2
    cat "$response" >&2
    echo >&2
    failed=1
    # 키나 잔액 문제는 다음 사진도 실패하므로 바로 멈춥니다.
    case "$status" in 401 | 402 | 403) break ;; esac
    continue
  fi

  url=$(jq -r '.images[0].url // empty' "$response")
  case "$url" in
    https://*.fal.media/* | https://storage.googleapis.com/falserverless/*) ;;
    *) echo "${name}: 응답에서 이미지 주소를 찾지 못했어요." >&2; failed=1; continue ;;
  esac

  if curl -sS -f -L --max-time 120 -o "${out}.part" "$url" &&
    [[ "$(file -b --mime-type "${out}.part")" == image/* ]]; then
    mv "${out}.part" "$out"
    echo "${name}: 저장했어요 → ${out}"
  else
    rm -f "${out}.part"
    echo "${name}: 이미지를 내려받지 못했어요." >&2
    failed=1
  fi
done
unset key

if [ "$failed" = "1" ]; then
  echo "실패한 사진이 있어요. 다시 실행하면 빠진 사진만 만들어요." >&2
  exit 1
fi
echo "완료! week-2/인플루언서사진 폴더를 확인하세요."
