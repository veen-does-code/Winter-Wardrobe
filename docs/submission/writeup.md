# Winter Wardrobe

**What to wear when it's cold out, from clothes you already own.**

Live site: https://winter-wardrobe.amplify.app · Repo: https://github.com/veen-does-code/Winter-Wardrobe · Video: <YouTube link>

## The problem

Winter dressing is a layering puzzle. Is a shirt and jacket enough for tonight,
or do I need a sweater under it? Does the blazer go with boots? Most outfit apps
ignore the weather completely, and most people own more than they remember.
Winter Wardrobe works from the clothes you already have and tonight's forecast.

## What it does

1. **Photograph your clothes once.** Each photo is tagged automatically: what it
   is, which layer it is (base, mid, outer, bottom, shoes, accessory), how warm
   it is, how formal it is, and its colours.
2. **Say where you're going, in your own words.** "Dinner on a rooftop, smart
   casual" is read as a night out, smart style, outdoors (so it feels colder).
3. **Get three outfits for tonight.** Built from the live forecast for your
   city: warm enough without overheating, layered in wearing order, colours that
   go together, and right for the occasion. A blazer is never paired with a
   hoodie or a casual scarf.
4. **See them on a figure shaped like you.** Set your build, height, shoulders,
   waist, hips and skin tone; tap a layer to take it off and see what's under it.
5. **Buy next.** It suggests the one or two pieces that would unlock the most new
   outfits for this weather and occasion.

## The hard part

Building outfits that meet hard constraints from an incomplete wardrobe and
explaining them. Rules decide what's valid first (warmth window for the
coldest "feels like" temperature in the next 12 hours, layer order, occasion,
style clashes), then valid outfits are ranked (warmth fit, colour harmony,
occasion and style fit, undertone) and the top three are picked so they don't
repeat the same pieces.

## Where AWS fits

| Service | What it does here |
|---|---|
| **Amazon S3** | Stores clothing photos; the browser uploads directly with presigned URLs |
| **Amazon Rekognition** | Detects the garment and its dominant colours from each photo |
| **AWS Lambda** | `tagItem` (S3 trigger → Rekognition → DynamoDB), `getOutfits` (weather, plan reading, outfit engine, gap finder), `wardrobeApi` (upload URLs, list, delete) |
| **Amazon DynamoDB** | The wardrobe: one item per piece, keyed by user |
| **Amazon API Gateway** | HTTP API for the web app |
| **AWS Amplify Hosting** | Builds and hosts the React app from GitHub |
| **AWS IAM** | Least-privilege inline policy per Lambda |

Outside AWS: **Google Gemini** (called from the Lambdas) looks at each photo to
name its real colours, pattern, fit and vibe, reads the plan sentence, writes
the styling notes and picks specific pieces to buy. The rule engine still
decides which outfits are valid, and the app falls back to rules if Gemini is
unavailable. Weather comes from Open-Meteo (free, no key).

## What I'd do next

- Move the AI layer to Amazon Bedrock (model access was blocked on the Free
  plan during the event, so Gemini is used instead)
- Sign-in with Amazon Cognito so each person has their own wardrobe
- Learn from which outfits people actually wear

## Built with

React + Vite, Python Lambdas, and the AWS services above. AI tools used:
Claude (Anthropic) for planning, AWS setup guidance and drafting code; all code
was reviewed, deployed and tested by me.
