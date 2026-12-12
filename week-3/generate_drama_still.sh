#!/bin/bash
# 레퍼런스 사진의 색감·빛을 글로 옮겨, 한소라(가상 인물) 스틸 1장을 만든다.
# 레퍼런스 사진 자체는 fal에 올리지 않는다. 실행할 때마다 fal 요금이 청구된다.
set -euo pipefail
cd "$(dirname "$0")"
set -a; source ../.env; set +a
out_dir="../week-1/막장드라마/images/stills"
mkdir -p "$out_dir"

prompt="A photorealistic official still photo from a fictional Korean TV drama, high-end production quality. The character is an invented adult woman, not resembling any real actress: Han Sora, shoulder-length black hair with soft bangs, beige trench coat over a cream knit sweater, brown leather shoulder bag. She stops in the middle of a sunny Seoul back alley, clutching a yellowed document envelope to her chest, looking off to the side with a shocked, shaken expression as if she has just learned a family secret. Medium shot from the waist up, subject slightly left of center. Bright high-key late-morning sunlight, soft glowing backlight on the hair, clean airy color grade, natural luminous skin, gentle pastel accents of teal and red-orange in the background, 85mm lens, creamy shallow depth of field. No text, no logo, no frame, no watermark."

res=$(printf 'Authorization: Key %s\n' "$FAL_KEY" |
  curl -sS --max-time 400 https://fal.run/google/nano-banana-3 \
    -H @- -H 'Content-Type: application/json' \
    -d "$(jq -n --arg p "$prompt" \
      '{prompt:$p, aspect_ratio:"3:2", resolution:"2K", output_format:"jpeg"}')")
url=$(jq -r '.images[0].url // empty' <<<"$res")
if [ -z "$url" ]; then
  echo "생성 실패: $res" >&2
  exit 1
fi
curl -sS --fail --max-time 200 -o "$out_dir/sora_alley.jpg" "$url"
echo "저장: $out_dir/sora_alley.jpg"
