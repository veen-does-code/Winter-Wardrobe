# AWS setup

Everything runs in one region: **Asia Pacific (Sydney) `ap-southeast-2`**. The
AWS Free plan locks new projects to a single region, so keep every resource there.

## What exists so far

| Service | Resource | Settings |
|---|---|---|
| S3 | `winter-wardrobe-naveen-2026` | General purpose, ACLs disabled, Block all public access on, SSE-S3 encryption, versioning off |
| DynamoDB | `WardrobeItems` | Partition key `userId` (String), sort key `itemId` (String), on-demand capacity |
| Lambda | `tagItem` | Python, timeout 30 s, env `TABLE_NAME=WardrobeItems`, code in `backend/tag_item/` |
| Lambda trigger | S3 → `tagItem` | All object create events, prefix `uploads/` |
| IAM | `tagItem` execution role | `AmazonRekognitionReadOnlyAccess`, `AmazonS3ReadOnlyAccess`, `AmazonDynamoDBFullAccess` (to be tightened, see issues) |

## S3 key layout

```
uploads/<userId>/<filename>    photos uploaded by the app (trigger tagging)
```

Only objects under `uploads/` trigger the Lambda.

## DynamoDB item shape

```json
{
  "userId": "test",
  "itemId": "dress.jpg",
  "s3Key": "uploads/test/dress.jpg",
  "category": "dress",
  "layer": "base",
  "warmth": 1,
  "formality": "formal",
  "colors": [{ "name": "pink", "hex": "#e8c4c8", "percent": 62 }],
  "labels": ["Clothing", "Dress", "Evening Dress", "Formal Wear"],
  "createdAt": "2026-12-17T12:20:00+00:00"
}
```

`layer` is one of `base`, `mid`, `outer`, `bottom`, `footwear`, `accessory`, `unknown`.
`warmth` runs from 1 (light) to 5 (very warm).

## Deploying `tagItem`

1. Lambda console → `tagItem` → **Code**.
2. Paste `backend/tag_item/lambda_function.py` into `lambda_function.py`.
3. Click **Deploy**.

To test without uploading, create a console test event from
`backend/tag_item/test_event.json` (change the key to a photo that exists in the bucket).

## Why not Amazon Bedrock

Bedrock model calls (Claude Haiku 5.5, Nova Micro) return
`Error 400: Operation not allowed` on the AWS Free plan account. Image tagging uses
Amazon Rekognition instead, which works on the Free plan. A support case is open.
