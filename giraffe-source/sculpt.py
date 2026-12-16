"""Generate the original giraffe surface from splines and blended implicit solids.

Coordinates are local metres, +Y up, the animal facing -X, +Z near camera.
This offline authoring source is not required by the game. NumPy, SciPy, VTK.
"""
from pathlib import Path
import math
import os
import sys
import time

os.environ.setdefault('OMP_NUM_THREADS', '3')
os.environ.setdefault('VTK_SMP_MAX_THREADS', '3')
import numpy as np
from scipy.interpolate import PchipInterpolator
import vtk
from vtk.util.numpy_support import numpy_to_vtk, vtk_to_numpy

ROOT = Path(__file__).parent.resolve()
OUT = ROOT / 'work'
OUT.mkdir(exist_ok=True)
t0 = time.time()

def log(*s):
    print(f'{time.time()-t0:4.1f}',*s,flush=True)

class Sculpt:
    def __init__(self, lo, hi, h):
        self.lo = np.asarray(lo, dtype=float)
        self.h = h
        self.n = np.ceil((np.asarray(hi)-self.lo)/h).astype(int) + 1
        self.a = np.full(self.n, 2., dtype='f')
        self.axes = [np.arange(n, dtype='f') * np.float32(h) + np.float32(l) for n, l in zip(self.n, lo)]
        log('Volume',self.a.shape,'%.1f MB'%(self.a.nbytes/1e6))

    def crop(self, lo, hi):
        start = np.maximum(0, np.floor((np.asarray(lo)-self.lo)/self.h).astype(int))
        end = np.minimum(self.n,np.ceil((np.asarray(hi)-self.lo)/self.h).astype(int)+1)
        ii = tuple(slice(a,b) for a,b in zip(start,end))
        xyz = np.ix_(*(axis[s] for axis,s in zip(self.axes, ii)))
        return self.a[ii], xyz

    def fuse(self, v, d, k, cut=False):
        if cut:
            if k:
                v[:] = np.maximum(v,-d) + np.maximum(k - np.abs(v+d),0)**2 * (.25/k)
            else:
                np.maximum(v,-d,out=v)
        else:
            if k:
                v[:] = np.minimum(v,d) - np.maximum(k - np.abs(v-d),0)**2 * (.25/k)
            else:
                np.minimum(v,d,out=v)

    def ell(self, p, r, k, turn=0, tilt=0, roll=0, cut=False):
        """Blended ellipsoid, turns counter-clockwise in profile."""
        p=np.array(p)
        r=np.array(r)
        a,b,c=np.radians([turn,tilt,roll])
        ca,sa,cb,sb,cc,sc=np.cos(a),np.sin(a),np.cos(b),np.sin(b),np.cos(c),np.sin(c)
        mat = np.array([[ca,-sa,0],[sa,ca,0],[0,0,1]]) @ np.array([[cb,0,-sb],[0,1,0],[sb,0,cb]]) @ np.array([[1,0,0],[0,cc,-sc],[0,sc,cc]])
        bnd = np.abs(mat) @ r + k + self.h * 3
        v,xyz=self.crop(p-bnd,p+bnd)
        q=[t-np.float32(o) for t,o in zip(xyz,p)]
        d=0
        for row, rr in zip(mat.T, r):
            f=sum(x*np.float32(m) for x,m in zip(q,row) if abs(m)>1e-8)
            d=d+(f/np.float32(rr))**2
        d=(np.sqrt(d)-1)*np.float32(np.min(r))
        self.fuse(v,d,k,cut)

    def loft(self, axis, rings, k, cut=False, warp=None, aspect=1.):
        """rings = along-axis coordinate, two side profile extrema, half-width, lateral offset."""
        rings=np.array([[*v,0] if len(v)==4 else v for v in rings],dtype=float)
        u, left, right, width, offset = rings.T
        assert np.all(np.diff(u)>0)
        assert np.all(right>=left)
        xmin,xmax=left.min(),right.max()
        yz=[u.min(),u.max()]
        xy=[xmin,xmax]
        zz=[(offset-width).min(),(offset+width).max()]
        bounds=[xy,yz,zz] if axis==1 else [yz,xy,zz]
        margin=k+4*self.h
        lo,hi=np.array(bounds).T
        v,xyz=self.crop(lo-margin,hi+margin)
        u0, b, z=xyz[axis], xyz[1-axis], xyz[2]
        uc=np.clip(u0,u[0],u[-1])
        mid=.5*(left+right)
        radii=.5*(right-left)
        mid_i,od_i,rad_i,rw_i=[PchipInterpolator(u,val)(uc).astype('f') for val in (mid,offset,radii*radii,width*width)]
        rad_i=np.sqrt(np.maximum(rad_i, (self.h*.1)**2))
        rw_i=np.sqrt(np.maximum(rw_i, (self.h*.1)**2))
        t=(b-mid_i)/rad_i
        w=(z-od_i)/rw_i
        if warp is not None:
            t,w=warp(u0,t,w)
        if aspect==1.:
            d=(np.sqrt(t*t+w*w)-1)*np.minimum(rad_i,rw_i)
        else:
            d=((abs(t)**(2*aspect)+abs(w)**(2*aspect))**(.5/aspect)-1)*np.minimum(rad_i,rw_i)
        # Blend section end caps without introducing artificial notches in joins.
        outside=np.maximum(-u0+u[0],u0-u[-1])
        d=np.maximum(d, outside.astype('f'))
        self.fuse(v,d,k,cut)

    def save(self,name,target,iterations=10):
        data=vtk.vtkImageData()
        data.SetDimensions(*self.n)
        data.SetOrigin(*self.lo)
        data.SetSpacing(*[self.h]*3)
        scalars=numpy_to_vtk(self.a.flatten(order='F'), deep=False)
        scalars.SetName('field')
        data.GetPointData().SetScalars(scalars)
        mc=vtk.vtkFlyingEdges3D()
        mc.SetInputData(data)
        mc.SetValue(0,0)
        mc.ComputeNormalsOff()
        mc.ComputeGradientsOff()
        mc.ComputeScalarsOff()
        mc.Update()
        conn=vtk.vtkPolyDataConnectivityFilter()
        conn.SetInputConnection(mc.GetOutputPort())
        conn.SetExtractionModeToLargestRegion()
        conn.Update()
        clean=vtk.vtkCleanPolyData()
        clean.SetInputConnection(conn.GetOutputPort())
        clean.SetTolerance(1e-6)
        clean.Update()
        src=clean.GetOutput()
        log(name,'raw',src.GetNumberOfPoints(),'verts,',src.GetNumberOfPolys(),'triangles')
        smoother=vtk.vtkWindowedSincPolyDataFilter()
        smoother.SetInputData(src)
        smoother.SetNumberOfIterations(iterations)
        smoother.SetPassBand(.10)
        smoother.SetNormalizeCoordinates(True)
        smoother.FeatureEdgeSmoothingOff()
        smoother.BoundarySmoothingOff()
        smoother.Update()
        self.triangulate(smoother,src,name,target)
        self.triangulate(smoother,src,name+'Lite',3680 if name=='body' else 2000)
        if name in ('body','head'):
            self.triangulate(smoother,src,name+'Herd',1152 if name=='body' else 388)

    def triangulate(self,smoother,src,name,target):
        dec=vtk.vtkQuadricDecimation()
        dec.SetInputConnection(smoother.GetOutputPort())
        dec.SetTargetReduction(1.-target/src.GetNumberOfPolys())
        dec.VolumePreservationOn()
        dec.Update()
        norm=vtk.vtkPolyDataNormals()
        norm.SetInputConnection(dec.GetOutputPort())
        norm.ComputePointNormalsOn()
        norm.ComputeCellNormalsOff()
        norm.SplittingOff()
        norm.AutoOrientNormalsOn()
        norm.ConsistencyOn()
        norm.Update()
        poly=norm.GetOutput()
        p=vtk_to_numpy(poly.GetPoints().GetData()).astype('f')
        n=vtk_to_numpy(poly.GetPointData().GetNormals()).astype('f')
        f=vtk_to_numpy(poly.GetPolys().GetData()).reshape(-1,4)[:,1:].astype('<i4')
        assert np.isfinite(p).all()
        assert np.isfinite(n).all()
        log(name,len(p),'verts,',len(f),'triangles. Extents',p.min(0).round(3),p.max(0).round(3))
        np.savez(OUT/f'{name}.npz',p=p,n=n,f=f)

