"""Turns MakeHuman's artist-made outfits (CC0) into separate garments that layer
over each other and follow every body shape. Topology is fixed on a reference
body, then replayed on the others so the web app can blend between them."""
import sys
from proxy import *
import garments as G
from garments import A as Attr,clip as _clip,lap,vnormal,loops,grid,smooth,Out,rim,fneck,lerpk,on_cloth,cut,hang,torso_axis,wob,arm_folds,buttons,tube,NY,NZ,REF
from scipy.spatial import cKDTree
import scipy.sparse as sp
from islands import islands
RB=Body(frame=0); _raw={}; _bodies={}
def raw(n):
    if n not in _raw: r=load(n); r["isl"]=islands(r); _raw[n]=r
    return _raw[n]
_k=cKDTree(np.vstack([G.T0.S@REF,G.B0.S@REF])); _w=np.r_[G.T0.w,G.B0.w]; _t=np.r_[G.T0.t,G.B0.t]
def attr(X,T):
    a=Attr(); a.x,a.y,a.z=X.T.copy(); d,i=_k.query(X,k=4); w=1/(d+1e-4); w/=w.sum(1,keepdims=True); a.w=(_w[i]*w).sum(1); a.t=(_t[i]*w).sum(1); a.T=T; a.n=len(X); a.S=sp.identity(len(X),format="csr"); return a
