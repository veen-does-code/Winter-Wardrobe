"""Write the avatar, clothes and textures for the web app.   python export.py OUTDIR"""
import trimesh,cv2,time
from knit import *
OUTD=sys.argv[1]; os.makedirs(OUTD,exist_ok=True); TX=A+"textures/"
BF=Body(frame=1); HALF={k:(Body(frame=.5,**{k:1}),Body(frame=.5,**{k:-1})) for k in("shoulders","waist","hips")}
CH=["feminine","shoulders","waist","hips","fit"]
# ---------------------------------------------------------------- textures
def rd(n,fl=cv2.IMREAD_COLOR):
    for e in("jpg","png"):
        if os.path.exists(f"{TX}{n}.{e}"): return cv2.imread(f"{TX}{n}.{e}",fl)
def px(uv,im): return np.stack([uv[:,0]*im.shape[1],(1-uv[:,1])*im.shape[0]],1)
def cover_mask(uv,UT,im): m=np.zeros(im.shape[:2],np.uint8); cv2.fillPoly(m,list(np.round(px(uv,im)[UT]).astype(np.int32)),255); return m
def box(uv): lo,hi=uv.min(0),uv.max(0); p=.012; return np.r_[np.clip(lo-p,0,1),np.clip(hi+p,0,1)]
def crop(im,bx,size): h,w=im.shape[:2]; q=im[int((1-bx[3])*h):int(np.ceil((1-bx[1])*h)),int(bx[0]*w):int(np.ceil(bx[2]*w))]; k=min(1,size/max(q.shape[:2])); return cv2.resize(q,None,fx=k,fy=k,interpolation=cv2.INTER_AREA)
def ratio(g,m,ref=190,lo=.25):                  # brightness relative to the cloth's own typical shade
    med=np.median(g[m>0]); return np.clip(g/med,lo,255/ref)*ref
def spread(im,m,n=24):                          # bleed colours past the seams so edges don't show
    return cv2.inpaint(im,((m==0)&(cv2.dilate(m,np.ones((n,n),np.uint8))>0)).astype(np.uint8)*255,3,cv2.INPAINT_TELEA)
def save(n,im,q=84): cv2.imwrite(f"{OUTD}/{n}",im,[cv2.IMWRITE_JPEG_QUALITY,q] if n.endswith("jpg") else [cv2.IMWRITE_WEBP_QUALITY,q]); return n
def dye(name,c,size=1024):
    src=c.tex; k=np.isin(c.slot,[0]); UT=c.UT[k]; uv=c.uv; bx=box(uv[np.unique(UT)]); g=rd(src+"_dye"); extra=None
    if g is None: g=rd(src)
    if name=="sneakers":
        for x,y,w,h in((495,845,44,28),(516,432,60,26)):
            q=np.zeros(g.shape[:2],np.uint8); cv2.fillPoly(q,[np.array([[x-w,y-h],[x+w,y-h],[x+w,y+h],[x-w,y+h]])],255); g=cv2.inpaint(g,q,5,cv2.INPAINT_TELEA)
        hsv=cv2.cvtColor(g,cv2.COLOR_BGR2HSV).astype(float); mk=np.clip((hsv[...,1]-60)/60,0,1); mk=cv2.GaussianBlur(mk,(0,0),1.2); m=cover_mask(uv,UT,g); L=g.max(2).astype(float); a=ratio(L,((mk>.8)&(m>0)).astype(np.uint8),170,.35); w=np.clip(L*.92+20,60,235); extra=mk; lum=a*mk+w*(1-mk)
    else:
        m=cover_mask(uv,UT,g); L=g.max(2).astype(np.float32) if name in("shoes","boots","hat") else g[...,1].astype(np.float32)
        if name=="kurta":                       # the source shirt is striped: keep its shading, lose the stripes, keep the buttons
            L=np.where(cv2.erode(m,np.ones((3,3),np.uint8))>0,L,np.median(L[m>0])); u8=L.astype(np.uint8); ker=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(9,9)); op=cv2.morphologyEx(u8,cv2.MORPH_OPEN,ker); lo_=cv2.erode(u8,np.ones((13,13),np.uint8)); base=cv2.GaussianBlur(cv2.max(lo_,60),(0,0),7).astype(np.float32); md=np.median(base[m>0]); base=np.clip(base,md*.86,md*1.1); base[m==0]=md; bt=(op.astype(float)-base>70)&(m>0); L=np.where(bt,base*1.5,base)
        if name in("trousers","shorts","coat","blazer"): L=L*0+np.median(L[m>0])                 # drawn as jeans: keep the folds, drop the denim wash
        lum=ratio(L,m,190,{"hat":.3,"dress":.66}.get(name,.45)); lum=np.where(m>0,lum,190)
        if name in("shoes","boots"): lum=cv2.GaussianBlur(lum.astype(np.float32),(0,0),.8); lum=190+(lum-190)*.8
    lum=np.clip(lum,0,255).astype(np.uint8); out=np.dstack([lum,(255*extra).astype(np.uint8) if extra is not None else lum,lum]) if extra is not None else lum
    t={"d":save(f"{name}.jpg",crop(spread(out,m) if extra is None else out,bx,size))}
    if extra is not None: t["m"]=1
    n=rd(src+"_normal")
    if n is not None: mm=cover_mask(uv,UT,n); n=n.copy(); n[cv2.erode(mm,np.ones((3,3),np.uint8))==0]=(255,128,128); t["n"]=save(f"{name}-n.jpg",crop(n,bx,size),86)
    return t,bx