def body():
    b=Sculpt((-1.65,-.08,-.57),(1.54,4.76,.57),.0105)
    # Torso, withers, high shoulders.  The back falls away from the neck.
    b.loft(0,[
        (-1.005,2.185,2.185,0),(-.985,2.044,2.308,.115),(-.92,1.916,2.52,.194),
        (-.82,1.809,2.713,.256),(-.68,1.768,2.845,.296),(-.48,1.724,2.86,.343),
        (-.29,1.695,2.796,.376),(-.1,1.679,2.726,.385),(.12,1.67,2.654,.387),
        (.35,1.696,2.586,.356),(.55,1.754,2.53,.348),(.74,1.782,2.5,.345),
        (.9,1.766,2.46,.298),(1.026,1.865,2.345,.205),(1.092,2.068,2.068,0)
    ],.0,aspect=1.025)
    # Neck replaces a perfect cone with a series of changing cross-sections;
    # slight longitudinal depressions suggest tendons. 
    def throat(u,t,w):
        k=np.clip((u-2.42)*2.5,0,1)*np.clip((4.55-u)*5,0,1)
        return t*(1+.083*k),w*(1+k*(.045*np.exp(-((t+.37)/.19)**2)-.024*np.exp(-((t-.52)/.13)**2)+.055*t))
    b.loft(1,[
        (2.108,-.59,-.59,.0),(2.202,-.79,-.425,.132),(2.35,-.951,-.349,.206),
        (2.49,-1.049,-.234,.23),(2.71,-1.095,-.167,.271),(2.82,-1.129,-.256,.246),
        (2.94,-1.164,-.428,.217),(3.10,-1.2,-.581,.195),(3.30,-1.247,-.711,.174),
        (3.53,-1.286,-.813,.16),(3.81,-1.312,-.90,.143),(4.05,-1.34,-.973,.13),
        (4.265,-1.389,-1.023,.124),(4.405,-1.434,-1.075,.127),
        (4.488,-1.438,-1.099,.129),(4.54,-1.412,-1.126,.119),
        (4.579,-1.375,-1.173,.095),(4.61,-1.295,-1.295,0)
    ],.143,warp=throat)
    for s in (-1,1):
        # Rotating the shoulder shapes gives the shoulder blade a muscular ridge.
        b.ell((-.605,2.242,s*.226),(.316,.559,.172),.12,turn=-13)
        b.ell((-.746,2.21,s*.213),(.179,.38,.146),.111,turn=-10)
        b.ell((-.452,2.407,s*.216),(.105,.351,.126),.079,turn=-21)
        # Stagger the legs so that all four remain legible from the side.
        dx = -.123 if s==1 else .166
        D=lambda y:dx*np.clip((1.90-y)/1.50,0.,1.)
        def near(y, x, r, w, z):
            return (y, x+D(y)-r,x+D(y)+r,w,s*z)
        b.loft(1,[
            near(.034,-.749,0,0,.228),near(.093,-.731,.077,.068,.228),
            near(.148,-.704,.082,.067,.228),near(.217,-.68,.072,.062,.225),
            near(.251,-.673,.064,.057,.224),near(.32,-.678,.056,.051,.222),
            near(.454,-.68,.051,.045,.222),near(.67,-.683,.051,.045,.225),
            near(.82,-.691,.058,.052,.23),near(.905,-.696,.075,.061,.233),
            near(.97,-.7,.092,.073,.23),near(1.057,-.699,.095,.073,.23),
            near(1.13,-.697,.082,.067,.232),near(1.278,-.676,.077,.066,.235),
            near(1.41,-.651,.092,.081,.235),near(1.596,-.619,.137,.107,.232),
            near(1.737,-.608,.17,.123,.23),near(1.86,-.627,.196,.137,.217),
            near(2.013,-.674,.253,.144,.222),near(2.266,-.653,.257,.142,.222),
            near(2.415,-.599,.188,.128,.225),near(2.58,-.603,.0,.0,.21)
        ],.072)
        b.ell((-.54,1.795,.222*s),(.12,.15,.104),.046,turn=-13)
        b.ell((-.697+D(1.),.986,.236*s),(.094,.107,.074),.018)
        # Hindquarter, stifle and hock: separate silhouettes on near/far legs.
        b.ell((.735,2.11,s*.219),(.345,.406,.19),.116,turn=14)
        b.ell((.638,1.90,s*.201),(.245,.351,.16),.095,turn=-28)
        dx=.1 if s==1 else -.172
        D=lambda y:dx*np.clip((1.81-y)/1.44,0.,1.)
        b.loft(1,[
            near(.035,.873,0,0,.229),near(.099,.892,.088,.068,.229),near(.159,.91,.081,.066,.225),
            near(.214,.943,.074,.064,.225),near(.246,.947,.069,.056,.222),
            near(.324,.948,.057,.049,.223),near(.501,.958,.053,.046,.223),
            near(.707,.976,.056,.049,.226),near(.891,.99,.063,.054,.226),
            near(.98,.995,.075,.064,.228),near(1.084,.995,.094,.072,.233),
            near(1.153,.988,.099,.075,.235),near(1.23,.934,.102,.079,.236),
            near(1.363,.836,.126,.1,.235),near(1.547,.755,.179,.134,.235),
            near(1.63,.697,.217,.151,.239),near(1.764,.677,.28,.16,.224),
            near(1.94,.732,.31,.16,.217),near(2.144,.754,.294,.148,.22),
            near(2.328,.71,.211,.115,.213),near(2.4,.74,0,0,.181)
        ],.08)
        b.ell((1.036+D(1.165),1.166,.239*s),(.06,.099,.061),.025,turn=8)
        b.ell((.65,1.749,.275*s),(.13,.25,.096),.042,turn=-24)
    b.save('body',17750,12)

