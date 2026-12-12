#!/bin/bash
# fal의 Nano Banana 3(google/nano-banana-3)로 이미지 2장을 만든다.
# 키는 class/.env 의 FAL_KEY 를 읽는다. 실행할 때마다 fal 요금이 청구된다.
set -euo pipefail
cd "$(dirname "$0")"
set -a; source ../.env; set +a
mkdir -p images

generate() {
  local out="$1" ratio="$2" prompt="$3" res url
  res=$(printf 'Authorization: Key %s\n' "$FAL_KEY" |
    curl -sS --max-time 400 https://fal.run/google/nano-banana-3 \
      -H @- -H 'Content-Type: application/json' \
      -d "$(jq -n --arg p "$prompt" --arg r "$ratio" \
        '{prompt:$p, aspect_ratio:$r, resolution:"2K", output_format:"jpeg"}')")
  url=$(jq -r '.images[0].url // empty' <<<"$res")
  if [ -z "$url" ]; then
    echo "$out 생성 실패: $res" >&2
    return 1
  fi
  curl -sS --fail --max-time 200 -o "images/$out" "$url"
  echo "저장: images/$out"
}

generate natto_tofu_barley.jpg 3:2 \
"A realistic, appetizing food photograph of a Korean natto tofu barley rice bibimbap in a wide white ceramic bowl. A bed of cooked barley rice, topped in neat sections with golden pan-seared tofu cubes, seasoned blanched spinach, julienned stir-fried carrot, a few slices of avocado, and well-stirred natto with visible sticky strings. A sunny-side-up fried egg in the center, thin strips of roasted seaweed, a sprinkle of sesame seeds. A small bowl of soy sesame dressing, a spoon and chopsticks beside it on a light wooden table. Soft natural window light, 45 degree angle, shallow depth of field. No text, no watermark."

generate drama_ep1_s1.jpg 16:9 \
"A cinematic still from a fictional over-the-top Korean melodrama, photorealistic, all characters are invented adults. Morning, inside a crowded Seoul subway car under a heavy overcast sky. The train has braked suddenly: a young Korean woman with shoulder-length black hair and soft bangs, wearing a beige trench coat over a cream knit sweater with a brown leather shoulder bag, has stumbled into the arms of a tall young Korean man with black hair in a black long coat and black turtleneck. Their eyes lock dramatically at close range, she is startled, he is stunned. An old gold half-heart broken pendant necklace is falling from her bag, caught mid-air and in sharp focus. Blurred surprised passengers behind them, grey city skyline through the window. Dramatic lighting, shallow depth of field, cool desaturated color grade. No text, no subtitles, no watermark."
