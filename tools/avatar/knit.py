"""Knitwear and other soft tops, grown from the artist's long-sleeved tee."""
from shop import *
from garments import collar,vnormal
def subdivide(T,n,times=1):
    S=sp.identity(n,format="csr")
    for _ in range(times):
        e=np.sort(np.vstack([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]),1); ue,ei=np.unique(e,axis=0,return_inverse=True); ei=ei.reshape(3,-1); m=S.shape[0]; r=np.arange(len(ue))
        S=sp.vstack([sp.identity(m),sp.coo_matrix((np.full(2*len(ue),.5),(np.r_[r,r],ue.T.ravel())),(len(ue),m))]).tocsr()@S; a,b_,c=T.T; x,y,z=m+ei
        T=np.vstack([np.stack(q,1) for q in((a,x,z),(x,b_,y),(z,y,c),(x,y,z))])
    return T,S
base=Cloth("outfit_male_casualsuit02",[2,3,4,5]).settle(.007).crew(); KT,KS=subdivide(base.T,len(base.X),1); KL=lap(KT,KS.shape[0]); kpin=np.zeros(KS.shape[0],bool)
for l in loops(KT): kpin[l]=True
def ksurf(B):
    X=KS@base.at(B)
    for _ in range(6): X=np.where(kpin[:,None],X,X+.5*(KL@X-X))
    return X
KR=ksurf(RB); KA=attr(KR,KT)
def bnd(which):
    l=max(loops(KT),key=lambda l:which(KR[l].mean(0))); return cKDTree(KR[l]).query(KR)[0]
KN,KH=bnd(lambda c:c[1]),bnd(lambda c:-abs(c[0])*9-c[1]); KC=np.minimum(bnd(lambda c:c[0]),bnd(lambda c:-c[0]))
KH=np.where(KA.w>.45,9,KR[:,1]-KR[:,1].min()); BOT=KR[:,1][KA.w<.1].min()
_ks={}
def shape(name,B,ease,sleeve,fit=1.,fold=.004,armfold=.004,band=0,cuffband=0,over=UP+LOW,gap=.004):
    k=(name,id(B),fit)
    if k in _ks: return _ks[k]
    a=KA; X=ksurf(B); N=vnormal(X,KT); arm=smooth(a.w,.15,.85); near=smooth(KN,.0,.10); e=(ease*(1-arm)+sleeve*arm)*(.3+.7*near)*fit; X=X+N*e[:,None]
    ch=G.J("spine02",P=B.P)[1]; cx,cz=torso_axis(B.P); X,_=hang(X,B.P[:0] if 0 else X,(1-smooth(a.w,.1,.5)),cx,cz,.6,1.45,ch+.02,.985,lambda y:smooth(ch+.05-y,0,.13),0)
    X[:,1]-=.026*smooth(.14-KH,0,.14)*(1-a.w)              # hang below whatever is underneath
    for nm in ([None]+list(over))*2:
        P,Q=samples(nm,B); tr=cKDTree(P); g=.004 if nm is None else gap; d,i=tr.query(X,k=3,workers=-1); h=((X[:,None]-P[i])*Q[i]).sum(2).min(1); need=np.where(d[:,0]<.06,np.maximum(0,g-h),0); q=need.copy()
        for _ in range(8): q=np.maximum(need,KL@q)
        D=Q[i].mean(1)*q[:,None]
        for _ in range(8): D=.5*D+.5*(KL@D)
        X=X+D
    N=vnormal(X,KT); X=X+N*((wob(a,fold,BOT,ch)+arm_folds(a,armfold))*fit)[:,None]
    if band: X=X-N*(smooth(band+.03-KH,0,.045)*(1-a.w)*min(ease*.5,.008))[:,None]
    if cuffband: X=X-N*(smooth(cuffband+.03-KC,0,.04)*a.w*min(sleeve*.6,.008))[:,None]
    X=np.where(kpin[:,None],X,X+.4*(KL@X-X)); _ks[k]=(X,vnormal(X,KT)); return _ks[k]
