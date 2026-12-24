"""wardrobeApi Lambda

One Lambda behind an API Gateway HTTP API that serves the wardrobe:

  POST   /upload-url        -> presigned S3 PUT URL for a new photo
  POST   /detect            -> find each clothing piece in a photo (Gemini)
  GET    /items             -> the user's items, each with a photo URL
  PATCH  /items/{itemId}    -> correct an item's details
  DELETE /items/{itemId}    -> delete an item and its photo
  POST   /copy-demo         -> copy the demo clothes into the user's wardrobe
  GET    /demo/items        -> the demo wardrobe (public, read-only)

Everything except /demo/* needs a Cognito token (API Gateway JWT authorizer).
GET /outfits goes to the separate getOutfits Lambda.

Environment variables:
  TABLE_NAME   DynamoDB table (default: WardrobeItems)
  BUCKET_NAME  S3 bucket for photos (required)
  DEMO_USER_ID whose wardrobe is the public demo (default: test)
  GEMINI_API_KEY, GEMINI_MODEL, GEMINI_TIMEOUT   for /detect (optional;
               without a key, /detect answers with no pieces and the site
               adds the whole photo as one item)
"""

import base64
import json
import os
import re
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone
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
ITEM_ID_RE = re.compile(r"^[A-Za-z0-9_.-]{1,80}$")

GEMINI_KEY = os.environ.get("GEMINI_API_KEY", "")
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.6-flash")
GEMINI_TIMEOUT = float(os.environ.get("GEMINI_TIMEOUT", "20"))

# category -> layer, the same catalogue the tagger uses
CATALOGUE = {
    "beanie": "accessory", "cap": "accessory", "gloves": "accessory", "hat": "accessory",
    "scarf": "accessory", "dress": "base", "kurta": "base", "saree": "base", "shirt": "base",
    "tshirt": "base", "jeans": "bottom", "shorts": "bottom", "skirt": "bottom",
    "trousers": "bottom", "boots": "footwear", "shoes": "footwear", "sneakers": "footwear",
    "cardigan": "mid", "fleece": "mid", "hoodie": "mid", "sweater": "mid",
    "sweatshirt": "mid", "vest": "mid", "blazer": "outer", "coat": "outer",
    "jacket": "outer", "shawl": "outer", "suit": "outer",
}
LAYERS = {"base", "mid", "outer", "bottom", "footwear", "accessory"}
FORMALITY = {"casual", "smart", "formal", "ethnic"}
PATTERNS = {"solid", "striped", "checked", "printed", "graphic", "textured"}
FITS = {"slim", "regular", "relaxed", "oversized"}
HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")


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


DEMO_USER_ID = os.environ.get("DEMO_USER_ID", "test")


def _who(event):
    """(user id, is_demo) for a request, or (None, False) if it needs sign-in.

    Signed-in requests carry a Cognito token that API Gateway's JWT authorizer
    has already checked; the user is the token's `sub`. A userId in the URL is
    never trusted. Everyone else can only read the demo wardrobe."""
    route = event.get("routeKey", "")
    ctx = event.get("requestContext") or {}
    claims = ((ctx.get("authorizer") or {}).get("jwt") or {}).get("claims") or {}
    if route.startswith("GET /demo/"):
        return DEMO_USER_ID, True
    if claims.get("sub"):
        return claims["sub"], False
    has_token = any(k.lower() == "authorization" for k in (event.get("headers") or {}))
    if route.startswith("GET ") and not has_token:
        return DEMO_USER_ID, True
    if has_token:
        print(f"{route}: token sent but no claims. Is the JWT authorizer attached to this route?")
    return None, False


def create_upload_url(user_id, body):
    content_type = body.get("contentType", "image/jpeg")
    if content_type not in ALLOWED_TYPES:
        return _response(400, {"error": f"contentType must be one of {sorted(ALLOWED_TYPES)}"})
    item_id = f"{uuid.uuid4().hex[:12]}.{ALLOWED_TYPES[content_type]}"
    key = f"uploads/{user_id}/{item_id}"
    params = {"Bucket": BUCKET, "Key": key, "ContentType": content_type}
    # what the detector called this piece, for the tagger ("blazer: red wool blazer")
    hint = urllib.parse.quote(str(body.get("hint", ""))[:80])
    if hint:
        params["Metadata"] = {"hint": hint}
    url = s3.generate_presigned_url("put_object", Params=params, ExpiresIn=300)
    headers = {"Content-Type": content_type}
    if hint:
        headers["x-amz-meta-hint"] = hint
    return _response(200, {"uploadUrl": url, "itemId": item_id, "key": key,
                           "contentType": content_type, "headers": headers})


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


