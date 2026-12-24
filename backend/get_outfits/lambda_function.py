"""getOutfits Lambda

Reads a user's wardrobe from DynamoDB, looks up the weather for their city,
and returns the 3 best layered outfits with a short explanation each.

How it works ("the hard part"):
  1. Rules decide what is a valid outfit: a base layer, a bottom (unless it's
     a dress), footwear, enough warmth for the coldest "feels like"
     temperature in the next 12 hours (but not far too much), and items
     that suit the occasion.
  2. Valid outfits are ranked by warmth fit, colour harmony, occasion fit
     and undertone.
  3. The top 3 are picked so they don't repeat the same main pieces.

Whose wardrobe: the signed-in user (from the Cognito token checked by API
Gateway), or the public demo wardrobe for GET /demo/outfits. A Lambda test
event can set userId directly.

Input (Lambda test event, or API Gateway query string):
  city        e.g. "Delhi" (default "Delhi")
  occasion    casual | college | office | wedding | night out | trek
  undertone   warm | cool | neutral (optional)
  tempC       optional override for the temperature (handy for demos)

Environment variables:
  TABLE_NAME      DynamoDB table name (default: WardrobeItems)
  DEMO_USER_ID    whose wardrobe is the public demo (default: test)
  GEMINI_API_KEY  optional; turns on the AI stylist (plan reading, styling
                  notes, specific pieces to buy). Rules still pick the outfits.
  GEMINI_MODEL    optional, default gemini-3.6-flash
"""

import itertools
import math
import json
import os
import urllib.parse
import urllib.request
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Key

dynamodb = boto3.resource("dynamodb")
table = dynamodb.Table(os.environ.get("TABLE_NAME", "WardrobeItems"))

DEFAULT_CITY = "Delhi"
FALLBACK_TEMP_C = 15.0
TOP_N = 3
ACCESSORY_MAX_FEELS_C = 15.0  # no scarves or beanies above this

DISPLAY = {"tshirt": "t-shirt", "sweatshirt": "sweatshirt", "sneakers": "sneakers"}


def nice(category):
    return DISPLAY.get(category, category)

# Which item formalities suit each occasion.
OCCASIONS = {
    "casual":    {"casual", "smart"},
    "college":   {"casual", "smart"},
    "office":    {"smart", "formal"},
    "wedding":   {"formal", "ethnic", "smart"},
    "night out": {"smart", "casual", "formal"},
    "trek":      {"casual"},
}
# Footwear and accessories are judged more loosely.
LOOSE_LAYERS = {"footwear", "accessory"}

# Style compatibility ("would anyone actually wear this together?")
LEVEL = {"casual": 0, "smart": 1, "ethnic": 1, "formal": 2}
TAILORED = {"blazer", "suit"}                  # sharp outer layers
SPORTY_MIDS = {"hoodie", "sweatshirt", "fleece"}
CASUAL_SHOES = {"boots", "sneakers"}
TAILORED_SHOE_PENALTY = {"boots": 0.5, "sneakers": 1.0}  # blazer without dress shoes
TAILORED_BONUS = 3.5   # a blazer is what "formal" means to most people
FORMAL_OCCASIONS = {"wedding", "office"}
CLASH_PENALTY = 2.5                            # formal and casual pieces mixed
ACCESSORY_ALWAYS_OK_BELOW_C = 5.0              # below this a scarf is never overkill

NEUTRALS = {"black", "white", "gray", "grey", "brown", "beige", "navy", "cream"}
WARM_COLOURS = {"brown", "orange", "red", "yellow", "beige", "cream", "green"}
COOL_COLOURS = {"blue", "purple", "pink", "gray", "grey", "navy", "white", "black"}
COMPLEMENTS = {frozenset(p) for p in [("blue", "orange"), ("red", "green"),
                                      ("purple", "yellow"), ("blue", "brown"),
                                      ("pink", "green"), ("navy", "yellow")]}


# --------------------------------------------------------------------------
# "Where are you going?" -> occasion, dressiness, outdoors, city
# --------------------------------------------------------------------------
import re

OCCASION_WORDS = [  # first match wins, so specific events come first
    ("wedding",   ["wedding", "reception", "sangeet", "mehendi", "mehndi", "haldi",
                   "engagement", "shaadi", "baraat", "cocktail party"]),
    ("trek",      ["trek", "trekking", "hike", "hiking", "camping", "camp", "mountain",
                   "snow", "skiing", "bonfire"]),
    ("office",    ["office", "work", "meeting", "interview", "presentation", "client",
                   "conference", "seminar", "viva", "placement"]),
    ("college",   ["college", "class", "lecture", "campus", "lab", "university", "school",
                   "exam", "fest"]),
    ("night out", ["date", "dinner", "party", "club", "bar", "pub", "concert", "gig",
                   "night out", "new year", "christmas", "diwali", "restaurant", "cafe"]),
    ("casual",    ["casual", "hangout", "hang out", "movie", "mall", "shopping", "coffee",
                   "zoo", "safari", "park", "picnic", "sightseeing", "trip", "tour",
                   "walk", "market", "friends", "errand", "brunch", "home"]),
]
FORMAL_WORDS = ["formal", "dressy", "elegant", "sharp", "classy", "suit", "blazer",
                "black tie", "interview", "professional"]
