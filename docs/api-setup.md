# API setup

The web app talks to one **API Gateway HTTP API** with these routes. Sign-in and the demo routes are set up in
[auth-setup.md](auth-setup.md):

| Route | Lambda | What it does |
|---|---|---|
| `POST /upload-url` | `wardrobeApi` | Returns a presigned S3 PUT URL for `uploads/<userId>/<random>.jpg` |
| `GET /items` | `wardrobeApi` | Lists the user's items, each with a temporary `imageUrl` |
| `POST /detect` | `wardrobeApi` | Finds each clothing piece in a photo (Gemini boxes) |
| `PATCH /items/{itemId}` | `wardrobeApi` | Saves the user's corrections to an item |
| `DELETE /items/{itemId}` | `wardrobeApi` | Deletes the item and its photo |
| `POST /try-on` | `wardrobeApi` | Reads a product and its size chart from screenshots, or from a shop page that allows it |
| `GET /profile` | `wardrobeApi` | The user's body shape, measurements and wear log |
| `POST /profile` | `wardrobeApi` | Saves them |
| `GET /outfits` | `getOutfits` | Top 3 outfits for the weather and occasion |

The wardrobe comes from the signed-in user's token. The `/demo/…` routes need no sign-in and only read the demo wardrobe.

## 1. `wardrobeApi` Lambda

1. Lambda → **Create function** → `wardrobeApi`, Python.
2. Paste `backend/wardrobe_api/lambda_function.py` → **Deploy**.
3. Configuration → General configuration → timeout **10 s**.
4. Environment variables: `TABLE_NAME=WardrobeItems`, `BUCKET_NAME=winter-wardrobe-naveen-2026`.
5. Permissions → role → attach `AmazonS3FullAccess` and `AmazonDynamoDBFullAccess`
   (broad for the hackathon; see issue #14).

## 2. S3 CORS (lets the browser upload straight to S3)

S3 → bucket → **Permissions** → **Cross-origin resource sharing (CORS)** → Edit →
paste `backend/wardrobe_api/s3-cors.json` → Save.

## 3. HTTP API

1. API Gateway → **Create API** → **HTTP API** → Build.
2. **Integrations:** add Lambda `wardrobeApi` and Lambda `getOutfits`. Name: `winter-wardrobe-api`.
3. **Routes:**
   - `POST /upload-url` → wardrobeApi
   - `GET /items` → wardrobeApi
   - `POST /detect` → wardrobeApi
   - `PATCH /items/{itemId}` → wardrobeApi
   - `DELETE /items/{itemId}` → wardrobeApi
   - `POST /try-on`, `GET /profile`, `POST /profile` → wardrobeApi
   - `GET /outfits` → getOutfits
4. **Stage:** `$default` with auto-deploy on.
5. Create, then open **CORS** in the left menu → Configure:
   - Access-Control-Allow-Origin: `*`
   - Access-Control-Allow-Methods: `GET, POST, PATCH, DELETE, OPTIONS`
   - Access-Control-Allow-Headers: `content-type, authorization`
   - Save.
6. Copy the **Invoke URL** (looks like `https://abc123.execute-api.ap-southeast-2.amazonaws.com`).

## 4. Test in the browser

Open `<invoke URL>/demo/items`: you should see the test wardrobe as JSON.
Open `<invoke URL>/demo/outfits?city=Delhi&occasion=casual`: three outfits.

## wardrobeApi settings for /detect and /try-on

- Environment variables: `GEMINI_API_KEY`, `GEMINI_MODEL` (e.g. `gemini-3.5-flash-lite`), `GEMINI_TIMEOUT` = `20`.
  Without a key, `/detect` returns no pieces and the site adds each photo as one item.
- Configuration → General → **Timeout: 30 seconds** (the detector can take 5–15 s;
  API Gateway's own limit is 30 s).
- IAM: `dynamodb:UpdateItem` is needed for editing (see `docs/iam/wardrobeApi-policy.json`).

## Try before you buy

- `/try-on` and `/profile` use the same key, role and timeout as above. Attach the `cognito`
  authorizer to all three routes: they're for signed-in users only.
- Optional: `TRY_ON_DAILY_LIMIT` = products one person can have read per day (default 40).
- The API never opens pages on Amazon, Myntra, Flipkart, Ajio, Nykaa, Meesho or Tata CLiQ.
  The site takes the product's type, colour and cut from the words in the link, and the
  sizes from a screenshot the shopper adds. Other shops are read only if their `robots.txt` allows it.
- The profile is stored in `WardrobeItems` under `userId = profile#<user>`, and the daily count
  under `usage#<user>`, so neither shows up among the clothes.
