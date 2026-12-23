"""tagItem Lambda

Triggered by S3 when a photo lands under uploads/<userId>/<filename>.
Sends the photo to Amazon Rekognition, turns the labels into wardrobe
attributes (category, layer, warmth, formality) plus dominant colours,
and saves the result to the DynamoDB table WardrobeItems.

If GEMINI_API_KEY is set, Gemini also looks at the photo to name its real
colours, pattern, material, fit and vibe (Rekognition snaps colours to the
nearest web colour, so a black leather jacket can come back "dark slate grey").

Environment variables:
    TABLE_NAME      DynamoDB table name (default: WardrobeItems)
    GEMINI_API_KEY  optional, turns on the AI look-over
    GEMINI_MODEL    optional, default gemini-3.6-flash
"""

import json
import os
import urllib.parse
from datetime import datetime, timezone

import boto3

rekognition = boto3.client("rekognition")
s3 = boto3.client("s3")
dynamodb = boto3.resource("dynamodb")
table = dynamodb.Table(os.environ.get("TABLE_NAME", "WardrobeItems"))

# label -> (category, layer, warmth 1-5, formality)
# The matching label with the highest Rekognition confidence wins.
# On a tie, the earlier (more specific) rule wins, so keep specific
# labels above general ones.
ITEM_RULES = [
    # Outer layers
    ("Overcoat",      ("coat",       "outer",     5, "smart")),
    ("Trench Coat",   ("coat",       "outer",     4, "smart")),
    ("Parka",         ("jacket",     "outer",     5, "casual")),
    ("Down Jacket",   ("jacket",     "outer",     5, "casual")),
    ("Puffer Jacket", ("jacket",     "outer",     5, "casual")),
    ("Leather Jacket",("jacket",     "outer",     4, "casual")),
    ("Raincoat",      ("jacket",     "outer",     3, "casual")),
    ("Windbreaker",   ("jacket",     "outer",     3, "casual")),
    ("Blazer",        ("blazer",     "outer",     3, "formal")),
    ("Suit",          ("suit",       "outer",     3, "formal")),
    ("Jacket",        ("jacket",     "outer",     4, "casual")),
    ("Coat",          ("coat",       "outer",     5, "smart")),
    ("Shawl",         ("shawl",      "outer",     3, "ethnic")),
    # Mid layers
    ("Hoodie",        ("hoodie",     "mid",       3, "casual")),
    ("Fleece",        ("fleece",     "mid",       4, "casual")),
    ("Cardigan",      ("cardigan",   "mid",       3, "smart")),
    ("Knitwear",      ("sweater",    "mid",       4, "casual")),
    ("Sweater",       ("sweater",    "mid",       4, "casual")),
    ("Sweatshirt",    ("sweatshirt", "mid",       3, "casual")),
    ("Vest",          ("vest",       "mid",       2, "smart")),
    # Base layers
    ("Evening Dress", ("dress",      "base",      1, "formal")),
    ("Gown",          ("dress",      "base",      1, "formal")),
    ("Sari",          ("saree",      "base",      2, "ethnic")),
    ("Kurta",         ("kurta",      "base",      1, "ethnic")),
    ("Dress",         ("dress",      "base",      1, "smart")),
    ("Dress Shirt",   ("shirt",      "base",      1, "formal")),
    ("T-Shirt",       ("tshirt",     "base",      1, "casual")),
    ("Shirt",         ("shirt",      "base",      1, "smart")),
    ("Long Sleeve",   ("shirt",      "base",      1, "smart")),
    # Bottoms
    ("Jeans",         ("jeans",      "bottom",    2, "casual")),
    ("Denim",         ("jeans",      "bottom",    2, "casual")),
    ("Trousers",      ("trousers",   "bottom",    2, "smart")),
    ("Pants",         ("trousers",   "bottom",    2, "smart")),
    ("Shorts",        ("shorts",     "bottom",    1, "casual")),
    ("Skirt",         ("skirt",      "bottom",    1, "smart")),
    # Footwear
    ("Boot",          ("boots",      "footwear",  4, "casual")),
    ("Sneaker",       ("sneakers",   "footwear",  2, "casual")),
    ("Shoe",          ("shoes",      "footwear",  2, "smart")),
    # Accessories
    ("Scarf",         ("scarf",      "accessory", 2, "casual")),
    ("Glove",         ("gloves",     "accessory", 2, "casual")),
    ("Mitten",        ("gloves",     "accessory", 3, "casual")),
    ("Beanie",        ("beanie",     "accessory", 3, "casual")),
    ("Cap",           ("cap",        "accessory", 1, "casual")),
    ("Hat",           ("hat",        "accessory", 2, "casual")),
]

