# Demo video script (target 2:45, hard limit 3:00)

Record at 1920×1080 if you can (1280×720 minimum), browser zoom 100%, in a
clean browser window. Before recording: re-upload your own clothes so they
have AI colour and vibe tags, open the site on *Tonight's outfits*, keep the
AWS console signed in on another tab, and have one new clothing photo ready.
The outfits call takes ~4 s; keep talking while it loads.

| Time | Screen | Say (roughly) |
|---|---|---|
| 0:00–0:15 | Hero. Move the mouse slowly so the woven grid and snow react. | "Winter dressing is a layering puzzle: what's warm enough tonight, what goes over what, and what suits where I'm going. Winter Wardrobe answers that from clothes I already own." |
| 0:15–0:45 | *My wardrobe*: upload one photo, wait for "Added as…", point at the tile. | "I photograph a piece once. It goes straight to Amazon S3, a Lambda sends it to Amazon Rekognition to recognise it, and Gemini reads its real colour, fit and vibe. Everything lands in DynamoDB, sorted by layer." |
| 0:45–1:15 | *Tonight's outfits*: type "rooftop dinner date, smart casual" → Get outfits. Show the big temperature and the plan line. | "I just say where I'm going. It reads that as a night out, smart style, outdoors, so it'll feel colder, and pulls the live forecast for my city." |
| 1:15–1:50 | Dressing room: switch Outfit 1 / 2 / 3, tap a layer chip to take the coat off and put it back, drag a shape slider. | "The rules pick outfits that are warm enough, layered in the right order and right for the occasion. Each one is drawn on a figure shaped like me; I can take a layer off to see what's underneath." |
| 1:50–2:10 | Point at the outfit title, *Wear it* and *Colour* notes, and the warmth meter. | "Then an AI stylist names the look and tells me how to wear it, and why the colours work with my undertone." |
| 2:10–2:25 | Scroll to *Buy next*, click one store link (it opens a rated search). | "And it tells me what's missing: a specific piece that fits my wardrobe and this plan, with links sorted by rating." |
| 2:25–2:50 | AWS console: S3 `uploads/`, Lambda list (tagItem, getOutfits, wardrobeApi), DynamoDB items, API Gateway routes, Amplify deployments. | "It's all serverless on AWS: S3, Rekognition, three Lambdas, DynamoDB, API Gateway and Amplify Hosting, each Lambda with only the permissions it needs." |
| 2:50–2:58 | Back to the hero. | "Winter Wardrobe. Dress for the cold, in clothes you already own." |

## Checklist before uploading

- [ ] Under 3:00
- [ ] Every feature mentioned is shown on screen (judges only score what the video shows)
- [ ] AWS console shown, not just named
- [ ] No API keys or Lambda environment variables on screen (don't open the Gemini key)
- [ ] No full account IDs or long presigned photo URLs held on screen
- [ ] YouTube: unlisted or public, opens in a signed-out browser
