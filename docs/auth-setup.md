# Sign-in setup (Amazon Cognito)

Visitors see the public, read-only demo wardrobe (`DEMO_USER_ID`, default `test`).
Signing in switches the site to that person's own wardrobe.

Do the steps in this order: the live site keeps working (read-only) throughout.

## 1. Tidy the demo wardrobe

Once the new `wardrobeApi` is deployed nobody can edit the demo from the site,
so remove duplicates and unrecognised items first.

## 2. User pool

Cognito → User pools → **Create user pool** (ap-southeast-2):

- Application type: **Single-page application (SPA)**, name `winter-wardrobe-web`. This type has no client secret.
- Sign-in identifier: **Email** only. Required sign-up attribute: **email**.
- Self-registration on. Return URL: `https://winter-wardrobe.amplify.app`.

Then **App clients** → `winter-wardrobe-web` → Edit → Authentication flows: also tick
**Sign in with username and password (ALLOW_USER_PASSWORD_AUTH)** → Save.

Note the **User pool ID** (`ap-southeast-2_…`) and the **Client ID**. Neither is secret.

## 3. Lambdas

Deploy the new `wardrobeApi` and `getOutfits`. `wardrobeApi`'s role needs
`dynamodb:PutItem` (see `docs/iam/wardrobeApi-policy.json`).

## 4. New routes and CORS

| Route | Lambda | Authorizer |
|---|---|---|
| `GET /demo/items` | wardrobeApi | none |
| `GET /demo/outfits` | getOutfits | none |
| `POST /copy-demo` | wardrobeApi | JWT |

CORS: add `authorization` to Access-Control-Allow-Headers (keep `content-type`).

## 5. JWT authorizer

API Gateway → `winter-wardrobe-api` → Authorization → Manage authorizers → Create → **JWT**:

- Name `cognito`, identity source `$request.header.Authorization`
- Issuer `https://cognito-idp.ap-southeast-2.amazonaws.com/<User pool ID>`
- Audience: the **Client ID**

## 6. Website

Amplify → Environment variables: add `VITE_COGNITO_CLIENT_ID` = the Client ID, delete
`VITE_USER_ID`, then deploy `main`.

## 7. Attach the authorizer

Attach `cognito` to every route **except** the two `/demo/…` ones:
`GET /items`, `GET /outfits`, `POST /upload-url`, `POST /detect`, `POST /copy-demo`,
`PATCH /items/{itemId}`, `DELETE /items/{itemId}`.

Until this is done, signed-in requests are refused (the Lambda logs
"Is the JWT authorizer attached to this route?").

## Good to know

- Cognito's built-in email sender has a small daily limit. For more sign-ups, connect Amazon SES.
- `/demo/outfits` is public and calls Gemini. Throttling on that route limits misuse.