DETECT_PROMPT = """Find every separate clothing item, pair of shoes and accessory in this photo
that someone could add to their wardrobe. Skip people's faces, hands and bodies, hangers,
furniture and anything that isn't worn. If a person is wearing an outfit, list each garment.
A pair of shoes or gloves is one item. At most 12 items.
Reply with JSON only: a list of
{{"label": short description with colour and material (e.g. "red wool blazer"),
  "category": one of {cats} or "unknown",
  "box_2d": [ymin, xmin, ymax, xmax] normalised to 0-1000}}"""


def gemini_json(prompt, image_bytes, mime):
    body = json.dumps({
        "contents": [{"role": "user", "parts": [
            {"text": prompt},
            {"inline_data": {"mime_type": mime, "data": base64.b64encode(image_bytes).decode()}}]}],
        "generationConfig": {"responseMimeType": "application/json"},
    }).encode()
    req = urllib.request.Request(
        f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent",
        data=body, method="POST",
        headers={"Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY})
    with urllib.request.urlopen(req, timeout=GEMINI_TIMEOUT) as r:
        data = json.loads(r.read().decode())
    text = data["candidates"][0]["content"]["parts"][0]["text"].strip()
    text = text.removeprefix("```json").removeprefix("```").removesuffix("```")
    return json.loads(text)


def detect_pieces(body):
    """Boxes for each piece in a photo, as fractions: {x, y, w, h}.
    An empty list means 'add the whole photo as one item'."""
    mime = body.get("contentType", "image/jpeg")
    if mime not in ALLOWED_TYPES:
        return _response(400, {"error": f"contentType must be one of {sorted(ALLOWED_TYPES)}"})
    try:
        img = base64.b64decode(body.get("image", ""), validate=True)
    except (ValueError, TypeError):
        return _response(400, {"error": "image must be base64"})
    if not img or len(img) > 4_000_000:
        return _response(400, {"error": "send a photo under 4 MB (resize it first)"})
    if not GEMINI_KEY:
        return _response(200, {"pieces": [], "ai": False})
    try:
        found = gemini_json(DETECT_PROMPT.format(cats=sorted(CATALOGUE)), img, mime)
    except Exception as e:  # network, quota, bad JSON
        print(f"detect failed: {type(e).__name__}: {e}")
        return _response(200, {"pieces": [], "ai": False})
    pieces = []
    for p in found if isinstance(found, list) else []:
        try:
            y0, x0, y1, x1 = [max(0.0, min(1000.0, float(v))) / 1000 for v in p["box_2d"]]
        except (KeyError, TypeError, ValueError):
            continue
        if x1 - x0 < 0.04 or y1 - y0 < 0.04:
            continue
        cat = p.get("category") if p.get("category") in CATALOGUE else "unknown"
        pieces.append({"label": str(p.get("label", cat))[:60], "category": cat,
                       "box": {"x": round(x0, 4), "y": round(y0, 4),
                               "w": round(x1 - x0, 4), "h": round(y1 - y0, 4)}})
    return _response(200, {"pieces": pieces[:12], "ai": True})


def update_item(user_id, item_id, body):
    """Apply the user's corrections. Unknown fields are ignored; bad values
    are refused so the outfit engine only ever sees values it understands."""
    if not item_id or not ITEM_ID_RE.match(item_id):
        return _response(400, {"error": "bad itemId"})
    sets, errors = {}, []
    if "category" in body:
        if body["category"] in CATALOGUE:
            sets["category"] = body["category"]
            sets["layer"] = CATALOGUE[body["category"]]
        else:
            errors.append("category")
    if "layer" in body:
        if body["layer"] in LAYERS:
            sets["layer"] = body["layer"]
        else:
            errors.append("layer")
    if "warmth" in body:
        try:
            w = int(body["warmth"])
            assert 1 <= w <= 5
            sets["warmth"] = w
        except (TypeError, ValueError, AssertionError):
            errors.append("warmth")
    for field, allowed in (("formality", FORMALITY), ("pattern", PATTERNS), ("fit", FITS)):
        if field in body:
            if body[field] in allowed:
                sets[field] = body[field]
            else:
                errors.append(field)
    if "material" in body:
        sets["material"] = str(body["material"]).strip().lower()[:20]
    if "vibe" in body:
        if isinstance(body["vibe"], list):
            sets["vibe"] = [str(v).strip().lower()[:20] for v in body["vibe"] if str(v).strip()][:3]
        else:
            errors.append("vibe")
    if "colour" in body:
        c = body["colour"] if isinstance(body["colour"], dict) else {}
        name = str(c.get("name", "")).strip().lower()[:20]
        if name and HEX_RE.match(str(c.get("hex", ""))):
            sets["colors"] = [{"name": name, "hex": c["hex"].lower(), "percent": 100}]
        else:
            errors.append("colour")
    if errors:
        return _response(400, {"error": "invalid " + ", ".join(errors)})
    if not sets:
        return _response(400, {"error": "nothing to change"})
    sets["edited"] = True
    sets["updatedAt"] = datetime.now(timezone.utc).isoformat()
    names = {f"#f{i}": k for i, k in enumerate(sets)}
    values = {f":v{i}": v for i, v in enumerate(sets.values())}
    try:
        resp = table.update_item(
            Key={"userId": user_id, "itemId": item_id},
            UpdateExpression="SET " + ", ".join(f"#f{i} = :v{i}" for i in range(len(sets))),
            ExpressionAttributeNames=names, ExpressionAttributeValues=values,
            ConditionExpression="attribute_exists(itemId)", ReturnValues="ALL_NEW")
    except table.meta.client.exceptions.ConditionalCheckFailedException:
        return _response(404, {"error": "item not found"})
    item = _plain(resp["Attributes"])
    if item.get("s3Key"):
        item["imageUrl"] = s3.generate_presigned_url(
            "get_object", Params={"Bucket": BUCKET, "Key": item["s3Key"]}, ExpiresIn=URL_TTL_SECONDS)
    return _response(200, {"item": item})


def delete_item(user_id, item_id):
    if not item_id:
        return _response(400, {"error": "itemId is required"})
    resp = table.delete_item(Key={"userId": user_id, "itemId": item_id},
                             ReturnValues="ALL_OLD")
    old = resp.get("Attributes")
    if not old:
        return _response(404, {"error": "item not found"})
    # copied demo items share the demo's photo, so only delete the user's own
    if str(old.get("s3Key", "")).startswith(f"uploads/{user_id}/"):
        s3.delete_object(Bucket=BUCKET, Key=old["s3Key"])
    return _response(200, {"deleted": item_id})


def copy_demo(user_id):
    """Give the user their own editable copy of the demo clothes. Only the
    rows are copied; they keep pointing at the demo's photos. Safe to repeat:
    items already copied (and maybe edited) are left alone."""
    copied, kwargs = 0, {"KeyConditionExpression": Key("userId").eq(DEMO_USER_ID)}
    while True:
        resp = table.query(**kwargs)
        for item in resp.get("Items", []):
            if item.get("category", "unknown") == "unknown":
                continue
            try:
                table.put_item(Item={**item, "userId": user_id, "fromDemo": True},
                               ConditionExpression="attribute_not_exists(itemId)")
                copied += 1
            except table.meta.client.exceptions.ConditionalCheckFailedException:
                pass
        if "LastEvaluatedKey" not in resp:
            return _response(200, {"copied": copied})
        kwargs["ExclusiveStartKey"] = resp["LastEvaluatedKey"]


def lambda_handler(event, context):
    route = event.get("routeKey", "")
    if route.startswith("OPTIONS"):
        return _response(204, {})
    if not BUCKET:
        return _response(500, {"error": "BUCKET_NAME is not set"})
    user_id, demo = _who(event)
    if not user_id:
        return _response(401, {"error": "Sign in to do that"})
    if demo:
        if route in ("GET /demo/items", "GET /items"):
            return list_items(user_id)
        return _response(404, {"error": f"no route for {route!r}"})

    if route == "POST /upload-url":
        return create_upload_url(user_id, _body(event))
    if route == "GET /items":
        return list_items(user_id)
    if route == "POST /copy-demo":
        return copy_demo(user_id)
    if route == "POST /detect":
        return detect_pieces(_body(event))
    if route == "PATCH /items/{itemId}":
        return update_item(user_id, (event.get("pathParameters") or {}).get("itemId"), _body(event))
    if route == "DELETE /items/{itemId}":
        return delete_item(user_id, (event.get("pathParameters") or {}).get("itemId"))
    return _response(404, {"error": f"no route for {route!r}"})