# ---------------------------------------------------------------- geometry
SPH=(lambda i,n:np.stack([np.cos(i*2.39996)*np.sqrt(1-(1-2*(i+.5)/n)**2),np.sin(i*2.39996)*np.sqrt(1-(1-2*(i+.5)/n)**2),1-2*(i+.5)/n],1))(np.arange(160),160)
def tm(X,T): return trimesh.Trimesh(X,T,process=False)
def rays(mesh,O,N,far,shift,low=-1):
    """share of outward directions that get away"""
    R=mesh.ray; esc=np.zeros(len(O)); cnt=np.zeros(len(O)); inter=trimesh.ray.ray_pyembree.RayMeshIntersector(mesh)
    for d in SPH:
        if d[1]<low: continue
        k=np.where(N@d>.12)[0]
        if not len(k): continue
        o=O[k]+N[k]*shift; tri,ry,loc=inter.intersects_id(o,np.broadcast_to(d,o.shape),multiple_hits=False,return_locations=True); hit=np.zeros(len(k),bool)
        if len(ry): hit[ry]=np.linalg.norm(loc-o[ry],axis=1)<far
        w=N[k]@d; esc[k]+=w*~hit; cnt[k]+=w
    return esc/np.maximum(cnt,1e-9)
def fabric(X,T,kind):
    """per-corner cloth coordinates in metres, grain running down the body or limb"""
    a=attr(X,T); C=X[T]; w=a.w[T].mean(1)>.5; out=np.zeros((len(T),3,2)); sg=np.sign(C[:,:,0].mean(1)); t=a.t[T]
    if kind=="bottom": ax=np.where(C[:,:,1].mean(1)<.86,.11,0)[:,None]*sg[:,None]; r=np.where(ax!=0,.095,.17); th=np.arctan2(C[:,:,0]-ax,C[:,:,2]+.05); v=C[:,:,1]
    else: th=np.where(w[:,None],np.arctan2(C[:,:,0]-sg[:,None]*(.17+.05*np.clip(t,0,2.3)),C[:,:,2]+.05),np.arctan2(C[:,:,0],C[:,:,2]+.06)); r=np.where(w[:,None],.055,.165); v=C[:,:,1]
    th=np.where(th-th[:,:1]>np.pi,th-2*np.pi,np.where(th-th[:,:1]<-np.pi,th+2*np.pi,th)); out[...,0]=th*r; out[...,1]=v; return out
