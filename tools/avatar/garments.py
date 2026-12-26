from cloth import *
TI=from_quads(b.F["helper-tights"],1); SK=from_quads(b.F["helper-skirt"],1); BODY=from_quads(b.F["body"],0)
class A: pass
def attrs(sh):
    a=A(); a.x,a.y,a.z=(sh.f(REF[:,i]) for i in range(3)); a.t=sh.f(ARMT); a.w=sh.f(ARMW); a.S=sh.S; a.T=sh.T; a.n=sh.n; return a
T0=attrs(TI); B0=attrs(BODY)
NZ=J("neck01")[2]; NY=Y["neck"]
def fneck(a,r=.076,front=.088,back=.056,v=0,vw=.06):
    """distance outside the neckline, an oval round the neck; v cuts a V in front"""
    zc=NZ+.37*(a.y-NY); dz=a.z-zc; rz=np.where(dz>0,front,back); d=np.sqrt((a.x/r)**2+(dz/rz)**2)
    f=np.where(a.y>np.where(dz>0,NY-.14,NY-.055),(d-1)*.07,.5); f=np.minimum(f,NY+.035-.052*smooth(dz,.0,.06)-a.y)
    if v: f=np.where((a.z>NZ)&(np.abs(a.x)<.2),np.minimum(f,(np.abs(a.x)-np.maximum(a.y-(NY-.05-v),-.02)*vw/v)),f)
    return f
def smooth(x,a,c): t=np.clip((x-a)/(c-a),0,1); return t*t*(3-2*t)
def lerpk(y,ks): ys,vs=zip(*sorted(ks)); return np.interp(y,ys,vs)
NT=72; TH=np.linspace(-np.pi,np.pi,NT,endpoint=False)
def hull_grid(pts,cx,cz,ys):
    R=np.zeros((len(ys),NT)); U=np.stack([np.sin(TH),np.cos(TH)],1); C=np.cos(TH[None]-TH[:,None])
    for i,y in enumerate(ys):
        q=pts[np.abs(pts[:,1]-y)<.02]
        if len(q)<8: R[i]=R[i-1] if i else 0; continue
        h=((q[:,[0,2]]-[cx(y),cz(y)])@U.T).max(0); R[i]=np.where(C>.15,h[None]/np.maximum(C,.15),9).min(1)
    return R
def sample(R,ys,th,y):
    i=np.clip((y-ys[0])/(ys[1]-ys[0]),0,len(ys)-1.001); j=((th+np.pi)/(2*np.pi)*NT)%NT; i0=i.astype(int); j0=j.astype(int)%NT; fi=i-i0; fj=j-np.floor(j); j1=(j0+1)%NT
    return (R[i0,j0]*(1-fj)+R[i0,j1]*fj)*(1-fi)+(R[i0+1,j0]*(1-fj)+R[i0+1,j1]*fj)*fi
def hang(X,P,m,cx,cz,y0,y1,ytop,keep,k,ease):
    """let cloth fall: below ytop, a ring may not be much smaller than the one above"""
    ys=np.arange(y0,y1,.02); R=hull_grid(P[m>.6],cx,cz,ys)
    for i in range(len(ys)-2,-1,-1):
        if ys[i]<ytop: R[i]=np.maximum(R[i],R[i+1]*keep)
    c0=np.array([cx(y) for y in X[:,1]]); c1=np.array([cz(y) for y in X[:,1]]); dx,dz=X[:,0]-c0,X[:,2]-c1; r=np.hypot(dx,dz); th=np.arctan2(dx,dz)
    tr=sample(R,ys,th,X[:,1])+ease; kk=k(X[:,1])*m
    nr=np.where(tr>r,r+(tr-r)*kk,r); s=nr/np.maximum(r,1e-6); X=X.copy(); X[:,0]=c0+dx*s; X[:,2]=c1+dz*s; return X,(R,ys,cx,cz)
def torso_axis(P):
    m=(T0.w<.3); q=(T0.S@P)[m]; ys=np.arange(.2,1.6,.05); zs=[(lambda s:(s[:,2].max()+s[:,2].min())/2 if len(s)>5 else 0.)(q[np.abs(q[:,1]-y)<.03]) for y in ys]
    return (lambda y:0.),(lambda y:np.interp(y,ys,zs))
def wob(a,amp,hem,top):
    th=np.arctan2(a.x,a.z+.02); g=smooth(top-a.y,0,top-hem)
    return amp*g*(np.sin(th*5+1.1+a.y*3)+.6*np.sin(th*9-a.y*5)+.5*np.sin(th*3+2))*(1-a.w)
def arm_folds(a,amp):
    e=np.exp(-((a.t-1.05)/.28)**2)+.6*np.exp(-((a.t-1.85)/.2)**2); return amp*a.w*e*np.sin(a.t*30+np.sign(a.x)*a.z*45)
class Part:
    def __init__(s,T,uv,slot=0): s.T=np.asarray(T); s.uv=uv; s.slot=slot
def grid(nr,nc,closed=False,flip=False):
    T=[]
    for i in range(nr-1):
        for j in range(nc if closed else nc-1):
            p,q=i*nc+j,i*nc+(j+1)%nc; r,s=p+nc,q+nc; T+= [(p,q,r),(q,s,r)]
    T=np.array(T); return T[:,::-1] if flip else T