SMART_WORDS = ["smart", "smart casual", "neat", "presentable", "semi formal", "semi-formal",
               "business casual", "nice"]
CASUAL_WORDS = ["casual", "relaxed", "comfy", "comfortable", "chill", "laid back",
                "laid-back", "lazy", "sporty", "simple"]
OUTDOOR_WORDS = ["outdoor", "outdoors", "outside", "open air", "open-air", "rooftop",
                 "zoo", "safari", "park", "picnic", "sightseeing", "tour", "fair",
                 "mela", "festival", "boating", "lake", "fort", "temple", "ride",
                 "terrace", "walk", "trek", "hike", "bonfire", "camping", "street",
                 "market", "stadium", "beach", "garden", "lawn", "bike", "scooter"]
INDOOR_WORDS = ["indoor", "indoors", "inside", "mall", "office", "restaurant", "cinema",
                "movie", "home", "class"]
OUTDOOR_CHILL_C = 3.0   # wind and exposure make it feel this much colder

STYLE_ALLOWED = {
    "formal": {"formal", "smart", "ethnic"},
    "smart":  {"smart", "formal", "casual"},
    "casual": {"casual", "smart"},
}


def _has(text, words):
    return [w for w in words if re.search(rf"\b{re.escape(w)}\b", text)]


def interpret(description):
    """Read a free-text plan, e.g. 'dinner on a rooftop in Mumbai, smart casual'."""
    raw = description.strip()
    text = raw.lower()
    occasion, matched = "casual", []
    for occ, words in OCCASION_WORDS:
        hit = _has(text, words)
        if hit:
            occasion, matched = occ, hit
            break
    style = None
    if _has(text, ["smart casual", "semi formal", "semi-formal", "business casual"]):
        style = "smart"
    elif _has(text, FORMAL_WORDS):
        style = "formal"
    elif _has(text, SMART_WORDS):
        style = "smart"
    elif _has(text, CASUAL_WORDS):
        style = "casual"
    outdoors = bool(_has(text, OUTDOOR_WORDS)) and not _has(text, ["indoor", "indoors", "inside"])
    m = re.search(r"\b(?:in|at|to)\s+([A-Z][a-zA-Z]+(?:\s[A-Z][a-zA-Z]+)?)", raw)
    city = m.group(1) if m and m.group(1).lower() not in {"the", "a", "my", "office", "college"} else None
    return {"occasion": occasion, "style": style, "outdoors": outdoors, "city": city,
            "matched": matched}


OCCASION_LABEL = {"night out": "a night out", "wedding": "a wedding or function",
                  "office": "work", "college": "college", "trek": "a trek",
                  "casual": "a casual day out"}


def describe_plan(plan, feels_c):
    parts = [f"Planning for {OCCASION_LABEL.get(plan['occasion'], plan['occasion'])}"]
    if plan["style"]:
        parts.append(f"{plan['style']} style")
    if plan["outdoors"]:
        parts.append(f"mostly outdoors, so it'll feel about {r0(feels_c)}\u00a0°C")
    if plan["city"]:
        parts.append(f"in {plan['city']}")
    return ", ".join(parts) + "."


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


# --------------------------------------------------------------------------
# AI stylist
# --------------------------------------------------------------------------
from urllib.parse import quote_plus as _q

PLAN_PROMPT = """Read this plan for what someone is dressing for: "{text}"
Reply with JSON only:
{{"occasion": one of ["casual","college","office","wedding","night out","trek"],
 "style": "formal" | "smart" | "casual" | null,
 "outdoors": true if they will spend real time outside (rooftop, safari, trek, walk, market...),
 "city": a city or town they named, else null,
 "vibe": 2-4 words for the look they want (e.g. "clean date night", "cosy campus")}}"""


def ai_plan(text):
    p = gemini_json(PLAN_PROMPT.format(text=text.replace('"', "'")[:300]), temperature=0.1)
    if not isinstance(p, dict) or p.get("occasion") not in OCCASIONS:
        return None
    style = p.get("style") if p.get("style") in STYLE_ALLOWED else None
    city = p.get("city") if isinstance(p.get("city"), str) and p["city"].strip() else None
    return {"occasion": p["occasion"], "style": style, "outdoors": bool(p.get("outdoors")),
            "city": city, "matched": [], "vibe": str(p.get("vibe") or "")[:40], "source": "gemini"}


NEUTRAL_NAMES = {"black", "grey", "gray", "white", "silver"}


def _rgb(h):
    h = (h or "#8a939b").lstrip("#")
    h = "".join(c * 2 for c in h) if len(h) == 3 else h.ljust(6, "0")[:6]
    return [int(h[k:k + 2], 16) for k in (0, 2, 4)]


