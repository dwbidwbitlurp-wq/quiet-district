"""Procedural weathering, woven canvas, repairs and topstitching.
Generated from the undeformed coordinates of the glove, not a resampled photo.
"""
from pathlib import Path
import numpy as np
from scipy.ndimage import distance_transform_edt, map_coordinates
from glove import FINGERS, center, OUT

seed=np.random.default_rng(411046)
field=seed.uniform(-1,1,size=(94,99,104)).astype('f')
pi=np.pi

def sat(x):
    return np.clip(x,0,1)

def ss(a,b,x):
    h=sat((x-a)/(b-a))
    return h*h*(3-2*h)

def bell(x):
    return np.exp(-x*x)

def mix(a,b,x):
    return a+(b-a)*x

def tint(c,value,w):
    return c+(np.array(value,'f')-c)*sat(w)[:,None]

def noise(p):
    return map_coordinates(field,p.T,mode='grid-wrap',order=1)

def cover(p,n,f,uv,size):
    data=np.zeros((size,size,6),'f')
    uv=uv.copy()
    uv[:,1]=1-uv[:,1]
    uv=uv*size-.5
    attr=np.column_stack([p,n])
    for tri in f:
        t=uv[tri]
        x0,y0=np.maximum(0,np.ceil(t.min(0))).astype(int)
        x1,y1=np.minimum(size-1,np.floor(t.max(0))).astype(int)
        if x1<x0 or y1<y0:continue
        X,Y=np.meshgrid(np.arange(x0,x1+1),np.arange(y0,y1+1))
        a,b,d=t
        u=a-d
        v=b-d
        det=u[0]*v[1]-u[1]*v[0]
        if abs(det)<1e-8:continue
        h=((X-d[0])*v[1]-(Y-d[1])*v[0])/det
        g=(u[0]*(Y-d[1])-u[1]*(X-d[0]))/det
        active=(h>=-.00001)&(g>=-.00001)&(h+g<=1.00001)
        q,r=h[active],g[active]
        weights=np.column_stack([q,r,1-q-r])
        data[Y[active],X[active]]=weights@attr[tri]
    valid=np.linalg.norm(data[:,:,3:],axis=-1)>.25
    corners=data[valid]
    normals=corners[:,3:]
    normals/=np.linalg.norm(normals,axis=-1)[:,None]
    return valid,corners[:,:3],normals


def leather(p,n):
    x,y,z=p.T
    nx,ny,nz=n.T
    wide=noise(p*49)
    grain=noise(p*863)
    fleck=noise(p*1905)
    scuff=noise(p*183)
    scratches=noise(p*np.array([1290,328,980],'f'))
    face=ss(-.24,.19,nz)
    palm=ss(-.14,.57,nz)*ss(-.005,.014,z)
    color=np.zeros_like(p)+np.array([78,58,43],'f')
    color=tint(color,[135,94,58],.38+.62*face)
    color=tint(color,[153,111,74],.48*palm)
    # Finger coordinates, independent of atlas breaks.
    center_x=0*x
    depth=0*x
    axial=0*x
    progress=0*x
    u=0*x
    nearest=np.full_like(x,1e3)
    for base,length,x0,x1,r,curl,z0 in FINGERS:
        k=np.clip((y-base)/length,0,1)
        cx,cz=center(x0,x1,z0,curl,k)
        d=((x-cx)/r)**2+((z-cz)/r)**2+np.maximum(0,(y-base-length)*150)**2
        keep=d<nearest
        nearest[keep]=d[keep]
        center_x[keep]=cx[keep]
        depth[keep]=cz[keep]
        axial[keep]=y[keep]-base
        progress[keep]=k[keep]
        u[keep]=(x[keep]-cx[keep])/r
    finger=ss(.002,.021,axial)*(1-ss(.048,.057,x))*ss(3.1,1.42,nearest)
    phase=progress-.034*u*u+.008*scuff
    tip=ss(.655,.693,phase)
    color=tint(color,[85,59,43],(1-face)*.45)
    color=tint(color,[96,65,41],tip*finger*.80)
    color=tint(color,[167,130,91],ss(.745,.934,progress)*finger*(.52+.23*scuff)*face)
    # Wear along the joints, with darker folds near each join.
    fold=np.maximum.reduce([bell((phase-q)/r) for q,r in [(.15,.021),(.382,.028),(.428,.018),(.695,.022)]])
    edge=bell((phase-.67)/.009)
    color=tint(color,[55,37,29],finger*fold*(.54+.18*scuff))
    color=tint(color,[62,40,27],edge*finger*.75)
    color=tint(color,[192,148,97],bell((phase-.691)/.01)*finger*.54)
    seam=bell((nz-.04+.13*grain)/.145)
    color=tint(color,[51,36,26],seam*(.72+.21*wide)*ss(.015,.05,y))
    # A well-used palm reinforcement, cut with a slight curve. Its double
    # edge is worn smooth and has been re-stitched in a waxed linen thread.
    px=(x+.0125-.19*(y-.046)+.0016*np.cos(130*y))
    py=(y-.0444+.16*x)
    sx,sy=px/.0219,py/.032
    q=(sx**4+sy**4)**.25
    dist=(q-1)*.025+.00031*scuff+.00016*grain
    color=tint(color,[97,67,45],ss(.001,0,dist)*palm)
    color=tint(color,[150,110,72],palm*ss(-.001,-.012,dist)*(.61+.23*scuff))
    color=tint(color,[55,37,25],palm*bell((dist-.00014)/.00078))
    color=tint(color,[178,129,78],palm*bell((dist+.00077)/.0005)*.8)
    delta=np.arctan2(sy,sx)
    thread=ss(-.5,.15,np.sin(delta*42+scuff*.25))
    st=bell((dist+.0026)/.00053)*palm*thread
    color=tint(color,[207,172,116],st*(.83+.18*wide))
    # Thumb patch follows the muscle and ends below the index finger.
    left=.004+.24*(y-.029)+.0038*np.sin(92*y)
    top=.052+.61*(x-.033)+.0023*np.sin(146*x)
    side=np.minimum(x-left,top-y)
    thumb=ss(.0,.004,side)*ss(.003,.022,y)
    color=tint(color,[102,68,42],thumb*(.6+.17*wide))
    color=tint(color,[60,42,29],bell(side/.00095)*ss(.003,.013,y))
    color=tint(color,[199,163,105],bell((side-.0026)/.00057)*ss(-.42,.09,np.sin((x+y)*1120))*.78*ss(.003,.013,y))
    # A small old repair crossing the palm. The stitches are irregular but
    # follow a continuous slash, rather than a repeating tile on every finger.
    x0=x+.014
    y0=y-.048+.64*x0+.0015*np.sin(x0*190)+.00021*wide
    band=ss(.014,.010,np.abs(x0))*face*ss(.006,.011,z)
    color=tint(color,[57,38,28],bell(y0/.0011)*band)
    for i,dx in enumerate([-.009,-.0046,.0001,.0046,.0092]):
        w=.48 if i%2 else .61
        stitch=bell((x0-dx-w*y0)/.00053)*ss(.0044,.0032,np.abs(y0))
        color=tint(color,[195,157,101],stitch*band)
    # Tightening band, binding, a brass stud and dust at the outer edge.
    cuff=ss(.004,-.003,y)
    color=tint(color,[75,54,39],cuff)
    rib=ss(-.016,-.018,y)*ss(-.031,-.029,y)
    color=tint(color,[112,75,47],rib)
    for line in [-.003,-.016,-.03]:
        color=tint(color,[42,31,24],bell((y-line)/.0009)*.95)
        color=tint(color,[187,143,92],bell((y-line+.002)/.00052)*ss(-.44,.13,np.sin((x+.41*z)*1450))*.71)
    button=np.hypot(x-.015,y+.023)*1e3
    color=tint(color,[42,33,26],ss(6,5,button)*palm)
    color=tint(color,[151,121,68],ss(5,4.4,button)*palm)
    color=tint(color,[76,62,38],ss(3.6,3,button)*palm)
    color=tint(color,[217,177,108],bell((button-3.9)/.45)*palm*ss(.016,.011,x))
    # Small irregular leather grain, rubbed patches and dark accumulated dirt.
    crease=ss(0,-.8,ny)*ss(.025,.065,y)*(1-ss(.105,.114,y))
    color*= (1-.33*crease+.107*wide+.069*scuff+.091*grain+.047*fleck+.082*scratches)[:,None]
    color=tint(color,[185,146,101],ss(.42,.88,scratches)*ss(.04,.44,wide)*.55)
    return color