def uv_of(a):
    th=np.arctan2(a.x,a.z+.02); u=np.where(a.w>.5,np.arctan2(a.z,np.abs(a.x)-.25)*.05,th*.16); v=np.where(a.w>.5,1.4-a.t*.27,a.y); return np.stack([u,v],1)
class Out:
    """collects parts: list of (verts, tris, uv, slot)"""
    def __init__(s): s.p=[]
    def add(s,V,T,uv=None,slot=0): s.p.append((np.asarray(V,float),np.asarray(T),np.zeros((len(V),2)) if uv is None else np.asarray(uv),slot))
_topo={}
def cut(key,a,f,round_=0):
    """memoised trim on the reference body: (tris, matrix). f: fields, all must be >=0"""
    if key not in _topo:
        fs=f if isinstance(f,(list,tuple)) else [f]; T=a.T; S=sp.identity(a.n,format="csr")
        for q in fs:
            T,L=clip(T,S@q); S=L@S
        g,u=compact(S,T); S=g.S; T=g.T
        if round_ and len(T):
            R=sp.identity(S.shape[0],format="lil")
            for l in loops(T):
                if len(l)<12: continue
                for i,v in enumerate(l): R[v,v]=.4; R[v,l[i-1]]=.3; R[v,l[(i+1)%len(l)]]=.3
            R=R.tocsr()
            for _ in range(round_): S=R@S
        _topo[key]=(T,S)
    return _topo[key]
_ref={}
def on_cloth(name,a,X):
    """the garment's own attributes, measured on the reference body's cloth"""
    if name not in _ref: c=A(); c.x,c.y,c.z=X.T.copy(); c.t,c.w,c.n,c.T,c.S=a.t,a.w,a.n,a.T,a.S; _ref[name]=c
    return _ref[name]
def rim(o,V,T,N,depth=.005,slot=1,skip=None):
    for l in loops(T):
        if skip is not None and skip(l): continue
        l=np.array(l); n=len(l); W=V[l]; o.add(np.vstack([W,W-N[l]*depth,W-N[l]*depth*2.2]),grid(3,n,True),np.zeros((3*n,2)),slot)
def collar(o,key,name,V,f,a,P,h=.030,fall=.040,out=.013,point=.026,open_=.0,stand=.004,slot=0):
    """fold-over collar standing on the neckline (where f==0)"""
    if key not in _topo:
        T,S=_topo[name]; ff=S@f; best=max(loops(T),key=lambda l:np.sum(np.abs(ff[l])<2e-3)); l=[i for i in best if abs(ff[i])<2e-3]
        x=S@a.x; z=S@a.z; th=np.arctan2(x[l],-(z[l]-NZ)); l=[l[i] for i in np.argsort(th)]; th=np.sort(th); _topo[key]=(np.array(l),th)
    l,th=_topo[key]; p=V[l]; c=J("neck01",P=P); d=p-c; d[:,1]=0; d/=np.linalg.norm(d,axis=1,keepdims=True); up=np.array([0,1,0]); fr=np.abs(th)/np.pi; pt=smooth(fr,.62,.97)
    k=np.ones(5)/5
    for _ in range(9): p=np.vstack([p[:2],np.stack([np.convolve(p[:,i],k,"valid") for i in range(3)],1),p[-2:]])
    dn=fall+point*pt; H=h*(1-.35*smooth(fr,.7,1)); fwd=np.array([0,0,1.])*(pt*.012)[:,None]
    r0=p-d*stand; r1=p+up*H[:,None]*.6-d*stand*1.6; r2=p+up*H[:,None]-d*stand; r3=p+up*(H*1.02)[:,None]+d*.006; r4=r3-up*(dn*.5)[:,None]+d*out*.55+fwd; r5=r3-up*dn[:,None]+d*out+fwd*1.6; r6=r5-d*.004
    R=np.vstack([r0,r1,r2,r3,r4,r5,r6]); n=len(l); T=grid(7,n); uv=np.stack([np.tile(th*.07,7),np.repeat(np.arange(7)*.012,n)],1); o.add(R,T,uv,slot)
def buttons(o,V,T,ys,x,slot=3,r=.0062,front=.006):
    for y in ys:
        fr=np.where(V[:,2]>V[:,2].mean())[0]; q=V[fr[np.argsort((V[fr,0]-x)**2+(V[fr,1]-y)**2)[:6]]]; w=1/(((q[:,0]-x)**2+(q[:,1]-y)**2)+1e-5); z=(q[:,2]*w).sum()/w.sum(); k=14; th=np.arange(k)/k*2*np.pi
        ring=np.stack([x+r*np.cos(th),y+r*np.sin(th),np.full(k,z)],1); o.add(np.vstack([ring,ring+[0,0,front*.7],[[x,y,z+front]]]),np.vstack([grid(2,k,True),[(k+i,k+(i+1)%k,2*k) for i in range(k)]]),None,slot)
