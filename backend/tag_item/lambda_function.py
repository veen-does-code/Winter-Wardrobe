"""tagItem Lambda

Triggered by S3 when a photo lands under uploads/<userId>/<filename>.
Sends the photo to Amazon Rekognition, turns the labels into wardrobe
attributes (category, layer, warmth, formality) plus dominant colours,
and saves the result to the DynamoDB table WardrobeItems.

Environment variables:
    TABLE_NAME  DynamoDB table name (default: WardrobeItems)
"""

import json
import os
import urllib.parse
from datetime import datetime, timezone

import boto3

rekognition = boto3.client("rekognition")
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

        item = {
            "userId": user_id,
            "itemId": item_id,
            "s3Key": key,
            **info,
            "colors": colors,
            "labels": label_names[:10],
            "createdAt": datetime.now(timezone.utc).isoformat(),
        }
        table.put_item(Item=item)
        print(json.dumps(item))
        results.append(item)

    return {"statusCode": 200, "body": json.dumps(results)}
