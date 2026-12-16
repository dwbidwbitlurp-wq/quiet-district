"""Sample the surface for the network pattern; pack geometry for Three.js."""
import numpy as np
from pathlib import Path
from base64 import b64encode
from scipy.spatial import cKDTree
import json

ROOT=Path(__file__).parent.resolve()
OUT=ROOT/'work'
DIST=ROOT.parent/'dist'/'assets'/'giraffe'
DIST.mkdir(exist_ok=True,parents=True)

def spacing(pos,head):
    x,y,z=pos.T
    if head:
        # Finer markings on the cheek; relatively clear muzzle.
        return np.interp(x,[-.6,-.36,-.16,.0,.2],[.044,.05,.058,.081,.099])
    return np.interp(y,[0.,.72,1.1,1.55,1.78,2.1,2.55,3.0,3.45,3.94,4.35,4.62],
                     [.086,.108,.13,.162,.213,.294,.311,.295,.259,.223,.181,.17])

def surface_samples(rng,p,n,f,Q):
    a,b,c=p[f].transpose(1,0,2)
    s=np.linalg.norm(np.cross(b-a,c-a),axis=1)
    ids=rng.choice(len(f),size=Q,p=s/s.sum())
    ij=rng.random((Q,2))
    loc=ij.sum(1)>1
    ij[loc]=1.-ij[loc]
    w=np.column_stack([1-ij.sum(1),ij])[:,:,None]
    q=(p[f[ids]]*w).sum(axis=1)
    norm=(n[f[ids]]*w).sum(axis=1)
    norm/=np.linalg.norm(norm,axis=1)[:,None]
    return q,norm

def seed_geometry(p,n,f,head):
    rng=np.random.default_rng(632787 if head else 453072)
    # A variable-radius disk process laid on the actual skin. Spatial rather
    # than atlas coordinates avoid visible discontinuities across UV islands.
    q,norm=surface_samples(rng,p,n,f,73000)
    radii=spacing(q,head)
    accept=np.zeros(len(q),dtype=bool)
    ids=np.arange(len(q),dtype=np.int32)
    sites=[]
    cloud=cKDTree(q)
    done=np.zeros(len(q),dtype=bool)
    for i in ids[:12000]:
        if done[i]: continue
        sites.append(i)
        r=radii[i]
        candidates=np.asarray(cloud.query_ball_point(q[i],r*1.1))
        dist=np.linalg.norm(q[candidates]-q[i],axis=1)
        done[candidates[dist<.41*(r+radii[candidates])]]=True
    # Two mild tangential relaxation passes to avoid clusters; keep
    # asymmetry between both sides of the body.
    sites=np.asarray(sites)
    for ratio in (.65,.45):
        trees=cKDTree(q[sites])
        idx=trees.query(q,k=1)[1]
        sizes=np.bincount(idx,minlength=len(sites)).clip(min=1)
        centres=np.column_stack([np.bincount(idx,weights=k,minlength=len(sites)) for k in q.T])/sizes[:,None]
        sites=cloud.query(centres*ratio+q[sites]*(1-ratio),k=1)[1]
    strength=rng.uniform(-1.,1.,size=len(sites))
    return np.column_stack((q[sites],norm[sites],radii[sites],strength)).astype('<f4')

def lower_orbit(p,n):
    # Shape the soft rim immediately under the moving lower eyelid. Keep
    # its coat in the undeformed UV frame, as on the articulated neck. The
    # displacement is bilateral; transform normals with the same Jacobian.
    x,y,z=p.T
    a,b=(x+.116)/.062,(y-.041)/.031
    dz=np.clip((np.abs(z)-.094)/.034,0,1)
    w=dz*dz*(3-2*dz)
    rise=.0103*np.exp(-a*a-b*b)
    delta=rise*w*np.sign(z)
    p=p.copy()
    p[:,2]+=delta
    grad=np.column_stack((-2*a*delta/.062,-2*b*delta/.031,
                          6*dz*(1-dz)*rise/.034))
    n=n-grad*(n[:,2:3]/(1+grad[:,2:3]))
    return p,n/np.linalg.norm(n,axis=1,keepdims=True)

def prepare(name,size):
    data=np.load(OUT/f'{name}-uv.npz')
    p,n,f,uv=[data[k] for k in ('p','n','f','uv')]
    assert np.isfinite(p).all() and np.isfinite(uv).all()
    assert len(p)<65536 and f.max()<len(p) and f.min()>=0 and uv.min()>0 and uv.max()<1
    if name.endswith(('Lite','Herd')):
        seeds=np.load(OUT/f'{name[:-4]}-sites.npy')
    else:
        # Generate the coat on the original sculpt, independently of chart
        # seams, shoulder refinements or subsequent low-detail decimation.
        original=np.load(OUT/f'{name}.npz')
        seeds=seed_geometry(original['p'],original['n'],original['f'],name=='head')
        np.save(OUT/f'{name}-sites.npy',seeds)
    with open(OUT/f'{name}.bake','wb') as fp:
        fp.write(np.array([len(p),len(f),size,len(seeds)],'<i4').tobytes())
        fp.write(np.column_stack([p,n,uv]).astype('<f4').tobytes())
        fp.write(f.astype('<u4').tobytes())
        fp.write(seeds.tobytes())
    print(name,len(seeds),'patch sites')
    if name in ('head','headLite'):
        before=p
        p,n=lower_orbit(p,n)
        def area(points):
            a,b,c=points[f].transpose(1,0,2)
            return np.cross(b-a,c-a)
        # A local crease cannot reverse a face or leave a degenerate patch.
        assert ((area(before)*area(p)).sum(1)>0).all()
        assert np.isfinite(n).all()
    return packed(p,n,uv,f)

def packed(p,n,uv,f):
    assert len(p)<65536 and f.max()<len(p) and f.min()>=0 and uv.min()>0 and uv.max()<1
    lo=p.min(0).astype(float)
    span=p.max(0).astype(float)-lo
    pos=np.rint((p-lo)*65535/span).astype('<u2')
    normals=np.rint(np.clip(n,-1.,1.)*127).astype('i1')
    uv16=np.rint(uv*65535).astype('<u2')
    raw=pos.tobytes()+uv16.tobytes()+normals.tobytes()+f.astype('<u2').tobytes()
    print(len(raw),'bytes')
    return {'size':len(p),'tri':len(f),'min':lo.round(8).tolist(),'span':span.round(8).tolist(),
            'data':b64encode(raw).decode()}

def main():
    src=['// Original quantized meshes: position16, UV16, normal8, triangle16; generated by giraffe-source.']
    for name,size in [('body',2048),('head',1024),('bodyLite',1024),('headLite',512)]:
        meta=prepare(name,size)
        src.append(f'export const {name} = '+ json.dumps(meta,separators=(',',':'))+';')
    for name,size in [('bodyHerd',512),('headHerd',256)]:
        prepare(name,size)
    tmp=OUT/'surface.js'
    tmp.write_text('\n'.join(src)+'\n')
    tmp.replace(DIST/'surface.js')

if __name__=='__main__': main()

