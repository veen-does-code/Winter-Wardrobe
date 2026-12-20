# Voice-over script

Read each line when its time comes up in the video (2:32 long). Speak slowly and leave the pauses: the captions and title cards already carry the words, so you don't need to match them exactly.

Optional: there's room for up to 25 seconds of your own AWS console footage after 2:07 (the diagram), and the video will still be under 3 minutes. Show S3 `uploads/`, the three Lambdas, the DynamoDB table and the Amplify deployment. Never show Lambda environment variables (your Gemini key is there).

| Time | Say |
|---|---|
| 0:00 | This is Winter Wardrobe. Dress for the cold, in clothes you already own. |
| 0:06 | When it gets cold, getting dressed becomes a puzzle. |
| 0:15 | Is this warm enough tonight? What goes under what? Does it suit where I'm going? |
| 0:27 | Most of our clothes sit unworn, so we keep buying more. |
| 0:36 | Winter Wardrobe dresses you from clothes you already own. |
| 0:44 | First, photograph each piece of clothing once. |
| 0:50 | Rekognition recognises it, Gemini reads its colour, and it's sorted into a layer. |
| 0:57 | Then just ask, the way you'd ask a friend. |
| 1:05 | It checks tonight's forecast for your city. |
| 1:10 | Then an AI stylist answers, using only your clothes. |
| 1:16 | Every outfit is warm enough and layered in the right order. |
| 1:21 | It's drawn on a figure shaped like you, with tips on how to wear it. |
| 1:27 | Ask for a friend's wedding, and it reaches for the red blazer. |
| 1:33 | Tap any layer to take it off and see what's underneath. |
| 1:39 | Under the blazer: a black sweater, with the shirt collar showing. |
| 1:44 | It also suggests what to buy next, with links sorted by rating. |
| 1:53 | Or mix and match yourself, and watch the figure change. |
| 1:57 | Surprise me deals a random look that still follows the rules. |
| 2:02 | And if pieces clash, it tells you why. |
| 2:07 | Under the hood, it's all serverless on AWS. |
| 2:11 | Photos go to S3. A Lambda tags them and saves them in DynamoDB. |
| 2:17 | The site runs on Amplify. API Gateway calls a Lambda that builds the outfits. |
| 2:24 | Winter Wardrobe. Dress for the cold, in clothes you already own. |