def grain(c):
    """same, for artist pieces: lay each flat pattern piece along the body"""
    U=c.uv[c.UT]; X=c.X[c.T]; f=c.UT; n=len(c.uv); g=sp.coo_matrix((np.ones(len(f)*2),(np.r_[f[:,0],f[:,1]],np.r_[f[:,1],f[:,2]])),(n,n)); I=sp.csgraph.connected_components(g,False)[1][f[:,0]]; out=np.zeros_like(U)
    e1,e2=U[:,1]-U[:,0],U[:,2]-U[:,0]; det=e1[:,0]*e2[:,1]-e1[:,1]*e2[:,0]; h1,h2=X[:,1,1]-X[:,0,1],X[:,2,1]-X[:,0,1]; ok=np.abs(det)>1e-12; dd=np.where(ok,det,1); gr=np.stack([(h1*e2[:,1]-h2*e1[:,1])/dd,(h2*e1[:,0]-h1*e2[:,0])/dd],1); ar=np.linalg.norm(np.cross(X[:,1]-X[:,0],X[:,2]-X[:,0]),axis=1)
    for i in np.unique(I):
        k=(I==i); q=k&ok; G_=(gr[q]*np.abs(det[q])[:,None]).sum(0); G_=G_/max(np.linalg.norm(G_),1e-9) if np.linalg.norm(G_)>1e-9 else np.array([0,1.]); s=np.sqrt(ar[q].sum()/max(np.abs(det[q]).sum(),1e-9)) if q.any() else 1; mn=U[k].reshape(-1,2).mean(0); d=(U[k]-mn)*s; out[k,:,0]=d@np.array([G_[1],-G_[0]]); out[k,:,1]=d@G_
    return out
import scipy.sparse.csgraph
def flat(o):
    V=[];T=[];S=[];n=0
    for v,t,u,s in o.p:
        if len(t): V.append(np.asarray(v));T.append(np.asarray(t)+n);S+=[s]*len(t);n+=len(v)
    return np.vstack(V),np.vstack(T),np.array(S)
class Piece: pass
def ease(X,T,kind):
    a=attr(X,T); L=lap(T,len(X)); N=vnormal(X,T)
    for _ in range(15): N=.4*N+.6*(L@N)
    N=N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),.25); N[:,1]*=.3
    w=.016*smooth(.98-a.y,0,.35) if kind=="bottom" else (.016*smooth(1.45-a.y,0,.35)*(1-a.w)+.009*a.w*smooth(a.t,.1,.8))
    return N*w[:,None]
def from_cloth(name,kind,tex=True):
    c=SHOP[name]; p=Piece(); p.name=name; p.kind=kind; p.X=c.X; p.T=c.T; p.S=c.slot; p.at=c.at; p.uv=c.uv[c.UT]; p.fab=fabric(c.X,c.T,kind) if name in('shirt','tshirt','kurta') else grain(c); p.tex={}
    if tex: t,bx=dye(name,c); p.tex={0:t}; p.uv=(p.uv-bx[:2])/(bx[2:]-bx[:2])
    for e in getattr(c,"extra",[]): n=len(p.X); p.X=np.vstack([p.X,e.X]); p.T=np.vstack([p.T,e.T+n]); p.S=np.r_[p.S,e.slot]; p.uv=np.vstack([p.uv,0*e.uv[e.UT]]); p.fab=np.vstack([p.fab,e.uv[e.UT] if hasattr(e,'sheet') else grain(e)]); p.at=lambda B,a=p.at,e=e:np.vstack([a(B),e.at(B)])
    return p
def from_out(name,kind,build,by_body=True):
    p=Piece(); p.name=name; p.kind=kind; b_=(lambda B:flat(build(B))) if by_body else (lambda B:flat(build(B.P))); p.X,p.T,p.S=b_(RB); p.at=lambda B:b_(B)[0]; p.uv=np.zeros((len(p.T),3,2)); p.fab=fabric(p.X,p.T,kind); p.tex={}; return p