class Cloth:
    """one artist garment: triangles, uvs, and the steps that shape it"""
    def __init__(s,src,isl=None,tex=None,slots={}):
        r=raw(src); k=np.ones(len(r["f"]),bool) if isl is None else np.isin(r["isl"],isl); s.r=r; s.tex=tex or src; u,inv=np.unique(r["f"][k],return_inverse=True); s.keep=u
        s.T=inv.reshape(-1,3); uu,ui=np.unique(r["fu"][k],return_inverse=True); s.UT=ui.reshape(-1,3); s.uv=r["uv"][uu]; s.slot=np.array([slots.get(int(i),0) for i in r["isl"][k]]); s.src_isl=r['isl'][k]; s.ops=[]; s.X=RB.fit(r)[u]; s.a=attr(s.X,s.T)
    def do(s,f): s.ops.append(f); s.X=f(s.X,RB); return s
    def ref(s): s.a=attr(s.X,s.T); return s
    def at(s,B):
        X=B.fit(s.r)[s.keep]
        for f in s.ops: X=f(X,B)
        return X
    def clip(s,f):
        """keep f>=0 (f measured on the reference), cutting uvs along with it"""
        n=len(f); T,L=_clip(s.T,f); f2=np.where(np.abs(f)<1e-7,1e-7,f); out=[];uv=list(s.uv);sl=[]; m={}; em={}; add=n
        def e(i,j,ui,uj):
            t=f2[i]/(f2[i]-f2[j]); k=(min(i,j),max(i,j))
            if k not in em: em[k]=len(em)+n
            q=(min(ui,uj),max(ui,uj))
            if q not in m: m[q]=len(uv); uv.append(s.uv[ui]*(1-t)+s.uv[uj]*t)
            return em[k],m[q]
        for t,u,z in zip(s.T,s.UT,s.slot):
            p=f2[t]>0; c=p.sum()
            if c==3: out.append((t,u));sl.append(z)
            elif c in(1,2):
                i=int(np.argmax(p) if c==1 else np.argmin(p)); j,k=(i+1)%3,(i+2)%3; a,ua=e(t[i],t[j],u[i],u[j]) if c==1 or 1 else 0; b_,ub=e(t[i],t[k],u[i],u[k])
                if c==1: out.append(((t[i],a,b_),(u[i],ua,ub)));sl.append(z)
                else: out+= [((a,t[j],t[k]),(ua,u[j],u[k])),((a,t[k],b_),(ua,u[k],ub))];sl+=[z,z]
        # my edge order must match _clip's
        T2=np.array([o[0] for o in out]); assert L.shape[0]==n+len(em) and (T2==T).all()
        U2=np.array([o[1] for o in out]); q,inv=np.unique(T2,return_inverse=True); S=L[q]; s.T=inv.reshape(-1,3); uq,ui=np.unique(U2,return_inverse=True); s.uv=np.array(uv)[uq]; s.UT=ui.reshape(-1,3); s.slot=np.array(sl)
        s.do(lambda X,B,S=S:S@X); return s.ref()
    def smooth(s,n=3,k=.5,pin=True):
        L=lap(s.T,len(s.X)); p=np.zeros(len(s.X),bool)
        if pin:
            for l in loops(s.T): p[l]=True
        def f(X,B):
            for _ in range(n): Y=X+k*(L@X-X); X=np.where(p[:,None],X,Y)
            return X
        s.do(f); return s.ref()
    def push(s,amt):
        """move out along the normal by amt (number or per-vertex)"""
        T=s.T; bt=np.bincount(T.ravel(),np.repeat(s.slot==3,3),len(s.X))>0
        def f(X,B):
            N=vnormal(X,T)
            if bt.any() and s.X[:,1].max()>1: P,Q=samples(None,B); N[bt]=Q[cKDTree(P).query(X[bt],k=6)[1]].mean(1)          # buttons move, they don't swell
            return X+N*np.reshape(amt,(-1,1))
        s.do(f); return s.ref()
    def edge(s,score):
        """distance from every point to the opening that scores highest"""
        l=max(loops(s.T),key=lambda l:score(s.X[l].mean(0))+len(l)*1e-6); return cKDTree(s.X[l]).query(s.X)[0]
    def trim(s,dist,width,lift=.0014,slot=6):
        """a stitched band laid along an opening"""
        import copy
        c=copy.copy(s); c.ops=list(s.ops); c.extra=[]; c.clip(width-dist); c.push(lift); c.slot[:]=slot; s.extra=getattr(s,"extra",[])+[c]; return s
    def tuck_in(s,down=.022,rows=4):
        """carry the hem over and down into the waistband"""
        l=np.array(max(loops(s.T),key=lambda l:-s.X[l,1].mean()-9*(abs(s.X[l,0].mean())>.08))); nl=len(l); n0=len(s.X); mp=np.r_[l,n0+np.arange((rows-1)*nl)]; g=grid(rows,nl,True); T2=mp[g]
        def f(X,B):
            P,N=samples(None,B); p=X[l]; k=P[:,1]>.8; P,N=P[k],N[k]; tr=cKDTree(P); t=p-[0,down,0]; d,i=tr.query(t,k=6); q=(P[i]+N[i]*.004).mean(1); q[:,1]=p[:,1].min()*.5+p[:,1]*.5-down
            return np.vstack([X]+[p+(q-p)*np.array([u**1.6,u**.8,u**1.6]) for u in np.linspace(0,1,rows)[1:]])
        ue={int(a):int(b_) for t,u in zip(s.T,s.UT) for a,b_ in zip(t,u)}; ul=[ue[int(i)] for i in l]; nu=len(s.uv); s.do(f); s.uv=np.vstack([s.uv]+[s.uv[ul]]*(rows-1)); U2=np.r_[ul,nu+np.arange((rows-1)*nl)][g]
        N=vnormal(s.X,T2); o=s.X-[0,0,s.X[l,2].mean()]
        if (N[l]*o[l]*[1,0,1]).sum()+(-N[l,1]).sum()*.05<0: T2=T2[:,::-1]; U2=U2[:,::-1]
        s.T=np.vstack([s.T,T2]); s.UT=np.vstack([s.UT,U2]); s.slot=np.r_[s.slot,np.zeros(len(T2),int)]; return s.ref()
    def clear(s,names,gap=.004,body=.003,where=None):
        """stay outside the body and everything worn below"""
        L=lap(s.T,len(s.X)); w=np.ones(len(s.X)) if where is None else where
        def f(X,B):
            for nm in [None]+list(names):
                P,N=samples(nm,B); g=body if nm is None else gap; tr=cKDTree(P)
                for it in range(3):
                    d,i=tr.query(X,k=3,workers=-1); h=((X[:,None]-P[i])*N[i]).sum(2).min(1); need=np.where((d[:,0]<.06),np.maximum(0,g-h),0)*w; q=need.copy()
                    for _ in range(10): q=np.maximum(need,L@q)
                    d=N[i].mean(1)*q[:,None]
                    for _ in range(8): d=.5*d+.5*(L@d)
                    X=X+d
            return X
        return s.do(f)
    def unline(s,below=.955,torso=None):
        """drop hem and cuff linings: faces that look at the body"""
        P,N=samples(None,RB); c=s.X[s.T]; n=np.cross(c[:,1]-c[:,0],c[:,2]-c[:,0]); n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12); m=c.mean(1); i=cKDTree(P).query(m,k=3)[1]; bad=((n*N[i].mean(1)).sum(1)<-.25)&((m[:,1]<below)|((m[:,1]<(torso or 0))&(s.a.w[s.T].mean(1)<.3)))&(s.slot==0)
        k=~bad; u,v=np.unique(s.T[k],return_inverse=True); s.T=v.reshape(-1,3); s.UT=s.UT[k]; s.slot=s.slot[k]; s.src_isl=s.src_isl[k]; s.do(lambda X,B:X[u]); return s.ref()
    def crew(s):
        """keep a round neckline resting at the collarbones, whatever the body"""
        l=max(loops(s.T),key=lambda l:s.X[l,1].mean()); d=cKDTree(s.X[l]).query(s.X)[0]; f=smooth(.075-d,0,.075); i=np.array(l); fr=smooth(s.a.z-s.X[i,2].min(),.0,.09)
        def g(X,B):
            a=max(0,X[i,1].min()-(G.J("neck01",P=B.P)[1]-.040)); return X+np.stack([X[:,0]*f*a*4.5,-a*f*(.25+.75*fr),a*f*fr*.55],1)
        return s.do(g)
    def back_panel(s,to,flare,fold=.004,nf=4,gap=.30,top=.94,rows=18,m=96):
        """a full drape just inside the skirt of a coat, so its vents never gape"""
        import copy
        p=copy.copy(s); outer=s; th=np.linspace(gap,2*np.pi-gap,m); p.extra=[]; p.T=grid(rows,m); p.UT=p.T; p.uv=np.zeros((rows*m,2)); tk=s.a.w<.12
        def at(B):
            X=outer.at(B); q=X[tk]; sc=B.P[:13380,1].max()/REF[:13380,1].max(); cx,cz=torso_axis(B.P); c=cz(.95*sc); ys=np.arange(.4,1.1,.02); R=G.hull_grid(q,cx,lambda y:c,ys); a=(th+np.pi)%(2*np.pi)-np.pi; O=[]
            for y in np.linspace(top,to,rows)*sc: O.append(np.stack([(G.sample(R,ys,a,np.full(m,y))-.011)*np.sin(a),np.full(m,y),c+(G.sample(R,ys,a,np.full(m,y))-.011)*np.cos(a)],1))
            return np.vstack(O)
        p.at=at; p.X=at(RB); N=vnormal(p.X,p.T)
        if (N*p.X*[1,0,1]).sum()<0: p.T=p.T[:,::-1]; p.UT=p.T
        p.slot=np.full(len(p.T),6); s.extra=getattr(s,"extra",[])+[p]; return s
    def weld(s,tol=.0015,where=None):
        """sew panels together where their edges meet"""
        i=np.arange(len(s.X)); 
        B_=np.zeros(len(s.X),bool); B_[np.concatenate([np.array(l) for l in loops(s.T)])]=True; B_&=True if where is None else where; J=np.where(B_)[0]
        for a,b_ in (sorted(cKDTree(s.X[J]).query_pairs(tol)) if len(J) else []): i[J[max(a,b_)]]=min(i[J[a]],i[J[b_]])
        for _ in range(5): i=i[i]
        e=set(i_ for i_ in np.unique(np.concatenate([np.array(l) for l in loops(s.T)])).tolist() if where is None or where[i_]); i=np.array([j if (k in e and j in e) else k for k,j in enumerate(i)]); s.T=i[s.T]; k=(s.T[:,0]!=s.T[:,1])&(s.T[:,1]!=s.T[:,2])&(s.T[:,0]!=s.T[:,2]); s.T,s.UT,s.slot=s.T[k],s.UT[k],s.slot[k]
        u,v=np.unique(s.T,return_inverse=True); s.T=v.reshape(-1,3); s.do(lambda X,B:X[u]); return s.ref()
    def close_vent(s):
        """bring the two sides of a back vent together"""
        a=s.a; w=np.exp(-(a.x/.022)**2)*(a.z<-.08)*(a.y<1.06)*(a.w<.1); return s.do(lambda X,B:X*np.stack([1-w,1+0*w,1+0*w],1))
    def fall(s,keep=1.,top=1.30,amount=1.,axis=1.2,fill=0.):
        """hang from the chest instead of following the waist in and the hips out"""
        a=s.a; arm=1-smooth(a.w,.08,.35)
        def f(X,B):
            sc=B.P[:13380,1].max()/REF[:13380,1].max(); c=torso_axis(B.P)[1](axis*sc); ys=np.arange(.7,1.5,.02); R0=G.hull_grid(X[a.w<.12],lambda y:0.,lambda y:c,ys); R=straight(R0,ys,top*sc,keep)
            r=np.hypot(X[:,0],X[:,2]-c); th=np.arctan2(X[:,0],X[:,2]-c); k=G.sample(R,ys,th,X[:,1])/np.maximum(G.sample(R0,ys,th,X[:,1]),1e-3); k=1+(k-1)*amount*arm*smooth(top*sc+.04-X[:,1],0,.12); r0=np.maximum(G.sample(R0,ys,th,X[:,1]),1e-3); k=k*(1+((np.clip(r/r0,.5,1.2))**(-fill)-1)*arm*smooth(top*sc+.02-X[:,1],0,.12)*smooth(c-X[:,2],0,.05))     # bridge the hollow of the spine
            return np.stack([X[:,0]*k,X[:,1],c+(X[:,2]-c)*k],1)
        return s.do(f)
    def slim_sleeve(s,most,amount=.8):
        T=s.T; L=lap(T,len(s.X)); w=smooth(s.a.w,.45,.9)*amount
        def f(X,B):
            P,N=samples(None,B); tr=cKDTree(P)
            for _ in range(2):
                d,i=tr.query(X,k=4,workers=-1); h=((X[:,None]-P[i])*N[i]).sum(2).mean(1); D=N[i].mean(1)*(np.clip(h-most,0,.05)*w)[:,None]
                for _ in range(6): D=.5*D+.5*(L@D)
                X=X-D
            return X
        return s.do(f)
    def coat_tails(s,at_,to,flare=.10,rows=30,m=150,axis=1.2,folds=1.,cut=0.,btn=(.985,.87),lap_=.16):
        """the coat below the waist: one sheet wrapped round, left front over right"""
        import copy
        body_=s.a.w<.12
        def rad(B):
            s.at(B); sc=B.P[:13380,1].max()/REF[:13380,1].max(); return *s.R_[id(B)],torso_axis(B.P)[1](axis*sc),sc
        def surf(B,th,y,off):
            R,ys,c,sc=rad(B); q=B.P[:13380]; leg=q[(q[:,1]<1.0)&(np.abs(G.ARMW[:13380])<.1)]; yl=np.arange(.3,1.0,.02); H=straight(G.hull_grid(leg,lambda y:0.,lambda y:c,yl),yl,2,.999)
            u=np.clip((at_-y)/(at_-to),0,1); r=G.sample(R,ys,th,np.full_like(y,(at_+.012)*sc)); r=np.maximum(r*(1+flare*u),G.sample(H,yl,th,y*sc)+.022*smooth(u,0,.15*(1 if folds==1 else 3))+0*r); r=r+folds*u**1.3*(.007*np.sin(th*5+.7)+.004*np.sin(th*9+1.9))*(1-np.exp(-(th/.5)**2))+off; return np.stack([r*np.sin(th),y*sc,c+r*np.cos(th)],1)
        def sheet(TH,Y,off,slot,lip=0):
            nr,nc=TH.shape; p=copy.copy(s); p.sheet=1; p.extra=[]; p.T=grid(nr,nc)
            def at(B): return surf(B,((TH+np.pi)%(2*np.pi)-np.pi).ravel(),Y.ravel(),np.broadcast_to(off,TH.shape).ravel())
            p.at=at; p.X=at(RB); N=vnormal(p.X,p.T)
            if (N*p.X*[1,0,1]).sum()<0: p.T=p.T[:,::-1]
            p.UT=p.T; p.uv=np.stack([TH.ravel()*.19,Y.ravel()],1); p.slot=np.full(len(p.T),slot); s.extra=getattr(s,"extra",[])+[p]
        t=np.linspace(-lap_,2*np.pi+.10,m); y=np.linspace(at_,to,rows); TH,Y=np.meshgrid(t,y); ov=.0055*(1-smooth(t,-.10,.30))                    # left front lies on top
        # turned edges: hem and front fold back so the cloth has thickness
        t2=np.r_[t[0]+.012,t,t[-1]-.012]; y2=np.r_[y,to+.002]; TH,Y=np.meshgrid(t2,y2); O=np.tile(np.r_[ov[0]-.005,ov,-.005],(len(y2),1)); O[-1]-=.006; ed=np.minimum(np.abs(TH+lap_),np.abs(2*np.pi+.10-TH)); Y=at_-(at_-Y)*(1-cut*(1-smooth(ed,0,.42))**2); sheet(TH,Y,O,6)
        for sg in(1,-1):                         # pocket flaps
            tt=np.linspace(.72,1.22,16)*sg; yy=np.array([.952,.950,.93,.91,.900,.899]); TH,Y=np.meshgrid(tt,yy); Y=Y-.012*np.abs(np.abs(TH)-.72)/.5; O=np.full(TH.shape,.0045); O[0]=0; O[-1]=0; O[:,0]=0; O[:,-1]=0; sheet(TH,Y,O,6)
        for yb in btn:                     # buttons
            v=np.linspace(0,2*np.pi,15); rr=np.array([0,.6,.92,1.])[:,None]; TH=.215-lap_+rr*np.cos(v)*.0105/.16; Y=yb+rr*np.sin(v)*.0105; O=np.array([.0095,.0095,.0085,.0055])[:,None]+0*TH; sheet(TH,Y,O,3)
        return s
    def calm(s,below,n=40,k=.5):
        """iron out creases below a height"""
        L=lap(s.T,len(s.X)); w=smooth(below-s.a.y,0,.06)*(1-smooth(s.a.w,.08,.35)); bd=np.zeros(len(s.X),bool)
        for l in loops(s.T): bd[l]=True
        w[bd|(np.bincount(s.T.ravel(),np.repeat(s.slot,3),len(s.X))>0)]=0; s.do(lambda X,B:_iter(X,L,k*w,n)); return s.ref()
    def level(s,at_,band=.10,axis=1.2):
        """run the cut edge onto the ring the coat tails start from"""
        w=smooth(at_+band-s.a.y,0,band*.9)*(s.a.w<.12); e=np.where((np.abs(s.a.y-at_)<1e-4)&(s.a.w<.12))[0]; t0=np.arctan2(s.X[e,0],s.X[e,2]+.05); t=np.arctan2(s.X[:,0],s.X[:,2]+.05); s.ring=None; body_=s.a.w<.12
        near=cKDTree(np.stack([np.sin(t0),np.cos(t0)],1)).query(np.stack([np.sin(t),np.cos(t)],1),k=3)[1]
        def f(X,B):
            sc=B.P[:13380,1].max()/REF[:13380,1].max(); X=X.copy(); X[:,1]+=(at_*sc-X[e,1])[near].mean(1)*w; X[e,1]=at_*sc; c=torso_axis(B.P)[1](axis*sc); ys=np.arange(.9,1.4,.02); R=G.hull_grid(X[body_],lambda y:0.,lambda y:c,ys); th=np.arctan2(X[:,0],X[:,2]-c); r=np.hypot(X[:,0],X[:,2]-c); h=G.sample(R,ys,th,np.full(len(X),(at_+.012)*sc)); s.R_[id(B)]=(R,ys); k=1+(h/np.maximum(r,1e-6)-1)*w*(s.slot_v==0); return np.stack([X[:,0]*k,X[:,1],c+(X[:,2]-c)*k],1)
        s.R_={}; s.slot_v=np.bincount(s.T.ravel(),np.repeat(s.slot,3),len(s.X)); return s.do(f)
    def refine(s):
        """split every triangle in four"""
        n=len(s.X); T=s.T; e=np.sort(np.vstack([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]),1); ue,ei=np.unique(e,axis=0,return_inverse=True); ei=ei.ravel().reshape(3,-1)+n
        U=s.UT; m=len(s.uv); e2=np.sort(np.vstack([U[:,[0,1]],U[:,[1,2]],U[:,[2,0]]]),1); u2,i2=np.unique(e2,axis=0,return_inverse=True); i2=i2.ravel().reshape(3,-1)+m
        q=lambda T,E:np.vstack([np.stack(r,1) for r in((T[:,0],E[0],E[2]),(E[0],T[:,1],E[1]),(E[2],E[1],T[:,2]),(E[0],E[1],E[2]))]); s.T=q(T,ei); s.UT=q(U,i2); s.uv=np.vstack([s.uv,s.uv[u2].mean(1)]); s.slot=np.tile(s.slot,4)
        s.do(lambda X,B:np.vstack([X,X[ue].mean(1)])); return s.ref()
    def settle(s,most=.009):
        """sleeves drawn for raised arms puff up when the arms come down: let the shoulder lie on the body"""
        T=s.T; L=lap(T,len(s.X)); a=s.a; w=np.zeros(len(s.X))
        for n in(".L",".R"): j=G.J("upperarm01"+n); w=np.maximum(w,np.exp(-(np.linalg.norm((s.X-j-[0,.02,0])*[1,.9,.9],axis=1)/.105)**2))
        def f(X,B):
            P,N=samples(None,B); tr=cKDTree(P); X=_iter(X,L,.5*w,10)
            for _ in range(3):
                d,i=tr.query(X,k=4,workers=-1); h=((X[:,None]-P[i])*N[i]).sum(2).mean(1); q=np.clip(h-most,0,.05)*np.minimum(1,w*1.6); D=N[i].mean(1)*q[:,None]
                for _ in range(6): D=.5*D+.5*(L@D)
                X=X-D
            return X
        return s.do(f)
    def skirt(s,to,flare,fold=.005,nf=6,rows=14,span=.045):
        """let the hem fall further, draped over the legs (each panel in turn)"""
        hem=min(s.X[:,1].min(),9); hem=s.X[s.a.w<.1][:,1].min(); todo=[]
        for l in loops(s.T):
            on=(s.X[l,1]<hem+span)&(s.a.w[l]<.3)
            if on.sum()<8: continue
            if on.all(): todo.append((l,True)); continue
            runs=[]; n=len(l)
            for j in range(n):
                if on[j] and not on[j-1]:
                    r=[]; q=j
                    while on[q%n]: r.append(l[q%n]); q+=1
                    runs.append(r)
            r=max(runs,key=lambda r:np.linalg.norm(np.diff(s.X[r],axis=0),axis=1).sum()); todo.append((r,False))
        for lo,closed in todo: s._drop(np.array(lo),closed,hem,to,flare,fold,nf,rows)
        L=lap(s.T,len(s.X)); mk=np.exp(-((s.X[:,1]-hem)/.045)**2); bd=np.zeros(len(s.X),bool)
        for l in loops(s.T): bd[l]=True
        mk[bd]=0; s.do(lambda X,B:_iter(X,L,.55*mk,12)); return s.ref()
    def _drop(s,lo,closed,hem,to,flare,fold,nf,rows):
        nl=len(lo); n0=len(s.X); mp=np.r_[lo,n0+np.arange((rows-1)*nl)]; T2=mp[grid(rows,nl,closed)]
        def f(X,B):
            p=X[lo]; P=B.P; cx,cz=torso_axis(P); q=P[:13380]; leg=q[(q[:,1]<.9)&(np.abs(G.ARMW[:13380])<.1)]; c=cz(p[:,1].mean()); ys=np.arange(.05,1.0,.02); R=G.hull_grid(leg,cx,lambda y:c,ys)
            for i in range(len(ys)-2,-1,-1): R[i]=np.maximum(R[i],R[i+1]*.998)
            th=np.arctan2(p[:,0],p[:,2]-c); r0=np.hypot(p[:,0],p[:,2]-c); k=np.ones(9)/9; sm=np.convolve(np.r_[r0[-4:],r0,r0[:4]] if closed else np.r_[[r0[0]]*4,r0,[r0[-1]]*4],k,"valid"); sm=sm if closed else r0+(sm-r0)*np.minimum(1,np.minimum(np.arange(nl),np.arange(nl)[::-1])/6); sc=q[:,1].max()/REF[:13380,1].max(); O=[X]
            for i in range(1,rows):
                u=i/(rows-1); y=p[:,1]+(to*sc-p[:,1])*u; r=r0*(1-smooth(u,0,.4))+sm*smooth(u,0,.4); r=np.maximum(r*(1+flare*u),G.sample(R,ys,th,y)+.014*smooth(u,0,.2))+fold*u**1.2*(np.sin(th*nf+.6)+.4*np.sin(th*nf*1.7+2)); O.append(np.stack([r*np.sin(th),y,c+r*np.cos(th)],1))
            return np.vstack(O)
        ue={int(a):int(b_) for t,u in zip(s.T,s.UT) for a,b_ in zip(t,u)}; ub=s.uv[[ue[int(i)] for i in lo]]; nu=len(s.uv); s.do(f); s.uv=np.vstack([s.uv]+[ub]*(rows-1)); um=np.r_[[ue[int(i)] for i in lo],nu+np.arange((rows-1)*nl)]; U2=um[grid(rows,nl,closed)]
        N=vnormal(s.X,T2); o=s.X-[0,0,s.X[lo,2].mean() if closed else -.06]
        if (N[lo]*o[lo]*[1,0,1]).sum()<0: T2=T2[:,::-1]; U2=U2[:,::-1]
        s.T=np.vstack([s.T,T2]); s.UT=np.vstack([s.UT,U2]); s.slot=np.r_[s.slot,np.full(len(T2),6)]; s.ref()
    def rims(s,d=.005):
        """turn the raw edges inwards so cloth has thickness"""
        s.edge=d; return s