def knit(name,B,ease=.010,sleeve=.009,fit=1.,neck=0,rib=.016,band=.05,cuffband=.05,v=None,open_=None,sleeveless=None,zip_=False,btn=None,pocket=None,coll=None,fold=.004,**k):
    X,N=shape(name,B,ease,sleeve,fit,fold,band=band,cuffband=0 if sleeveless else cuffband,**k); a=KA; front=a.z>np.where(a.y<1.25,NZ+.03,NZ-.0); fn=KN-neck
    if v: fn=np.minimum(fn,np.where((a.z>NZ-.02)&(np.abs(a.x)<.2),(np.abs(a.x)-np.maximum(a.y-(NY-.05-v[0]),-.02)*v[1]/v[0])*.8,9))
    if open_: g=lerpk(a.y,open_); fn2=np.where(front,np.abs(a.x)-g,9); 
    f=[fn+(1e-4 if not neck and not v else 0)]; 
    if open_: f.append(fn2)
    if sleeveless: f.append(sleeveless-a.w)
    T,S=cut(name,a,f,2 if (v or open_ or sleeveless or neck) else 0); V=S@X; NN=S@N; o=Out(); o.add(V,T,None,0); rim(o,V,T,NN,.006,1); o.X=X; o.N=N
    def patch(key,ff,off,slot,thick=True):
        T3,S3=cut((name,key),a,f+(ff if isinstance(ff,list) else [ff]))
        if len(T3)==0: return
        V3=S3@(X+N*off); N3=S3@N; o.add(V3,T3,None,slot)
        if thick: rim(o,V3,T3,N3,off,1)
    if open_: patch("rn",.020-np.minimum(fn2 if not zip_ else 9,fn),.0028,1)
    elif rib: patch("rn",[rib-fn,a.y-(NY-.05-v[0]-.012)] if v else rib-fn,.0028,1)
    if band: patch("bh",band-KH,.0028,1)
    if sleeveless: patch("ah",[np.where(a.w>.02,.18-(sleeveless-a.w),-1)],.0028,1)
    elif cuffband: patch("cb",np.where(a.w>.4,cuffband-KC,-1),.0028,1)
    if zip_: patch("zp",np.where(front,.006-np.abs(a.x),-1),.003,4)
    if pocket:
        for i,(px,py,pw,ph,slot) in enumerate(pocket): patch(f"pk{i}",[np.where(front&(a.w<.3),pw/2-np.abs(np.abs(a.x)-px)-.3*np.maximum(0,(a.y-py)),-1) if slot==0 and px==0 else np.where(front&(a.w<.3),pw/2-np.abs(np.abs(a.x)-px),-1),ph/2-np.abs(a.y-py)],.0035,slot)
    if coll:                                  # a band standing up from the neck edge
        key=(name,"col")
        if key not in G._topo:
            l=max(loops(T),key=lambda l:(S@KN)[l].min()*-9+(S@a.y)[l].mean()); m=[i for i in l if (S@KN)[i]<.006+neck]; th=np.arctan2((S@a.x)[m],-((S@a.z)[m]-NZ)); q=np.argsort(th); G._topo[key]=(np.array(m)[q],th[q])
        l,th=G._topo[key]; p=V[l]; c=p.mean(0); d=p-c; d[:,1]=0; d/=np.linalg.norm(d,axis=1,keepdims=True); up=np.array([0,1,0.])
        for _ in range(4): p[1:-1]=.5*p[1:-1]+.25*(p[:-2]+p[2:])
        h=coll; R=np.vstack([p-d*.001,p+up*h*.35+d*.001,p+up*h*.75-d*.001,p+up*h-d*.003,p+up*(h-.002)-d*.009,p+up*h*.5-d*.009,p-d*.008]); T2=grid(7,len(l)); o.add(R,T2,None,0)
    if btn: sc=B.P[:13380,1].max()/REF[:13380,1].max(); buttons(o,V,T,[y*sc for y in btn[0]],btn[1],btn[2])
    return o
