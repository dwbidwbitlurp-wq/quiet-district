// Small, readable silhouettes break up the horizontal rhythm of the road.
import {PI,TAU,rng,tint,tile,mix,lerpColor} from './forge.js';
import {sign} from './architecture.js';
import {streetClutter} from './street-clutter.js';
import {aabb,localToWorld} from './layout.js';
const iron=0x383c39;

function bin(b,r,x,z,yaw){
  // Slightly tapered, battered steel hopper with separate black moulded lids.
  const forest=0x7f8a77, dark=0x424845;
  const {width,depth}=aabb(x,z,1.942,1.29,yaw);
  b.area(x,z,width,depth,{source:'hopper'});
  b.at(x,.006,z,yaw,()=>{
    b.decal(1,0,.033,0,3.073,2.29);
    b.decal(0,-.044,.036,0,2.216,1.622);
    const rim=0x626e61;
    for(const dir of [0,PI]){
      b.at(0,0,0,dir,()=>{
        const sheet=(u,h,offset=0)=>{
          const dent=dir?-.044*Math.sin(PI*h)*(1-u*u):
            -.071*Math.exp(-((u-.198)**2*8.6+(h-.361)**2*13.4))*(1-u*u)*Math.sin(PI*h);
          return [u*(.86+.146*h),.148+h*1.11,.552+h*.154+dent+offset];
        };
        const tones=(u,h)=>lerpColor(lerpColor(0x424942,0x616454,(u+1)*.5),
          lerpColor(forest,0xadad98,(u+1)*.5),h);
        const us=[-1,-.656,-.43,.04,.353,.74,1],vs=[0,.18,.486,.828,1];
        for(let i=1;i<us.length;i++)for(let j=1;j<vs.length;j++){
          const uv=[[us[i-1],vs[j-1]],[us[i],vs[j-1]],[us[i],vs[j]],[us[i-1],vs[j]]];
          const p=uv.map(([u,v])=>sheet(u,v));
          b.face('metal',uv.map(([u,v])=>tones(u,v)),p,
            p.map(([x,y])=>[x/2.15+(dir?.471:0),y/2.15+(dir?.732:0)]));
        }
        if(!dir){
          // A bent strip of galvanised metal closes a previous split. Keep
          // the rivets clear of the two welded ribs underneath the creeper.
          const patch=(u,h,offset=.013)=>sheet(u,h,offset);
          b.face('metal',[0xafa785,0x928e73,0xdbd6b8,0xe6e0bf,0xe4d6be],[
            patch(-.952,.097),patch(-.683,.097),patch(-.677,.87),
            patch(-.77,.934,.032),patch(-.958,.902)]);
          for(const u of [-.918,-.726])for(const h of [.153,.842]){
            const [px,py,pz]=patch(u,h,.032);
            b.box('flat',0x584833,px,py,pz,.023,.022,.018,29);
          }
        }
        b.box('metal',rim,0,1.242,.709,2.088,.085,.081);
        b.box('metal',0xada691,0,1.278,.747,2.033,.018,.019,17);
        // Washed paint clings to the lip. The sides of the bearing plates
        // still show bright metal where the lid scrapes the enamel.
        for(const x of [-.806,-.574,.546,.808]){
          b.box('flat',0x9b947e,x,1.237,.752,.032,.031,.013,17);
        }
        for(const side of [-1,1]){
          b.beam('metal',0x6a6d5f,[side*.854,.176,.559],[side*1.004,1.235,.705],.084,.062);
          b.beam('metal',0x656c61,[side*.552,.26,.582],[side*.652,1.145,.696],.062,.051);
          b.at(side*.772,.074,.457,.176*side,()=>{
            b.tube('flat',0x20231d,[-.04,0,0],[.04,0,0],.082,.082,8,true);
            b.box('metal',0x554f3d,0,.046,0,.104,.113,.09);
          });
        }
        b.box('metal',0x87795f,0,.221,.579,1.804,.089,.073);
        b.at(0,.708,.641,0,()=>{
          b.pane('ribbon',0x8c8167,-.371,.077,.003,.441,.755,tile(13));
          b.pane('ribbon',0x786852,.221,.137,.005,.775,.72,tile(6));
          if(!dir)sign(b,10,.222,.124,.006,.492,.253,0xd1c4a0,null);
          else{
            b.box('metal',0x9d8e74,.028,.107,.005,.668,.275,.032,31);
            b.pane('plate',0xe8dfc7,.028,.107,.023,.656,.264,tile(12));
            b.pane('ribbon',0xc6b899,-.332,-.119,.024,.241,.326,tile(0));
          }
        },.138);
      });
    }
    for(const side of [-1,1]){
      b.at(0,0,0,side*PI*.5,()=>{
        const tones=side<0?[0x8a8269,0xaaa384,0xe2dfc0,0xdedbc3]:[0x54534f,0x73684e,0x8c9579,0xaaa183];
        b.face('metal',tones,[[-.55,.148,.86],[.55,.148,.86],[.711,1.258,1.007],[-.711,1.258,1.007]],null,side<0?1.24:1);
        b.box('metal',rim,0,1.251,1.013,1.493,.078,.073);
        b.box('metal',0x6e6f56,0,.814,1.012,1.247,.241,.179,61);
        b.box('flat',0x2a2e27,0,.825,1.108,1.097,.134,.019,1);
        for(const q of [-1,1]){
          b.box('metal',0x8c7758,q*.598,.822,1.098,.089,.279,.062);
          b.box('metal',0xae9b79,q*.583,.938,1.124,.083,.061,.014,17);
          b.beam('metal',0x767352,[q*.414,.226,.903],[q*.547,1.172,1.028],.061,.072);
        }
      });
    }
    for(const x of [-.853,-.179,.183,.856]){
      b.box('metal',0x82775c,x,1.342,-.73,.112,.206,.066,31);
      b.box('flat',0xc4b491,x,1.276,-.772,.034,.033,.019,3);
    }
    b.floor('flat',0x171b17,0,1.23,0,2.017,1.408);
    b.tube('metal',0x5c513e,[-1.04,1.423,-.714],[1.044,1.423,-.714],.041,.041,8);
    for(const side of [-1,1]){
      const pitch=side<0?.075:.112;
      b.at(.512*side,1.413,-.715,0,()=>{
        const contour=[-.497,-.451,-.217,0,.217,.451,.497];
        const stations=[.025,.072,.258,.64,1.205,1.447,1.48];
        const at=(x,z)=>[x,.009+.06*Math.sin(PI*z/1.49)*(1-(x/.502)**2)-
          (side===1?.061*Math.exp(-((x+.116)**2*49+(z-1.11)**2*26)):0),z];
        for(let i=1;i<contour.length;i++)for(let j=1;j<stations.length;j++){
          const x=contour[i-1],u=contour[i],z=stations[j-1],v=stations[j];
          b.face('metal',tint(dark,r(.908,1.087)),[at(x,v),at(u,v),at(u,z),at(x,z)]);
        }
        for(const x of [-.491,.491])for(let j=1;j<stations.length;j++){
          const a=at(x,stations[j-1]),f=at(x,stations[j]);
          b.beam('flat',tint(dark,.84),a,f,.028,.052,false);
        }
        for(let i=0;i<5;i++){
          const xx=(i-2)*.173;
          const rail=[.103,.38,.776,1.125,1.358];
          const q=z=>{const p=at(xx,z);p[1]+=.024;return p;};
          const tone=tint(0x555a50,r(.88,1.07));
          for(let k=1;k<rail.length;k++)b.beam('flat',tone,q(rail[k-1]),q(rail[k]),.057,.029,false);
        }
        b.box('flat',0x373c35,0,-.013,1.463,.978,.086,.059);
        b.beam('flat',0x303530,[-.14,.043,1.469],[-.124,.068,1.533],.031,.033);
        b.beam('flat',0x303530,[.14,.043,1.469],[.121,.068,1.533],.031,.033);
        b.tube('flat',0x45483d,[-.126,.067,1.533],[.124,.067,1.533],.019,.019,7,true);
      },pitch);
    }
    // Vines grow up from a gap between the lids, not through the steel body.
    b.ivy(-.49,1.428,.775,1.021,.739,0,1,1.48);
    b.ivy(-1.049,1.458,-.212,.989,.507,-1,0,1.137);
    b.ivy(.851,1.47,-.776,.64,.936,0,-1,1.37);
    b.grass(-.429,1.373,.218,.961,.84,.182,.65);
    const c=b.point(-.492,1.373,.245);
    b.veg({type:'bush',x:c[0],y:c[1],z:c[2],height:.321,radius:.688,density:.91});
    b.grass(-.817,.01,.685,1.027,1.107,.351,1.35);
    b.grass(.814,.01,-.338,1.265,1.487,.27,1.21);
  });
}
function lamp(b,r,x,z,yaw,h=4.46,lean=.15,ground=.074){
  const trunk=0x595b50;
  b.area(x,z,.288,.288,{source:'lamp'});
  b.at(x,ground,z,yaw,()=>{
    b.decal(0,0,.018,0,.991,.911);
    b.box('metal',iron,0,.052,0,.403,.105,.405);
    for(const s of [-1,1])for(const q of [-1,1]){
      const x=s*.133,z=q*.133;
      b.tube('metal',0x7e7460,[x,.101,z],[x,.123,z],.024,.021,6,true);
      b.tube('metal',0x686452,[x,.122,z],[x,.131,z],.013,.011,5,true);
    }
    b.tube('metal',0x555348,[0,.081,0],[0,.641,0],.153,.111,10);
    b.tube('metal',0x595448,[0,.631,0],[0,.709,0],.135,.121,10);
    b.tube('metal',trunk,[0,.664,0],[lean,h,0],.092,.056,10);
    for(const a of [.026,.197,.704,.875,.986]){
      const px=lean*a,py=mix(.664,h,a);
      b.tube('metal',0x48473a,[px,py,0],[px,py+.057,0],.098-.025*a,.098-.025*a,9,true);
    }
    b.pane('marks',0xada18d,.006,.407,.144,.146,.219,tile(0));
    // Bent gooseneck and a brace form one tapering continuous arm.
    let tail=[lean,h,0];
    const main=z>20,reach=main?2.548:2.352;
    const rise=main?2.146:1.766,arc=main?1.826:2.819;
    const curve=t=>[lean+reach*t*t+.271*t*(1-t),h+arc*t*(1-t)+rise*t*t,-.297*t*t];
    for(let i=1;i<=12;i++){
      const t=i/12,tip=curve(t);
      b.tube('metal',trunk,tail,tip,.059-.019*(t-1/12),.059-.019*t,8,false);
      tail=tip;
    }
    b.tube('metal',iron,[lean-.026,h-.433,0],curve(5/12),.025,.023,6,true);
    b.at(...tail,.15,()=>{
      b.oval('metal',0x4d5049,.313,.031,0,.418,.113,.158,11,5);
      b.oval('glass',0xa3a59b,.368,-.047,0,.317,.091,.143,10,5);
      b.box('flat',iron,.327,-.006,0,.668,.021,.263,15);
      b.box('metal',0x68665c,-.038,.017,0,.151,.117,.127);
    },0,main?.361:.276);
    b.grass(-.063,.004,.117,.584,.886,.248,.72);
  });
}
function hydrant(b,x,z){
  const red=0x9d5035,cap=0x6a462f;
  b.area(x,z,.415,.314,{source:'hydrant',sight:false});
  b.at(x,.075,z,-.69,()=>{
    b.decal(0,0,.009,0,.98,.79);
    b.tube('metal',red,[0,0,0],[0,.711,0],.123,.133,10);
    for(const [y,r] of [[.055,.186],[.252,.155],[.676,.173]]){
      b.tube('metal',tint(red,.71),[0,y-.029,0],[0,y+.031,0],r,r,10);
    }
    b.oval('metal',red,0,.721,0,.146,.139,.149,12,6);
    for(let i=0;i<6;i++){
      const a=i/6*TAU,x=.131*Math.cos(a),z=.131*Math.sin(a);
      b.tube('metal',tint(red,.75),[x,.681,z],[x,.723,z],.017,.015,5,true);
    }
    b.tube('metal',cap,[0,.846,0],[0,.881,0],.046,.044,6);
    for(const side of [-1,1]){
      b.tube('metal',red,[side*.089,.456,0],[side*.217,.456,0],.091,.084,9);
      b.tube('metal',cap,[side*.188,.456,0],[side*.241,.456,0],.09,.092,9);
      b.tube('metal',0x68513b,[side*.242,.456,0],[side*.267,.456,0],.036,.037,6);
    }
    b.tube('metal',red,[0,.469,.076],[0,.469,.216],.11,.102,10);
    b.tube('metal',cap,[0,.469,.186],[0,.469,.238],.113,.113,10);
    b.tube('metal',iron,[0,.469,.236],[0,.469,.274],.045,.042,6);
    b.grass(-.04,0,-.064,.836,.726,.279,1.093);
  });
}
function crossing(b,x,z){
  b.area(x,z,.15,.15,{source:'signpost'});
  b.at(x,.012,z,-.378,()=>{
    b.decal(0,0,.011,0,.531,.632);
    b.tube('metal',0x5b4b37,[0,-.029,0],[0,.087,0],.118,.085,7);
    b.tube('metal',0x686963,[0,0,0],[0,.69,0],.053,.052,7);
    b.tube('metal',0x544d37,[0,.592,0],[0,.66,0],.069,.065,7);
    b.at(0,.631,0,0,()=>{
      b.tube('metal',0x77796f,[0,0,0],[0,2.751,0],.045,.037,7);
      b.tube('metal',0xa5987e,[0,1.847,.043],[0,1.847,.108],.457,.457,8,true,PI/8);
      // The stop sign has a real octagonal edge. An alpha-cut rectangular
      // quad would leave detached flecks of old paint outside the metal.
      const oct=[],paint=[];
      for(let j=0;j<8;j++){
        const t=PI/8+TAU*j/8,c=Math.cos(t),s=Math.sin(t);
        oct.push([.451*c,1.847+.451*s,.112]);
        paint.push([.875+c*.11767,.375+s*.12302]);
      }
      b.face('sign',0xe3dec7,oct,paint);
      for(const q of [-1,1])b.tube('metal',0x91896e,[0,1.847+q*.272,.11],[0,1.847+q*.272,.125],.014,.011,6);
      const blade=(index,y,yaw,w,h)=>b.at(0,y,0,yaw,()=>{
        b.box('metal',0x59665b,0,0,0,w+.022,h+.022,.084);
        for(const angle of [0,PI])b.at(0,0,0,angle,()=>{
          b.pane('sign',0xdddcc3,0,0,.046,w,h,tile(index));
        });
      });
      blade(13,2.491,.057,1.24,.249);
      blade(6,2.779,PI*.504,.971,.249);
    },.063,.127);
  });
}
export function furniture(b){
  const r=rng(87031);
  b.section('street-furniture',()=>{
    bin(b,r,3.174,23.398,.207);
    lamp(b,r,-5.931,24.316,.03,3.837,-.125);
    lamp(b,r,5.879,10.049,PI+.183,4.731,-.053);
    lamp(b,r,-5.484,-5.437,-.35,4.24,.314,.03);
    hydrant(b,5.876,19.671);
    crossing(b,5.386,.517);
    streetClutter(b);
    // Grass survives in the tyre ruts but leaves an open ribbon of pavement.
    b.grass(-2.282,.021,25.886,1.827,1.431,.321,1.43);
    b.grass(-1.681,.018,22.129,1.698,3.052,.357,1.427);
    b.grass(-2.631,.016,27.767,.871,1.391,.441,1.28);
    b.grass(-1.036,.022,21.417,1.241,1.502,.327,1.188);
    b.grass(1.191,.019,29.073,.953,1.662,.214,1.27);
    b.veg({type:'grass',x:1.757,y:.015,z:27.699,width:1.452,depth:2.177,height:.315,density:1.21,flowers:.57});
    b.veg({type:'grass',x:-3.187,y:.031,z:28.375,width:1.222,depth:1.012,height:.355,density:1.07,flowers:.391});
  },true);
}