def colour_name(i):
    """Rekognition calls most things 'grey'. Gemini-tagged items keep their
    name; for the rest, name the blended shade (same rules as the site)."""
    cols = [c for c in (i.get("colors") or []) if c.get("hex")]
    if (i.get("aiLook") or i.get("edited")) and cols:
        return cols[0].get("name", "")
    if not cols:
        return ""
    top = [c for c in cols[:3] if float(c.get("percent", 100)) >= 5] or cols[:1]
    tot = sum(float(c.get("percent", 100)) for c in top) or 1
    raw = [sum(_rgb(c["hex"])[k] * float(c.get("percent", 100)) for c in top) / tot for k in range(3)]
    neutral = sum(float(c.get("percent", 100)) for c in top
                  if str(c.get("name", "")).lower() in NEUTRAL_NAMES) / tot >= 0.6
    mix = raw
    if neutral:
        g = 0.299 * raw[0] + 0.587 * raw[1] + 0.114 * raw[2]
        keep = 0.25 if g < 90 else 0.6
        mix = [g + (v - g) * keep for v in raw]
    mx, mn = max(mix), min(mix)
    light = (mx + mn) / 2 / 255
    sat = 0 if mx == mn else (mx - mn) / 255 / (1 - abs(2 * light - 1) or 1)
    if i.get("category") == "jeans":
        return "dark denim" if light < 0.3 else "light wash denim" if light > 0.55 else "mid blue denim"
    if light < 0.2:
        return "black"
    if sat < 0.12 or mx - mn < 18:
        if light > 0.35 and raw[2] - raw[0] >= 18 and raw[2] >= raw[1]:
            return "light blue-grey" if light > 0.62 else "blue-grey"
        return ("white" if light > 0.82 else "light grey" if light > 0.62
                else "charcoal" if light < 0.32 else "grey")
    r, g, b = mix
    if mx == r:
        h = ((g - b) / (mx - mn)) % 6
    elif mx == g:
        h = (b - r) / (mx - mn) + 2
    else:
        h = (r - g) / (mx - mn) + 4
    h = (h * 60 + 360) % 360
    if 15 <= h < 50 and light > 0.5 and sat < 0.65:
        return "camel"
    hue = ("red" if h < 15 or h >= 345 else ("brown" if light < 0.45 else "orange") if h < 40
           else ("olive" if light < 0.45 else "yellow") if h < 65 else "green" if h < 165
           else "teal" if h < 195 else "blue" if h < 255 else "purple" if h < 290 else "pink")
    muted = "slate blue" if sat < 0.3 and hue == "blue" else f"muted {hue}" if sat < 0.3 else hue
    return f"dark {muted}" if light < 0.3 else f"light {muted}" if light > 0.7 else muted


def _describe_item(i):
    colour = colour_name(i)
    extra = " ".join(str(i.get(k, "")) for k in ("fit", "pattern", "material") if i.get(k))
    vibe = ", ".join(i.get("vibe") or [])
    return f"{colour} {extra} {nice(i['category'])}".replace("  ", " ").strip() + (f" ({vibe})" if vibe else "")


STYLIST_PROMPT = """You are a sharp, friendly stylist for Gen Z (18-26) in India, chatting with a user.
They asked: "{plan}"
Weather: feels like {feels} °C. Skin undertone: {undertone}.
Their whole wardrobe: {wardrobe}.
{worn}
Every outfit below is already checked for warmth, layer order and occasion. You may ONLY pick from this list, by number:
{outfits}

Pick the 3 outfits (fewer only if fewer exist) that best answer what they asked: if they name a piece, use it;
if they want something different, vary it; if they want to avoid pieces, avoid them. Prefer variety.
If what they asked for can't be done with their clothes or this weather/occasion, say why in the reply and pick the closest.

Reply with JSON only:
{{"reply": one or two warm, direct sentences answering them like a stylist friend (no emojis, under 40 words),
 "outfits": [one object per pick, best first:
   {{"n": the outfit number from the list,
     "title": 2-4 word name with personality (no emojis),
     "styleNote": one or two sentences on HOW to wear it right now: tuck, cuff, roll, layering what shows, fit, shoes, one small accessory if it helps,
     "colourNote": one sentence on why these colours work together and with a {undertone} undertone (name the colours)}}],
 "gaps": [up to 3 specific pieces to buy that would upgrade outfits for THIS request and weather and fit their wardrobe's colours:
   {{"item": specific piece with colour, fit and material (e.g. "charcoal oversized wool-blend overshirt"),
     "layer": one of ["base","mid","outer","bottom","footwear","accessory"],
     "hex": "#rrggbb" main colour,
     "why": one sentence naming which of their pieces it pairs with,
     "query": short gender-neutral shopping search query for it}}]}}
Be specific and current, not generic. No brand names. Keep each note under 35 words."""

MAX_CANDIDATES = 40


