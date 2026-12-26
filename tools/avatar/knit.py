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
def shape(name,B,ease,sleeve,fit=1.,fold=.004,armfold=.004,band=0,cuffband=0,over=UP+LOW,gap=.004,cinch=.008):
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
    pit=4*a.w*(1-a.w)*smooth(a.y,1.22,1.27)*(1-smooth(a.y,1.38,1.42))
    for _ in range(14): X=X+.5*pit[:,None]*(KL@X-X)
    if band: X=X-N*(smooth(band+.03-KH,0,.045)*(1-a.w)*min(ease*.8,cinch))[:,None]
    if cuffband: X=X-N*(smooth(cuffband+.03-KC,0,.04)*a.w*min(sleeve*.8,cinch))[:,None]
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
        for i,(px,py,pw,ph,slot) in enumerate(pocket): patch(f"pk{i}",[np.where(front&(a.w<.3),pw/2-np.abs(np.abs(a.x)-px)-.62*np.maximum(0,(a.y-py+.03)),-1) if slot==0 and px==0 else np.where(front&(a.w<.3),pw/2-np.abs(np.abs(a.x)-px),-1),ph/2-np.abs(a.y-py)],.0035,slot)
    if coll:                                  # a band standing up from the neck edge
        key=(name,"col")
        if key not in G._topo:
            l=max(loops(T),key=lambda l:(S@KN)[l].min()*-9+(S@a.y)[l].mean()); m=[i for i in l if (S@KN)[i]<.006+neck]; th=np.arctan2((S@a.x)[m],-((S@a.z)[m]-NZ)); q=np.argsort(th); G._topo[key]=(np.array(m)[q],th[q])
        l,th=G._topo[key]; p=V[l]; c=p.mean(0); d=p-c; d[:,1]=0; d/=np.linalg.norm(d,axis=1,keepdims=True); up=np.array([0,1,0.])
        for _ in range(4): p[1:-1]=.5*p[1:-1]+.25*(p[:-2]+p[2:])
        h=coll; R=np.vstack([p-d*.001,p+up*h*.35+d*.001,p+up*h*.75-d*.001,p+up*h-d*.003,p+up*(h-.002)-d*.009,p+up*h*.5-d*.009,p-d*.008]); T2=grid(7,len(l)); o.add(R,T2,None,0)
    if btn: sc=B.P[:13380,1].max()/REF[:13380,1].max(); buttons(o,V,T,[y*sc for y in btn[0]],btn[1],btn[2])
    return o
