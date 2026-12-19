"""wardrobeApi Lambda

One Lambda behind an API Gateway HTTP API that serves the wardrobe:

  POST   /upload-url        -> presigned S3 PUT URL for a new photo
  GET    /items             -> the user's items, each with a photo URL
  DELETE /items/{itemId}    -> delete an item and its photo

Every request carries ?userId=<id> (a fixed demo user for now; Cognito later).
GET /outfits goes to the separate getOutfits Lambda.

Environment variables:
  TABLE_NAME   DynamoDB table (default: WardrobeItems)
  BUCKET_NAME  S3 bucket for photos (required)
"""

import base64
import json
import os
import re
import uuid
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Key
from botocore.config import Config

REGION = os.environ.get("AWS_REGION", "ap-southeast-2")
BUCKET = os.environ.get("BUCKET_NAME", "")
TABLE = os.environ.get("TABLE_NAME", "WardrobeItems")

# Regional endpoint + SigV4, so presigned URLs work from the browser
# outside us-east-1 (no redirect that would break CORS).
s3 = boto3.client("s3", region_name=REGION, config=Config(
    signature_version="s3v4", s3={"addressing_style": "virtual"}))
table = boto3.resource("dynamodb", region_name=REGION).Table(TABLE)

URL_TTL_SECONDS = 3600
ALLOWED_TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
USER_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def _plain(v):
    if isinstance(v, Decimal):
        return int(v) if v == v.to_integral_value() else float(v)
    if isinstance(v, list):
        return [_plain(x) for x in v]
    if isinstance(v, dict):
        return {k: _plain(x) for k, x in v.items()}
    return v


def _response(code, body):
    return {
        "statusCode": code,
        "headers": {"Content-Type": "application/json",
                    "Access-Control-Allow-Origin": "*"},
        "body": json.dumps(body),
    }


def _body(event):
    raw = event.get("body") or "{}"
    if event.get("isBase64Encoded"):
        raw = base64.b64decode(raw).decode()
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return {}


def _user_id(event):
    uid = (event.get("queryStringParameters") or {}).get("userId", "")
    return uid if USER_ID_RE.match(uid) else None


def create_upload_url(user_id, body):
    content_type = body.get("contentType", "image/jpeg")
    if content_type not in ALLOWED_TYPES:
        return _response(400, {"error": f"contentType must be one of {sorted(ALLOWED_TYPES)}"})
    item_id = f"{uuid.uuid4().hex[:12]}.{ALLOWED_TYPES[content_type]}"
    key = f"uploads/{user_id}/{item_id}"
    url = s3.generate_presigned_url(
        "put_object",
        Params={"Bucket": BUCKET, "Key": key, "ContentType": content_type},
        ExpiresIn=300,
    )
    return _response(200, {"uploadUrl": url, "itemId": item_id, "key": key,
                           "contentType": content_type})


def list_items(user_id):
    items, kwargs = [], {"KeyConditionExpression": Key("userId").eq(user_id)}
    while True:
        resp = table.query(**kwargs)
        items += [_plain(i) for i in resp.get("Items", [])]
        if "LastEvaluatedKey" not in resp:
            break
        kwargs["ExclusiveStartKey"] = resp["LastEvaluatedKey"]
    for i in items:
        if i.get("s3Key"):
            i["imageUrl"] = s3.generate_presigned_url(
                "get_object", Params={"Bucket": BUCKET, "Key": i["s3Key"]},
                ExpiresIn=URL_TTL_SECONDS)
    items.sort(key=lambda i: i.get("createdAt", ""), reverse=True)
    return _response(200, {"items": items})


def delete_item(user_id, item_id):
    if not item_id:
        return _response(400, {"error": "itemId is required"})
    resp = table.delete_item(Key={"userId": user_id, "itemId": item_id},
                             ReturnValues="ALL_OLD")
    old = resp.get("Attributes")
    if not old:
        return _response(404, {"error": "item not found"})
    if old.get("s3Key"):
        s3.delete_object(Bucket=BUCKET, Key=old["s3Key"])
    return _response(200, {"deleted": item_id})


def lambda_handler(event, context):
    route = event.get("routeKey", "")
    if route.startswith("OPTIONS"):
        return _response(204, {})
    if not BUCKET:
        return _response(500, {"error": "BUCKET_NAME is not set"})
    user_id = _user_id(event)
    if not user_id:
        return _response(400, {"error": "userId query parameter is required "
                                        "(letters, numbers, - and _)"})

    if route == "POST /upload-url":
        return create_upload_url(user_id, _body(event))
    if route == "GET /items":
        return list_items(user_id)
    if route == "DELETE /items/{itemId}":
        return delete_item(user_id, (event.get("pathParameters") or {}).get("itemId"))
    return _response(404, {"error": f"no route for {route!r}"})
