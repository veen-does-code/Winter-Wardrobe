"""Write the avatar and every garment as small binary files for the web app."""
import json,os,sys,struct
from catalog import *
OUTD=sys.argv[1]; os.makedirs(OUTD,exist_ok=True)
CH=["feminine","shoulders","waist","hips","fit"]
Pm=REF; Pf,_=b.posed(frame=1); SH={k:(b.posed(frame=.5,**{k:1})[0],b.posed(frame=.5,**{k:-1})[0]) for k in("shoulders","waist","hips")}
tk=cKDTree(np.vstack([T0.S@REF,B0.S@REF])); tw=np.r_[T0.w,B0.w]; tt=np.r_[T0.t,B0.t]
def pack(name,build,fit=None,extra=None):
    """build(P[,fit]) -> Out with the same topology for every body"""
    def flat(o):
        V=[];T=[];U=[];S=[];n=0
        for v,t,u,s in o.p:
            if len(t)==0: continue
            V.append(v);T.append(np.asarray(t)+n);U.append(u);S+= [s]*len(t);n+=len(v)
        return np.vstack(V),np.vstack(T),np.vstack(U),np.array(S)
    V,T,U,S=flat(build(Pm)); D=[flat(build(Pf))[0]-V]+[(flat(build(p))[0]-flat(build(q))[0])/2 for p,q in SH.values()]
    D.append((flat(build(Pm,fit[1]))[0]-flat(build(Pm,fit[0]))[0])/2 if fit else 0*V)
    u,inv=np.unique(T,return_inverse=True); T=inv.reshape(-1,3); V=V[u];U=U[u];D=[d[u] for d in D]
    o=np.argsort(S,kind="stable"); T=T[o]; S=S[o]; groups=[[int(k),int((S<k).sum()*3),int((S==k).sum()*3)] for k in np.unique(S)]
    _,k=tk.query(V); arm=np.where((tw[k]>.12)&(V[:,1]<1.47),np.clip(tt[k],0,2.5)*50+1,0).astype(np.uint8)
    n=len(V); assert n<65536,(name,n); mid=(V.max(0)+V.min(0))/2; sc=float(np.abs(V-mid).max())/32767; blob=[np.round((V-mid)/sc).astype("<i2").tobytes()]
    ds=[]
    for d in D: m=float(np.abs(d).max())/127 or 1e-9; ds.append(m); blob.append(np.round(d/m).astype("i1").tobytes())
    blob+=[arm.tobytes(),(np.zeros(n,np.uint8) if extra is None else np.round(extra[u]*255).astype(np.uint8)).tobytes()]
    x=b"".join(blob); x+=b"\0"*(-len(x)%4); x+=U.astype("<f4").tobytes()+T.astype("<u2").tobytes()
    open(f"{OUTD}/{name}.bin","wb").write(x); return dict(n=n,t=len(T)*3,mid=[round(float(q),5) for q in mid],s=sc,d=ds,g=groups)
def body(P):
    o=Out(); r=REF; w=ARMW; f=np.array(b.F["body"]); yy=r[:,1]; rad=np.hypot(r[:,0]/.115,(r[:,2]-NZ)/.14)
    skin=((yy>NY-.115)&(rad<1.25))|(yy>1.52)|(w>.03)|((yy<.74)&(w<.2)); f=f[skin[f].all(1)]; o.add(P[:13380],np.vstack([f[:,[0,1,2]],f[:,[0,2,3]]]),np.zeros((13380,2)),0)
    for e in("l","r"):
        q=np.array(b.F[f"helper-{e}-eye"]); v=np.unique(q); c=P[v].mean(0); mp={k:i for i,k in enumerate(v)}; T=np.vectorize(mp.get)(np.vstack([q[:,[0,1,2]],q[:,[0,2,3]]])); X=c+(P[v]-c)*1.0
        o.add(X,T,None,1); R=np.linalg.norm(REF[v]-REF[v].mean(0),axis=1).max()
        for rr,z,sl in((.0062,.0004,2),(.0029,.0008,3)):
            k=22; th=np.arange(k)/k*2*np.pi; ring=np.stack([rr*np.cos(th),rr*np.sin(th),np.sqrt(R*R-rr*rr)+0*th+z],1); o.add(np.vstack([c+ring,[c+[0,0,R+z]]]),[(i,(i+1)%k,k) for i in range(k)],None,sl)
        for h in("1","2"):
            q=np.array(b.F[f"helper-{e}-eyelashes-{h}"]); v=np.unique(q); mp={k:i for i,k in enumerate(v)}; o.add(P[v],np.vectorize(mp.get)(np.vstack([q[:,[0,1,2]],q[:,[0,2,3]]])),None,3)
    for v,t,u,s in brows(P).p: o.add(v,t,u,4)
    return o
man={"channels":CH,"height":[float(Pm[:13380][:,1].max()),float(Pf[:13380][:,1].max())],"parts":{},"cover":{}}
nb=sum(len(p[0]) for p in body(Pm).p); ex=np.zeros(nb); ex[:13380]=face_tint(Pm); man["parts"]["body"]=pack("body",body,extra=ex)
for h in("short","long"): man["parts"]["hair-"+h]=pack("hair-"+h,lambda P,h=h:hair(P,h))
man["parts"]["under-top"]=pack("under-top",undershirt); man["parts"]["under-bottom"]=pack("under-bottom",undershorts)
LOOSE=(.6,1.75)
for k,f in ALL.items():
    if k=='saree': continue
    if k=="scarf": man["parts"][k]=pack(k,lambda P,q=None:scarf(P,.030 if q is None else q),(.012,.048)); continue
    man["parts"][k]=pack(k,(lambda P,q=1,f=f:f(P,fit=q)),LOOSE if k not in("boots","sneakers","shoes","beanie","cap","hat","gloves") else None)
json.dump(man,open(f"{OUTD}/avatar.json","w"),separators=(",",":"))
tot=0
for k,v in man["parts"].items(): z=os.path.getsize(f"{OUTD}/{k}.bin"); tot+=z; print(f"{k:13s} verts {v['n']:6d} tris {v['t']//3:6d} {z//1024:4d} KB  drift {max(v['d'])*127:.3f}")
print(tot//1024,"KB")