def top(P,name,ease=.012,sleeve=.009,cuff=2.0,hem=None,hang_=.985,k=1.,fold=.003,neck=dict(),gap=None,ext=None,fit=1.,kind="knit",
        coll=None,lapel=None,band=0,cuffband=0,pocket=None,btn=None,zip_=False,rib_neck=0,stiff=.55,armfold=.003,placket=False,sleeveless=None):
    a=T0; hem=Y["crotch"]+.0 if hem is None else hem; body_hem=max(hem,Y["crotch"]-.002)
    e=np.where(a.w>.5,sleeve,ease)*fit; e=ease*fit*(1-smooth(a.w,.15,.85))+sleeve*fit*smooth(a.w,.15,.85)
    e=e*(.4+.6*smooth(np.hypot(a.x,a.z-NZ),.07,.17))*(1-.35*np.exp(-((a.t-.05)/.3)**2)*(a.w>.05))   # close at the neck, neat at the shoulder
    Pt=a.S@P; X=relax(Pt,a.T,np.maximum(e,.003),34,stiff); cx,cz=torso_axis(P); m=(1-smooth(a.w,.1,.5))
    ch=J("spine02",P=P)[1]; X,g=hang(X,Pt,m,cx,cz,.3,1.45,ch+.02,hang_,lambda y:np.maximum(k*smooth(ch+.05-y,0,.13),smooth(ch-.14-y,0,.12)),ease*fit)
    N=vnormal(X,a.T); X=X+N*(wob(a,fold*fit,body_hem,ch)+arm_folds(a,armfold))[:,None]; L=lap(a.T,a.n); X=X+.4*(L@X-X)
    if band: X-= N*(smooth(body_hem+.075-a.y,0,.06)*(1-a.w)*ease*.55*fit)[:,None]
    if cuffband: X-= N*(smooth(a.t-(cuff-.22),0,.16)*a.w*sleeve*.75*fit)[:,None]
    N=vnormal(X,a.T); a=on_cloth(name,a,X)
    fn=fneck(a,**neck); fb=np.where(a.w>.45,9,a.y-body_hem); fs=np.where(a.w>.02,cuff-a.t,9)
    if sleeveless is not None: fs=np.minimum(fs,sleeveless-np.where(a.w>.02,np.maximum(a.w,0),0))
    f=[fn,fb,fs]; front=a.z>np.where(a.y<1.25,NZ+.03,NZ-.0)
    if gap: gg=lerpk(a.y,gap); f.append(np.where(front,np.abs(a.x)-gg,9))
    T,S=cut(name,a,f,2); V=S@X; NN=S@N; uv=S@uv_of(a); o=Out(); o.g=g; o.X=X; o.N=N
    ry=S@a.y; rf=S@fb
    if ext:                                                    # continue below the hips
        lo=max(loops(T),key=lambda l:np.sum(np.abs(rf[l])<2e-3))
        if gap:
            i=[j for j,v in enumerate(lo) if abs(rf[v])<2e-3]; st=next(j for j in i if (j-1)%len(lo) not in i); lo=[lo[(st+j)%len(lo)] for j in range(len(i))]
        lo=np.array(lo); yb,flare,rf_,nf=ext; nr=14; p=V[lo]; R,ys,_,_=g; q=P[:13380]; leg=q[(q[:,1]<Y["crotch"]*1.05)&(np.abs(ARMW[:13380])<.1)]
        ys2=np.arange(.05,1.0,.02); R2=hull_grid(leg,cx,lambda y:cz(max(y,.75)),ys2); top_y=p[:,1].mean(); sc=top_y/body_hem
        for i in range(len(ys2)-2,-1,-1): R2[i]=np.maximum(R2[i],R2[i+1]*.995)
        rows=[p]; c1=cz(top_y); th=np.arctan2(p[:,0],p[:,2]-c1); r0=np.hypot(p[:,0],p[:,2]-c1)
        for i in range(1,nr):
            s=i/(nr-1); y=top_y+(yb*sc-top_y)*s; rr=np.maximum(r0*(1+flare*s),sample(R2,ys2,th,np.full(len(th),y))+ease*fit*.8*s+.016*smooth(s,0,.25))+rf_*s**1.3*(np.sin(th*nf+.6)+.4*np.sin(th*(nf*1.7)+2)); 
            rows.append(np.stack([rr*np.sin(th),np.full(len(th),y),c1+rr*np.cos(th)],1))
        G=np.vstack(rows); T2=grid(nr,len(lo),not gap); 
        nrm=vnormal(G,T2); out_=np.stack([np.sin(th),0*th,np.cos(th)],1); 
        if (nrm[:len(lo)]*out_).sum()<0: T2=T2[:,::-1]
        guv=np.stack([np.tile(np.arctan2(p[:,0],p[:,2]-c1)*.16,nr),G[:,1]],1); nl=len(lo); mp=np.r_[lo,len(V)+np.arange(len(G)-nl)]
        VV=np.vstack([V,G[nl:]]); TT=np.vstack([T,mp[T2]]); LL=lap(TT,len(VV)); bd=np.unique(border(TT)); mk=np.exp(-((VV[:,1]-top_y+.02)/.05)**2); mk[bd]=0
        for _ in range(14): VV=VV+(.6*mk)[:,None]*(LL@VV-VV)
        V=VV[:len(V)]; o.add(VV,TT,np.vstack([uv,guv[nl:]]),0); W=rows[-1]; o.add(np.vstack([W,W-out_*.006]),grid(2,len(lo),not gap),None,1)
        o.low=(G,T2)
    else: o.add(V,T,uv,0)
    rim(o,V,T,NN,.0055 if ease<.02 else .008,1,skip=None)
    def patch(key,ff,off,slot,thick=True,shift=None):
        T3,S3=cut((name,key),a,f+(ff if isinstance(ff,list) else [ff]))
        if len(T3)==0: return
        V3=S3@(X+N*off); N3=S3@N
        o.add(V3,T3,S3@uv_of(a),slot)
        if thick: rim(o,V3,T3,N3,off,1)
        return V3
    if rib_neck: patch("rn",rib_neck-fn,.0025,1)
    if band and not ext: patch("bh",band-fb,.0025,1)
    if cuffband: patch("cb",np.where(a.w>.4,cuffband-fs,-1),.0025,1)
    cen=lerpk(a.y,gap) if gap else 0*a.y
    if placket: patch("pl",np.where(front,.017-np.abs(a.x-.003),-1),.0022,0)
    if zip_: patch("zp",np.where(front,.006-np.abs(np.abs(a.x)-cen-.004),-1),.003,4)
    if lapel:
        yb,w=lapel; ym=NY-.115; wy=np.interp(a.y,[yb,yb+.03,ym-.001,ym,ym+.03,NY+.02],[0,w*.35,w,w*.72,w*.80,w*.55]); patch("lp",[np.where(front,wy-(np.abs(a.x)-cen),-1),a.y-yb],.0085,0)
    if pocket:
        for i,(px,py,pw,ph,slot) in enumerate(pocket): patch(f"pk{i}",[np.where(front&(a.w<.3),pw/2-np.abs(np.abs(a.x)-px),-1),ph/2-np.abs(a.y-py)],.0035,slot)
    if coll is not None: collar(o,(name,"col"),name,V,fn,a,P,**coll)
    if btn: scale=P[:13380][:,1].max()/REF[:13380][:,1].max(); buttons(o,V if not ext else np.vstack([V,o.low[0]]),T,[y*scale for y in btn[0]],btn[1],btn[2])
    return o

