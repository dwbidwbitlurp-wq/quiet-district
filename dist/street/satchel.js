import {PI,TAU,rng,smooth,tint,tile} from './forge.js';

// The backpack is the only yellow object in the side passage. It is not a
// billboard: the bent hook, open side pocket and notebook can all be circled.
export function schoolbag(b) {
  const x=-15.35,y=1.20,z=-12.50;
  const r=rng(6138);
  const ochre=0xedbf60,thread=0xf5df96,rim=0x8c5229,strap=0x463523,web=0x755130;
  b.section('schoolbag',()=>{
    b.at(x,y,z,PI*.5,()=>{
      // Rail fixed in the old foundry fence, eye and S-hook.
      b.tube('metal',0x655948,[0,.472,-.65],[0,.472,-.046],.024,.022,8);
      b.tube('metal',0x97866a,[0,.472,-.104],[0,.348,-.104],.009,.010,7);
      b.tube('metal',0x726247,[0,.348,-.104],[0,.346,.019],.01,.01,7);
      b.tube('metal',0x88816c,[0,.346,.019],[0,.397,.036],.01,.013,7);
      b.at(.009,0,-.013,.09,()=>{
        const loop=(path,c,width,deep)=>{
          for(let k=1;k<path.length;k++)b.beam('canvas',c,path[k-1],path[k],width,deep);
        };
        // The loop is still caught on the hook, but the shoulders no
        // longer carry equal tension. Fold the outer gusset toward the sewn
        // back strap and let the opposite lower corner carry the weight.
        // Keep the front pocket, badge and exposed notebook where they are.
        const loadCloth=(p,co,si)=>{
          const [x,y,z]=p;
          const shoulder=smooth(.099,.205,y)*(1-smooth(.242,.291,y));
          const base=1-smooth(-.233,-.146,y);
          const side=smooth(.44,.91,Math.abs(co));
          const back=smooth(.05,.81,si);
          const pull=Math.max(0,-co)*shoulder*(.72+.28*back);
          const give=Math.max(0,co)*shoulder*side;
          const slump=Math.max(0,-co)*base*side;
          const pinch=back*side*Math.exp(-(((y-.111)/.083)**2))*(.55+.45*Math.sin(co*11.+y*49.));
          return [x+.019*pull-.015*give-.017*slump,
            y+.025*pull-.023*give-.019*slump,
            z+.023*pull*back+.013*pinch-.013*give*(1-back)];
        };
        // Layered canvas body, sewn around a curved gusset.
        const shell=(rows,n,exponent,weighted=false)=>{
          const field=[];
          for(let h=0;h<rows.length;h++){
            const [yy,w,d,offset,color]=rows[h];
            const line=Array.from({length:n},(_,i)=>{
              const a=TAU*i/n, si=Math.sin(a),co=Math.cos(a);
              const f=t=>Math.sign(t)*Math.pow(Math.abs(t),exponent);
              const p=[f(co)*w+r(-.002,.002),yy+r(-.002,.002),offset-f(si)*d+r(-.003,.003)];
              return weighted?loadCloth(p,co,si):p;
            });
            if(h){
              const prev=field.at(-1),last=rows[h-1][4];
              for(let i=0;i<n;i++){
                const k=(i+1)%n,f=r(1.039,1.132);
                const u0=i/n*2,u1=(i+1)/n*2,v0=(rows[h-1][0]+.31)*1.76,v1=(yy+.31)*1.76;
                b.face('canvas',[last,last,color,color],[prev[i],prev[k],line[k],line[i]],
                  [[u0,v0],[u1,v0],[u1,v1],[u0,v1]],f);
              }
            }
            field.push(line);
          }
          b.face('canvas',rows.at(-1)[4],field.at(-1));
          b.face('canvas',rows[0][4],[...field[0]].reverse());
          return field;
        };
        shell([
          [-.281,.178,.095,-.004,0x563925],[-.256,.216,.119,-.006,0x865434],
          [-.186,.227,.137,-.002,0xb27735],[-.169,.223,.139,.002,0x815022],
          [-.16,.221,.141,.003,0xe2a648],[-.045,.217,.132,.007,0xeca94b],
          [.039,.213,.134,.003,ochre],[.117,.208,.132,-.001,0xf2bd56],
          [.173,.201,.128,-.003,0xf5c862],[.223,.185,.115,-.009,0xeeb252],
          [.262,.157,.102,-.019,0xdfa64d],
          [.29,.086,.073,-.025,0xe5b760]
        ],22,.587,true);
        // One shoulder strap draws taut, the other has enough slack to
        // slide out toward the fence and hang below the buckle.
        for(const s of [-1,1]){
          const slack=s>0;
          const anchor=[s*.083,.241,-.056],heel=[s*.166,-.221,-.067];
          loop(slack?[anchor,[.137,.194,-.181],[.204,.069,-.248],[.219,-.097,-.268],
            [.186,-.228,-.21],heel]:[anchor,[-.144,.203,-.166],[-.181,.097,-.226],[-.196,-.083,-.235],
            [-.172,-.205,-.192],heel],web,.041,.018);
          loop(slack?[[.215,-.112,-.266],[.18,-.269,-.219],[.199,-.311,-.211]]:
            [[-.192,-.111,-.233],[-.157,-.253,-.189],[-.149,-.282,-.191]],strap,.019,.009);
          b.box('flat',0x393126,slack?.189:-.171,slack?-.206:-.177,slack?-.213:-.194,.061,.038,.023);
        }
        loop([[-.073,.245,-.065],[-.066,.329,-.049],[-.03,.371,-.037],
          [.035,.37,-.037],[.084,.32,-.058],[.082,.243,-.064]],web,.025,.014);
        // Half-open front pocket, zipper tape and label.
        shell([[-.214,.132,.029,.127,0x94562c],[-.178,.177,.055,.139,0xc17a31],
          [-.054,.175,.057,.14,0xe2a63b],[-.016,.158,.053,.141,0xe9aa3e],
          [.009,.145,.05,.139,0x654425],[.018,.133,.035,.133,0xd18931]],18,.489);
        // Raised nylon zipper follows the distorted cloth. A gap left by
        // the slider folds into the pocket; the sewn-in repairs aren't just
        // marks painted over a vertical front plate.
        const zipper=x=>[x,-.011-.588*x*x+.019*x,.197+.007*(1-(x/.145)**2)];
        const tape=Array.from({length:9},(_,i)=>zipper((i-4)*.0345));
        loop(tape,rim,.016,.009);
        for(let k=-14;k<=14;k++){
          const [x,y,z]=zipper(k*.0097);
          b.box('flat',k%3?tint(thread,.72):tint(thread,.94),x,y+(k%2?.0021:-.0021),z+.006,.0054,.0032,.0047,17);
        }
        b.box('metal',0x91845d,...zipper(-.093).map((v,i)=>v+(i===2?.007:0)),.018,.015,.013);
        b.at(-.093,-.012,.216,0,()=>{
          for(const d of [-1,1])b.box('metal',0x8c7c53,d*.006,-.022,0,.005,.033,.004);
          b.box('metal',0x948960,0,-.038,0,.018,.009,.006);
          b.box('canvas',0x804d2b,0,-.063,.004,.014,.049,.004);
        },-.116,-.18);
        // A stitched leather badge with the mountains visible from the park.
        b.at(.012,.123,.143,0,()=>{
          b.box('canvas',0x986637,0,0,-.004,.126,.061,.014);
          b.pane('flat',0x5b4632,0,0,.0036,.112,.048);
          b.face('flat',0xd88d40,[[-.042,-.011,.005],[.009,-.011,.005],[-.018,.018,.005]]);
          b.face('flat',0xe4c786,[[-.008,-.011,.005],[.041,-.011,.005],[.022,.012,.005]]);
          b.tube('flat',0xeab14f,[.002,.01,.004],[.002,.01,.0054],.006,.006,8,true);
          for(const side of [-1,1])for(let i=0;i<11;i++)
            b.pane('flat',0xebbf75,(i-5)*.0103,.026*side,.0041,.0049,.0019);
        },-.061,-.023);
        for(const s of [-1,1]){
          loop([[s*.113,.248,.076],[s*.173,.189,.104],[s*.196,.13,.099],
            [s*.208,.044,.094],[s*.211,-.113,.088]],rim,.009,.009);
          b.box('canvas',web,s*.125,-.155,.196,.033,.116,.008);
          b.box('flat',0x372b21,s*.125,-.13,.205,.045,.043,.011);
          b.box('metal',0xbd965b,s*.125,-.127,.211,.028,.021,.006);
          b.box('flat',0x4d402b,s*.125,-.127,.215,.019,.011,.002);
          for(let i=0;i<7;i++){
            b.pane('flat',0xe2b76d,s*.113,-.155-.008*i,.201,.0019,.004);
            b.pane('flat',0xe2b76d,s*.137,-.155-.008*i,.201,.0019,.004);
          }
        }
        // A little hand-sewn repair across the worn corner and loose ends
        // lifted off the gusset read only up close. Keep the clue's mustard
        // silhouette clear from the street.
        for(let j=0;j<7;j++){
          const y=-.188+j*.0128,x=.139+(j%3)*.008;
          const d=.007+r(-.002,.003),z=.183+(j%2)*.003;
          b.face('flat',tint(thread,r(.56,.81)),[[x-d,y-.002,z],[x+d,y+.005,z+.001],
            [x+d-.002,y+.007,z+.002],[x-d-.001,y,z]]);
        }
        for(let j=0;j<5;j++){
          const x=.146+j*.008,y=-.208+(j%3)*.007,z=.173-j*.004;
          b.beam('flat',tint(thread,r(.55,.83)),[x,y,z],[x+.009,y-.024,z+.008],.00095,.0011,false);
        }
        // Folded school notebook, a tiny animal drawing and a frayed ribbon.
        b.at(-.235,.004,.068,-.431,()=>{
          b.box('flat',0x637052,0,.032,0,.142,.239,.027);
          b.box('flat',0xede2c5,.015,.05,.019,.16,.221,.012);
          b.pane('marks',0xffffff,.013,.055,.026,.153,.212,tile(12));
          for(let k=0;k<8;k++)b.box('flat',0x67583e,-.071,.029*k-.05,.023,.019,.006,.02);
          b.box('canvas',0xbd832d,0,-.111,.048,.167,.134,.057);
          b.box('canvas',0x694825,0,-.044,.076,.17,.014,.017);
          for(let i=0;i<8;i++)b.pane('flat',0xcda864,(i-3.5)*.018,-.044,.085,.011,.0019);
        },-.08,.21);
        b.at(.211,.039,.022,.78,()=>{
          b.tube('flat',0x5c786c,[0,-.21,0],[0,.003,0],.053,.052,10);
          b.tube('flat',0x7d8f78,[0,.003,0],[0,.046,0],.052,.025,10);
          b.tube('flat',0x4c3a2a,[0,.046,0],[0,.072,0],.028,.028,8);
          b.box('canvas',0xbd822e,0,-.147,.042,.119,.133,.045);
          b.box('canvas',0x6a4621,0,-.085,.067,.12,.012,.012);
          b.tube('metal',0xaa9e78,[0,.046,0],[0,.051,0],.029,.029,9,false);
          b.tube('canvas',0x979a75,[0,-.064,0],[0,-.018,0],.054,.054,10,false);
        });
      },-.02,-.082);
    });
  },true,39);
  b.area(x-.213,z,.61,.66);
  b.ctx.interactables.push({
    id:'alley',x,y,z,radius:2.86,lookCos:.23,
    label:'Заглянуть в рюкзак',
    action:()=>b.ctx.collect('alley')
  });
}
