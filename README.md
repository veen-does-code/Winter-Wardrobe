# Winter Wardrobe

Photograph the clothes you own once, and get warm, good-looking winter outfits
for today's weather, your occasion and your style.

Built for **Winter Hacks** (WeMakeDevs × AWS).

## The problem

Winter dressing is a layering puzzle. A thin shirt and a heavy coat don't make a
good outfit for a 10 °C evening, and most fashion apps ignore temperature
completely. Winter Wardrobe works from what you already own, checks the weather,
and builds layered outfits (base → mid → outer) that are warm enough, match in
colour, and suit the occasion, with a short reason for each pick.

## The hard part

Building outfits that satisfy hard constraints (enough warmth for tonight's
temperature, layers that go over each other, colours that work together, right
formality for the occasion) from an incomplete wardrobe, and explaining why.
Rules filter the valid combinations first; ranking and explanations come after.

## Architecture

```
Browser (React, Amplify Hosting)
   │  upload photo
   ▼
Amazon S3  uploads/<userId>/<file>
   │  object-created trigger
   ▼
AWS Lambda  tagItem ──► Amazon Rekognition (labels + dominant colours)
   │
   ▼
Amazon DynamoDB  WardrobeItems
   ▲
   │  read wardrobe + profile
AWS Lambda  getOutfits ──► weather API (Open-Meteo)
   ▲
   │  GET /outfits
Amazon API Gateway
```

## AWS services

| Service | Role |
|---|---|
| Amazon S3 | Stores clothing photos |
| Amazon Rekognition | Detects the item type and dominant colours from each photo |
| AWS Lambda | Tagging pipeline and outfit engine |
| Amazon DynamoDB | Wardrobe items and user profiles |
| Amazon API Gateway | HTTP API for the frontend |
| AWS Amplify Hosting | Hosts the web app |
| Amazon Cognito | Sign-in, one private wardrobe per account |

## Status

- [x] Photo upload to S3 triggers automatic tagging (Rekognition → DynamoDB)
- [x] Outfit engine with layering, warmth, colour and occasion rules
- [x] Weather lookup by city (Open-Meteo)
- [x] API Gateway endpoints (upload URL, items, outfits)
- [x] Web app: upload, wardrobe by layer, outfits with warmth thermometer
- [x] Dressing room: an illustrated figure in your body shape wears each outfit, layer by layer
- [x] Buy next: what to add to your wardrobe for this weather and occasion
- [ ] Demo video and writeup

Progress is tracked in [Issues](https://github.com/veen-does-code/Winter-Wardrobe/issues).

## Repository layout

```
backend/
  tag_item/          Lambda: S3 photo → Rekognition → DynamoDB
  get_outfits/       Lambda: wardrobe + weather → top 3 outfits
  wardrobe_api/      Lambda: upload URLs, list and delete items
frontend/            React web app (see frontend/README.md)
docs/
  aws-setup.md       How every AWS resource is configured
```

## Setup

See [docs/aws-setup.md](docs/aws-setup.md) and [docs/api-setup.md](docs/api-setup.md).

## Branches

| Branch | Purpose |
|---|---|
| `main` | Always working, demo-ready |
| `feature/*` | One branch per feature or issue, merged into `main` by pull request |
| `docs/*` | Writeup, README and submission material |

## AI tools used

Claude (Anthropic) was used for planning, AWS setup guidance and code drafting. Google Gemini powers the in-app AI stylist.

## Third-party work

- Background removal runs in the browser with **U²-Net-p** (Qin et al., Apache-2.0), the
  small model from the [rembg](https://github.com/danielgatis/rembg) project, on
  **ONNX Runtime Web** (MIT). The model file is `frontend/public/models/u2netp.onnx`.
- Weather from [Open-Meteo](https://open-meteo.com/). Fonts: Bricolage Grotesque and
  Atkinson Hyperlegible (SIL Open Font License).
All code was reviewed, deployed and tested by the author.

## License

MIT