# Footwear and accessories often appear in photos of a person wearing
# a garment. Down-weight them so the garment wins.
SECONDARY_LAYERS = {"footwear", "accessory"}
SECONDARY_PENALTY = 15.0

# A later (more general) rule must beat the current best by more than
# this many points, so "Evening Dress" 99.9 beats "Dress" 100.
SPECIFIC_TOLERANCE = 1.0

# Labels that mark an item as formal whatever its category.
FORMAL_LABELS = {"Formal Wear", "Tuxedo", "Evening Dress", "Gown"}
FORMAL_MIN_CONFIDENCE = 85.0


def label_confidences(labels):
    """Map every label name and alias to its confidence."""
    conf = {}
    for l in labels:
        names = [l["Name"]] + [a["Name"] for a in l.get("Aliases", [])]
        for n in names:
            conf[n] = max(conf.get(n, 0.0), l.get("Confidence", 0.0))
    return conf


def classify(conf):
    """Pick the wardrobe rule whose label Rekognition is most sure of."""
    best = None
    best_score = -1.0
    for label, info in ITEM_RULES:
        if label not in conf:
            continue
        score = conf[label]
        if info[1] in SECONDARY_LAYERS:
            score -= SECONDARY_PENALTY
        if best is None or score > best_score + SPECIFIC_TOLERANCE:
            best, best_score = (label, info), score
    if best is None:
        return {"category": "unknown", "layer": "unknown",
                "warmth": 2, "formality": "casual", "matchedLabel": ""}
    label, (category, layer, warmth, formality) = best
    if any(conf.get(f, 0) >= FORMAL_MIN_CONFIDENCE for f in FORMAL_LABELS):
        formality = "formal"
    return {"category": category, "layer": layer, "warmth": warmth,
            "formality": formality, "matchedLabel": label}


# --------------------------------------------------------------------------
# Gemini (optional AI layer). Set GEMINI_API_KEY on the Lambda to turn it on.
# Every caller falls back to the rule-based result if this returns None.
# --------------------------------------------------------------------------
import base64 as _b64
import json as _json
import os as _os
import urllib.request as _req

