"""Generate all original tiled scalar material fields for the two interiors, without source media.
Optional offline target: Python 3, NumPy, SciPy and Pillow (WebP support).
Run python3 dev/inside-atlas.py from a source checkout.
"""
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
from scipy import ndimage
import math
rng=np.random.default_rng(8149039)
N=368
yy,xx=np.mgrid[:N,:N]; x=xx/N; y=yy/N
def noise(n,m=None):
    if m is None: m=n
    n,m=round(n),round(m)
    if n==N and m==N: return rng.normal(size=(N,N))
    return ndimage.map_coordinates(rng.normal(size=(m,n)), [y*m,x*n],order=3,mode='grid-wrap')
def octaves(coeff=(1,.76,.58,.41,.3,.2,.1,.07),freq=3,stretch=1):
    return sum(k*noise(min(N,freq*2**i),min(N,freq*2**i*stretch)) for i,k in enumerate(coeff))
def norm(a):
    return (a-a.mean())/max(a.std(),.00001)
def warp(a,s,sy=None):
    return ndimage.map_coordinates(a,[yy+s,xx+(sy if sy is not None else 0)],mode='grid-wrap',order=1)
def clamp(a):return np.clip(a,0,1)
def line(a,w):return clamp((w-abs((a+.5)%1-.5))*N/max(1,np.max(abs(np.gradient(a)[0])*N)/2))
def cracks(cnt,dx=1):
    b=Image.new('L',(N,N)); d=ImageDraw.Draw(b)
    def crack(u,v,t,n,a):
        for j in range(n):
            t+=rng.uniform(-.45,.45)
            ld=rng.uniform(1,9)
            x=u+math.cos(t)*ld*dx; y=v+math.sin(t)*ld
            if rng.random()<.045 and n>=10: crack(x,y,t+rng.choice([-1,1])*rng.uniform(.5,1.2),rng.integers(2,10),int(a*.66))
            f=lambda x,y:(x%N,y%N)
            if int(u//N)==int(x//N) and int(v//N)==int(y//N):d.line([f(u,v),f(x,y)],a)
            u,v=x,y
    for _ in range(cnt):crack(rng.random()*N,rng.random()*N,rng.uniform(0,6.28),rng.integers(3,29),int(rng.integers(85,255)))
    return np.array(b)/255
def mortar(u,v,c=2):
    # Brecciated stone joints with weathered edges.
    j=np.floor(v).astype(int); i=np.floor(u+j*.5).astype(int)
    edgeA=abs((v+.5)%1-.5)
    edgeB=abs((u+.5+j*.5)%1-.5)
    dist=np.minimum(edgeA,edgeB*c)
    sm=dist+.015*noise(N)+.012*noise(48)
    joint=clamp((.078-sm)*27)
    lip=clamp(1-abs(sm-.086)*32)*np.sign(((v+.5)%1-.5))
    return joint,lip,j,i
tiles=[]
grain=warp(noise(5,300)*.067+noise(24,180)*.047+noise(5,40)*.037+noise(3,15)*.027,
            octave:=octaves((3.1,1.9,.8,.33,.18),3)*.65)
grain+=.035*np.sin((y*N+octave)*.63)+noise(N)*.032
for _ in range(6):
    dx=(x-rng.uniform()+.5)%1-.5; dy=(y-rng.uniform()+.5)%1-.5
    rr=np.sqrt((dx*6)**2+(dy*17)**2)
    grain-=.18*np.exp(-rr**2*4)+.065*np.cos(rr*29)*np.exp(-rr**2*1.35)
tiles.append(.72+grain+noise(23,200)*.02)
# Flaked limewash with a dark granular undercoat and hairline crazing.
rough=norm(octaves())
cr=cracks(8)
coat=clamp((rough-.87)*6)
tiles.append(.77+noise(N)*.04+octaves(freq=8)*.04-.19*coat-.19*cr+.075*ndimage.shift(coat,[1,1],order=0,mode='grid-wrap'))
joint,lip,j,i=mortar(x*8,y*20,2.4)
brick=rng.uniform(.53,.87,(20,8))[j%20,i%8]+octaves(freq=10)*.062+noise(N)*.05
tiles.append(brick*(1-joint)+joint*(.41+noise(N)*.062)+lip*.14-octaves(freq=4)*.03)
# Varied, worn planks with recessed iron nails and bevels.
row=np.floor(y*12).astype(int);off=rng.random(12)[row]; col=np.floor(x*2+off).astype(int)
u=(x*2+off)%1; v=y*12%1
d=np.minimum(1-abs(u*2-1),(1-abs(v*2-1))*.18)
seams=clamp((.011-d)*130)
bevel=clamp(1-abs(.016-d)*135)*np.sign(.5-v)
nails=clamp((.009-np.hypot((abs(u-.5)-.475)*2,(abs(v-.5)-.298)*.25))*115)
tiles.append(.705+grain+rng.uniform(-.09,.075,(12,2))[row,col%2]-.46*seams+.132*bevel-.4*nails)
tiles.append(.68+octaves(freq=8)*.067+noise(N)*.045+noise(120,4)*.035-.56*cracks(15))
tiles.append(.67+octaves(freq=6)*.06+noise(N)*.043+noise(4,240)*.025-.17*clamp((octaves()-.68)*8))
tiles.append(.75+octaves(freq=5)*.043+noise(N)*.02+.037*(np.sin(x*147*np.pi*2)+np.sin(y*132*np.pi*2)))
tiles.append(.69+octaves(freq=12)*.077+noise(N)*.087+noise(64)*.022)
tiles.append(.76+octaves(freq=2)*.076+noise(115,3)*.044+noise(34,4)*.031-.24*clamp((noise(74,3)+noise(14,3)*.7-1.6)*2))
joint,lip,j,i=mortar(x*4,y*7,1.5)
tiles.append(.71+octaves(freq=7)*.055+noise(N)*.045-.3*joint+lip*.09+rng.uniform(-.085,.06,(7,4))[j%7,i%4])
c=octaves(freq=12)
a=x*4+y*4; b=x*4-y*4; lead=clamp((.038-np.minimum(abs((a+.5)%1-.5),abs((b+.5)%1-.5)))*35)
tiles.append(.74+c*.055+noise(6)*.062-.44*lead-.32*cracks(5))
m=norm(octaves(freq=3));tiles.append(.66+m*.16+noise(70)*.04+noise(N)*.045)
tiles.append(.83+octaves(freq=12)*.033+noise(N)*.025+noise(43,4)*.018)
tiles.append(.7+octaves(freq=9)*.055+noise(N)*.05-.35*clamp((noise(N)-1.5)*.76)-cracks(4)*.18)
a,b=np.floor(y*10).astype(int),np.floor(x*10).astype(int)
t=np.minimum(1-abs(2*(y*10%1)-1),1-abs(2*(x*10%1)-1))
tiles.append(.7+octaves(freq=5)*.028+noise(N)*.038+rng.uniform(-.045,.044,(10,10))[a,b]-.38*clamp((.07-t)*21)-cracks(9)*.34)
tiles.append(.71+noise(N)*.012)
a=np.vstack([np.hstack([np.pad(t,8,mode='wrap') for t in tiles[i:i+4]]) for i in range(0,16,4)])
out=Path(__file__).resolve().parents[1]/"dist"/"inside"/"wear.webp"
out.parent.mkdir(parents=True,exist_ok=True)
Image.fromarray(np.uint8(clamp(a)*255)).save(out,quality=81,method=5)
print(out, out.stat().st_size)
