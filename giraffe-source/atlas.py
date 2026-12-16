"""Identify UV faces with true interior overlap, ignoring shared edges."""
from collections import defaultdict
from itertools import combinations
from pathlib import Path
import numpy as np
from scipy import ndimage
import sys
ROOT=Path(__file__).parent.resolve()
OUT=ROOT/'work'

def det(a,b):
    return a[...,0]*b[...,1]-a[...,1]*b[...,0]

def opposite(a,b,tol):
    # A separating axis perpendicular to one of A's edges means that B is
    # outside that edge. A tiny tolerance excludes common boundary points.
    winding=np.sign(det(a[:,1]-a[:,0],a[:,2]-a[:,0]))
    contained=np.ones(len(a),bool)
    for k in range(3):
        origin=a[:,k]
        edge=a[:,(k+1)%3]-origin
        distance=det(edge[:,None,:],b-origin[:,None,:])*winding[:,None]
        contained &= np.max(distance,axis=1)>tol*np.linalg.norm(edge,axis=1)
    return contained

def conflicts(uv,f,N):
    tri=np.asarray(uv[f],float)*N
    scale=64/N
    lower=np.floor(tri.min(1)*scale).astype(int)
    upper=np.floor(tri.max(1)*scale).astype(int)
    bins=defaultdict(list)
    for i,((x0,y0),(x1,y1)) in enumerate(zip(lower,upper)):
        for y in range(y0,y1+1):
            for x in range(x0,x1+1):bins[y*64+x].append(i)
    pairs=set()
    for block in bins.values():pairs.update(combinations(block,2))
    hits=np.asarray(sorted(pairs),np.int32)
    if not len(hits):return np.empty((0,2),np.int32)
    a,b=tri[hits[:,0]],tri[hits[:,1]]
    valid=opposite(a,b,.006)&opposite(b,a,.006)
    return hits[valid]

def faces_to_split(uv,f,N):
    tri=np.asarray(uv[f],float)*N
    area=.5*np.abs(det(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]))
    sources=[conflicts(uv,f,N),conflicts(np.rint(uv*65535)/65535,f,N)]
    hits=np.unique(np.vstack(sources),axis=0)
    marked=[]
    while len(hits):
        counts=np.bincount(hits.ravel(),minlength=len(f))
        victim=np.argmax(counts/np.sqrt(5+area))
        hits=hits[np.all(hits!=victim,axis=1)]
        marked.append(int(victim))
    return np.array(sorted(marked),np.int32)

def fix(name,N,check=False):
    """Split only the colliding faces, keeping all other UV islands unchanged."""
    path=OUT/f'{name}-uv.npz'
    with np.load(path) as a:
        p,n,f,uv=[a[k] for k in ('p','n','f','uv')]
    ids=faces_to_split(uv,f,N)
    if check:
        if len(ids):raise RuntimeError(f'{name}: overlapping UV faces {ids.tolist()}')
        print(name,'UV clear')
        return
    if not len(ids):
        print(name,'already clear')
        return
    # Reserve every touched rectangle, not only the covered texels. This
    # conservatively keeps new charts away from bilinear and mip footprints.
    tri=uv[f].astype(float)*N
    untouched=np.delete(tri,ids,axis=0)
    free=np.ones((N,N),bool)
    free[0,:]=free[-1,:]=free[:,0]=free[:,-1]=False
    lower=np.floor(untouched.min(1)).astype(int)
    upper=np.ceil(untouched.max(1)).astype(int)
    for (x,y),(xx,yy) in zip(lower,upper):
        free[y:yy,x:xx]=False
    edges=p[f[:,1:]].astype(float)-p[f[:,0,None]]
    area=np.linalg.norm(np.cross(edges[:,0],edges[:,1]),axis=1)
    occupied=np.abs(det(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]))
    density=np.median(np.sqrt(occupied/np.maximum(area,1.e-13)))
    chart=[];vertex=[]
    # Largest first; distance-transform ties resolve in row-major order.
    size=np.max(np.linalg.norm(edges[ids],axis=2),axis=1)
    for i in ids[np.argsort(-size,kind='stable')]:
        v=p[f[i]].astype(float)
        e=np.roll(v,-1,axis=0)-v
        u=e[np.argmax(np.linalg.norm(e,axis=1))]
        u=u/np.linalg.norm(u)
        normal=np.cross(e[0],e[1])
        tangent=np.cross(normal/np.linalg.norm(normal),u)
        local=np.column_stack(((v-v[0])@u,(v-v[0])@tangent))
        local-=.5*(local.max(0)+local.min(0))
        distances=ndimage.distance_transform_cdt(free,metric='chessboard')
        cy,cx=np.unravel_index(np.argmax(distances),distances.shape)
        margin=min(7,max(2.6,.005*N))
        avail=distances[cy,cx]-margin-1.0
        assert avail>1.75, (name,i,'not enough atlas space')
        scale=min(density*1.04,avail/np.max(np.abs(local)))
        points=local*scale+(cx+.5,cy+.5)
        (x,y),(xx,yy)=np.floor(points.min(0)).astype(int),np.ceil(points.max(0)).astype(int)
        assert np.all(free[y:yy,x:xx])
        free[y:yy,x:xx]=False
        chart.extend(points/N)
        start=len(p)+len(vertex)
        vertex.extend(f[i])
        f[i]=[start,start+1,start+2]
    p=np.vstack([p,p[vertex]])
    n=np.vstack([n,n[vertex]])
    uv=np.vstack([uv,np.asarray(chart,uv.dtype)])
    # Purge unreferenced entries without disturbing any shared normal.
    referenced,inverse=np.unique(f,return_inverse=True)
    p,n,uv=p[referenced],n[referenced],uv[referenced]
    f=inverse.reshape(-1,3).astype('<i4')
    assert uv.min()>0 and uv.max()<1 and np.isfinite(uv).all()
    # Check what the game actually sees, including the 16-bit quantization.
    assert not len(conflicts(np.rint(uv*65535)/65535,f,N)),name
    np.savez(path,p=p,n=n,uv=uv,f=f)
    print(name,'relocated UV faces:',len(ids),'vertices after cleanup:',len(p))

if __name__=='__main__':
    args=[s for s in sys.argv[1:] if s!='--check']
    for name,N in [('body',2048),('head',1024),('bodyLite',1024),('headLite',512),
                   ('bodyHerd',512),('headHerd',256),('glove',1024),('gloveLite',512)]:
        if not args or name in args:fix(name,N,'--check' in sys.argv)