def straight(R,ys,top,keep):
    """each ring at least as wide as the one above it, then eased"""
    R=R.copy()
    for i in range(len(ys)-2,-1,-1):
        if ys[i]<top: R[i]=np.maximum(R[i],R[i+1]*keep)
    for _ in range(3): R[1:-1]=.5*R[1:-1]+.25*(R[:-2]+R[2:]); R=.5*R+.25*(np.roll(R,1,1)+np.roll(R,-1,1))
    return R
def _iter(X,L,m,n):
    for _ in range(n): X=X+m[:,None]*(L@X-X)
    return X
_sm={}
def samples(name,B):
    """dense points with normals on the skin or a finished garment"""
    k=(name,id(B))
    if k not in _sm:
        if name is None: X=B.P[:13380]; f=np.array(b.F["body"]); T=np.vstack([f[:,[0,1,2]],f[:,[0,2,3]]])
        else: c=SHOP[name]; X=c.at(B); T=c.T[getattr(c,"solid",np.ones(len(c.T),bool))]
        N=vnormal(X,T); u=np.unique(T); P=[X[u]];Q=[N[u]]
        for w in((1/3,1/3,1/3),(.5,.5,0),(0,.5,.5),(.5,0,.5)): P.append(sum(X[T[:,i]]*w[i] for i in range(3))); q=sum(N[T[:,i]]*w[i] for i in range(3)); Q.append(q/np.maximum(np.linalg.norm(q,axis=1,keepdims=True),1e-9))
        P,Q=np.vstack(P),np.vstack(Q)
        if name in('shirt','kurta','trousers','jeans','shorts','skirt'): j=(P[:,1]>1.12) if name in('shirt','kurta') else (P[:,1]<.94); P,Q=P[j],Q[j]
        _sm[k]=(P,Q)
    return _sm[k]
SHOP={}
def shop(n,c): SHOP[n]=c; return c