P={}
def add(p): P[p.name]=p
t0=time.time()
# body: only skin that can ever show, plus eyes, brows and lashes
def bodypart():
    p=Piece(); p.name="body"; p.kind="skin"; f=np.array(b.F["body"]); ft=np.array(b.FT["body"]); r=REF; w=G.ARMW; yy=r[:,1]; rad=np.hypot(r[:,0]/.125,(r[:,2]-NZ)/.15); ok=((yy>NY-.13)&(rad<1.3))|(yy>1.52)|(w>.03)|((yy<.74)&(w<.2)); k=ok[f].all(1)
    q=lambda x:np.vstack([x[:,[0,1,2]],x[:,[0,2,3]]]); T=[q(f[k])]; U=[b.VT[q(ft[k])]]; S=[np.zeros(2*k.sum(),int)]; n=13380; subs=[]
    for z,nm in((1,"eyes_low-poly"),(2,"eyebrows_eyebrow001"),(3,"eyelashes_eyelashes01")):
        rr=load(nm); T.append(rr["f"]+n); u=rr["uv"][rr["fu"]]; U.append(u); S.append(np.full(len(rr["f"]),z)); subs.append(rr); n+=len(rr["refs"])
    p.T=np.vstack(T);p.uv=np.vstack(U);p.S=np.concatenate(S); p.at=lambda B:np.vstack([B.P[:13380]]+[B.fit(x) for x in subs]); p.X=p.at(RB); p.fab=0*p.uv; hide=b.VT[q(ft[~k])]; p.tex={0:{"d":["skin-m.jpg","skin-f.jpg"],"rgb":1},1:{"d":"eyes.jpg","own":1},2:{"d":"brows.webp","own":1,"a":1},3:{"d":"lashes.webp","own":1,"a":1}}
    for g_,s_ in(("m","young_asian_male"),("f","young_asian_female")):
        im=rd("skin_"+s_); m=np.zeros(im.shape[:2],np.uint8); cv2.fillPoly(m,list(np.round(px(hide.reshape(-1,2),im).reshape(-1,3,2)).astype(np.int32)),255); vis=np.zeros_like(m); cv2.fillPoly(vis,list(np.round(px(b.VT[q(ft[k])].reshape(-1,2),im).reshape(-1,3,2)).astype(np.int32)),255); im[(cv2.dilate(vis,np.ones((9,9)))==0)]=np.median(im[vis>0],0)      # nothing under the clothes is shipped
        fc=(r[f[k]].mean(1)[:,1]>1.56)&(r[f[k]].mean(1)[:,2]>.03); fm=np.zeros_like(m); cv2.fillPoly(fm,list(np.round(px(b.VT[ft[k][fc]].reshape(-1,2),im).reshape(-1,4,2)).astype(np.int32)),255); med=np.median(im[fm>0],0); r_=im/med; l_=r_.mean(2,keepdims=True); face=cv2.GaussianBlur(fm.astype(np.float32)/255,(0,0),12)[...,None]; r_=l_+(r_-l_)*(.35+.45*face); l2=cv2.GaussianBlur(l_[...,0].astype(np.float32),(0,0),60)[...,None]; r_=r_*(1-face*.0)/np.clip(l2,.7,1.2)**(.7*(1-face)); o=np.clip(r_*170,0,255); save(f"skin-{g_}.jpg",cv2.resize(o,(1024,1024),interpolation=cv2.INTER_AREA).astype(np.uint8),86)
    save("eyes.jpg",cv2.resize(cv2.imread(TX+"eyes_darkbrown.png"),(256,256),interpolation=cv2.INTER_AREA),90)
    save("brows.webp",cv2.resize(cv2.imread(TX+"eyebrows_eyebrow001.png",-1),(512,512))); save("lashes.webp",cv2.resize(cv2.imread(TX+"eyelashes_eyelashes01.png",-1),(512,512))); return p
add(bodypart())
def hairpart(name,src):
    p=Piece(); p.name=name; p.kind="hair"; r=load("hair_"+src); p.T=r["f"]; p.uv=r["uv"][r["fu"]]; p.S=np.zeros(len(p.T),int); p.at=lambda B:B.fit(r); p.X=p.at(RB); p.fab=0*p.uv; im=cv2.imread(f"{TX}hair_{src}_dye.png",-1); im=cv2.cvtColor(im,cv2.COLOR_BGR2BGRA) if im.shape[2]==3 else im; al=im[...,3]; g=im[...,1].astype(float); g=np.clip(g/np.median(g[al>200]),.2,1.34)*190; im=np.dstack([g,g,g,al]).astype(np.uint8); save(name+".webp",cv2.resize(im,(1024,1024),interpolation=cv2.INTER_AREA),82); p.tex={0:{"d":name+".webp","a":1}}; return p
