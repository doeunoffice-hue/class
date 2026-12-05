#!/bin/bash
# fal.ai의 GPT Image 2.6 편집 모델로 비 오는 날 술상 사진을 수정합니다.
# 원본은 바꾸지 않고, 수정본을 images/edits에 번호를 붙여 새로 저장합니다.
# API 키는 이 파일에 저장하지 않습니다. 실행할 때 직접 입력하세요.
set -euo pipefail
cd "$(dirname "$0")"

model="openai/gpt-image-2.6/flare/edit"
source_image="images/rainy_day_table_gpt-image-2.5.png"
outdir="images/edits"
default_edit="검은 뚝배기의 어묵탕을 한국식 순대국으로 바꿔 줘. 뽀얀 사골 국물에 두툼하게 썬 순대와 돼지 부속 고기, 송송 썬 파, 들깨가루, 붉은 다진 양념을 올리고 김이 모락모락 나게 해 줘. 어묵은 남기지 마."

command -v jq >/dev/null || { echo "jq가 필요해요." >&2; exit 1; }
[ -f "$source_image" ] || { echo "원본 이미지가 없어요: ${source_image}" >&2; exit 1; }

echo "원본: ${source_image}"
echo "기본 수정 내용: ${default_edit}"
echo
instruction=""
read -r -p "수정할 내용을 입력하세요 (그냥 Enter를 누르면 기본 내용): " instruction || true
[ -n "$instruction" ] || instruction="$default_edit"
# 키를 이 칸에 잘못 붙여넣으면 요청문으로 전송되므로 막습니다.
if printf '%s' "$instruction" | grep -qE 'fal_sk_|[0-9a-f]{32}'; then
  echo "API 키처럼 보이는 글자가 있어 중단했어요. 키는 다음 칸에만 입력하세요." >&2
  exit 1
fi

key="${FAL_KEY:-}"
if [ -z "$key" ]; then
  read -rsp "fal API 키를 붙여넣고 Enter를 누르세요 (화면에는 보이지 않아요): " key
  echo
fi
[ -n "$key" ] || { echo "키가 비어 있어요." >&2; exit 1; }

prompt="Edit this photograph. Requested change: ${instruction}
Change only what is requested. Keep everything the request does not mention exactly the same, such as composition, camera angle, lighting, colors, dishes, tableware and background. Photorealistic. Add no text and no watermark."

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# 이미지는 용량이 커서 파일을 거쳐 요청 본문을 만듭니다.
{ printf 'data:image/png;base64,'; base64 -i "$source_image" | tr -d '\n'; } > "$work/image.txt"
jq -n --arg prompt "$prompt" --rawfile image "$work/image.txt" \
  '{prompt: $prompt, image_urls: [$image], image_size: "auto", quality: "high", num_images: 1, output_format: "png"}' \
  > "$work/body.json"

echo "GPT Image 2.6 편집 중... (몇 분 걸릴 수 있어요)"
# 키가 프로세스 목록에 보이지 않도록 curl 설정을 표준 입력으로 전달합니다.
status=$(printf 'header = "Authorization: Key %s"\n' "$key" |
  curl -sS --max-time 600 --config - \
    -H "Content-Type: application/json" \
    --data-binary "@$work/body.json" \
    -o "$work/response.json" -w '%{http_code}' \
    "https://fal.run/${model}") || status="000"
unset key

if [ "$status" != "200" ]; then
  echo "편집 실패 (HTTP ${status})" >&2
  head -c 2000 "$work/response.json" >&2 || true
  echo >&2
  exit 1
fi

url=$(jq -r '.images[0].url // empty' "$work/response.json")
case "$url" in
  https://*.fal.media/* | https://storage.googleapis.com/falserverless/*) ;;
  *) echo "응답에서 이미지 주소를 찾지 못했어요." >&2; exit 1 ;;
esac

mkdir -p "$outdir"
n=1
while [ -e "${outdir}/edit_${n}.png" ]; do n=$((n + 1)); done
out="${outdir}/edit_${n}.png"

if curl -sS -f -L --max-time 120 -o "${out}.part" "$url" &&
  [[ "$(file -b --mime-type "${out}.part")" == image/* ]]; then
  mv "${out}.part" "$out"
  printf '%s: %s\n' "edit_${n}.png" "$instruction" >> "${outdir}/수정기록.txt"
  echo "완료! 수정본을 저장했어요: week-2/비오는날_술상/${out}"
else
  rm -f "${out}.part"
  echo "이미지를 내려받지 못했어요." >&2
  exit 1
fi