AX=lambda s,P:(J("upperleg01"+s,P=P),J("foot"+s,P=P))
def legs(P,name,waist,hem,e0=.007,e1=.012,straight=.0,flare=.0,crotch_drop=.01,fit=1.,band=True,pockets=False,cuff=0,fold=.002,fly=True):
    a=T0; Pt=a.S@P; low=smooth(Y["hip"]-a.y,0,.75); e=(e0*(1-low)+e1*low)*fit; X=relax(Pt,a.T,np.maximum(e,.003),26,.5)
    for s,sg in((".L",1),(".R",-1)):
        h,an=AX(s,P); m=((np.sign(a.x)==sg)&(a.w<.2)&(a.y<Y["crotch"]))*smooth(Y["crotch"]-a.y,0,.12)
        cx=lambda y,h=h,an=an:np.interp(y,[an[1],h[1]],[an[0],h[0]]); cz=lambda y,h=h,an=an:np.interp(y,[an[1],h[1]],[an[2]+.012,h[2]])
        X,_=hang(X,Pt,m*1.,cx,cz,.06,.95,P[b.J[b.B["lowerleg01"+s]["head"]]].mean(0)[1]+.22,straight,lambda y:np.ones_like(y),e1*fit)
        r=smooth(Y["knee"]-a.y,0,.4)*flare; X[:,0]+=m*(X[:,0]-np.array([cx(y) for y in X[:,1]]))*r; X[:,2]+=m*(X[:,2]-np.array([cz(y) for y in X[:,1]]))*r
        in_=(np.sign(a.x)==sg)&(a.y<Y["crotch"]-.01)&(a.w<.2); X[in_,0]=sg*np.maximum(sg*X[in_,0],.004)
    N=vnormal(X,a.T); wr=np.exp(-((a.y-Y["knee"])/.07)**2)*.8+np.exp(-((a.y-hem-.05)/.05)**2)*(1.3 if hem<.2 else 0)+.5*np.exp(-((a.y-Y["crotch"])/.05)**2)
    X=X+N*(fold*fit*wr*np.sin(a.y*150+a.z*30+np.sign(a.x)))[:,None]; L=lap(a.T,a.n); X=X+.4*(L@X-X); N=vnormal(X,a.T)
    a=on_cloth(name,a,X); f=[np.where(a.w>.25,-1,waist-a.y),a.y-hem]
    T,S=cut(name,a,f,1); V=S@X; o=Out(); uv=S@np.stack([np.arctan2(np.abs(a.x)-.1,a.z+.02)*.09,a.y],1); o.add(V,T,uv,0); rim(o,V,T,S@N,.006,1); o.X=X;o.N=N
    def patch(key,ff,off,slot):
        T3,S3=cut((name,key),a,f+(ff if isinstance(ff,list) else [ff]))
        if len(T3): V3=S3@(X+N*off); o.add(V3,T3,S3@np.stack([a.x,a.y],1),slot); rim(o,V3,T3,S3@N,off,1)
    if band: patch("wb",a.y-(waist-.036),.0025,1)
    fr=a.z>NZ+.05
    if fly: patch("fly",[np.where(fr,.018-np.abs(a.x-.012),-1),waist-.036-a.y,a.y-(waist-.17)],.0016,0); sc=P[:13380][:,1].max()/REF[:13380][:,1].max(); buttons(o,V,T,[(waist-.018)*sc],.0,4 if pockets else 3,.008,.006)
    if pockets:
        patch("pk",[np.where(fr,.003-np.abs((np.abs(a.x)-.085)*.75-(a.y-(waist-.11))*.75),-1),waist-.036-a.y,a.y-(waist-.13)],.0016,1)
        patch("bp",[np.where(~fr,.060-np.abs(np.abs(a.x)-.082),-1),waist-.09-a.y,a.y-(waist-.22)+.022*(1-np.abs(np.abs(a.x)-.082)/.06)],.0025,0)
    if cuff: patch("cf",cuff-(a.y-hem),.003,1)
    return o
