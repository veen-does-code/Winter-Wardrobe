# Winter Wardrobe web app

React + Vite, with four views:

- **Tonight's outfits:** ask the stylist, see three outfits on the figure, and what to buy next.
- **Mix and match:** try pieces on the figure yourself.
- **Try before you buy:** a product link and its size chart become a size and a fit on the figure.
  `src/fit.js` holds the sizing rules, `src/product.js` reads links. `npm test` checks both.
- **My wardrobe:** add photos, and edit or remove clothes. Visitors see the read-only demo wardrobe here.

## Run locally

```
cd frontend
npm install
npm run dev
```

The 3D figure is drawn by `src/avatar3d.js` from the files in `public/avatar-v3`, loaded as
each garment is worn. If you rebuild those files, use a new folder name so browsers don't mix
old and new ones.

With no `.env.local`, the app shows sample clothes, so it works without AWS.
To use the real backend, copy `.env.example` to `.env.local` and set:

| Variable | What it is |
|---|---|
| `VITE_API_URL` | API Gateway invoke URL, no slash at the end |
| `VITE_COGNITO_CLIENT_ID` | Cognito app client ID (not a secret). Leave it out for a demo-only site with no sign-in |
| `VITE_COGNITO_REGION` | Optional, default `ap-southeast-2` |

## Deploy (AWS Amplify Hosting)

`amplify.yml` in the repo root builds this folder. In Amplify, connect the GitHub
repo, branch `main`, tick "My app is a monorepo" with root `frontend`, and add
`VITE_API_URL` and `VITE_COGNITO_CLIENT_ID`. They're read during the build, so
redeploy after changing them.