def fabric(u,v):
    # Wrap the noise around the sleeve, including both sides of the seam.
    theta=2*pi*u
    p=np.column_stack([np.cos(theta)*.047,np.sin(theta)*.047,v*.225]).astype('f')
    large=noise(p*40)
    cloth=noise(p*184)
    stain=noise(p*70+12)
    weave=.5*np.cos((u*186+v*34)*2*pi)+.5*np.sin(v*155*2*pi)
    color=np.zeros_like(p)+np.array([68,77,64],'f')
    color=tint(color,[88,87,68],ss(-.3,.55,stain)*.8)
    color=tint(color,[107,102,77],ss(.18,.65,large)*.75)
    seam=np.minimum(np.abs(u-.27),np.abs(u-.77))
    color=tint(color,[32,38,32],ss(.009,.001,seam))
    color=tint(color,[152,137,99],bell((seam-.012)/.0019)*ss(-.54,.12,np.sin(v*76*pi))*.71)
    # Dark ribbed flannel just below the wrist.
    knit=ss(.146,.127,v)
    color=tint(color,[67,57,45],knit)
    color*=(1+.103*knit*np.sin(theta*69)+.062*weave+.084*cloth+.09*large)[:,None]
    for line in [.027,.123,.163,.19,.348]:
        color=tint(color,[35,35,27],bell((v-line)/.0064)*.69)
        color=tint(color,[156,142,107],bell((v-line-.008)/.0029)*ss(-.56,.12,np.sin(theta*65))*.69)
    return color


def ppm(name,data):
    with open(OUT/(name+'.ppm'),'wb') as f:
        h,w=data.shape[:2]
        f.write(f'P6\n{w} {h}\n255\n'.encode('ascii'))
        f.write(np.clip(data+.5,0,255).astype('u1').tobytes())


def bake():
    for name,size in [('glove',1024),('gloveLite',512)]:
        src=np.load(OUT/f'{name}-uv.npz')
        valid,p,n=cover(src['p'],src['n'],src['f'],src['uv'],size)
        tex=np.zeros((size,size,3),'f')
        tex[valid]=leather(p,n)
        indices=distance_transform_edt(~valid,return_distances=False,return_indices=True)
        tex=tex[indices[0],indices[1]]
        print(name,len(p),'covered texels')
        ppm(name,tex)
    u,v=np.meshgrid((np.arange(512)+.5)/512.,1-(np.arange(384)+.5)/384.)
    sleeve=fabric(u.ravel(),v.ravel()).reshape(384,512,3)
    ppm('canvas',sleeve)


if __name__=='__main__':bake()

