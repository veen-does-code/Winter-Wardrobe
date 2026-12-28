"""Measure the figure in real centimetres, so the site can build one from
someone's measurements.   python measure.py ../../frontend/src/figure.js"""
import json,sys,itertools
import numpy as np
from scipy.spatial import ConvexHull
from proxy import Body
import garments as G
OUT=sys.argv[1]
def ring(X,k,y,h=.013):
    p=X[k&(np.abs(X[:,1]-y)<h)][:,[0,2]]; return ConvexHull(p).area*100 if len(p)>5 else np.nan
# the whole body, blended exactly the way the site does it (tape measure = convex hull)
B0=Body(frame=0).P[:13380]; dF=Body(frame=1).P[:13380]-B0; H={k:(Body(frame=.5,**{k:1}).P[:13380]-Body(frame=.5,**{k:-1}).P[:13380])/2 for k in("shoulders","waist","hips")}; TORSO=G.ARMW[:13380]<.12
def body(f,s,w,h): return B0+f*dF+s*H["shoulders"]+w*H["waist"]+h*H["hips"]
lev={}
for f in(0,1):
    P=body(f,0,0,0); T=P[:,1].max(); ys=np.arange(.4,.8,.004)*T; c=np.array([ring(P,TORSO,y) for y in ys]); r=ys/T; pick=lambda lo,hi,fn:float(ys[(r>lo)&(r<hi)][fn(c[(r>lo)&(r<hi)])]); lev[f]=dict(chest=pick(.70,.76,np.argmax),waist=pick(.58,.66,np.argmin),hips=pick(.50,.555,np.argmax))
print(lev)
def feats(s,w,h): return np.array([1,s,w,h,s*s,w*w,h*h,s*w,s*h,w*h])
out={"body":[],"levels":{k:round(v,3) for k,v in lev[0].items()}}
for f in(0,1):
    S=list(itertools.product((-2,-1,0,1,2.5),(-2,-1,0,1.5,3),(-1.5,-.5,0,1,2))); A=np.array([feats(*t) for t in S]); e={"height":float(body(f,0,0,0)[:,1].max()*100)}
    Q=[body(f,*t) for t in S]
    for m in("chest","waist","hips"):
        y=np.array([ring(P,TORSO,lev[f][m]) for P in Q]); k,*_=np.linalg.lstsq(A,y,rcond=None); print(f,m,"range %.0f-%.0f"%(y.min(),y.max()),"max error %.1f cm"%np.abs(A@k-y).max()); e[m]=[round(float(v),3) for v in k]
    out["body"].append(e)
open(OUT,"w").write("// Made by tools/avatar/measure.py: the figure's real chest, waist and hips for any\n// shape settings. Don't edit by hand.\nexport default "+json.dumps(out,separators=(",",":"))+";\n")
