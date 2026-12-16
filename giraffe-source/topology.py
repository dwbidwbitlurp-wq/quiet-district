"""Retopology of the curved shoulder for smooth, inexpensive deformation.

Quadric reduction preserves the rest silhouette but can leave very long
triangles along the length of the neck.  A tight turn would twist such a face
through its neighbours. We exchange local diagonals and refine only long
longitudinal spans. This is offline authoring code, not a runtime dependency.
"""
import numpy as np


def norm(v):
    return np.sqrt(np.einsum('ij,ij->i',v,v))


def unit(v):
    return v/np.maximum(1e-10,norm(v))[:,None]


def dot(a,b):
    return np.einsum('ij,ij->i',a,b)


def edges(f,count):
    """Two consistent, oppositely wound face records per manifold edge."""
    i=np.arange(len(f)).repeat(3)
    a=f.ravel()
    b=f[:,[1,2,0]].ravel()
    c=f[:,[2,0,1]].ravel()
    key=np.minimum(a,b).astype('i8')*count+np.maximum(a,b)
    idx=np.argsort(key,kind='stable')
    low,high=idx[::2],idx[1::2]
    assert len(low)==len(high)
    assert np.all(a[low]==b[high]) and np.all(a[high]==b[low])
    return a[low],b[low],c[low],c[high],i[low],i[high],key[low]


def quality(a,b,c):
    u=b-a
    v=c-a
    w=c-b
    normal=np.cross(u,v)
    area=norm(normal)
    # Twice the area divided by the longest side squared. Higher is better.
    score=area/np.maximum(1e-14,np.maximum(np.maximum(dot(u,u),dot(v,v)),dot(w,w)))
    return score,normal/np.maximum(1e-12,area)[:,None]


def choose(ia,ib,scores,valid,nfaces,keys=None):
    """Greedy but deterministic non-overlapping edits."""
    candidates=np.nonzero(valid)[0]
    candidates=candidates[np.argsort(-scores[candidates],kind='stable')]
    taken=np.zeros(nfaces,bool)
    new=set()
    keep=[]
    for j in candidates:
        if taken[ia[j]] or taken[ib[j]]:continue
        if keys is not None:
            if keys[j] in new:continue
            new.add(keys[j])
        keep.append(j)
        taken[ia[j]]=taken[ib[j]]=True
    return np.asarray(keep,dtype='i4')


def diagonal_pass(p,f,lite):
    a,b,c,d,ia,ib,keys=edges(f,len(p))
    cen=(p[a]+p[b])*.5
    near=(cen[:,1]>2.0)&(cen[:,1]<4.30)&(cen[:,0]<.28)
    a,b,c,d,ia,ib=[v[near] for v in (a,b,c,d,ia,ib)]
    nkey=np.minimum(c,d).astype('i8')*len(p)+np.maximum(c,d)
    # A shorter edge alone is not enough: preserve curvature and reject
    # non-convex flips or an edge that already exists elsewhere.
    qa,na=quality(p[a],p[b],p[c])
    qb,nb=quality(p[b],p[a],p[d])
    qc,nc=quality(p[c],p[d],p[b])
    qd,nd=quality(p[d],p[c],p[a])
    old=np.minimum(qa,qb)
    new=np.minimum(qc,qd)
    normal=unit(na+nb)
    gain=(new-old)/np.maximum(.04,old)
    planarity=np.maximum(np.abs(dot(p[d]-p[c],na)),np.abs(dot(p[c]-p[d],nb)))
    valid=(gain>.045)&(new>.065)&(dot(nc,normal)>.947)&(dot(nd,normal)>.947)
    valid&=(planarity<(.021 if lite else .009))|((gain>1.8)&(planarity<(.044 if lite else .018)))
    valid&=~np.isin(nkey,keys)
    good=choose(ia,ib,gain,valid,len(f),nkey)
    if len(good):
        f[ia[good]]=np.column_stack([c[good],d[good],b[good]])
        f[ib[good]]=np.column_stack([d[good],c[good],a[good]])
    return len(good)


def refine(p,n,f,max_step,capacity):
    a,b,c,d,ia,ib,_=edges(f,len(p))
    mid=(p[a]+p[b])*.5
    active=(mid[:,0]<.1)&(mid[:,1]>=2.16)&(mid[:,1]<3.9)
    span=np.abs((p[a]-p[b])@np.array([-.298,.954,0.]))
    ids=choose(ia,ib,span,(span>max_step)&active,len(f))[:capacity]
    if not len(ids):return p,n,f,0
    a,b,c,d,ia,ib=[v[ids] for v in (a,b,c,d,ia,ib)]
    # Midpoint of a Hermite edge whose end tangents lie on the two local
    # tangent planes. This avoids flattening the curved side of the neck.
    delta=p[b]-p[a]
    bend=n[b]*dot(delta,n[b])[:,None]-n[a]*dot(delta,n[a])[:,None]
    points=mid[ids]+.107*bend
    normals=unit(n[a]+n[b])
    k=np.arange(len(p),len(p)+len(ids),dtype=f.dtype)
    f[ia]=np.column_stack([a,k,c])
    f[ib]=np.column_stack([b,k,d])
    f=np.vstack([f,np.column_stack([k,b,c]),np.column_stack([k,a,d])])
    n=np.vstack([n,normals])
    p=np.vstack([p,points])
    return p,n,f,len(ids)


def shoulder(p,n,f,lite=False,verbose=False):
    p,n,f=p.copy(),n.copy(),f.copy()
    initial=len(f)
    budget=376 if lite else 1110
    limit=.128 if lite else .072
    for ring in range(5):
        flips=0
        for _ in range(6):
            changed=diagonal_pass(p,f,lite)
            flips+=changed
            if not changed:break
        p,n,f,grown=refine(p,n,f,limit,budget)
        budget-=grown
        if verbose:print('step',ring,'flips',flips,'new vertices',grown)
        if grown==0:break
    for _ in range(5):
        if not diagonal_pass(p,f,lite):break
    edges(f,len(p))
    assert len(f)<=initial+(752 if lite else 2220)
    return p,n,f


if __name__=='__main__':
    from pathlib import Path
    work=Path(__file__).parent/'work'
    for name in ['body','bodyLite']:
        raw=np.load(work/(name+'.npz'))
        p,n,f=shoulder(raw['p'],raw['n'],raw['f'],name.endswith('Lite'),True)
        np.savez(work/(name+'-articulated.npz'),p=p,n=n,f=f)
        tri=p[f];a=tri-tri[:,[1,2,0]];e=np.linalg.norm(a,axis=2)
        b=np.linalg.norm(np.cross(a[:,0],a[:,1]),axis=1)
        aspect=e.max(axis=1)**2/b
        cn=tri.mean(axis=1);msk=(cn[:,0]<.16)&(cn[:,1]>2.1)&(cn[:,1]<3.8)
        print(name,len(p),len(f),'shoulder',msk.sum(),'area',b[msk].sum()/2,'edge',
              np.percentile(e[msk],[50,95,99,100]),'aspect',np.percentile(aspect[msk],[95,99,100]))