add(hairpart("hair-short","culturalibre_hair_02")); add(hairpart("hair-long","toigo_blunt_bob"))
for n in("tshirt","shirt","kurta","dress"): add(from_cloth(n,"base"))
for n in("trousers","jeans","shorts","skirt"): add(from_cloth(n,"bottom"))
for n in("blazer","jacket","coat"): add(from_cloth(n,"outer"))
for n in("sneakers","shoes","boots"): add(from_cloth(n,"feet"))
add(from_cloth("hat","head"))
for n,k in KNITS.items(): add(from_out(n,"outer" if n=="fleece" else "mid",k))
add(from_out("hood","hood",hood_piece(False))); add(from_out("hood-over","hood",hood_piece(True)))
add(from_out("under-top","base",G.undershirt,False)); add(from_out("under-bottom","bottom",G.undershorts,False))
for n in("beanie","cap"): add(from_out(n,"head",lambda X,n=n:G.headwear(X,n),False))
add(from_out("gloves","hand",G.gloves,False)); add(from_out("scarf","scarf",lambda X:G.scarf(X,.030),False))
print("built",round(time.time()-t0))
KIND={n:p.kind for n,p in P.items()}
TOPS=[n for n,k in KIND.items() if k in("base","mid","outer")]
def overs(n):
    k=KIND[n]
    if k=="skin": return [m for m in P if KIND[m] in("base","mid","outer","bottom","feet","hand")]
    if k=="base": return [m for m in P if KIND[m] in("mid","outer")]+(["trousers","jeans","shorts","skirt"] if n=="under-top" else [])
    if k=="mid": return [m for m in P if KIND[m]=="outer"]
    if k=="bottom": return [m for m in TOPS if m!="under-top"]
    if n=="boots": return ["trousers","jeans"]
    return []