def candidate_outfits(ranked):
    """A shortlist for the AI: the best overall, plus the best few that use
    each piece, so a request like 'with my jeans' always has options."""
    seen, picked = set(), []

    def add(o):
        key = frozenset(id(i) for i in o["items"])
        if key not in seen:
            seen.add(key)
            picked.append(o)

    for o in ranked[:20]:
        add(o)
    pieces = {id(i): i for o in ranked for i in o["items"]}
    for pid in pieces:
        for o in [o for o in ranked if any(id(i) == pid for i in o["items"])][:2]:
            add(o)
    return picked[:MAX_CANDIDATES]


def ai_stylist(request_text, feels, undertone, items, candidates, worn=()):
    """Gemini picks up to 3 of the engine's valid outfits and styles them.
    Returns (picked outfits, notes, gaps, reply) or None."""
    if not GEMINI_KEY or not candidates:
        return None
    worn = set(worn)
    tag = lambda i: _describe_item(i) + (" [worn yesterday]" if i.get("itemId") in worn else "")
    wardrobe = "; ".join(tag(i) for i in items[:40])
    lines = [f"{n}. " + ", ".join(tag(i) for i in o["items"]) for n, o in enumerate(candidates, 1)]
    res = gemini_json(STYLIST_PROMPT.format(
        plan=(request_text or "what should I wear today?").replace('"', "'")[:300],
        feels=r0(feels), undertone=undertone or "unknown", wardrobe=wardrobe,
        worn="Pieces marked [worn yesterday] were worn yesterday." if worn else "",
        outfits="\n".join(lines)))
    if not isinstance(res, dict):
        return None
    picked, notes, used = [], [], set()
    for o in res.get("outfits") or []:
        try:
            n = int(o.get("n")) - 1
        except (TypeError, ValueError, AttributeError):
            continue
        if 0 <= n < len(candidates) and n not in used:
            used.add(n)
            picked.append(candidates[n])
            notes.append(o)
        if len(picked) == TOP_N:
            break
    reply = res.get("reply") if isinstance(res.get("reply"), str) else ""
    return picked, notes, res.get("gaps") or [], reply.strip()[:300]

def shop_links(query):
    q = query.strip()
    slug = "-".join(q.lower().split())
    return [
        {"store": "Amazon", "label": "Amazon, sorted by rating",
         "url": f"https://www.amazon.in/s?k={_q(q)}&s=review-rank"},
        {"store": "Myntra", "label": "Myntra",
         "url": f"https://www.myntra.com/{_q(slug)}?rawQuery={_q(q)}"},
    ]


# --------------------------------------------------------------------------

def _get_json(url, timeout=4):
    with urllib.request.urlopen(url, timeout=timeout) as r:
        return json.loads(r.read().decode())


def get_weather(city):
    """Current temperature and the coldest 'feels like' in the next 12 h.

    Uses Open-Meteo (free, no key). Falls back to FALLBACK_TEMP_C on error.
    """
    try:
        geo = _get_json("https://geocoding-api.open-meteo.com/v1/search?" +
                        urllib.parse.urlencode({"name": city, "count": 1}))
        place = geo["results"][0]
        q = urllib.parse.urlencode({
            "latitude": place["latitude"], "longitude": place["longitude"],
            "current": "temperature_2m,apparent_temperature",
            "hourly": "apparent_temperature",
            "forecast_hours": 12, "timezone": "auto",
        })
        wx = _get_json("https://api.open-meteo.com/v1/forecast?" + q)
        now = wx["current"]["temperature_2m"]
        feels = wx["hourly"]["apparent_temperature"] + [wx["current"]["apparent_temperature"]]
        return {"city": place["name"], "tempC": round(now, 1),
                "feelsLikeMinC": round(min(feels), 1), "source": "open-meteo"}
    except Exception as e:  # network, bad city, API change
        print(f"weather lookup failed for {city!r}: {e}")
        return {"city": city, "tempC": FALLBACK_TEMP_C,
                "feelsLikeMinC": FALLBACK_TEMP_C, "source": "fallback"}


# --------------------------------------------------------------------------
# Rules and scoring
# --------------------------------------------------------------------------

def r0(x):
    """Round half up (16.5 -> 17), matching Math.round in the web app."""
    return int(math.floor(x + 0.5))


def target_warmth(feels_c):
    """Upper-body warmth needed: 0 at 25 °C, 4 at 15 °C, 8 at 5 °C, 12 at -5 °C."""
    return max(0.0, (25.0 - feels_c) / 2.5)


def upper_warmth(outfit):
    """Warmth of everything above the waist plus accessories."""
    return sum(i["warmth"] for i in outfit
               if i["layer"] in {"base", "mid", "outer", "accessory"})


def colour(item):
    cols = item.get("colors") or []
    return (cols[0].get("name") or "unknown").lower() if cols else "unknown"


def colour_score(outfit):
    brights = {colour(i) for i in outfit
               if colour(i) not in NEUTRALS and colour(i) != "unknown"}
    if len(brights) <= 1:
        return 2.0, "neutral" if not brights else "one-accent"
    if len(brights) == 2:
        if frozenset(brights) in COMPLEMENTS:
            return 1.0, "complementary"
        return 0.0, "two-colours"
    return -2.0, "busy"


