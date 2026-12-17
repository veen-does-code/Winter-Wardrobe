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
# Checked in order, so specific labels come before general ones.
ITEM_RULES = [
    ("Overcoat",      ("coat",       "outer",     5, "smart")),
    ("Coat",          ("coat",       "outer",     5, "smart")),
    ("Parka",         ("jacket",     "outer",     5, "casual")),
    ("Down Jacket",   ("jacket",     "outer",     5, "casual")),
    ("Blazer",        ("blazer",     "outer",     3, "formal")),
    ("Suit",          ("suit",       "outer",     3, "formal")),
    ("Jacket",        ("jacket",     "outer",     4, "casual")),
    ("Hoodie",        ("hoodie",     "mid",       3, "casual")),
    ("Sweatshirt",    ("sweatshirt", "mid",       3, "casual")),
    ("Sweater",       ("sweater",    "mid",       4, "casual")),
    ("Cardigan",      ("cardigan",   "mid",       3, "smart")),
    ("Vest",          ("vest",       "mid",       2, "smart")),
    ("Shawl",         ("shawl",      "outer",     3, "ethnic")),
    ("Scarf",         ("scarf",      "accessory", 2, "casual")),
    ("Glove",         ("gloves",     "accessory", 2, "casual")),
    ("Cap",           ("cap",        "accessory", 1, "casual")),
    ("Hat",           ("hat",        "accessory", 2, "casual")),
    ("Boot",          ("boots",      "footwear",  4, "casual")),
    ("Sneaker",       ("sneakers",   "footwear",  2, "casual")),
    ("Shoe",          ("shoes",      "footwear",  2, "smart")),
    ("Evening Dress", ("dress",      "base",      1, "formal")),
    ("Gown",          ("dress",      "base",      1, "formal")),
    ("Sari",          ("saree",      "base",      2, "ethnic")),
    ("Dress",         ("dress",      "base",      1, "smart")),
    ("Shirt",         ("shirt",      "base",      1, "smart")),
    ("T-Shirt",       ("tshirt",     "base",      1, "casual")),
    ("Jeans",         ("jeans",      "bottom",    2, "casual")),
    ("Pants",         ("trousers",   "bottom",    2, "smart")),
    ("Shorts",        ("shorts",     "bottom",    1, "casual")),
    ("Skirt",         ("skirt",      "bottom",    1, "smart")),
]


def classify(label_names):
    """Map Rekognition label names to wardrobe attributes."""
    for label, info in ITEM_RULES:
        if label in label_names:
            category, layer, warmth, formality = info
            return {"category": category, "layer": layer,
                    "warmth": warmth, "formality": formality}
    return {"category": "unknown", "layer": "unknown",
            "warmth": 2, "formality": "casual"}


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
        info = classify(label_names)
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