OUTER=["blazer","jacket","coat"]
def hood(o,B,over=False):
    """a hood worn down: stands round the neck, crosses at the front, falls down the back"""
    P=B.P; sc=P[:13380,1].max()/REF[:13380,1].max(); X,N=o.X,o.N; key=("hood","ring")
    if key not in G._topo: i=np.where(np.abs(KN-.010)<.012)[0]; G._topo[key]=i
    i=G._topo[key]; q=X[i]; c=np.array([0,0,q[:,2].mean()]); ang=np.arctan2(q[:,0],-(q[:,2]-c[2]))      # 0 = back
    m=84; ph=np.linspace(-(np.pi+.20),np.pi+.20,m); k=[]
    for t in ph: w=np.exp(-(((ang-t+np.pi)%(2*np.pi)-np.pi)/.16)**2); k.append((q*w[:,None]).sum(0)/w.sum())
    K=np.array(k); K[:,0]*=np.where(np.abs(ph)>np.pi,1,1); s=np.clip(np.abs(ph)/np.pi,0,1); d=np.stack([np.sin(ph),0*ph,-np.cos(ph)],1)
    back=1-smooth(s,.05,.62); fr=smooth(s,.62,1.0); H=.052+.012*(1-back)-.040*fr; C=.034+.040*back-.010*fr; D=.026+.120*back**1.2+.016*fr; dip=.030*fr
    if over: H=H+.022*(1-fr); C=C+.016*(1-fr); D=D+.012*back
    prof=np.array([[.00,-.10,0],[-.02,.35,0],[.06,.78,0],[.30,1.0,0],[.62,.92,0],[.90,.55,0],[1.04,.05,0],[1.10,0,.35],[1.08,0,.72],[.92,0,.95],[.62,0,1.0],[.30,0,.86],[.12,0,.5]])
    from scipy.interpolate import CubicSpline
    u=np.linspace(0,1,len(prof)); pr=CubicSpline(u,prof)(np.linspace(0,1,30)); n=len(pr); sag=np.array([0,-1,0]); V=np.zeros((m,n,3))
    for j,(o_,h_,d_) in enumerate(pr): V[:,j]=K+d*(o_*C)[:,None]+np.stack([0*s,h_*H-d_*D-dip,0*s],1)
    # soft pleats where the cloth gathers
    v=np.linspace(0,1,n); plea=.0045*np.sin(ph[:,None]*7+v*9)+.0035*np.sin(ph[:,None]*3-v*14); V+=d[:,None]*(plea*smooth(v,.15,.4)*(1-smooth(v,.8,1)))[...,None]*(.4+.6*back)[:,None,None]
    V[:,:,2]+=np.where(ph>0,.0065,-.0005)[:,None]*fr[:,None]             # one side crosses over the other
    F=V.reshape(-1,3); T=grid(m,n); L=lap(T,len(F)); key=("hood","flip")
    trB=cKDTree(P[:13380]); NB=vnormal(P[:13380],np.vstack([np.array(b.F["body"])[:,[0,1,2]],np.array(b.F["body"])[:,[0,2,3]]])); trX=cKDTree(X); jv=np.tile(np.arange(n),m)
    sv=np.repeat(s,n); tops=[]
    if over:                                  # clears the collar and lies on the coat's back
        for nm in OUTER:
            c_=SHOP[nm]; Xo=c_.at(B); No=vnormal(Xo,c_.T); u_=np.unique(c_.T); u_=u_[c_.a.w[u_]<.5]; tops.append((cKDTree(Xo[u_]),Xo[u_],No[u_],.006))
    for it in range(9):
        for tr,Q,M,g in [(trB,P[:13380],NB,.004),(trX,X,N,.0075)]+tops:
            dd,ii=tr.query(F,k=4); h=((F[:,None]-Q[ii])*M[ii]).sum(2).mean(1); g=g if tr is trB else np.where(jv>19,.0025,.0115); need=np.where(dd[:,0]<.05,np.maximum(0,g-h),0)*(1 if tr is trB else (jv>6) if tr is trX else (jv>8)*(1-smooth(sv,.50,.66))); z=need.copy()
            for _ in range(3): z=np.maximum(need,L@z)
            F=F+M[ii].mean(1)*z[:,None]
        if it<5: F=F+.35*(L@F-F)*((jv>0)&(jv<n-1))[:,None]
    if key not in G._topo: nn=vnormal(F,T); ctr=F.reshape(m,n,3).mean(1); G._topo[key]=((F-np.repeat(ctr,n,0))*nn).sum()<0
    if G._topo[key]: T=T[:,::-1]
    o.add(F,T,None,0)
    A=np.vstack([X,F])
    for sg in(1,-1):                          # drawstrings, out of metal eyelets
        x0=.036*sg; ys=np.linspace(NY-.062,NY-.27,16)*sc; q=[]
        for y in ys: j=A[(np.abs(A[:,1]-y)<.012)&(np.abs(A[:,0]-x0)<.012)&(A[:,2]>c[2])]; q.append([x0+.003*np.sin(y*55+sg),y,(j[:,2].max() if len(j) else q[-1][2]-.006)+.0042])
        q=np.array(q); z=q[:,2]
        for _ in range(3): z[1:-1]=np.maximum(z[1:-1],.5*(z[:-2]+z[2:]))
        tube(o,q,.0027,2,6); tube(o,q[-1]+np.linspace([0,.004,0],[0,-.018,0],3),.0037,4,6)
        w=np.linspace(0,2*np.pi,13); o.add(np.vstack([q[0]+[0,0,-.001]]+[q[0]+[.0062*np.cos(x),.0062*np.sin(x),-.0012] for x in w]),np.array([(0,x,x+1) for x in range(1,13)]),None,4)
    return o
def hood_piece(over):
    def f(B):
        k=KNITS['hoodie'](B); o=Out(); o.X,o.N=k.X,k.N; return hood(o,B,over)
    return f
CAR=[(.7,.012),(1.12,.010),(NY-.06,.050),(1.6,.075)]; ZIP=[(.7,.002),(1.2,.002),(NY-.06,.006),(1.6,.012)]
KNITS=dict(
 sweater=lambda B,fit=1:knit("sweater",B,.010,.008,fit),
 sweatshirt=lambda B,fit=1:knit("sweatshirt",B,.013,.012,fit,fold=.006,armfold=.006),
 hoodie=lambda B,fit=1:(knit("hoodie",B,.021,.019,fit,neck=.010,rib=0,band=.058,cuffband=.058,cinch=.017,fold=.007,armfold=.007,pocket=[(0,.985,.30,.17,0)])),
 cardigan=lambda B,fit=1:knit("cardigan",B,.011,.009,fit,open_=CAR,btn=([1.12,1.04,.96],.0,5)),
 vest=lambda B,fit=1:knit("vest",B,.009,.0,fit,v=(.12,.062),sleeveless=.42),
 fleece=lambda B,fit=1:knit("fleece",B,.018,.016,fit,zip_=True,coll=.052,over=UP+LOW,pocket=[(.10,1.04,.10,.010,1)],fold=.005))