def undertone_score(outfit, undertone):
    if undertone not in {"warm", "cool"}:
        return 0.0
    good = WARM_COLOURS if undertone == "warm" else COOL_COLOURS
    near_face = [i for i in outfit if i["layer"] in {"base", "mid", "outer", "accessory"}]
    return 0.5 * sum(1 for i in near_face if colour(i) in good)


# Knitwear goes over a shirt at the office or a wedding even when it's
# tagged casual.
SMART_KNITS = {"sweater", "cardigan", "vest"}


CASUAL_ONLY_ACCESSORIES = {"beanie", "cap"}


def fits_occasion(item, allowed):
    if item["category"] in CASUAL_ONLY_ACCESSORIES:
        return "casual" in allowed
    if item["layer"] in LOOSE_LAYERS:
        return True
    if item["category"] in SMART_KNITS and "smart" in allowed:
        return True
    return item["formality"] in allowed


def style_clash(outfit):
    """Return (rejected, penalty) for pieces that don't belong together."""
    cats = {i["layer"]: i["category"] for i in outfit}
    outer = cats.get("outer")
    if outer in TAILORED:
        # A blazer or suit jacket is never worn with a hoodie, trainers,
        # chunky boots, or a casual scarf/beanie.
        if cats.get("mid") in SPORTY_MIDS:
            return True, 0.0
        if any(i["layer"] == "accessory" for i in outfit):
            return True, 0.0
        # Without dress shoes, dark boots or clean sneakers still work under
        # a blazer (a common modern look), just not as well as dress shoes.
        shoes = cats.get("footwear")
        penalty = TAILORED_SHOE_PENALTY.get(shoes, 0.0)
        # A knit under a blazer reads smart whatever it was tagged as.
        levels = [LEVEL.get(i["formality"], 0) for i in outfit
                  if i["layer"] not in ("accessory", "footwear")
                  and not (i["layer"] == "mid" and i["category"] in SMART_KNITS)]
        if levels and max(levels) - min(levels) >= 2:
            penalty += CLASH_PENALTY
        return False, penalty
    levels = [LEVEL.get(i["formality"], 0) for i in outfit if i["layer"] != "accessory"]
    if levels and max(levels) - min(levels) >= 2:
        return False, CLASH_PENALTY
    return False, 0.0


def allowed_for(occasion, style=None):
    """Formalities that suit an occasion, adjusted by how dressy they asked for."""
    allowed = set(OCCASIONS.get(occasion, OCCASIONS["casual"]))
    if style:
        allowed = (allowed & STYLE_ALLOWED[style]) or STYLE_ALLOWED[style]
    return allowed


def build_outfits(items, feels_c, occasion, undertone, style=None):
    """Return (top outfits, reason if none)."""
    results, reason = all_valid_outfits(items, feels_c, occasion, undertone, style)
    if not results:
        return [], reason
    results.sort(key=lambda o: o["score"], reverse=True)
    return pick_diverse(results, TOP_N), None