def skirt(P,name,hem,flare=.35,folds=.012,nf=9,waist=None,ease=.006,fit=1.):
    """a loft from the waist down"""
    w=1.0 if waist is None else waist; sc=P[:13380][:,1].max()/REF[:13380][:,1].max(); cx,cz=torso_axis(P); q=P[:13380][ARMW[:13380]<.1]; ys=np.arange(.05,1.2,.02); c=lambda y:cz(max(y,.8)); R=hull_grid(q,cx,c,ys)
    for i in range(len(ys)-2,-1,-1):
        if ys[i]<w*sc-.02: R[i]=np.maximum(R[i],R[i+1]*.997)
    nc=120; nr=26; th=np.linspace(-np.pi,np.pi,nc,endpoint=False); rows=[]; uv=[]; r0=None
    for i in range(nr):
        s=i/(nr-1); y=(w+(hem-w)*s)*sc; r=sample(R,ys,th,np.full(nc,y))+ease*fit; r0=r if r0 is None else r0; r=np.maximum(r,r0*(1+flare*s))+folds*s**1.2*(np.sin(th*nf)+.35*np.sin(th*nf*2+1)); k=np.ones(5)/5; rows.append(np.stack([r*np.sin(th),np.full(nc,y),c(y)+r*np.cos(th)],1)); uv.append(np.stack([th*.17,np.full(nc,y)],1))
    G=np.vstack(rows); T=grid(nr,nc,True); n=vnormal(G,T); T=T if (n*np.stack([np.tile(np.sin(th),nr),0*G[:,0],np.tile(np.cos(th),nr)],1)).sum()>0 else T[:,::-1]
    o=Out(); o.add(G,T,np.vstack(uv),0); o1=rows[-1]; d=np.stack([np.sin(th),0*th,np.cos(th)],1); o.add(np.vstack([o1,o1-d*.006]),grid(2,nc,True),None,1)
    B_=np.vstack([rows[0]+d*.003,rows[1]*[1,1,1]+d*.003,rows[1]+d*0]); o.add(B_,grid(3,nc,True),None,1); return o
def foot(P,name,shaft=.0,toe=.062,sole=.022,heel=.0,wide=.009,kind="sneaker"):
    """shoes: outlines stacked from the sole up to the opening"""
    o=Out(); nc=56; ph=np.linspace(0,2*np.pi,nc,endpoint=False)
    for s,sg in((".L",1),(".R",-1)):
        q=P[:13380][(np.sign(P[:13380][:,0])==sg)&(P[:13380][:,1]<.45)&(ARMW[:13380]<.1)]; low=q[q[:,1]<.05]; an=J("foot"+s,P=P); L=low[:,2].max()-low[:,2].min(); zb=low[:,2].min()
        ax=np.array([low[low[:,2]>zb+.75*L][:,0].mean()-low[low[:,2]<zb+.2*L][:,0].mean(),low[low[:,2]>zb+.75*L][:,2].mean()-low[low[:,2]<zb+.2*L][:,2].mean()]); ax/=np.linalg.norm(ax); sd=np.array([ax[1],-ax[0]])
        c0=low[:,[0,2]].mean(0); l=(low[:,[0,2]]-c0)@ax; w=(low[:,[0,2]]-c0)@sd; l0,l1=l.min()-.008,l.max()+.012; ys=np.linspace(l0,l1,24)
        # width of the foot along its length, rounded at both ends
        half=np.array([max([.018]+list(np.abs(w[np.abs(l-u)<.02]-0))) for u in ys]); mid=np.array([(w[np.abs(l-u)<.025].max()+w[np.abs(l-u)<.025].min())/2 if (np.abs(l-u)<.025).any() else 0 for u in ys]); hw=np.array([(w[np.abs(l-u)<.025].max()-w[np.abs(l-u)<.025].min())/2 if (np.abs(l-u)<.025).any() else .03 for u in ys])
        def outline(front,back,extra,narrow=1.):
            m_=(front+back)/2; h=(front-back)/2; u=m_+h*np.sign(np.cos(ph))*np.abs(np.cos(ph))**.82; e=np.clip(1-((u-m_)/h)**2,0,1)**.42; ww=np.interp(u,ys,hw)*narrow+extra; mm=np.interp(u,ys,mid); v=mm+np.sign(np.sin(ph))*np.abs(np.sin(ph))**.0*ww*e*np.where(np.abs(np.sin(ph))<1e-6,0,1)
            return c0+u[:,None]*ax+v[:,None]*sd
        def ring(xy,y): return np.stack([xy[:,0],np.broadcast_to(y,(nc,)),xy[:,1]],1)
        up=lambda y:heel*0+y
        # sole
        O=outline(l1+.004,l0-.004,wide+.003); O2=outline(l1,l0,wide-.001); rise=lambda xy,y,k=1.:y+heel*smooth(-((xy-c0)@ax),-.02,.05)*k+.012*smooth((xy-c0)@ax,l1-.07,l1)*(1-min(y/.05,1))
        rows=[ring(O2,rise(O2,0,0)),ring(O,rise(O,.004,0)),ring(O,rise(O,sole*.8)),ring(O2,rise(O2,sole))]; o.add(np.vstack([np.vstack(rows),[[c0[0],0.0,c0[1]]]]),np.vstack([grid(4,nc,True),[(i,4*nc,(i+1)%nc) for i in range(nc)]]),None,2 if kind=="sneaker" else 3)
        # upper
        top_=an[1]+.03+shaft; al=((an[[0,2]]-c0)@ax); leg=P[:13380][(np.sign(P[:13380][:,0])==sg)&(ARMW[:13380]<.1)]; rows=[]; nr=16; lev=np.linspace(0,1,nr); tl=toe
        for t in lev:
            y=sole+(top_-sole)*t; hy=y-sole
            if hy<tl: k=hy/tl; fr=l1-.004-.02*k**3; ex=wide-.002-.006*k**2; O=outline(fr-(.05*k**4),l0+.004*k,ex,1-.12*k**2); rows.append(ring(O,rise(O,y)))
            else:
                k=min(1,(hy-tl)/max(.055,(an[1]+.03-sole-tl))); L_=leg[np.abs(leg[:,1]-y)<.03]; cc=L_[:,[0,2]].mean(0) if len(L_) else an[[0,2]]; rad=np.array([np.abs((L_[:,[0,2]]-cc)@ax).max(),np.abs((L_[:,[0,2]]-cc)@sd).max()])+(.013 if kind=="boot" else .008); rad[0]=min(rad[0],.066)
                E=cc+np.cos(ph)[:,None]*rad[0]*ax+np.sin(ph)[:,None]*rad[1]*sd; A_=outline(l1-.074,l0+.004,wide-.008,.88); kk=smooth(k,0,1)**.8; O=A_*(1-kk)+E*kk if y<an[1]+.05 else E; rows.append(ring(O,rise(O,y,1-kk)))
        G=np.vstack(rows)
        for i in range(2):                                    # soften between rings
            H=G.reshape(nr,nc,3).copy(); H[1:-1]=.5*H[1:-1]+.25*(H[:-2]+H[2:]); G=H.reshape(-1,3)
        T=grid(nr,nc,True); o.add(G,T,np.stack([np.tile(ph*.05,nr),G[:,1]],1),0); W=G.reshape(nr,nc,3)[-1]; cc=W.mean(0); inn=W+(cc-W)*[.09,0,.09]; o.add(np.vstack([W,W+[0,.004,0]+(inn-W)*.5,inn,inn-[0,.03,0]]),grid(4,nc,True),None,1)
        H=G.reshape(nr,nc,3)                                 # laces across the front
        if kind!="slip":
            lv=dict(boot=[6,8,10,12],sneaker=[9,10,11,12],shoe=[9,10,11])[kind]
            for i in lv:
                span=[(-7+k)%nc for k in range(15)] if kind=="boot" else [(-5+k)%nc for k in range(11)]; pth=H[i][span]; pth=pth+(pth-H[i].mean(0))*[.03,0,.03]+[0,.001,.0035]; tube(o,pth,.0024,2 if kind=="sneaker" else 5)
    return o