COLLAR=np.isin(SHOP['shirt'].src_isl,[0]); COLLAR=np.r_[COLLAR,np.zeros(len(P['shirt'].T)-len(COLLAR),bool)]
XF={n:p.at(BF) for n,p in P.items()}
def write(p):
    name=p.name; X,T=p.X,p.T; D=[XF[name]-X]+[(p.at(q)-p.at(r))/2 for q,r in HALF.values()]
    if name=="scarf": D.append((flat(G.scarf(RB.P,.048))[0]-flat(G.scarf(RB.P,.012))[0])/2)
    else: D.append(ease(X,T,p.kind) if p.kind in("base","mid","outer","bottom") and not name.startswith("under") else 0*X)
    N=vnormal(X,T); u0=np.unique(T); body=np.array(b.F["body"]); bt=np.vstack([body[:,[0,1,2]],body[:,[0,2,3]]])
    ao=np.ones(len(X))
    if p.kind not in("hair",):
        k=u0 if name!="body" else u0[u0<13380]; occ=tm(np.vstack([X,REF[:13380]*(1 if name!="body" else 0)-(0 if name!="body" else 9)]),np.vstack([T if name!="body" else T[p.S==0],bt+len(X)])); ao[k]=rays(occ,X[k],N[k],.14,.0025); L=lap(T,len(X)); 
        for _ in range(3): ao=.5*ao+.5*(L@ao)
        ao=.30+.70*np.clip(ao*1.12,0,1)
        if name=='scarf': ao=.55+.45*ao
    hid={}
    for m in overs(name):
        h=np.ones(len(X),bool)
        for V,W_ in((X,P[m].X),(XF[name],XF[m])): nv=vnormal(V,T); e=np.ones(len(X)); mesh=tm(W_,P[m].T); e[u0]=rays(mesh,V[u0],nv[u0],.5,-.010 if name=='body' else -.024,-.3); h&=e<.05
        vis=np.zeros(len(X),bool)
        for _ in range(1): q=(~h)[T].any(1); vis[T[q]]=True
        h&=~vis
        if name=="body":
            if m in('shirt','kurta','sweater','sweatshirt','hoodie','cardigan','fleece','blazer','jacket','coat'): h[:13380]|=(G.ARMW[:13380]>.6)&(REF[:13380,1]>.93)
            if KIND[m]=="feet": h[:13380]|=(REF[:13380,1]<.08)&(G.ARMW[:13380]<.1)
        else:                                   # drop scraps: what's left showing must reach a neckline, cuff or leg
            ca=getattr(SHOP.get(name),"r",None)
            if name=="shirt": cl=np.isin(np.arange(len(X)),T[COLLAR]); h&=~cl; h|=cl&(X[:,1]<1.474)&(m in('sweater','sweatshirt','hoodie','fleece'))
            aa=attr(X,T); rim_=np.zeros(len(X),bool)
            for l in loops(T): rim_[l]=True
            if name=='under-top' and KIND[m]=='bottom': h=X[:,1]<.99
            if p.kind=='base' and m=='vest': h|=(aa.w<.3)&(X[:,1]<1.37)&(X[:,2]<NZ+.02)
            if p.kind in('base','mid') and m in('jacket','blazer','coat','vest','cardigan'): h|=(aa.w<.2)&(np.abs(X[:,0])>(.105 if m in('jacket','cardigan') else .075))&(X[:,1]<1.33)&(X[:,1]>(.95 if name in('kurta','dress') else .8))
            if p.kind in('base','mid') and m in('blazer','jacket','coat','fleece'): h|=(aa.w>.5)&(X[:,1]>.885)
            if name=='hoodie': h|=((np.abs(X[:,0])>.060)|(X[:,2]<-.04))&(X[:,1]>1.40)                                    # its hood is a piece of its own
            if p.kind=='mid' and m in('blazer','coat'): h|=((aa.w<.5)&(X[:,1]>1.18)&(np.abs(X[:,0])>(.018 if name=="hoodie" else .030)+(.13 if name=="hoodie" else .20)*np.maximum(0,X[:,1]-1.20)))|((aa.w>.5)&(X[:,1]>.868))
            if p.kind in('base','mid') and m=='fleece': h|=aa.w<.5                                                        # zipped to the chin
            vt=T[(~h)[T].any(1)]
            if len(vt):
                gr=sp.coo_matrix((np.ones(2*len(vt)),(np.r_[vt[:,0],vt[:,1]],np.r_[vt[:,1],vt[:,2]])),(len(X),len(X))); lb=sp.csgraph.connected_components(gr,False)[1]
                for c_ in np.unique(lb[vt[:,0]]):
                    q=np.where(lb==c_)[0]
                    if p.kind in("base","mid","outer"): keep=((X[q,1]>1.42)&(aa.w[q]<.2)).any() or (X[q,1].min()<.8) or (aa.w[q].mean()>.6 and ((rim_[q]&(X[q,1]<.93)).sum()>3 or len(q)>.08*len(u0)))
                    else: keep=len(q)>.08*len(u0)
                    if not keep: h[q]=True
        if h.sum()>3: hid[m]=h
    # one vertex per distinct (position, uv, cloth coordinate, slot)
    c=np.column_stack([T.ravel(),np.round(p.uv.reshape(-1,2)*65535).clip(0,65535),np.round(p.fab.reshape(-1,2)*8000),np.repeat(p.S,3)]).astype(np.int64); q,inv=np.unique(c,axis=0,return_inverse=True); I=inv.reshape(-1,3); pv=q[:,0]; o=np.argsort(p.S,kind="stable"); I=I[o]; S=p.S[o]; groups=[[int(k),int((S<k).sum()*3),int((S==k).sum()*3)] for k in np.unique(S)]
    n=len(q); assert n<65536,(name,n); _,first,weld=np.unique(pv,return_index=True,return_inverse=True); V=X[pv]; mid=(V.max(0)+V.min(0))/2; sc=float(np.abs(V-mid).max())/32767; blob=[np.round((V-mid)/sc).astype("<i2").tobytes()]; ds=[]
    for d in D: d=d[pv]; m=float(np.abs(d).max())/32767 or 0.; ds.append(m); blob+= [np.round(d/m).astype("<i2").tobytes()] if m>1e-9 else []
    ds=[d if d>1e-9 else 0 for d in ds]
    blob+=[q[:,1:3].astype("<u2").tobytes(),q[:,3:5].clip(-32767,32767).astype("<i2").tobytes(),first[weld].astype("<u2").tobytes(),I.astype("<u2").tobytes(),np.round(ao[pv]*255).astype(np.uint8).tobytes()]+[np.packbits(h[pv],bitorder="little").tobytes() for h in hid.values()]
    open(f"{OUTD}/{name}.bin","wb").write(b"".join(blob)); return dict(n=n,t=int(I.size),mid=[round(float(x),5) for x in mid],s=sc,d=ds,g=groups,hid=list(hid),tex={str(k):v for k,v in p.tex.items()})
man=dict(channels=CH,height=[float(RB.P[:13380,1].max()),float(BF.P[:13380,1].max())],parts={})
for n,p in P.items(): man["parts"][n]=write(p); m=man["parts"][n]; print(f"{n:13s} v{m['n']:6d} t{m['t']//3:6d} {os.path.getsize(f'{OUTD}/{n}.bin')//1024:4d}KB hides under {len(m['hid'])}")
json.dump(man,open(f"{OUTD}/avatar.json","w"),separators=(",",":")); print(sum(os.path.getsize(f"{OUTD}/{f}") for f in os.listdir(OUTD))//1024,"KB total",round(time.time()-t0),"s")
