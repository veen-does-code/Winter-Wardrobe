# 3D avatar generator

Builds `frontend/public/avatar-v3/`: the posed figure, hair, and one 3D model
per type of garment, with their textures. Only needed to change the figure or
the clothes; the site uses the files already in the repo.

The figure comes from the MakeHuman base mesh. Most clothes, the shoes, hat,
hair, skin, eyes and brows start from outfits that artists made for MakeHuman,
all released under CC0 (public domain). The scripts fit them to the posed body,
take outfits apart into separate garments, keep each layer outside the one
below, and strip their colours so the site can dye them to match each item.
Knitwear, scarf, gloves, beanie and cap are made by the scripts themselves.

```
git clone --depth 1 https://github.com/makehumancommunity/makehuman.git
npm pack ara3d-data@1.4.0 && tar xzf ara3d-data-1.4.0.tgz   # the CC0 outfits
pip install numpy scipy trimesh embreex opencv-python-headless
cd tools/avatar
MH_DATA=/path/to/makehuman/makehuman/data ART_DATA=/path/to/package/assets \
  python3 export.py ../../frontend/public/avatar-v3
```

| File | What it does |
|---|---|
| `body.py` | Loads the mesh, applies shape settings, pose and expression |
| `proxy.py`, `islands.py` | Read the artist models and fit them to any body |
| `tailor.py` | Cutting, layering, draping and hems |
| `shop.py` | Which model becomes which garment, and how it's altered |
| `knit.py` | Sweaters, sweatshirts, hoodies, cardigans, vests, fleeces |
| `cloth.py`, `garments.py` | Mesh tools, and the accessories |
| `measure.py` | Writes `frontend/src/figure.js`, which turns body measurements into shape settings. Rerun it if the body changes |
| `export.py` | Textures, soft shading, and the files `src/avatar3d.js` reads |

`export.py` also ray-traces which parts of each layer can't be seen under every
other garment, so the site can leave them out and nothing pokes through.
