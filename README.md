# Winter Wardrobe

Photograph the clothes you own once, then ask an AI stylist what to wear. You get
warm, layered outfits for tonight's weather, shown on a figure shaped like you.

**Live site:** https://winter-wardrobe.amplify.app. It opens on a demo wardrobe, no account needed.

Built for **Winter Hacks** (WeMakeDevs × AWS).

## What it does

- **Smart wardrobe:** add a photo of one piece or several laid out together. Each piece is
  found, cut out from its background, recognised, and tagged with its colour, pattern, fit
  and vibe. You can correct anything it gets wrong.
- **Ask your stylist:** type a plain request, like "friend's wedding, need to look formal"
  or "three outfits with my blue jeans". You get up to three outfits with notes on how to
  wear them.
- **3D dressing room:** each outfit is worn by a 3D figure with your body type, build, height
  and skin tone. Drag to turn it, pinch to zoom, and take layers off to see what's underneath.
- **Mix and match:** build a look one piece at a time, or press *Surprise me*. It shows how warm
  the look is and warns you when pieces clash.
- **Try before you buy:** paste a product link and add its size chart. You see it on a figure
  built from your measurements, get the size to take, and see where it's tight or loose and
  what it goes with in your wardrobe.
- **Buy next:** what's missing for this plan and weather, with store searches sorted by rating.
- **Accounts:** everyone gets a private wardrobe. Visitors can try the read-only demo.

## The problem

Winter dressing is a layering puzzle. A thin shirt and a heavy coat don't make a
good outfit for a 10 °C evening, and most fashion apps ignore temperature
completely. Winter Wardrobe works from what you already own, checks the weather,
and builds layered outfits (base → mid → outer) that are warm enough, match in
colour, and suit the occasion, with a short reason for each pick.

## How the 3D figure works

One photo isn't enough to rebuild a garment in 3D, so each type of clothing has its own
model, dyed with your item's colour and given its pattern and fit. It's a good preview of a
look, but not an exact copy of the garment and not a sizing tool.

The models follow the body shape you set, and each layer sits outside the one below it: a
hood lies over a coat's collar, and hidden parts of inner layers are left out so nothing
pokes through. Sarees and shawls use the closest model for now. Browsers without WebGL get
a drawn figure instead. [tools/avatar](tools/avatar/README.md) explains how the models are made.

## The hard part

Building outfits that satisfy hard constraints (enough warmth for tonight, layers that go
over each other, colours that work together, the right formality) from an incomplete
wardrobe, and explaining why.

Rules and AI split the work. The rules engine on Lambda works out which outfits are valid,
and the AI stylist can only choose from that list, so it can't suggest a T-shirt for a 2 °C
evening. If the AI is unavailable, the engine's own top three are shown.

## Architecture

```
Browser (React, on Amplify Hosting) ──── sign-in ────► Amazon Cognito
   │                         │
   │ photo (presigned URL)   │ requests, with a token when signed in
   ▼                         ▼
Amazon S3               Amazon API Gateway (JWT authorizer; /demo routes are public)
   │                         │
   │ object created          ├─► AWS Lambda  wardrobeApi ─► Gemini (finds pieces in a photo)
   ▼                         │
AWS Lambda  tagItem          └─► AWS Lambda  getOutfits ──► Open-Meteo (forecast)
   ├─► Amazon Rekognition                       │      └──► Gemini (stylist)
   ├─► Gemini                                   │
   ▼                                            ▼
Amazon DynamoDB  WardrobeItems  ◄───────────────┘
```

`wardrobeApi` also reads and writes `WardrobeItems`. Background removal runs in the browser.

## AWS services

| Service | Role |
|---|---|
| Amazon S3 | Stores clothing photos, uploaded straight from the browser |
| Amazon Rekognition | Detects the type of garment and its dominant colours |
| AWS Lambda | `tagItem`, `getOutfits` (outfit engine) and `wardrobeApi` |
| Amazon DynamoDB | Stores each person's tagged clothes |
| Amazon API Gateway | HTTP API, and checks sign-in tokens |
| Amazon Cognito | Accounts: email sign-up, sign-in and password reset |
| AWS Amplify Hosting | Builds and hosts the web app from `main` |

Google Gemini and Open-Meteo are the two services outside AWS.

## Status

Working and live:

- [x] Photo tagging with Rekognition and Gemini
- [x] Several pieces from one photo, background removal and editable details
- [x] Outfit engine: layering, warmth, colour and occasion rules with a live forecast
- [x] AI stylist, Buy next, and Mix and match
- [x] Accounts, with a public read-only demo
- [x] Least-privilege IAM role for each Lambda
- [x] 3D figure in two body types that turns and zooms ([#41](https://github.com/veen-does-code/Winter-Wardrobe/issues/41): speed on phones still to be tested)
- [x] Try before you buy, with a figure made from your measurements
- [x] Body shape, measurements and wear log saved to the account
- [x] 3D clothes with real collars, seams and creases, layered up to three deep

Next:

- [ ] Check the size advice against real clothes that are known to fit

## Repository layout

```
backend/
  tag_item/          Lambda: S3 photo → Rekognition + Gemini → DynamoDB
  get_outfits/       Lambda: wardrobe + weather → three styled outfits
  wardrobe_api/      Lambda: find pieces, upload URLs, list, edit, delete, copy the demo,
                     read size charts, save the profile
frontend/            React web app (see frontend/README.md)
tools/avatar/        Builds the 3D figure and clothes
docs/
  aws-setup.md       S3, DynamoDB, Rekognition and the tagging and outfit Lambdas
  api-setup.md       API Gateway routes, CORS and wardrobeApi
  auth-setup.md      Cognito, the authorizer and the demo wardrobe
  iam/               Policies for the Lambda roles
  submission/        Hackathon writeup and video script
```

## Setup

To look around without AWS, run the web app on its own; it falls back to sample clothes
(see [frontend/README.md](frontend/README.md)). For the full app, follow these in order:

1. [docs/aws-setup.md](docs/aws-setup.md)
2. [docs/api-setup.md](docs/api-setup.md)
3. [docs/auth-setup.md](docs/auth-setup.md)

## Branches

`main` is what's live. Work happens on `features` and is merged into `main` by pull request.

## AI tools used

- **Claude (Anthropic)** helped with planning, code, design, AWS setup guidance and docs.
- **Google Gemini** runs inside the app: it finds and tags clothes, and it's the stylist.

All code was reviewed, deployed and tested by the author.

## Third-party work

- Background removal runs in the browser with **U²-Net-p** (Qin et al., Apache-2.0), the
  small model from the [rembg](https://github.com/danielgatis/rembg) project, on
  **ONNX Runtime Web** (MIT). The model file is `frontend/public/models/u2netp.onnx`.
- The 3D figure is built from the [MakeHuman](https://github.com/makehumancommunity/makehuman)
  base mesh and shape targets. Its clothes, shoes, hair and skin start from MakeHuman's
  artist-made outfits, refitted by `tools/avatar`. All of these are CC0, by the MakeHuman
  team, Margaret Toigo, culturalibre, wdg and others.
- Weather from [Open-Meteo](https://open-meteo.com/). Fonts: Bricolage Grotesque and
  Atkinson Hyperlegible (SIL Open Font License).
- Built with React, Vite and Three.js (MIT).

## License

MIT