def hood(o,B,gap=.0):
    P=B.P; n=G.J("neck01",P=P); m=44; k=22; H=[]
    # a soft pouch lying on the upper back, wrapping forward to the collarbones
    for t in np.linspace(-1,1,m):
        th=t*2.35; s=abs(t); c=n+np.array([np.sin(th)*(.088+.012*(1-s)-.020*smooth(s,.8,1)),-.018-.058*smooth(s,.45,1)+.022*(1-smooth(s,0,.6)),-np.cos(th)*(.080+.018*(1-smooth(s,0,.7)))-.004+.030*smooth(s,.5,1)]); d=np.array([np.sin(th),0,-np.cos(th)]); wd=(.036+.040*(1-smooth(s,0,.85)))*(1-.75*smooth(s,.72,1)); hg=(.030+.052*(1-smooth(s,0,.8)))*(1-.75*smooth(s,.72,1))
        for v in np.linspace(0,2*np.pi,k,endpoint=False): r=1+.10*np.sin(3*v+t*5)+.05*np.sin(5*v-t*7); H.append(c+d*(wd*.5*r*np.cos(v)+.010)+np.array([0,hg*.62*r*np.sin(v)-.030*(1-s)*np.cos(v),0]))
    H=np.array(H); T=grid(m,k,True); e=[np.arange(k),(m-1)*k+np.arange(k)]; V=np.vstack([H,H[e[0]].mean(0),H[e[1]].mean(0)]); T=np.vstack([T,[(e[0][(i+1)%k],e[0][i],m*k) for i in range(k)],[(e[1][i],e[1][(i+1)%k],m*k+1) for i in range(k)]]); T=T if (vnormal(V,T)[:m*k]*(H-np.repeat(H.reshape(m,k,3).mean(1),k,0))).sum()>0 else T[:,::-1]; o.add(V,T,None,0)
    sc=P[:13380,1].max()/REF[:13380,1].max(); X=o.X
    for sg in(1,-1):                          # drawstrings
        q=[]; 
        for y in np.linspace(NY-.070,NY-.235,12)*sc: j=X[(np.abs(X[:,1]-y)<.02)&(np.abs(X[:,0]-sg*.034)<.02)]; q.append([sg*(.034+.004*np.sin(y*60)),y,j[:,2].max()+.0045])
        tube(o,q,.0024,5); tube(o,np.array(q[-1])+np.linspace([0,.002,0],[0,-.016,0],3),.0034,4)
    return o
CAR=[(.7,.012),(1.12,.010),(NY-.06,.050),(1.6,.075)]; ZIP=[(.7,.002),(1.2,.002),(NY-.06,.006),(1.6,.012)]
KNITS=dict(
 sweater=lambda B,fit=1:knit("sweater",B,.010,.008,fit),
 sweatshirt=lambda B,fit=1:knit("sweatshirt",B,.013,.012,fit,fold=.006,armfold=.006),
 hoodie=lambda B,fit=1:hood(knit("hoodie",B,.014,.013,fit,neck=.012,rib=0,fold=.006,armfold=.006,pocket=[(0,1.0,.27,.15,0)]),B),
 cardigan=lambda B,fit=1:knit("cardigan",B,.011,.009,fit,open_=CAR,btn=([1.12,1.04,.96],.0,5)),
 vest=lambda B,fit=1:knit("vest",B,.009,.0,fit,v=(.12,.062),sleeveless=.42),
 fleece=lambda B,fit=1:knit("fleece",B,.018,.016,fit,zip_=True,coll=.052,over=UP+LOW,pocket=[(.10,1.04,.10,.010,1)],fold=.005))
