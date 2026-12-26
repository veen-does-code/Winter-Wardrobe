"""Fit MakeHuman's artist-made clothes, hair and shoes (CC0) to a posed body."""
import gzip,json,sys,os
import numpy as np
import body as b
A=os.path.join(os.environ["ART_DATA"],"")
def load(n):
    x=gzip.open(f"{A}proxies/{n}.pack","rb").read(); L=int.from_bytes(x[4:8],"little"); h=json.loads(x[8:8+L]); o=8+L; r={"meta":h["meta"]}
    T=dict(Uint32Array="<u4",Float32Array="<f4",Uint8Array="u1")
    for a in h["arrays"]: r[a["name"]]=np.frombuffer(x,T[a["type"]],a["length"],o+a["offset"])
    n=r["meta"]["vertexCount"]
    r["refs"]=r["refs"].reshape(n,3).astype(int); r["w"]=r["weights"].reshape(n,3).astype(float); r["off"]=r["offsets"].reshape(n,3).astype(float); r["uv"]=r["uvs"].reshape(-1,2).astype(float)
    # quads/tris -> triangles, one vertex per (position, uv) pair
    s=r["faceSizes"].astype(int); st=np.r_[0,np.cumsum(s)[:-1]]; f=[];u=[]
    fv=r["faceVerts"].astype(int); fu=r["faceUVs"].astype(int)
    for k in range(1,s.max()-1):
        q=st[s>k+1]; f.append(np.stack([fv[q],fv[q+k],fv[q+k+1]],1)); u.append(np.stack([fu[q],fu[q+k],fu[q+k+1]],1))
    r["f"]=np.vstack(f); r["fu"]=np.vstack(u); return r
class Body:
    def __init__(s,**k):
        s.V=b.rest(**k); s.T=b.pose_mats(s.V); P=b.deform(s.V,s.T,b.W)*.1
        s.dy=P[:13380,1].min(); s.dz=P[:13380][P[:13380,1]-s.dy>.9][:,2].mean(); s.P=s.put(P)
    def put(s,P): P=P.copy(); P[:,1]-=s.dy; P[:,2]-=s.dz; return P
    def fit(s,r):
        V=s.V; k=np.array([abs(V[q[0],i]-V[q[1],i])/q[2] if q else 1. for i,q in enumerate(r["meta"].get("scale") or [None]*3)])
        X=np.einsum("vk,vkj->vj",r["w"],V[r["refs"]])+r["off"]*k
        W=np.einsum("vk,vkb->vb",np.clip(r["w"],0,None),b.W[r["refs"]]); W/=np.maximum(W.sum(1,keepdims=True),1e-9)
        return s.put(b.deform(X,s.T,W)*.1)
def split(r):
    """connected pieces of a mesh"""
    import scipy.sparse as sp; from scipy.sparse.csgraph import connected_components as cc
    f=r["f"]; n=len(r["refs"]); g=sp.coo_matrix((np.ones(len(f)*2),(np.r_[f[:,0],f[:,1]],np.r_[f[:,1],f[:,2]])),(n,n)); return cc(g,False)[1]
