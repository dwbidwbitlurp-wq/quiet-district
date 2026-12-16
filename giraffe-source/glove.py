"""The explorer's stitched, repaired gardening glove. Original offline model.
Coordinates in metres: +Y points towards fingertips, +Z is the open palm.
"""
import json
import sys
import numpy as np
from pathlib import Path
from sculpt import Sculpt
from pack import packed

ROOT=Path(__file__).parent.resolve()
OUT=ROOT/'work'
DIST=ROOT.parent/'dist'/'assets'/'giraffe'

# Palm knuckle start, axial length, x at base, x at tip, padding radius,
# inward curl near fingertip, and off-plane displacement at the knuckle.
FINGERS=[
 (.073,.084,-.033,-.0548,.0100,.0340,.0036),
 (.081,.096,-.0128,-.0254,.0109,.0245,-.0012),
 (.084,.105,.0084,.0063,.0115,.0201,-.0024),
 (.080,.099,.0305,.0410,.0114,.0246,.0019)
]


def center(x0,x1,z0,curl,t):
    return x0+(x1-x0)*(t+.1*t*(1-t)), z0+curl*(.26*t+.74*t**2.5)


def sculpt():
    glove=Sculpt((-.087,-.071,-.042),(.11,.214,.078),.00103)
    # A shallow cup, broadening towards the metacarpals and tapering over
    # the wrist. The gauntlet disappears below the rolled coat sleeve.
    def cup(y,t,w):
        k=np.clip((y-.01)/.08,0.,1.)
        return t,w-.22*k*(t*t-.33)
    glove.loft(1,[
        (-.052, .000, .000,.000,.000),
        (-.048,-.034, .034,.020,.001),
        (-.041,-.040, .040,.025,.001),
        (-.026,-.036, .037,.022,.002),
        (-.015,-.034, .035,.021,.001),
        (-.006,-.035, .036,.021,.001),
        ( .010,-.036, .037,.020,.000),
        ( .026,-.037, .039,.019,.000),
        ( .043,-.040, .041,.018,-.0005),
        ( .063,-.042, .043,.016,-.001),
        ( .077,-.042, .043,.014,-.002),
        ( .084,-.037, .041,.012,-.002),
        ( .091,-.029, .036,.010,-.003),
        ( .098,-.017, .024,.006,-.002),
        ( .101, .006, .006,.000,-.002)
    ],0,warp=cup,aspect=1.35)
    # Glove padding over thenar and hypothenar muscles, with a folded thumb
    # joint, cuff binding and reinforcement at the base of the palm.
    glove.ell(( .019,.038,.012),(.021,.038,.014),.008,turn=-24,roll=5)
    glove.ell((-.022,.033,.011),(.015,.033,.011),.009,turn=7)
    glove.ell((-.006,.072,.010),(.032,.014,.006),.008,turn=10)
    glove.ell(( .031,.019,.001),(.008,.025,.015),.006,turn=-6)
    glove.ell(( .037,.046,.006),(.016,.033,.017),.009,turn=-32,roll=9)
    glove.ell((-.017,.03,-.014),(.020,.032,.006),.008,turn=9)
    glove.loft(1,[
        (-.032,-.036,.036,.022,.001),(-.030,-.038,.039,.023,.001),
        (-.026,-.038,.039,.024,.001),(-.022,-.037,.038,.024,.001),
        (-.018,-.036,.037,.023,.001),(-.016,-.033,.035,.021,.001)
    ],.0026,aspect=1.29)
    for i,(base,length,x0,x1,r,curl,z0) in enumerate(FINGERS):
        rings=[]
        # A soft cap over the fingertip; narrow valleys follow the leather
        # on the insides of the joints, not under each whole finger.
        for t,rx,rz in [
            (-.13,0,0),(-.09,.86,.75),(.01,1.05,1.08),
            (.15,.988,1.025),(.265,.967,.988),(.33,.965,.973),
            (.385,1.01,1.012),(.43,.949,.962),(.50,.917,.931),
            (.61,.872,.93),(.695,.888,.946),(.73,.861,.91),
            (.79,.863,.947),(.87,.833,.920),(.91,.820,.874),
            (.95,.712,.772),(.98,.478,.549),(1,0,0)]:
            x,z=center(x0,x1,z0,curl,max(0,t))
            y=base+t*length
            rings.append((y,x-r*rx,x+r*rx,r*rz,z))
        glove.loft(1,rings,.0056,aspect=1.105)
        # A small pad on each fingertip and a padded knuckle at its root.
        x,z=center(x0,x1,z0,curl,.841)
        glove.ell((x,base+length*.841,z+.0053),(.72*r,.112*length,.0059),.0032,
                  turn=(x0-x1)*270,roll=curl*920)
        glove.ell((x0,base+.003,z0+.0082),(.0095,.014,.0060),.0058,turn=2)
        glove.ell((x0,base-.009,z0-.009),(.0100,.019,.0047),.0060,turn=3)
    # The thumb is set forwards and slightly across the palm.
    glove.loft(1,[
        (.020,.024,.024,0,.005),(.026,.015,.039,.011,.008),
        (.036,.020,.049,.015,.011),(.052,.031,.062,.015,.016),
        (.061,.042,.070,.014,.019),(.067,.048,.075,.0135,.022),
        (.077,.053,.079,.0134,.025),(.083,.055,.0798,.0128,.028),
        (.092,.057,.080,.0128,.031),(.101,.058,.079,.0124,.036),
        (.109,.059,.078,.0104,.039),(.113,.061,.075,.008,.040),
        (.116,.068,.068,0,.041)
    ],.0087,aspect=1.11)
    glove.ell((.066,.099,.043),(.009,.014,.0065),.0042,turn=-8,roll=21)
    glove.save('glove',7100,10)


def pack_glove():
    src=['// Original glove surfaces. Layout matches the giraffe geometry codec.']
    for name in ['glove','gloveLite']:
        raw=np.load(OUT/f'{name}-uv.npz')
        meta=packed(raw['p'],raw['n'],raw['uv'],raw['f'])
        src.append(f'export const {name} = '+ json.dumps(meta,separators=(',',':'))+';')
    tmp=OUT/'glove-surface.js'
    tmp.write_text('\n'.join(src)+'\n')
    tmp.replace(DIST/'glove-surface.js')


if __name__=='__main__':
    args=sys.argv[1:]
    if 'sculpt' in args:sculpt()
    if 'pack' in args:pack_glove()

