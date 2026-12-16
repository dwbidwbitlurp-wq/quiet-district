"""Bake both sides of the rolled ear in cylindrical space. No source images."""
from pathlib import Path
import numpy as np
from scipy import ndimage

ROOT=Path(__file__).parent.resolve()
OUT=ROOT/'work'

def smooth(a,b,t):
    q=np.clip((t-a)/(b-a),0,1)
    return q*q*(3-2*q)

def lerp(a,b,t):
    a,b=np.asarray(a),np.asarray(b)
    return a+(b-a)*t[...,None]

def bell(x,w):
    return np.exp(-(x/w)**2)

def velvet(W=512,H=288):
    y,x=np.mgrid[:H,:W]+.5
    u=x/W
    a=np.pi*(1.0-2.0*y/H)
    rng=np.random.default_rng(349782)
    def noise(sigma=1.0):
        z=ndimage.gaussian_filter(rng.normal(size=(H,W)),sigma=sigma,mode=('wrap','reflect'))
        return z/z.std()
    def sample(field,dx,dy):
        return ndimage.map_coordinates(field,[(y-.5+dy)%H,np.clip(x-.5+dx,0,W-1)],
                                       order=1,mode='nearest')
    n0,n1,n2,n3=noise(12),noise(4),noise(1.5),noise(.31)
    rough=n0*.49+n1*.29+n2*.16+n3*.06
    wobble=.029*n0+.012*n1+.005*n2
    v=np.sin(a+wobble*.64)
    outward=np.cos(a+wobble)
    side=smooth(-.21,.21,outward)
    scale=np.sin(u*np.pi)**.64
    t=v+.12*np.sin(u*4.3+.64)-.13
    # Short velvet hairs grow inwards from the dark rim; a few longer
    # strands follow the change in curvature near the base of the ear.
    d=np.sqrt(t*t+.002)
    sweep=41*d+6*np.sin(8*u-1.6*v)+rough
    fine=sample(noise((4.8,.22)),sweep,0)
    clump=sample(noise((12,.83)),sweep*.84+wobble*24,0)
    bristle=.57*fine+.43*clump
    rough_v=t+.107*clump+.053*fine+.041*n0
    # Rose-brown interior, occluded central fold and a russet soft ridge.
    hollow=bell(t+.068*np.cos(5.1*u),.336)*bell(u-.27,.48)
    center=lerp([145,86,58],[215,154,119],smooth(.05,.81,u+.06*n0))
    center=lerp(center,[95,53,34],hollow*.90)
    fold=bell(t-.31+.15*u-.033*n1,.079)*bell(u-.328,.26)
    center=lerp(center,[231,174,128],fold*.58)
    rim_hair=smooth(.214,.682,np.abs(rough_v)-.021*n2)
    extra=smooth(.48,1.,bristle)*smooth(.14,.41,np.abs(t))
    root=smooth(.045,.31,u+.043*rough)
    hairs=np.minimum(1,.86*rim_hair+.42*extra)*(.60+.40*root)
    inside=lerp(center,[245,217,168],hairs)
    inside*=np.clip(.96+.041*rough+.034*bristle+.017*n2,.74,1.20)[...,None]
    # The outer velvet stays straw-coloured, with two broken chestnut flecks.
    nap=sample(noise((.42,3.8)),0,5*np.sin(3*u+v)+1.4*rough)
    pigment=lerp([144,87,50],[229,186,127],.34+.59*scale+.04*n0)
    freckles=np.minimum(((u-.502+v*.025)/.162)**2+((v+.3)/.45)**2,
                         ((u-.81)/.10)**2+((v-.59)/.32)**2)
    coat=lerp(pigment,[153,89,52],.79*smooth(1.24,.75,freckles+.22*rough+.086*nap))
    coat*=np.clip(1+.040*nap+.014*n2+.029*rough,.78,1.2)[...,None]
    skin=lerp(coat,inside,side)
    # The silhouette has a dark edge, especially near the tip, but is never
    # solid black. The final row wraps continuously around the back.
    opacity=smooth(.023,.321,np.abs(outward)*scale+.053*n1+.018*fine)
    border=lerp([99,57,38],[182,110,62],.13+.48*scale+.16*rough)
    result=lerp(border,skin,opacity)
    cap=.84*smooth(.827,.959,u+.021*rough+.006*bristle)
    result=lerp(result,[96,56,36],cap)
    result*=np.clip(1+.025*n3+.017*n1,.85,1.15)[...,None]
    # Match the two duplicate UV columns behind the ear.
    result[0]=result[-1]=.5*(result[0]+result[-1])
    rgb=np.floor(np.clip(result+.5,0,255)).astype('u1')
    OUT.mkdir(exist_ok=True)
    (OUT/'velvet.ppm').write_bytes(f'P6\n{W} {H}\n255\n'.encode()+rgb.tobytes())

if __name__=='__main__':
    velvet()

