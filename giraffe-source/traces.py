"""An original procedural RGBA atlas: three partial hoof impressions in mud."""
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter

OUT=Path(__file__).parent.resolve()/'work'
OUT.mkdir(exist_ok=True)
N=128
rng=np.random.default_rng(7462873)

def noise(sigma):
    n=gaussian_filter(rng.normal(size=(N,N)),sigma,mode='wrap')
    return n/np.std(n)

def smooth(a,b,v):
    x=np.clip((v-a)/(b-a),0,1)
    return x*x*(3-2*x)

def spoor(variant):
    # Two rounded half hooves: narrow toes, splayed outer rims, softer heels.
    y,x=(np.mgrid[:N,:N]+.5-N*.5)/(N*.5)
    rough=noise(1.8);grain=noise(.32);cloud=noise(5.1)
    x=x+.011*rough+.005*grain+.019*np.sin(y*5.7+variant)
    y=y+.006*grain+.013*noise(1.37)+x*(.065*np.cos(variant*5.67))
    side=np.sign(x)
    v=(y-.018*side)/(.59+.021*side)
    toe=np.clip(.5-.5*v,0,1)
    radius=(.201+.025*(1-toe))*np.sqrt(np.maximum(0,1-np.abs(v)**2.41))
    gap=.011+.043*toe**2+.064*np.maximum(v,0)**2
    centre=gap+radius+.009*side
    offset=(np.abs(x)-centre)
    dist=np.maximum(np.abs(offset)-radius,(np.abs(v)-1)*.41)
    depth=smooth(.022,-.07,dist)
    rim=np.exp(-((dist-.016)/.031)**2)
    shade=smooth(-.004,-.074,dist)
    # Light catches the raised lip of displaced grit. Tiny missing patches
    # keep the impression from resembling a crisp symbol painted on the path.
    direction=np.clip(.55+.55*np.sign(offset)*side-.22*v,0,1)
    roughness=.056*cloud+.042*rough+.052*grain
    color=np.array([42.,32.,20.])+(shade*9+roughness*86)[...,None]
    light=np.array([175.,147.,96.])*(.72+.36*direction+roughness)[...,None]
    mix=(rim*(.29+.70*direction))[...,None]
    color=color*(1-mix)+light*mix
    alpha=(.49*depth+.47*rim+.17*np.exp(-((dist+.032)/.019)**2))
    alpha+=.10*np.exp(-((dist-.062)/.09)**2)*smooth(.56,2.,rough)
    broken=[.7-x,.88+.19*v,.58-.47*v+.32*side,.44+.29*v][variant]
    alpha*=smooth(-.06,.78,broken+.19*rough+.24*cloud+.097*grain)
    alpha*=np.clip(.93+.19*grain+.14*rough,.17,1.12)
    alpha*=[.64,1.,.75,.44][variant]
    alpha*=smooth(.94,.76,np.maximum(np.abs(x),np.abs(y)))
    # A few levels of transparency suffice for a soft mark this small.
    alpha=np.rint(alpha*31)/31
    return np.clip(np.dstack((color,255*alpha)),0,255).astype(np.uint8)

if __name__=='__main__':
    image=np.vstack([np.hstack([spoor(0),spoor(1)]),np.hstack([spoor(2),spoor(3)])])
    header=f'P7\nWIDTH {2*N}\nHEIGHT {2*N}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n'
    (OUT/'spoor.pam').write_bytes(header.encode()+image.tobytes())

