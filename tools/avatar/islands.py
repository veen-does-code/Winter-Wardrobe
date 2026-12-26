from proxy import *
import scipy.sparse as sp; from scipy.sparse.csgraph import connected_components as cc
def islands(r):
    f=r["fu"]; n=len(r["uv"]); g=sp.coo_matrix((np.ones(len(f)*2),(np.r_[f[:,0],f[:,1]],np.r_[f[:,1],f[:,2]])),(n,n)); return cc(g,False)[1][f[:,0]]
if __name__=="__main__":
    M=Body(frame=0)
    for n in sys.argv[1:]:
        r=load(n); X=M.fit(r); I=islands(r); print("==",n,"verts",len(X))
        for i in np.unique(I):
            k=I==i; v=X[np.unique(r["f"][k])]; u=r["uv"][np.unique(r["fu"][k])]
            print(i,"tris",k.sum(),"y %.2f-%.2f x %.2f..%.2f z %.2f..%.2f"%(v[:,1].min(),v[:,1].max(),v[:,0].min(),v[:,0].max(),v[:,2].min(),v[:,2].max()),"uv",u.min(0).round(2),u.max(0).round(2))
