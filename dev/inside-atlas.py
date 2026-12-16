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
# Hand-cut pine and oak: wavy grain compresses around the knot, then
# returns to the longitudinal axis. Almost all the tone is along grain,
# with only a tiny, uncorrelated pore at the texel scale.
wood_warp=octaves((3.1,1.9,.8,.33,.18),3)*.65
small=noise(5,300)*.052+noise(24,180)*.046+noise(5,40)*.041+noise(3,15)*.027
for _ in range(7):
    dx=(x-rng.uniform()+.5)%1-.5; dy=(y-rng.uniform()+.5)%1-.5
    rr=np.sqrt((dx*6.8)**2+(dy*19)**2)
    small-=.13*np.exp(-rr**2*5)+.058*np.cos(rr*28.3)*np.exp(-rr**2*1.52)
    wood_warp+=8.7*np.exp(-rr**2*2.7)*np.sign(dy)
grain=warp(small,wood_warp)
grain+=.021*np.sin((y*N+wood_warp)*.68)+noise(N)*.02
wood_damp=clamp(.17+octaves((.38,.29,.15,.09),6,2.4))
tiles.append(.73+grain+noise(23,200)*.016-.106*wood_damp)
# Paint islands and a coarse powder coat, with peeling fronts and lime
# crystals where capillary moisture follows a small fractured joint.
rough=norm(octaves((1,.81,.61,.36,.25,.13,.076,.036),3))
fine=noise(N); aggregate=noise(48)
cr=cracks(9)
edge=rough+.29*aggregate+.1*fine
coat=clamp((edge-.552)*3.3)
curl=clamp(1-abs(edge-.57)*5.5)
lip=clamp(ndimage.shift(coat,[1,1],order=1,mode='grid-wrap')-coat)
tiles.append(.785+fine*.021+octaves(freq=8)*.047-.18*coat-.22*cr+.060*curl+.047*lip)
joint,lip,j,i=mortar(x*8,y*20,2.4)
brick=rng.uniform(.53,.87,(20,8))[j%20,i%8]+octaves(freq=10)*.062+noise(N)*.05
tiles.append(brick*(1-joint)+joint*(.41+noise(N)*.062)+lip*.14-octaves(freq=4)*.03)
# End joints stagger across individual boards, black nail holes hold a
# narrow rusty halo and chipped arrises brighten along the wet path.
row=np.floor(y*12).astype(int);off=rng.random(12)[row]; col=np.floor(x*2+off).astype(int)
u=(x*2+off)%1; v=y*12%1
d=np.minimum(1-abs(u*2-1),(1-abs(v*2-1))*.18)
seams=clamp((.0106-d)*139)
bevel=clamp(1-abs(.016-d)*122)*np.sign(.5-v)
nD=np.hypot((abs(u-.5)-.475)*2,(abs(v-.5)-.298)*.25)
nails=clamp((.0085-nD)*129)
rust=clamp((.016-nD)*88)-nails*.64
wash=clamp(.43+octaves((.52,.38,.28,.13,.09),5,4.0))
splinter=clamp((noise(8,131)+noise(5,38)*.7-2.02)*1.6)*clamp((.21-d)*4.)
boards=rng.uniform(-.054,.05,(12,2))[row,col%2]
tiles.append(.738+grain*.83+boards-.359*seams+.094*bevel-.28*nails-.103*rust-.087*wash-.077*splinter)
# Weak drawn waves in the old glass also appear in enamel. They add the
# optical variation of rolled glass, not a thick coat of orange dirt.
waves=noise(13,79)*.013+noise(5,17)*.044
fog=clamp(.40+octaves((.46,.32,.18,.11),4)+.155*noise(78,5))
water=noise(127,12)
tiles.append(.749+waves+noise(N)*.015+.010*water-.142*fog-.245*cracks(10))
tiles.append(.67+octaves(freq=6)*.06+noise(N)*.043+noise(4,240)*.025-.17*clamp((octaves()-.68)*8))
tiles.append(.75+octaves(freq=5)*.043+noise(N)*.02+.037*(np.sin(x*147*np.pi*2)+np.sin(y*132*np.pi*2)))
tiles.append(.69+octaves(freq=12)*.077+noise(N)*.087+noise(64)*.022)
tiles.append(.76+octaves(freq=2)*.076+noise(115,3)*.044+noise(34,4)*.031-.24*clamp((noise(74,3)+noise(14,3)*.7-1.6)*2))
joint,lip,j,i=mortar(x*4,y*7,1.5)
tiles.append(.71+octaves(freq=7)*.055+noise(N)*.045-.3*joint+lip*.09+rng.uniform(-.085,.06,(7,4))[j%7,i%4])
# Eleven decades of lead came repair. Dark double seams are narrow;
# broad warped transmission is not correlated with the seams.
warpU=noise(17,21)*.016+noise(8,10)*.017
warpV=noise(19,22)*.018+noise(7,12)*.015
a=x*4+y*4+warpU; b=x*4-y*4+warpV
dist=np.minimum(abs((a+.5)%1-.5),abs((b+.5)%1-.5))
lead=clamp((.031-dist)*39)
edge=clamp((.049-dist)*45)*(1-lead)
seeds=rng.uniform(-.045,.049,(8,8))
s=seeds[np.floor((a+.0004)*2).astype(int)%8,np.floor((b+.0004)*2).astype(int)%8]
transmission=.725+s+.058*octaves(freq=6)+noise(6)*.064+.026*noise(31,35)
tiles.append(transmission-.40*lead+.061*edge-.25*cracks(4))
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