def all_valid_outfits(items, feels_c, occasion, undertone, style=None):
    """Every valid outfit (unsorted), or ([], reason)."""
    allowed = allowed_for(occasion, style)
    usable = [i for i in items if i["layer"] != "unknown" and fits_occasion(i, allowed)]
    by = {layer: [i for i in usable if i["layer"] == layer]
          for layer in ["base", "mid", "outer", "bottom", "footwear", "accessory"]}
    # Prefer shoes that suit the occasion; fall back to any shoes.
    fitting_shoes = [i for i in by["footwear"] if i["formality"] in allowed]
    if fitting_shoes:
        by["footwear"] = fitting_shoes

    if not by["base"]:
        return [], f"No base layer (shirt, t-shirt or dress) suits a {occasion} occasion."

    target = target_warmth(feels_c)
    cold = feels_c < 10

    acc_options = [()]
    accessories = by["accessory"] if feels_c < ACCESSORY_MAX_FEELS_C else []
    for r in range(1, min(2, len(accessories)) + 1):
        acc_options += list(itertools.combinations(accessories, r))

    results = []
    for base in by["base"]:
        bottoms = [None] if base["category"] == "dress" else (by["bottom"] or [None])
        for bottom, mid, outer, shoes, acc in itertools.product(
                bottoms, [None] + by["mid"], [None] + by["outer"],
                by["footwear"] or [None], acc_options):
            core = [x for x in (outer, mid, base, bottom, shoes) if x]
            outfit = core + list(acc)
            if base["category"] != "dress" and bottom is None:
                continue
            w = upper_warmth(outfit)
            if w < target - 1 or w > target + 4:
                continue  # too cold, or far too warm
            # Accessories only when the outfit needs the extra warmth
            # (or it's properly cold), never as padding.
            if acc and upper_warmth(core) >= target - 1 and feels_c >= ACCESSORY_ALWAYS_OK_BELOW_C:
                continue
            rejected, clash = style_clash(outfit)
            if rejected:
                continue
            if style in ("smart", "formal") and any(i["category"] in SPORTY_MIDS for i in outfit):
                continue  # no hoodies when they asked to look smart

            formal_plan = style == "formal" or (style is None and occasion in FORMAL_OCCASIONS)
            w_fit = w
            if formal_plan and outer and outer["category"] in TAILORED and w > target + 1:
                # a blazer at a wedding is worn for the look (and the hall's AC),
                # so its warmth on a hot night isn't held against it
                w_fit = max(target + 1, w - outer["warmth"])
            warm_fit = -abs(w_fit - (target + 1))  # aim slightly above target
            c_score, c_kind = colour_score(outfit)
            occ = sum(1 for i in outfit if i["formality"] in allowed
                      and i["layer"] not in LOOSE_LAYERS) * 0.3
            shoe_bonus = 1.0 if (cold and shoes and shoes["category"] == "boots") else 0.0
            style_fit = (0.5 * sum(1 for i in outfit if i["formality"] == style
                                   and i["layer"] not in LOOSE_LAYERS) if style else 0.0)
            if formal_plan:
                if outer and outer["category"] in TAILORED:
                    style_fit += TAILORED_BONUS
            score = (2 * warm_fit + c_score + occ + undertone_score(outfit, undertone)
                     + shoe_bonus - clash + style_fit)
            results.append({"items": outfit, "warmth": w, "score": round(score, 2),
                            "colourKind": c_kind})

    if not results:
        warmest = sum(sorted([i["warmth"] for i in by["outer"]], reverse=True)[:1]
                      + sorted([i["warmth"] for i in by["mid"]], reverse=True)[:1]
                      + [max(i["warmth"] for i in by["base"])])
        if warmest < target - 1:
            return [], (f"It feels like {r0(feels_c)}\u00a0°C. Your warmest layers aren't enough; "
                        "add a sweater or a heavier jacket.")
        return [], "No combination fits. Try another occasion or add more items."
    return results, None


# --------------------------------------------------------------------------
# Gap finder: what to buy next
# --------------------------------------------------------------------------

# Generic pieces we could suggest, in neutral colours so the suggestion is
# judged on what it unlocks, not on colour.
CANDIDATES = [
    ("smart shoes",   "shoes",    "footwear",  2, "formal", "#1d1f24"),
    ("winter boots",  "boots",    "footwear",  4, "casual", "#3b2a20"),
    ("thermal top",   "thermal",  "base",      2, "casual", "#e9e6df"),
    ("formal shirt",  "shirt",    "base",      1, "formal", "#eef1f4"),
    ("knit sweater",  "sweater",  "mid",       4, "smart",  "#6e7378"),
    ("cardigan",      "cardigan", "mid",       3, "smart",  "#8a8f94"),
    ("puffer jacket", "jacket",   "outer",     5, "casual", "#1d1f24"),
    ("wool coat",     "coat",     "outer",     5, "smart",  "#3a3d44"),
    ("smart trousers","trousers", "bottom",    2, "smart",  "#55595f"),
    ("scarf",         "scarf",    "accessory", 2, "casual", "#7d8388"),
    ("beanie",        "beanie",   "accessory", 3, "casual", "#5a5f66"),
]
COLD_SNAP_DROP_C = 6.0   # also plan for a night this much colder
WARM_ONLY = {"boots", "thermal", "jacket", "coat", "sweater", "scarf", "beanie"}
WARM_ONLY_MAX_C = 18.0   # don't suggest winter gear for a mild night
MAX_GAPS = 2


def _cores(results):
    """Distinct outfits ignoring accessories, keyed by their main pieces."""
    return {frozenset(id(i) for i in o["items"] if i["layer"] != "accessory"): o
            for o in results}


def _count_with(items, extra, feels_c, occasion, undertone, style=None):
    """New distinct outfits that `extra` makes possible, and what they pair with."""
    before, _ = all_valid_outfits(items, feels_c, occasion, undertone, style)
    after, _ = all_valid_outfits(items + [extra], feels_c, occasion, undertone, style)
    old = _cores(before)
    new = [o for k, o in _cores(after).items()
           if k not in old and any(i is extra for i in o["items"])]
    if extra["layer"] == "accessory":
        # an accessory "unlocks" a core outfit only if it wasn't valid without it
        new = [o for k, o in _cores([o for o in after if any(i is extra for i in o["items"])]).items()
               if k not in old]
    partners, layer_of = {}, {}
    for o in new:
        for i in o["items"]:
            if i is not extra and i["layer"] in {"outer", "mid", "base", "bottom"}:
                partners[i["category"]] = partners.get(i["category"], 0) + 1
                layer_of[i["category"]] = i["layer"]
    picked, seen = [], set()
    for c in sorted(partners, key=partners.get, reverse=True):
        if layer_of[c] not in seen:
            picked.append(c)
            seen.add(layer_of[c])
    return len(new), picked