def tube(o,p,r,slot,k=6,cap=True):
    p=np.asarray(p); t=np.gradient(p,axis=0); t/=np.linalg.norm(t,axis=1,keepdims=True)+1e-9; u=np.cross(t,[0,1,.13]); u/=np.linalg.norm(u,axis=1,keepdims=True)+1e-9; v=np.cross(u,t); r=np.broadcast_to(r,(len(p),)); th=np.arange(k)/k*2*np.pi
    G=(p[:,None]+r[:,None,None]*(np.cos(th)[None,:,None]*u[:,None]+np.sin(th)[None,:,None]*v[:,None])).reshape(-1,3); o.add(G,grid(len(p),k,True),np.stack([np.tile(th*.03,len(p)),np.repeat(np.arange(len(p))*.01,k)],1),slot)
def from_body(P,name,keep,ease,iters=8,stiff=.5,slot=0,thick=.004,o=None,deform_=None,noise=None):
    a=B0; X=relax(a.S@P,a.T,np.broadcast_to(ease,(a.n,)).copy(),iters,stiff,.7); N=vnormal(X,a.T)
    if noise is not None: X=X+N*noise[:,None]
    if deform_: X=deform_(X)
    a=on_cloth(name,a,X); T,S=cut(name,a,keep(a) if callable(keep) else keep,2); V=S@X; o=o or Out(); o.add(V,T,S@np.stack([np.arctan2(a.x,a.z+.03)*.1,a.y],1),slot)
    if thick: rim(o,V,T,S@N,thick,1)
    return o
HD=J("head"); HC=np.array([0,1.655,.005])
def hairline(a,style):
    """>0 inside the hair. Round the ears, lower at the nape, higher at the brow"""
    th=np.abs(np.arctan2(a.x,a.z-HC[2])); pts=dict(short=[(0,1.690),(.35,1.692),(.7,1.692),(.92,1.680),(1.08,1.664),(1.2,1.650),(1.34,1.650),(1.5,1.674),(1.95,1.672),(2.2,1.60),(2.5,1.572),(3.2,1.566)],long=[(0,1.700),(.35,1.694),(.75,1.678),(1.1,1.650),(1.4,1.640),(1.6,1.636),(1.9,1.622),(2.3,1.575),(3.2,1.555)])[style]
    return np.where(a.y>1.5,a.y-np.interp(th,*zip(*pts)),-1)
