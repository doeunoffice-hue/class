#!/bin/bash
# Seedream 5.5 편집(bytedance/seedream/v5.5/edit)으로 한소라 골목 스틸을 수정한다.
# 직접 만든 AI 이미지 2장(수정할 스틸, 1화 장면)을 fal에 보낸다.
# 요금은 2K 출력 1장 + 입력 2장 기준 약 $0.0765.
set -euo pipefail
cd "$(dirname "$0")"
set -a; source ../.env; set +a
img="../week-1/막장드라마/images"
out="$img/stills/sora_alley_seedream55.png"

prompt="Edit Figure 1. Keep the composition, pose, clothing, alley background, lighting and color grade exactly the same. Make only two changes: (1) change the woman's face to match the face of the young woman in Figure 2 (a fictional character from the same drama), keeping her shocked expression; (2) replace the handwriting on the yellow envelope with the clearly legible Korean text \"친자 확인\" in bold black letters. Do not add anything else from Figure 2."

req=$(mktemp)
trap 'rm -f "$req"' EXIT
{
  printf '{"prompt":%s,"image_size":{"width":2304,"height":1546},"output_format":"png","image_urls":["data:image/png;base64,' "$(jq -n --arg p "$prompt" '$p')"
  base64 -i "$img/stills/sora_alley.png" | tr -d '\n'
  printf '","data:image/png;base64,'
  base64 -i "$img/drama-figma/scene1.png" | tr -d '\n'
  printf '"]}'
} >"$req"

res=$(printf 'Authorization: Key %s\n' "$FAL_KEY" |
  curl -sS --max-time 400 https://fal.run/bytedance/seedream/v5.5/edit \
    -H @- -H 'Content-Type: application/json' -d @"$req")
url=$(jq -r '.images[0].url // empty' <<<"$res")
if [ -z "$url" ]; then
  echo "수정 실패: $res" >&2
  exit 1
fi
curl -sS --fail --max-time 200 -o "$out" "$url"
echo "저장: $out"
