"""Join the two distant LODs and their accessories into one reusable draw.

The swatches below occupy the otherwise empty lower-right part of the coat
atlas. Their vertical gradients provide small, naturally shaded accents without
adding transparent cards, draw calls or an auxiliary texture.
"""
from math import sin, cos, pi
import json
import numpy as np
from pack import OUT, DIST, packed

def normalize(v):
    v=np.asarray(v,float)
    return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1.e-12)

def atlas():
    image=np.empty((512,768,3),np.uint8)
    for name,x,size in [('bodyHerd',0,512),('headHerd',512,256)]:
        header=f'P6\n{size} {size}\n255\n'.encode()
        raw=(OUT/f'{name}.ppm').read_bytes()
        assert raw.startswith(header)
        image[:size,x:x+size]=np.frombuffer(raw[len(header):],dtype=np.uint8).reshape((size,size,3))
    for k,(top,bottom) in enumerate([
        ((115,75,48),(39,25,20)),       # mane, hoof
        ((225,173,104),(113,61,32)),    # ear, tail
        ((128,75,47),(45,27,17)),       # tail brush
        ((82,52,36),(17,11,8)),         # eye
    ]):
        image[256:,512+64*k:576+64*k]=np.linspace(top,bottom,256)[:,None]
    (OUT/'herd.ppm').write_bytes(b'P6\n768 512\n255\n'+image.tobytes())

class Shape:
    def __init__(self):
        self.p=[]
        self.n=[]
        self.uv=[]
        self.f=[]

    def vertex(self,p,n,swatch,strength=.5):
        self.p.append(np.asarray(p,float))
        self.n.append(normalize(n))
        self.uv.append(((512+64*swatch+32)/768,(.07+.86*strength)*.5))
        return len(self.p)-1

    def tri(self,i,j,k):
        n=np.cross(self.p[j]-self.p[i],self.p[k]-self.p[i])
        assert np.linalg.norm(n)>1.e-8
        self.f.append((i,j,k) if (self.n[i]+self.n[j]+self.n[k])@n>0 else (i,k,j))

    def bridge(self,first,second):
        if first is None:return
        assert len(first)==len(second)
        for k in range(len(first)):
            self.tri(first[k-1],second[k-1],second[k])
            self.tri(second[k],first[k],first[k-1])

    def sculpt(self,name,head=False):
        data=np.load(OUT/f'{name}-uv.npz')
        offset=len(self.p)
        uv=data['uv'].astype(float)
        uv=uv*(1/3,.5)+(2/3,.5) if head else uv*(2/3,1)
        self.p.extend(data['p'])
        self.n.extend(data['n'])
        self.uv.extend(uv)
        self.f.extend(data['f']+offset)

    def hooves(self):
        for x,z in [(-.854,.228),(-.565,-.228),(.992,.229),(.72,-.229)]:
            last=None
            bottom=self.vertex((x-.033,.003,z),(0,-1,0),0,.05)
            for y,cx,rx,rz,strength in [(.003,-.034,.137,.103,.08),(.141,.018,.091,.083,.9)]:
                row=[]
                for j in range(6):
                    a=j*pi/3
                    row.append(self.vertex((x+cx+rx*cos(a),y,z+rz*sin(a)),(cos(a),.28,sin(a)),0,strength))
                if last is None:
                    for k in range(len(row)):self.tri(bottom,row[k-1],row[k])
                self.bridge(last,row)
                last=row

    def crest(self):
        knots=np.array([(-.066,2.724),(-.193,2.80),(-.362,2.9),(-.497,2.98),
                        (-.641,3.15),(-.731,3.3),(-.821,3.5),(-.885,3.7),
                        (-.945,3.9),(-.999,4.1),(-1.05,4.3),(-1.11,4.5),(-1.18,4.584)])
        last=None
        for i,(x,y) in enumerate(knots):
            dx,dy=normalize(knots[min(len(knots)-1,i+1)]-knots[max(i-1,0)])
            h=.033 if i in (0,len(knots)-1) else .087+.012*sin(i*7.58)
            row=[]
            for r,z,nz,power in [(-.035,-.037,-1,.10),(h,0,0,.81),(-.035,.037,1,.20)]:
                row.append(self.vertex((x+dy*r,y-dx*r,z),(dy,-dx,nz*2.7),0,power))
            self.bridge(last,row)
            last=row

    def features(self):
        for side in (-1,1):
            # Two narrow cupped ear leaves, tapered at both ends.
            last=None
            for u,w in [(0,.014),(.51,.063),(.78,.049),(1,.006)]:
                row=[]
                for j in range(5):
                    a=j*2*pi/5
                    x=.03+.149*u+.038*sin(u*pi)+.37*w*cos(a)
                    y=.094+.116*u+.017*sin(4*u)+w*sin(a)
                    z=side*(.10+.246*u-.032*sin(a)*sin(u*pi))
                    row.append(self.vertex((x,y,z),(cos(a),sin(a),side*(u-.5)*.8),1,.85-.59*abs(sin(a))))
                self.bridge(last,row)
                last=row
            rim=[]
            for k in range(7):
                a=k*2*pi/7
                rim.append(self.vertex((-.129+.057*cos(a),.065+.038*sin(a),side*.139),
                                       (cos(a),sin(a),side*.5),3,.2))
            pupil=self.vertex((-.133,.066,side*.18),(-.18,0,side),3,.04)
            for k in range(len(rim)):self.tri(rim[k-1],rim[k],pupil)

    def tail(self):
        last=None
        for drop,x,r,power in [(0,0,.038,.45),(.16,.108,.038,.96),(.48,.16,.031,.58),
                              (.71,.186,.028,.05),(.78,.189,.04,.73),(.91,.181,.057,.12),
                              (1.04,.156,.041,.14),(1.17,.133,.008,.28)]:
            row=[]
            for k in range(5):
                a=k*2*pi/5
                row.append(self.vertex((1.007+x+cos(a)*r,2.347-drop,sin(a)*r),
                                       (cos(a),0,sin(a)),1 if drop<=.71 else 2,power))
            self.bridge(last,row)
            last=row

def assemble():
    shape=Shape()
    shape.sculpt('bodyHerd')
    shape.hooves()
    shape.crest()
    head_start=len(shape.p)
    shape.sculpt('headHerd',True)
    shape.features()
    tail_start=len(shape.p)
    shape.tail()
    p,n,uv,f=[np.asarray(b) for b in (shape.p,shape.n,shape.uv,shape.f)]
    assert np.isfinite(p).all() and np.isfinite(n).all()
    asset=packed(p,n,uv,f)
    asset.update(headStart=head_start,tailStart=tail_start)
    js='// Generated from the meadow sculpt, one draw per animal.\nexport const silhouette='
    js+=json.dumps(asset,separators=(',',':'))+';\n'
    path=OUT/'herd-surface.js'
    path.write_text(js)
    path.replace(DIST/'herd-surface.js')
    print(f'Herd: {len(p)} vertices, {len(f)} triangles, head {head_start}, tail {tail_start}')

if __name__=='__main__':
    atlas()
    assemble()