def hair(P,style):
    a=B0; th=np.arctan2(a.x,a.z-HC[2]); f=hairline(a,style); up=smooth(f,0,.06)
    if style=="short":
        top_=smooth(a.y,1.70,1.745); fr=np.exp(-(th/.9)**2); e=.0045+.008*up+.020*top_+.014*top_*fr
        nz=smooth(f,.012,.07)*(.0019*np.sin(a.x*150+a.z*40+2*np.sin(a.z*45))+.0015*np.sin(a.x*70-a.z*170)); return from_body(P,"hair-s",lambda c:hairline(c,style),e,9,.45,noise=nz,thick=.004)
    e=.006+.014*up; part=np.exp(-((a.x-.018)/.010)**2)*(a.z>-.02)*smooth(a.y,1.69,1.72); nz=up*(.0016*np.sin(th*34+a.y*30)+.0010*np.sin(th*71))-.007*part
    o=from_body(P,"hair-l",lambda c:hairline(c,style),e,10,.5,noise=nz,thick=.004)
    top_=P[:13380][:,1].max(); c=np.array([0,top_-.075,P[:13380][P[:13380][:,1]>top_-.12][:,2].min()-.030]); n=22; m=36; G=[]
    for i in range(n):
        v=np.pi*i/(n-1)
        for j in range(m): u=2*np.pi*j/m; r=.043*(1+.045*np.sin(u*6+v*6)); G.append(c+r*np.array([np.sin(v)*np.cos(u),np.sin(v)*np.sin(u)*.95,-np.cos(v)*.8]))
    T=grid(n,m,True); G=np.array(G); T=T if (vnormal(G,T)*(G-c)).sum()>0 else T[:,::-1]; o.add(G,T,None,0); return o
def headwear(P,kind):
    a=B0; th=np.arctan2(a.x,a.z-HC[2]); t=np.abs(th); s=P[:13380][:,1].max()/1.73
    line=np.interp(t,[0,.9,1.35,1.7,3.2],[1.688,1.682,1.668,1.660,1.615]) if kind=="beanie" else np.interp(t,[0,1.4,3.2],[1.690,1.672,1.640]); f=lambda c:np.where(c.y>1.5,c.y-line,-1)
    crown=smooth(a.y,1.68,1.745); e=dict(beanie=.021+.022*crown,cap=.024+.004*crown,hat=.026+.012*crown)[kind]
    rib=.0011*np.sin(th*46) if kind=="beanie" else None; o=from_body(P,kind,f,e,16 if kind!="hat" else 22,.5,noise=rib,thick=.006)
    if kind=="beanie": from_body(P,"beanie-f",lambda c:[f(c)+.004,.052-f(c)],e+.006,16,.5,1,.006,o,noise=.0016*np.sin(th*46))
    else:
        X=relax(a.S@P,a.T,np.full(a.n,.0)+e,16,.5); T,S=_topo[kind]; V=S@X; l=max(loops(T),key=len); p=V[l]; c=p.mean(0); d=p-c; d[:,1]=0; r=np.linalg.norm(d,axis=1,keepdims=True); d/=r; an=np.arctan2(d[:,0],d[:,2])
        if kind=="cap": w=.072*np.clip(np.cos(np.clip(an*1.32,-np.pi/2,np.pi/2)),0,1)**.55; dr=-.35*w
        else: w=np.full(len(l),.062); dr=.012*np.cos(2*an)-.014
        rows=[p+[0,.004,0]]+[p+[0,.004,0]+d*w[:,None]*k+np.outer(dr*k**1.4,[0,1,0]) for k in(.35,.7,1)]; rows+= [r_-[0,.005,0] for r_ in rows[::-1]]; o.add(np.vstack(rows),grid(8,len(l),True),None,1 if kind=="cap" else 0)
        if kind=="hat": from_body(P,"hat-b",lambda c:[f(c),.03-f(c)],e+.0015,22,.5,3,.002,o)
    return o
def scarf(P,over):
    over=over+0.
    """wrapped once, one end hanging in front. over = room for what's under it"""
    n=J("neck01",P=P); o=Out(); m=90; k=18; th=np.linspace(-np.pi,np.pi,m,endpoint=False)
    for q,(yy,rx,rz,rr,tilt) in enumerate(((-.012,.083,.088,.036,.30),(.026,.074,.080,.030,.12))):
        G=[]
        for t in th:
            c=n+np.array([(rx+over*.6)*np.sin(t),yy-tilt*.11*np.cos(t)+.006*np.sin(3*t+q),.022+(rz+over*.7)*np.cos(t)]); d=np.array([np.sin(t),0,np.cos(t)]); w=rr*(1+.10*np.sin(t*5+q))
            for v in np.linspace(0,2*np.pi,k,endpoint=False): fold=1+.09*np.sin(v*5+t*3); G.append(c+d*w*.62*fold*np.cos(v)+np.array([0,w*fold*np.sin(v),0]))
        G=np.array(G); T=grid(m,k,True); T=np.vstack([T,[((m-1)*k+a_,(m-1)*k+(a_+1)%k,a_) for a_ in range(k)],[((m-1)*k+(a_+1)%k,(a_+1)%k,a_) for a_ in range(k)]]); o.add(G,T,np.stack([np.repeat(th*.1,k),np.tile(np.arange(k)*.012,m)],1),0)
    a=T0; Pt=a.S@P; ys=np.linspace(n[1]-.05,n[1]-.46,26); torso=Pt[(a.w<.2)]; rows=[]; z_=None
    for i,y in enumerate(ys):
        x0=.052+.012*i/25; xs=x0+np.linspace(-.046,.046,9)*(.72+.28*min(1,i/6)); z=np.array([torso[(np.abs(torso[:,1]-y)<.03)&(np.abs(torso[:,0]-x)<.03)][:,2].max(initial=-.05) for x in xs]).max()+over+.018; z_=z if z_ is None else max(z,z_-.004); 
        rows.append(np.stack([xs,np.full(9,y),z_+.004*np.sin(np.linspace(0,9,9)+i*.12)+(.028*(1-i/5) if i<5 else 0)],1))
    F_=np.vstack(rows); G=np.vstack([F_,F_-[0,0,.009]]); T=grid(26,9); nn=26*9; side=[]
    for i in range(25): side+= [(i*9,(i+1)*9,nn+i*9),((i+1)*9,nn+(i+1)*9,nn+i*9),(i*9+8,nn+i*9+8,(i+1)*9+8),((i+1)*9+8,nn+i*9+8,nn+(i+1)*9+8)]
    if vnormal(F_,T)[:,2].mean()<0: T=T[:,::-1]
    o.add(G,np.vstack([T,T[:,::-1]+nn,side]),np.stack([np.tile(np.linspace(0,.09,9),52),np.r_[np.repeat(ys,9),np.repeat(ys,9)]],1),0)
    for j in range(12): x=np.interp(j,[0,11],[rows[-1][0,0]+.003,rows[-1][-1,0]-.003]); q=np.array([[x,ys[-1]-.045*u,rows[-1][4,2]-.004+.002*np.sin(j+u*3)] for u in np.linspace(0,1,4)]); tube(o,q,.0022,1,5)
    return o
