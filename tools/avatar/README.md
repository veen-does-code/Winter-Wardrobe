# 3D avatar generator

Builds `frontend/public/avatar/`: the posed figure and one 3D template per type
of garment. Only needed to change the figure or the clothes; the site uses the
files already in the repo.

The figure is the MakeHuman base mesh, whose assets are CC0. The clothes are
made by these scripts: they take the body's surface, ease it outward, let it
hang like fabric, and trim it along necklines, hems and openings. Each garment
is rebuilt for every body shape with the same points, so the site can blend
between shapes.

```
git clone --depth 1 https://github.com/makehumancommunity/makehuman.git
pip install numpy scipy
cd tools/avatar
MH_DATA=/path/to/makehuman/makehuman/data python3 export.py ../../frontend/public/avatar
```

| File | What it does |
|---|---|
| `body.py` | Loads the mesh, applies shape settings and the standing pose |
| `cloth.py` | Smoothing, trimming and other mesh tools |
| `garments.py` | How tops, trousers, skirts, shoes, hats and hair are built |
| `catalog.py` | The settings for each garment |
| `export.py` | Writes the compact files `src/avatar3d.js` reads |

If a garment's hem, cuffs or neckline change, update `COVER` in
`frontend/src/avatar3d.js` too: it decides which hidden triangles to skip.
