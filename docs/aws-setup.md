# AWS setup

Everything runs in one region: **Asia Pacific (Sydney) `ap-southeast-2`**. The
AWS Free plan locks new projects to a single region, so keep every resource there.

## What exists so far

| Service | Resource | Settings |
|---|---|---|
| S3 | `winter-wardrobe-naveen-2026` | General purpose, ACLs disabled, Block all public access on, SSE-S3 encryption, versioning off |
| DynamoDB | `WardrobeItems` | Partition key `userId` (String), sort key `itemId` (String), on-demand capacity |
| Lambda | `tagItem` | Python, timeout 30 s, env `TABLE_NAME=WardrobeItems`, code in `backend/tag_item/` |
| Lambda trigger | S3 → `tagItem` | All object create events, prefix `uploads/` |
| Lambda | `getOutfits` | Python, timeout 15 s, env `TABLE_NAME=WardrobeItems`, code in `backend/get_outfits/` |
| IAM | all three Lambda roles | Least-privilege inline policies, see `docs/iam/` |

## S3 key layout

```
uploads/<userId>/<filename>    photos uploaded by the app (trigger tagging)
```

Only objects under `uploads/` trigger the Lambda.

## DynamoDB item shape

```json
{
  "userId": "test",
  "itemId": "dress.jpg",
  "s3Key": "uploads/test/dress.jpg",
  "category": "dress",
  "layer": "base",
  "warmth": 1,
  "formality": "formal",
  "matchedLabel": "Evening Dress",
  "colors": [{ "name": "pink", "hex": "#e8c4c8", "percent": 62 }],
  "labels": ["Clothing", "Dress", "Evening Dress", "Formal Wear"],
  "createdAt": "2026-12-17T12:20:00+00:00"
}
```

`layer` is one of `base`, `mid`, `outer`, `bottom`, `footwear`, `accessory`, `unknown`.
`warmth` runs from 1 (light) to 5 (very warm).
`matchedLabel` is the Rekognition label that decided the category (useful for debugging).

## How tagging picks a category

1. Every Rekognition label and alias is mapped to its confidence.
2. Each rule in `ITEM_RULES` whose label is present gets that confidence as its score.
   Footwear and accessories lose 15 points, so a shirt photo with shoes in it stays a shirt.
3. The highest score wins. A more specific rule (earlier in the list) wins if it is
   within 1 point, so "Evening Dress" beats "Dress".
4. "Formal Wear", "Tuxedo", "Evening Dress" or "Gown" at 85 %+ sets formality to formal.

## Deploying `tagItem`

1. Lambda console → `tagItem` → **Code**.
2. Paste `backend/tag_item/lambda_function.py` into `lambda_function.py`.
3. Click **Deploy**.

To test without uploading, create a console test event from
`backend/tag_item/test_event.json` (change the key to a photo that exists in the bucket).

## Why not Amazon Bedrock

Bedrock model calls (Claude Haiku 5.5, Nova Micro) return
`Error 400: Operation not allowed` on the AWS Free plan account. Image tagging uses
Amazon Rekognition instead, which works on the Free plan. A support case is open.

## Outfit engine (`getOutfits`)

Input (test event or API query string): `userId` (required), `city`, `occasion`
(`casual`, `college`, `office`, `wedding`, `night out`, `trek`), `undertone`
(`warm`, `cool`, `neutral`), and `tempC` to override the weather for demos.

1. **Weather:** Open-Meteo (free, no key) gives the coldest "feels like"
   temperature over the next 12 hours. If the call fails, 15 °C is used.
2. **Target warmth:** `(25 - feelsLike) / 2.5`. 0 at 25 °C, 4 at 15 °C, 8 at 5 °C.
3. **Valid outfits:** a base layer, a bottom (unless it's a dress), footwear,
   optional mid/outer layers, and up to two accessories below 15 °C. Upper-body
   warmth must be between target − 1 and target + 4. Items must suit the occasion
   (footwear and accessories are judged loosely).
4. **Ranking:** closeness to slightly above the target, colour harmony (neutrals
   plus at most one accent, or a complementary pair), occasion fit, undertone
   colours near the face, and boots when it's below 10 °C.
5. **Style rules:** a blazer or suit jacket is never paired with a hoodie,
   boots, trainers or a scarf; mixing formal and casual pieces costs points;
   shoes must suit the occasion when you own a pair that does; knitwear is
   allowed at the office; scarves and beanies only appear when the outfit needs
   the warmth or it feels below 5 °C.
6. **Top 3:** picked so they don't repeat the same main pieces, each with a short
   explanation.

## AI layer (Google Gemini, optional)

Both `tagItem` and `getOutfits` use Gemini when the Lambda has a
`GEMINI_API_KEY` environment variable (free key from aistudio.google.com).
Without it, everything still works on Rekognition and the rules.

| Lambda | Gemini does | Settings |
|---|---|---|
| `tagItem` | Looks at the photo: real colour names and hex, pattern, material, fit, vibe tags; category if Rekognition didn't recognise it | `GEMINI_API_KEY`, optional `GEMINI_MODEL`; timeout 30 s |
| `getOutfits` | Reads the plan sentence; writes a title, "wear it" and colour note per outfit; picks up to 3 specific pieces to buy | `GEMINI_API_KEY`, optional `GEMINI_MODEL`; timeout **30 s** |

The rules still choose which outfits are valid (warmth, layers, occasion,
style clashes). Gemini only reads, names and explains. Every Gemini call has a
9 s timeout and falls back to the rule-based result on any error.

Shopping links are store searches (Amazon.in sorted by average customer
review, and Myntra) for the suggested piece, not specific product pages.