def find_gaps(items, feels_c, occasion, undertone, have_outfits_tonight, style=None):
    owned = {i["category"] for i in items}
    cold_c = feels_c - COLD_SNAP_DROP_C
    scored = []
    for label, cat, layer, warmth, formality, hexc in CANDIDATES:
        if cat in owned:
            continue
        if cat in WARM_ONLY and feels_c >= WARM_ONLY_MAX_C:
            continue
        if cat in CASUAL_ONLY_ACCESSORIES and style in ("smart", "formal"):
            continue
        extra = {"itemId": f"suggest-{cat}", "category": cat, "layer": layer,
                 "warmth": warmth, "formality": formality,
                 "colors": [{"name": "neutral", "hex": hexc, "percent": 100}]}
        tonight, partners = _count_with(items, extra, feels_c, occasion, undertone, style)
        colder, _ = _count_with(items, extra, cold_c, occasion, undertone, style)
        if tonight == 0 and colder == 0:
            continue
        rescue = 10 if (tonight and not have_outfits_tonight) else 0
        scored.append((rescue + 2 * tonight + colder, label, layer, hexc,
                       tonight, colder, partners))
    scored.sort(reverse=True)

    def n(k):
        return "10+" if k > 10 else str(k)

    gaps = []
    for _, label, layer, hexc, tonight, colder, partners in scored[:MAX_GAPS]:
        if tonight and not have_outfits_tonight:
            why = f"Gives you something to wear for {occasion} tonight"
        elif tonight:
            why = f"{n(tonight)} more {occasion} outfit{'s' if tonight != 1 else ''} for tonight"
        else:
            why = f"Nothing new tonight, but {n(colder)} outfit{'s' if colder != 1 else ''} for a night around {r0(cold_c)}\u00a0°C"
        if tonight and colder:
            why += f", and {n(colder)} for a night around {r0(cold_c)}\u00a0°C"
        if partners:
            why += ". Pairs with your " + " and ".join(nice(c) for c in partners[:2])
        gaps.append({"label": label, "layer": layer, "hex": hexc,
                     "unlocksTonight": tonight, "unlocksColder": colder,
                     "reason": why + "."})
    return gaps


def main_ids(outfit):
    return {i["itemId"] for i in outfit["items"] if i["layer"] in {"base", "mid", "outer", "bottom"}}


def pick_diverse(ranked, n):
    """Top outfits that differ in at least two main pieces."""
    picked = []
    for o in ranked:
        if all(len(main_ids(o) & main_ids(p)) <= max(0, len(main_ids(o)) - 2) for p in picked):
            picked.append(o)
        if len(picked) == n:
            break
    for o in ranked:  # top up if the wardrobe is small
        if len(picked) == n:
            break
        if o not in picked:
            picked.append(o)
    return picked


def explain(outfit, feels_c, target, city, occasion):
    names = {i["layer"]: nice(i["category"]) for i in outfit["items"]}
    layers = [names[l] for l in ("base", "mid", "outer") if l in names]
    parts = []
    where = f"Feels like {r0(feels_c)}\u00a0°C in {city}"
    if len(layers) == 1:
        parts.append(f"{where}, so a single {layers[0]} is enough.")
    elif len(layers) == 2:
        parts.append(f"{where}, so a {layers[0]} with a {layers[1]} on top.")
    else:
        parts.append(f"{where}, so three layers: {layers[0]}, {layers[1]} and a {layers[2]} on top.")
    parts.append(f"Warmth {outfit['warmth']} vs about {r0(target)} needed.")
    kind = outfit["colourKind"]
    if kind == "neutral":
        parts.append("All neutral colours, so everything goes together.")
    elif kind == "one-accent":
        accent = next(colour(i) for i in outfit["items"]
                      if colour(i) not in NEUTRALS and colour(i) != "unknown")
        parts.append(f"The {accent} piece is the one accent against neutrals.")
    elif kind == "complementary":
        parts.append("The two colours are complementary, so they pop without clashing.")
    if feels_c < 10 and names.get("footwear") == "boots":
        parts.append("Boots keep your feet warm.")
    if "accessory" in names:
        acc = [nice(i["category"]) for i in outfit["items"] if i["layer"] == "accessory"]
        verb = "adds" if len(acc) == 1 else "add"
        core = [i for i in outfit["items"] if i["layer"] != "accessory"]
        if upper_warmth(core) < target - 1:
            parts.append("The " + " and ".join(acc) + f" {verb} the last bit of warmth you need.")
        else:
            parts.append("The " + " and ".join(acc) + f" {verb} extra cover for the cold.")
    parts.append(f"Works for {OCCASION_LABEL.get(occasion, occasion)}.")
    return " ".join(parts)


# --------------------------------------------------------------------------
# Data and handler
# --------------------------------------------------------------------------

