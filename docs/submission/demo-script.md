# Demo video script (target 2:45, hard limit 3:00)

Record at 1280×720 or larger, browser zoom 100%. Have the site open on the
*Tonight's outfits* tab, the AWS console logged in, and 2–3 new clothing photos
ready on the desktop. Speak over the screen; no camera needed.

| Time | Screen | Say (roughly) |
|---|---|---|
| 0:00–0:15 | Site, top of the page | "Winter dressing is a layering puzzle. What's warm enough for tonight, what goes over what, and what suits where I'm going? Winter Wardrobe answers that from clothes I already own." |
| 0:15–0:45 | *My wardrobe* tab → upload a photo | "I photograph a piece once. It goes straight to S3, a Lambda sends it to Amazon Rekognition, and a few seconds later it's tagged: a jacket, an outer layer, warmth 4, casual, black. Everything is sorted by layer." |
| 0:45–1:25 | *Tonight's outfits* → type a plan, e.g. "Dinner on a rooftop, smart casual" → Get outfits | "I tell it where I'm going in my own words. It reads that as a night out, smart style, outdoors, so it'll feel colder. It checks the live forecast for my city, and builds outfits that are warm enough, layered in the right order, matched in colour, and right for the occasion." |
| 1:25–1:55 | Figure: switch Outfit 1/2/3, tap a layer chip to take it off, move the shape sliders | "Each outfit is shown on a figure shaped like me, layer by layer. I can take a layer off to see what's underneath. The meter shows its warmth against what tonight needs." |
| 1:55–2:10 | Scroll to *Buy next* | "And it tells me what's missing: smart shoes would unlock four more outfits for tonight." |
| 2:10–2:40 | AWS console: S3 bucket (uploads/), Lambda list (tagItem, getOutfits, wardrobeApi), DynamoDB items, API Gateway routes, Amplify | "Under the hood it's all serverless on AWS: S3 for photos, Rekognition for tagging, three Lambdas, DynamoDB for the wardrobe, API Gateway for the API, and Amplify Hosting for the site. Each Lambda has only the permissions it needs." |
| 2:40–2:50 | Back to the site | "Winter Wardrobe: what to wear when it's cold out, from clothes you already own." |

## Checklist before uploading

- [ ] Under 3:00
- [ ] Every feature mentioned is shown on screen (judges only score what the video shows)
- [ ] AWS console shown, not just named
- [ ] No API keys, account IDs in full, or presigned photo URLs visible for long
- [ ] YouTube: unlisted or public, opens in a signed-out browser
