"""MakeHuman base human (CC0) -> a posed body for any shape setting."""
import json, os
import numpy as np
D=os.environ["MH_DATA"]
def load_obj():
    V=[];VT=[];F={};FT={};g=None
    for l in open(f"{D}/3dobjs/base.obj"):
        p=l.split()
        if not p: continue
        if p[0]=="v": V.append([float(x) for x in p[1:4]])
        elif p[0]=="vt": VT.append([float(x) for x in p[1:3]])
        elif p[0]=="g": g=p[1]
        elif p[0]=="f":
            a=[q.split("/") for q in p[1:]]
            F.setdefault(g,[]).append([int(q[0])-1 for q in a]); FT.setdefault(g,[]).append([int(q[1])-1 for q in a])
    return np.array(V),np.array(VT),F,FT
V0,VT,F,FT=load_obj(); N=len(V0)
_c={}
def target(n):
    if n not in _c:
        d=np.zeros((N,3))
        for l in open(f"{D}/targets/{n}.target"):
            if l[0]!="#" and l.strip():
                p=l.split(); d[int(p[0])]=[float(x) for x in p[1:4]]
        _c[n]=d
    return _c[n]
M="macrodetails/"
def macro(g):
    # young adult, average build with a little tone, blended ancestry
    d=sum(target(f"{M}{r}-{g}-young") for r in("african","asian","caucasian"))/3
    d=d+.65*target(f"{M}universal-{g}-young-averagemuscle-averageweight")+.35*target(f"{M}universal-{g}-young-averagemuscle-minweight")
    return d+.35*target(f"{M}proportions/{g}-young-averagemuscle-averageweight-idealproportions")
SK=json.load(open(f"{D}/rigs/default.mhskel")); WT=json.load(open(f"{D}/rigs/default_weights.mhw"))["weights"]
B=SK["bones"]; J=SK["joints"]
order=[]
def visit(b):
    if b in order: return
    if B[b]["parent"]: visit(B[b]["parent"])
    order.append(b)
for b in B: visit(b)
W=np.zeros((N,len(order)))
for b,l in WT.items():
    for i,w in l: W[int(i),order.index(b)]=w
W/=np.maximum(W.sum(1,keepdims=True),1e-9)
def rot(axis,deg):
    a=np.array(axis,float); a/=np.linalg.norm(a); t=np.radians(deg); K=np.array([[0,-a[2],a[1]],[a[2],0,-a[0]],[-a[1],a[0],0]])
    return np.eye(3)+np.sin(t)*K+(1-np.cos(t))*K@K
def joint(V,b,e): return V[J[B[b][e]]].mean(0)
ARM=float(os.environ.get("ARM",14))   # degrees from vertical
def between(a,b):
    a=a/np.linalg.norm(a); b=b/np.linalg.norm(b); c=np.cross(a,b); n=np.linalg.norm(c)
    return np.eye(3) if n<1e-9 else rot(c,np.degrees(np.arctan2(n,a@b)))
def pose_mats(V):
    T={}; G={}                       # G: wanted world rotation for some bones
    for s,sg in((".L",1),(".R",-1)):
        sh=joint(V,"upperarm01"+s,"head"); el=joint(V,"lowerarm01"+s,"head"); wr=joint(V,"wrist"+s,"head")
        up=between(el-sh,np.array([sg*.21,-1,-.05])); lo=between(up@(wr-el),np.array([sg*.13,-1,.24]))@up
        clav=rot([0,0,1],-sg*5)
        G["clavicle"+s]=clav; G["upperarm01"+s]=up; G["lowerarm01"+s]=lo; G["lowerarm02"+s]=rot([0,1,0],sg*4)@lo; G["wrist"+s]=rot([0,1,0],sg*9)@lo
        for f in (2,3,4,5):
            for k,q in((1,6),(2,16),(3,26)): G[f"finger{f}-{k}{s}"]=rot([1,0,0],-q*.35)@rot([0,0,1],-sg*q*.55)@G["wrist"+s]
        hp=joint(V,"upperleg01"+s,"head"); an=joint(V,"foot"+s,"head")
        w=an-hp; leg=between(w,np.array([w[0]*.52,w[1],w[2]])); G["upperleg01"+s]=leg; G["foot"+s]=rot([0,1,0],sg*6)
    R={}
    for b in order:
        p=B[b]["parent"]; R[b]=G.get(b,R[p] if p else np.eye(3))
        h=joint(V,b,"head"); hw=(T[p][:3,:3]@h+T[p][:3,3]) if p else h
        m=np.eye(4); m[:3,:3]=R[b]; m[:3,3]=hw-R[b]@h; T[b]=m
    return T
def deform(V,T,w):
    A=np.stack([T[b] for b in order]); m=np.einsum("vb,bij->vij",w,A)
    return np.einsum("vij,vj->vi",m[:,:3,:3],V)+m[:,:3,3]
SHAPE={ # one step of each slider, -1..1
 "shoulders":lambda s:[("measure/measure-shoulder-dist-incr" if s>0 else "measure/measure-shoulder-dist-decr",.9),("torso/torso-scale-horiz-incr" if s>0 else "torso/torso-scale-horiz-decr",.45),("torso/torso-vshape-incr" if s>0 else "torso/torso-vshape-decr",.35)],
 "waist":lambda s:[("measure/measure-waist-circ-incr" if s>0 else "measure/measure-waist-circ-decr",.75),("stomach/stomach-tone-decr" if s>0 else "stomach/stomach-tone-incr",.35)],
 "hips":lambda s:[("measure/measure-hips-circ-incr" if s>0 else "measure/measure-hips-circ-decr",.8),("hip/hip-scale-horiz-incr" if s>0 else "hip/hip-scale-horiz-decr",.35)]}
def friendly():
    """a relaxed, slightly smiling face"""
    return .55*target("mouth/mouth-angles-up")+.25*target("mouth/mouth-scale-horiz-incr")+.2*target("eyebrows/eyebrows-trans-up")+sum(.1*target(f"eyes/{e}-eye-height2-incr")+.15*target(f"eyes/{e}-eye-scale-incr") for e in "lr")
def rest(frame,shoulders=0,waist=0,hips=0):
    """frame 0 = masculine .. 1 = feminine; others -1..1"""
    V=V0+friendly()+(1-frame)*macro("male")+frame*macro("female")
    for k,s in(("shoulders",shoulders),("waist",waist),("hips",hips)):
        if s:
            for t,a in SHAPE[k](s): V=V+abs(s)*a*target(t)
    return V
def posed(**k):
    V=rest(**k); P=deform(V,pose_mats(V),W)
    P=P*.1                      # metres
    ground=P[:13380][:,1].min(); P[:,1]-=ground; P[:,2]-=P[:13380][P[:13380][:,1]>.9][:,2].mean()
    return P,V