def _plain(v):
    if isinstance(v, Decimal):
        return int(v) if v == v.to_integral_value() else float(v)
    if isinstance(v, list):
        return [_plain(x) for x in v]
    if isinstance(v, dict):
        return {k: _plain(x) for k, x in v.items()}
    return v


def load_items(user_id):
    items, kwargs = [], {"KeyConditionExpression": Key("userId").eq(user_id)}
    while True:
        resp = table.query(**kwargs)
        items += [_plain(i) for i in resp.get("Items", [])]
        if "LastEvaluatedKey" not in resp:
            return [i for i in items if "layer" in i]
        kwargs["ExclusiveStartKey"] = resp["LastEvaluatedKey"]


def _params(event):
    p = dict(event.get("queryStringParameters") or {})
    for k in ("userId", "city", "occasion", "undertone", "tempC", "describe"):
        if k in event and k not in p:
            p[k] = event[k]
    return p


def _response(code, body):
    return {
        "statusCode": code,
        "headers": {"Content-Type": "application/json",
                    "Access-Control-Allow-Origin": "*"},
        "body": json.dumps(body),
    }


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


def lambda_handler(event, context):
    event = event or {}
    p = _params(event)
    if "routeKey" in event:  # came through API Gateway
        user_id, _ = _who(event)
        if not user_id:
            return _response(401, {"error": "Sign in to do that"})
    else:                    # a test event in the Lambda console
        user_id = event.get("userId") or DEMO_USER_ID
    city = p.get("city") or DEFAULT_CITY
    occasion = (p.get("occasion") or "casual").lower()
    undertone = (p.get("undertone") or "").lower()
    describe = (p.get("describe") or "").strip()
    plan = (ai_plan(describe) or {**interpret(describe), "source": "keywords"}) if describe else None
    style = None
    if plan:
        occasion, style = plan["occasion"], plan["style"]
        city = plan["city"] or city

    if p.get("tempC") not in (None, ""):
        t = float(p["tempC"])
        weather = {"city": city, "tempC": t, "feelsLikeMinC": t, "source": "override"}
    else:
        weather = get_weather(city)
        # a place from the sentence that isn't a known city: use the City field
        if weather["source"] == "fallback" and plan and plan["city"] and p.get("city"):
            city = p["city"]
            weather = get_weather(city)

    feels = weather["feelsLikeMinC"]
    if plan and plan["outdoors"]:
        feels = round(feels - OUTDOOR_CHILL_C, 1)
    target = target_warmth(feels)
    items = load_items(user_id)
    worn = [w for w in (p.get("worn") or "").split(",") if w][:30]
    ranked, reason = all_valid_outfits(items, feels, occasion, undertone, style)
    ranked.sort(key=lambda o: o["score"], reverse=True)
    outfits = pick_diverse(ranked, TOP_N) if ranked else []

    gaps = find_gaps(items, feels, occasion, undertone, bool(outfits), style) if items else []
    for g in gaps:
        g["shops"] = shop_links(g["label"])
    styled = ai_stylist(describe if plan else None, feels, undertone, items,
                        candidate_outfits(ranked), worn) if ranked else None
    notes, reply = [], ""
    if styled and styled[0]:
        outfits, notes, _, reply = styled
    ai_gaps = []
    for g in (styled[2] if styled else []):
        if not isinstance(g, dict) or not g.get("item"):
            continue
        layer = g.get("layer") if g.get("layer") in ("base", "mid", "outer", "bottom", "footwear", "accessory") else "base"
        hexc = g.get("hex") if isinstance(g.get("hex"), str) and len(g["hex"]) == 7 else "#8a939b"
        ai_gaps.append({"label": str(g["item"])[:60], "layer": layer, "hex": hexc,
                        "reason": str(g.get("why", ""))[:200],
                        "shops": shop_links(str(g.get("query") or g["item"])[:80]),
                        "source": "gemini"})
    if ai_gaps:
        gaps = ai_gaps[:3]

    out = []
    for n, o in enumerate(outfits):
        out.append({
            "items": [{k: i.get(k) for k in ("itemId", "category", "layer", "warmth",
                                              "formality", "s3Key", "colors", "pattern",
                                              "fit", "material", "vibe")}
                      for i in o["items"]],
            "warmth": o["warmth"],
            "score": o["score"],
            "explanation": explain(o, feels, target, weather["city"], occasion),
        })
        note = notes[n] if n < len(notes) and isinstance(notes[n], dict) else {}
        for k in ("title", "styleNote", "colourNote"):
            if isinstance(note.get(k), str) and note[k].strip():
                out[-1][k] = note[k].strip()[:240]

    return _response(200, {
        "weather": weather,
        "occasion": occasion,
        "targetWarmth": round(target, 1),
        "itemCount": len(items),
        "outfits": out,
        "message": reason,
        "gaps": gaps,
        "reply": reply,
        "ai": bool(styled) or bool(plan and plan.get("source") == "gemini"),
        "plan": ({**plan, "feelsLikeC": feels, "summary": describe_plan(plan, feels)}
                 if plan else None),
    })