GEMINI_KEY = _os.environ.get("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = _os.environ.get("GEMINI_MODEL", "gemini-3.6-flash").strip()
GEMINI_TIMEOUT = float(_os.environ.get("GEMINI_TIMEOUT", "9"))


def gemini_json(prompt, image_bytes=None, mime="image/jpeg", temperature=0.4):
    """Ask Gemini for a JSON answer. Returns a dict/list, or None on any failure."""
    if not GEMINI_KEY:
        return None
    parts = [{"text": prompt}]
    if image_bytes:
        parts.append({"inline_data": {"mime_type": mime,
                                      "data": _b64.b64encode(image_bytes).decode()}})
    body = _json.dumps({
        "contents": [{"role": "user", "parts": parts}],
        # temperature/top_p/top_k are deprecated on current Gemini models,
        # so only ask for JSON output
        "generationConfig": {"responseMimeType": "application/json"},
    }).encode()
    url = (f"https://generativelanguage.googleapis.com/v1beta/models/"
           f"{GEMINI_MODEL}:generateContent")
    request = _req.Request(url, data=body, method="POST", headers={
        "Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY})
    try:
        with _req.urlopen(request, timeout=GEMINI_TIMEOUT) as r:
            data = _json.loads(r.read().decode())
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        text = text.strip().removeprefix("```json").removeprefix("```").removesuffix("```")
        return _json.loads(text)
    except Exception as e:  # network, quota, bad JSON, blocked content
        print(f"gemini call failed: {type(e).__name__}: {e}")
        return None


CATEGORIES = sorted({info[0] for _, info in ITEM_RULES})
LAYERS = ["base", "mid", "outer", "bottom", "footwear", "accessory"]

LOOK_PROMPT = """You are a fashion stylist looking at one clothing item photo.
Reply with JSON only:
{{"category": one of {cats} or "unknown",
 "layer": one of {layers},
 "colour": {{"name": plain colour name a stylist would use (e.g. "charcoal", "navy", "olive", "cream", "rust"), "hex": "#rrggbb" of the fabric itself}},
 "secondary": {{"name": ..., "hex": ...}} or null,
 "pattern": "solid" | "striped" | "checked" | "printed" | "graphic" | "textured",
 "material": short word (e.g. "denim", "wool", "leather", "cotton", "fleece"),
 "fit": "slim" | "regular" | "relaxed" | "oversized",
 "vibe": up to 3 short tags (e.g. "streetwear", "minimal", "old money", "athleisure", "ethnic", "y2k"),
 "warmth": 1-5,
 "formality": "casual" | "smart" | "formal" | "ethnic"}}
Ignore the background (it may be transparent or plain), the hanger and any person; describe only the garment.
Rekognition's guess was: {guess}."""


def read_photo(bucket, key):
    """The photo's bytes, type, and the detector's hint saved with it
    (S3 metadata 'hint', e.g. "blazer: red wool blazer"), if any."""
    try:
        obj = s3.get_object(Bucket=bucket, Key=key)
        return obj["Body"].read(), obj.get("ContentType") or "image/jpeg", \
            urllib.parse.unquote(obj.get("Metadata", {}).get("hint", ""))[:80]
    except Exception as e:
        print(f"could not read photo: {e}")
        return None, None, ""


def ai_look(img, mime, guess):
    """Gemini's read of the photo, or None."""
    if not GEMINI_KEY or not img or len(img) > 6_000_000:
        return None
    look = gemini_json(LOOK_PROMPT.format(cats=CATEGORIES, layers=LAYERS, guess=guess),
                       image_bytes=img, mime=mime, temperature=0.2)
    return look if isinstance(look, dict) else None


def _hex_ok(h):
    return isinstance(h, str) and len(h) == 7 and h.startswith("#")


def merge_look(info, colors, look, hint_category=""):
    """Prefer Gemini's colours and style details; keep Rekognition's category
    unless Rekognition didn't recognise the item, or Gemini agrees with the
    detector that found the piece in a bigger photo."""
    if not look:
        return info, colors, {}
    agreed = hint_category and look.get("category") == hint_category
    if (info["category"] == "unknown" or agreed) and look.get("category") in CATEGORIES \
            and look.get("layer") in LAYERS:
        info = {**info, "category": look["category"], "layer": look["layer"],
                "matchedLabel": "gemini"}
        if isinstance(look.get("warmth"), int):
            info["warmth"] = max(1, min(5, look["warmth"]))
        if look.get("formality") in ("casual", "smart", "formal", "ethnic"):
            info["formality"] = look["formality"]
    c = look.get("colour") or {}
    if _hex_ok(c.get("hex")):
        new = [{"name": str(c.get("name", "colour"))[:20].lower(), "hex": c["hex"].lower(), "percent": 85}]
        s2 = look.get("secondary") or {}
        if _hex_ok(s2.get("hex")):
            new.append({"name": str(s2.get("name", "colour"))[:20].lower(), "hex": s2["hex"].lower(), "percent": 15})
        colors = new
    style = {k: look[k] for k in ("pattern", "material", "fit") if isinstance(look.get(k), str)}
    if isinstance(look.get("vibe"), list):
        style["vibe"] = [str(v)[:20].lower() for v in look["vibe"][:3]]
    return info, colors, style


def get_colors(image_props):
    """Top 3 dominant colours, preferring the foreground (the garment)."""
    source = image_props.get("Foreground", {}).get("DominantColors") \
        or image_props.get("DominantColors", [])
    colors = []
    for c in source[:3]:
        colors.append({
            "name": c.get("SimplifiedColor", "unknown"),
            "hex": c.get("HexCode", ""),
            "percent": int(c.get("PixelPercent", 0)),
        })
    return colors


def lambda_handler(event, context):
    results = []
    for record in event.get("Records", []):
        bucket = record["s3"]["bucket"]["name"]
        key = urllib.parse.unquote_plus(record["s3"]["object"]["key"])

        # Expected key format: uploads/<userId>/<filename>
        parts = key.split("/")
        user_id = parts[1] if len(parts) >= 3 else "demo"
        item_id = parts[-1]

        resp = rekognition.detect_labels(
            Image={"S3Object": {"Bucket": bucket, "Name": key}},
            MaxLabels=25,
            MinConfidence=70,
            Features=["GENERAL_LABELS", "IMAGE_PROPERTIES"],
            Settings={"ImageProperties": {"MaxDominantColors": 5}},
        )

        labels = resp.get("Labels", [])
        label_names = [l["Name"] for l in labels]
        info = classify(label_confidences(labels))
        colors = get_colors(resp.get("ImageProperties", {}))
        img, mime, hint = read_photo(bucket, key)
        hint_category = hint.split(":", 1)[0].strip() if ":" in hint else ""
        guess = f"{info['category']}, colours {[c['name'] for c in colors]}"
        if hint:
            guess += f". The detector that cut this piece out of a bigger photo called it: {hint}"
        info, colors, style = merge_look(info, colors, ai_look(img, mime, guess), hint_category)

        item = {
            "userId": user_id,
            "itemId": item_id,
            "s3Key": key,
            **info,
            "colors": colors,
            **style,
            "aiLook": bool(style),
            "labels": label_names[:10],
            "createdAt": datetime.now(timezone.utc).isoformat(),
        }
        table.put_item(Item=item)
        print(json.dumps(item))
        results.append(item)

    return {"statusCode": 200, "body": json.dumps(results)}