def head():
    # Coordinates relative to the skull pivot. Ears, eyes, lash fans and
    # tufts are separate moving elements, attached in local space at runtime.
    g=Sculpt((-.695,-.376,-.23),(.235,.541,.23),.0032)
    g.loft(0,[
        (-.608,-.160,-.160,0),(-.6,-.19,-.137,.045),(-.588,-.20,-.111,.07),
        (-.567,-.209,-.094,.088),(-.534,-.217,-.078,.102),(-.502,-.219,-.064,.099),
        (-.45,-.22,-.049,.09),(-.399,-.209,-.026,.082),(-.344,-.197,.003,.085),
        (-.289,-.188,.045,.087),(-.252,-.182,.085,.095),(-.215,-.183,.129,.114),
        (-.162,-.188,.162,.137),(-.103,-.187,.182,.145),(-.034,-.176,.198,.143),
        (.032,-.141,.186,.131),(.093,-.093,.165,.112),(.128,-.053,.13,.085),
        (.147,.001,.1,.056),(.156,.051,.051,0)
    ],0,aspect=1.025)
    # Central ossicone and slightly angular nasal bridge.
    g.ell((-.212,.122,0),(.078,.062,.071),.028,turn=22)
    g.ell((-.307,.015,0),(.112,.034,.052),.027,turn=34)
    # Lower jaw and upper lip.
    g.ell((-.512,-.201,0),(.075,.052,.079),.018,turn=13)
    g.ell((-.356,-.175,0),(.155,.036,.071),.036,turn=13)
    g.ell((-.576,-.165,0),(.046,.037,.086),.012,turn=13)
    for s in (-1,1):
        # Cheek plane and brow.
        g.ell((-.098,-.055,s*.073),(.145,.118,.074),.025,turn=10)
        g.ell((-.120,.058,s*.121),(.095,.071,.044),.015,turn=-7)
        g.ell((-.129,.099,s*.127),(.083,.029,.045),.016,turn=-1)
        g.ell((-.173,.030,s*.136),(.072,.029,.016),.021,turn=26)
        g.ell((-.215,-.007,s*.109),(.055,.014,.017),.021,turn=25)
        # Tapered tufted ossicones, naturally splayed.
        g.loft(1,[
            (.107,-.048,.02,.025,.060*s),(.137,-.074,.039,.045,.061*s),
            (.178,-.068,.032,.044,.063*s),(.214,-.054,.024,.035,.067*s),
            (.261,-.041,.019,.027,.077*s),(.301,-.038,.018,.026,.087*s),
            (.335,-.042,.022,.03,.095*s),(.37,-.049,.027,.034,.101*s),
            (.392,-.044,.02,.032,.104*s),(.405,-.013,-.013,0,.107*s)
        ],.021)
        # Outer fleshy nostril and inner recessed bowl.
        g.ell((-.535,-.133,s*.081),(.046,.036,.029),.014,turn=-24,tilt=10*s)
        g.ell((-.551,-.136,s*.103),(.039,.015,.022),.005,turn=-20,tilt=18*s,cut=True)
        # Orbital depressions; eyes are articulated separately.
        g.ell((-.127,.066,.165*s),(.055,.040,.026),.005,turn=-5,tilt=7*s,cut=True)
    # Slightly smiling curved groove of the mouth.
    v,(x,y,z)=g.crop((-.67,-.265,-.125),(-.376,-.12,.125))
    groove=-.198+1.00*(x+.56)**2+.035*(x+.56)-.012*np.exp(-((x+.451)/.05)**2)-.003*(np.cos(z*31))
    d=np.sqrt((y-groove)**2+np.maximum(x+.425,0)**2+np.maximum(.055-np.abs(z)-np.minimum(np.maximum(-.483-x,0),.044),0)**2)-.005
    g.fuse(v,d,.003,True)
    g.save('head',13700,10)

if __name__=='__main__':
    args=sys.argv[1:]
    if not args or 'body' in args: body()
    if not args or 'head' in args: head()
