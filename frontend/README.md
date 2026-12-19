# Winter Wardrobe web app

React + Vite. Two views: **Tonight's outfits** (weather, occasion, three layered
outfits with a warmth thermometer) and **My wardrobe** (upload photos, items
grouped by layer).

## Run locally

```
cd frontend
npm install
npm run dev
```

With no `.env.local`, the app shows sample clothes, so it works without AWS.
To use the real backend, copy `.env.example` to `.env.local` and set:

```
VITE_API_URL=https://<id>.execute-api.ap-southeast-2.amazonaws.com
VITE_USER_ID=test
```

`VITE_USER_ID=test` shows the test wardrobe already in DynamoDB; the default is `demo`.

## Deploy (AWS Amplify Hosting)

`amplify.yml` in the repo root builds this folder. In Amplify, connect the GitHub
repo, branch `main`, tick "My app is a monorepo" with root `frontend`, and add the
environment variables `VITE_API_URL` and `VITE_USER_ID`.
