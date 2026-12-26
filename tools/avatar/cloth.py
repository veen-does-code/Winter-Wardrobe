"""Clothes grown from the body: take the smooth 'tights'/'skirt' shells that
follow the body, ease them outward, relax them like fabric and trim them along
smooth lines. Topology is fixed on a reference body, so the same garment can be
rebuilt for every body shape and blended between them."""
import numpy as np, scipy.sparse as sp
import body as b
REF,_=b.posed(frame=0)
def J(n,e="head",P=None): return (REF if P is None else P)[b.J[b.B[n][e]]].mean(0)
Y=dict(neck=J("neck01")[1],chin=J("head")[1],shoulder=J("upperarm01.L")[1],waist=J("spine04")[1],hip=J("upperleg01.L")[1],knee=J("lowerleg01.L")[1],ankle=J("foot.L")[1])
Y["crotch"]=REF[b.J[b.B["pelvis.L"]["tail"]]].mean(0)[1] if 0 else Y["hip"]-.075
armb=[i for i,k in enumerate(b.order) if k.split(".")[0] in("upperarm01","upperarm02","lowerarm01","lowerarm02","wrist") or k.startswith(("finger","metacarpal"))]
ARMW=b.W[:,armb].sum(1)
def arm_t(P):
    """0 at the shoulder joint, 1 at the elbow, 2 at the wrist (0 for the trunk)."""
    t=np.zeros(len(P))
    for s,sg in((".L",1),(".R",-1)):
        a,e,w=J("upperarm01"+s),J("lowerarm01"+s),J("wrist"+s); m=(np.sign(P[:,0])==sg)&(ARMW>.02)
        u=((P-a)@(e-a))/((e-a)@(e-a)); v=((P-e)@(w-e))/((w-e)@(w-e))
        r=np.where(u<1,u,1+np.maximum(v,0)); r=np.where((u>=1)&(v<0),1,r)
        t[m]=r[m]
    return t
ARMT=arm_t(REF)
def quads_tris(q): return np.array([t for f in q for t in ((f[0],f[1],f[2]),(f[0],f[2],f[3]) )])
def edges(T):
    e=np.sort(np.vstack([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]),1); return np.unique(e,axis=0,return_counts=True)
class Shell:
    def __init__(s,S,T): s.S=S.tocsr(); s.T=T
    @property
    def n(s): return s.S.shape[0]
    def f(s,x): return s.S@x
def from_quads(Q,sub=1):
    Q=np.array(Q); u,inv=np.unique(Q,return_inverse=True); Q=inv.reshape(-1,4); S=sp.identity(b.N,format="csr")[u]
    for _ in range(sub):
        n=S.shape[0]; E=np.sort(np.vstack([Q[:,[i,(i+1)%4]] for i in range(4)]),1); ue,ei=np.unique(E,axis=0,return_inverse=True); m=len(Q)
        ei=ei.reshape(4,m); rows=np.arange(len(ue)); 
        ME=sp.coo_matrix((np.full(2*len(ue),.5),(np.r_[rows,rows],np.r_[ue[:,0],ue[:,1]])),(len(ue),n))
        MF=sp.coo_matrix((np.full(4*m,.25),(np.tile(np.arange(m),4),Q.T.ravel())),(m,n))
        S=sp.vstack([sp.identity(n),ME,MF]).tocsr()@S; c=n+len(ue)+np.arange(m)
        Q=np.vstack([np.stack([Q[:,i],n+ei[i],c,n+ei[i-1]],1) for i in range(4)])
    return Shell(S,np.vstack([Q[:,[0,1,2]],Q[:,[0,2,3]]]))
def compact(S,T):
    u,inv=np.unique(T,return_inverse=True); return Shell(S[u],inv.reshape(-1,3)),u
def clip(T,f):
    """keep f>=0. returns new tris over old+new verts, and new verts as (a,b,t)"""
    f=np.where(np.abs(f)<1e-7,1e-7,f); new={}; out=[]; add=[]; n=len(f)
    def cut(i,j):
        k=(min(i,j),max(i,j))
        if k not in new: a,c=k; new[k]=n+len(add); add.append((a,c,f[a]/(f[a]-f[c])))
        return new[k]
    pos=f>0
    for t in T:
        p=pos[t]; c=p.sum()
        if c==3: out.append(t)
        elif c==1: i=int(np.argmax(p)); a,x,y=t[i],t[(i+1)%3],t[(i+2)%3]; out.append((a,cut(a,x),cut(a,y)))
        elif c==2: i=int(np.argmin(p)); a,x,y=t[i],t[(i+1)%3],t[(i+2)%3]; p1,p2=cut(a,x),cut(a,y); out+= [(p1,x,y),(p1,y,p2)]
    L=sp.identity(n,format="csr")
    if add:
        a=np.array(add); r=np.arange(len(a)); L=sp.vstack([L,sp.coo_matrix((np.r_[1-a[:,2],a[:,2]],(np.r_[r,r],np.r_[a[:,0],a[:,1]])),(len(a),n))]).tocsr()
    return np.array(out),L
def lap(T,n):
    e,_=edges(T); A=sp.coo_matrix((np.ones(2*len(e)),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(n,n)).tocsr(); d=np.asarray(A.sum(1)).ravel(); return sp.diags(1/np.maximum(d,1))@A
def vnormal(P,T):
    n=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]); o=np.zeros_like(P)
    for i in range(3): np.add.at(o,T[:,i],n)
    return o/np.maximum(np.linalg.norm(o,axis=1,keepdims=True),1e-12)
def border(T): e,c=edges(T); return e[c==1]
def loops(T):
    """boundary loops as ordered vertex lists, following triangle winding"""
    e,c=edges(T); bd={tuple(x) for x in e[c==1]}; nxt={}
    for t in T:
        for i in range(3):
            p,q=t[i],t[(i+1)%3]
            if (min(p,q),max(p,q)) in bd: nxt[p]=q
    out=[]
    while nxt:
        a=next(iter(nxt)); l=[a]; q=nxt.pop(a)
        while q in nxt: l.append(q); q=nxt.pop(q)
        out.append(l)
    return out
def relax(P,T,ease,iters=30,stiff=.55,floor=.6):
    """smooth P like taut fabric while staying at least `ease` off the body P"""
    n=vnormal(P,T); L=lap(T,len(P)); bd=np.unique(border(T)); pin=np.zeros(len(P),bool); pin[bd]=True
    X=P+n*ease[:,None]; X0=X.copy()
    for i in range(iters):
        X=X+stiff*(L@X-X); X[pin]=X0[pin]
        d=((X-P)*n).sum(1); X+=n*np.maximum(0,ease*floor-d)[:,None]
    d=((X-P)*n).sum(1); push=np.maximum(0,ease*floor-d)
    for _ in range(3): push=np.maximum(push,L@push)
    return X+n*push[:,None]