def gloves(P): return from_body(P,"gloves",np.where(B0.w>.4,B0.t-1.93,-1),.0035,3,.4,thick=.004)
def hood(o,P,over=.02):
    n=J("neck01",P=P); m=60; k=16; G=[]
    for t in np.linspace(-2.75,2.75,m):                      # t=0 at the back
        b_=np.cos(t/2)**1.2; w=.018+.040*b_; c=n+np.array([(.088+over*.5)*np.sin(t),.004-.012*b_-.050*(1-b_)*1.1,.012-(.088+over*.4)*np.cos(t)]); d=np.array([np.sin(t),0,-np.cos(t)])
        for v in np.linspace(0,2*np.pi,k,endpoint=False): G.append(c+d*w*.8*np.cos(v)*(1+.2*b_)+np.array([0,1,0])*w*np.sin(v)*(1+.15*b_)-np.array([0,1,0])*.02*b_*max(0,np.cos(v)))
    T=grid(m,k,True); G=np.array(G); n0=len(G); caps=[(i,(i+1)%k,n0) for i in range(k)]+[((m-1)*k+(i+1)%k,(m-1)*k+i,n0+1) for i in range(k)]; o.add(np.vstack([G,[G[:k].mean(0)+[0,-.006,.012]],[G[-k:].mean(0)+[0,-.006,.012]]]),np.vstack([T,caps]),None,0)
    for sg in(1,-1): x=.028*sg; tube(o,[n+np.array([x*(1+.15*u),-.085-.13*u,.0]) + [0,0,P[:13380][(np.abs(P[:13380][:,0]-x)<.02)&(np.abs(P[:13380][:,1]-(n[1]-.085-.13*u))<.015)&(ARMW[:13380]<.1)][:,2].max()-n[2]+over+.024] for u in np.linspace(0,1,8)],.0026,5)
    return o

def undershirt(P): 
    return top(P,"under",.0025,.0025,2.0,neck=dict(r=.092,front=.115,back=.075),sleeveless=.36,hang_=.9,k=.0,fold=0,armfold=0)
def undershorts(P): return legs(P,"unders",Y["crotch"]+.16,.66,.0025,.0025,.0,fold=0,fly=False)
from scipy.spatial import cKDTree
_head=np.where(REF[:13380][:,1]>1.5)[0]; _hk=cKDTree(REF[_head]); 
def brows(P):
    o=Out()
    for sg in(1,-1):
        xs=np.linspace(.0135,.0505,12); ys_=EYE_Y+.0195+.0060*np.sin(np.linspace(.15,2.6,12))-.0035*np.linspace(0,1,12)**3; pts=[]
        for x,y in zip(xs,ys_):
            fr=_head[(REF[_head,2]>HC[2]+.02)]; d=(REF[fr,0]-sg*x)**2+(REF[fr,1]-y)**2; k=fr[np.argsort(d)[:5]]; w=1/(np.sort(d)[:5]+2e-6); w/=w.sum(); off=np.array([sg*x,y])-w@REF[k][:,:2]; p=w@P[k]; pts.append(p+[off[0],off[1],.0008])
        tube(o,pts,np.interp(np.linspace(0,1,12),[0,.12,.6,1],[.0018,.0030,.0025,.0007]),0,8)
    return o
EYE_Y=REF[np.unique(np.array(b.F["helper-l-eye"]))][:,1].mean()
def face_tint(P0):
    """0..1 how much lip colour each skin vertex takes"""
    i=np.arange(13380); m=J("oris05"); r=REF[i]; d=np.sqrt((r[:,0]/.0265)**2+((r[:,1]-LIP_Y)/.0115)**2); return np.where(r[:,2]>.05,np.clip(1.25-d,0,1)**.7,0)
_q=[k for k in b.B if k.startswith("oris")]; LIP_Y=np.mean([J(k,"tail")[1] for k in _q]) if _q else EYE_Y-.07
