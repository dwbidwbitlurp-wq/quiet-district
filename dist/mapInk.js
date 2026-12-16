import {CAR_PLOTS,COLLISION_BUILDINGS,PATHS,PUDDLES} from './street/layout.js';
import {pondPoint} from './street/terrain.js';
import {FOOTBRIDGE} from './street/footbridge.js';

const n=v=>Number(v.toFixed(2));
const pts=points=>points.map(([x,z])=>n(x)+','+n(z)).join(' ');
const box=(x,z,w,d,attr='')=>'<rect x="'+n(x)+'" y="'+n(z)+'" width="'+n(w)+'" height="'+n(d)+'" '+attr+'/>';
const path=(d,attr='')=>'<path d="'+d+'" '+attr+'/>';
const place=(x,z,r=0)=>'translate('+n(x)+' '+n(z)+') rotate('+n(r)+')';
const label=(x,z,title,anchor='middle')=>'<text x="'+n(x)+'" y="'+n(z)+'" text-anchor="'+anchor+'">'+title+'</text>';
const treeClusters=[
  [-29,-65,4.2,15],[-19.8,-68,4,10],[-3,-68,4.5,8],[9,-66,4,10],[28,-65,4,11],
  [27,-51,5,12],[26,-26.5,4,9],[-30,-33,3,7],[-18,-35,2.1,8],
  [-2,-43.1,2.6,4],[12,-34,3,6],[-29,-52,3.8,8],[-14,-42,2,4]
];
function trees() {
  let seed=217782;
  function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  let ink='';
  for(const [x,z,r,count] of treeClusters) {
    for(let i=0;i<count;i++){
      const u=x+(rand()-.5)*r*3.1, v=z+(rand()-.5)*r*2;
      const s=.45+rand()*.84;
      ink+='<use href="#qd-elm" transform="'+place(u,v,rand()*360)+' scale('+n(s)+')" opacity="'+n(.46+rand()*.48)+'"/>';
    }
  }
  return ink;
}
function buildings(){
  let marks='';
  for(const [x0,x1,z0,z1] of COLLISION_BUILDINGS){
    marks+=box(x0,z0,x1-x0,z1-z0,'fill="#6b7469" stroke="#adb2a2" stroke-width=".34"');
    marks+=box(x0+.3,z0+.3,x1-x0-.6,z1-z0-.6,'fill="url(#qd-hatch)"');
  }
  const door='fill="none" stroke="#e1dec8" stroke-width=".57" stroke-linecap="round"';
  const pillar='fill="#8d9181" stroke="#d4d7bf" stroke-width=".26"';
  const partitions='fill="none" stroke="#a2a795" stroke-width=".29"';
  marks+=box(-19,-33,15,14,'fill="#515c51"')+box(6,-20,24,16,'fill="#515c51"');
  // The derelict glasshouse has four open doors, not an impassable block.
  marks+=box(4,-31,11,9,'fill="#4b6559"')+
    path('M4 -27.61V-31H8.35M10.65 -31H15V-27.61M15 -25.39V-22H10.65M8.35 -22H4V-25.39',door);
  for(const [x,z,w,d] of [[5.1,-24.6,2.8,1.56],[11.3,-24.6,2.6,1.56],[5.1,-29.85,2.6,1.74],[11.7,-28.76,1.2,.72]])
    marks+=box(x,z,w,d,'fill="#83917c" stroke="#b4c39f" stroke-width=".2"');
  marks+=path('M-16.6 -33H-19V-19H-14.8M-11.2 -19H-4V-22M-4 -26V-33H-8.2',door);
  marks+=path('M6 -14V-20H20M24 -20H30V-4H6V-10',door);
  marks+=path('M-17.5 -31.5h8M-17.5 -30.6h8M-17.5 -29.7h5M7.5 -16.8H27M7.5 -7.2H27M26 -16.6V-7.4',partitions);
  for(let x=10;x<25;x+=3.5) {
    marks+=box(x,-17.35,.7,.9,pillar)+box(x,-7.55,.7,.9,pillar);
    marks+=path('M'+x+' -15.6v2.3M'+x+' -10.7v2.3',partitions);
  }
  for(const s of [-1,1]) {
    const d=s<0?'h-23':'h23';
    for(const z of [8.6,17.1,26.8,34.4])marks+=path('M'+(s*8)+' '+z+d,partitions);
    marks+=path('M'+(s*14)+' 1v37M'+(s*24)+' 1v37',partitions);
  }
  return marks;
}
function water() {
  // Same outline as the 3D shore, sampling the narrow western inlet more
  // densely. A smooth ellipse here would strand the bridge on dry paper.
  const contour=[];
  for(let t=0;t<Math.PI*2;t+=t>=2.76&&t<3.08?.009:.038)contour.push(pondPoint(t));
  let marks=path('M'+pts(contour)+'Z','fill="#4e7473" stroke="#8dafaa" stroke-width=".34"');
  for(const p of PUDDLES){
    if(p.pond)continue;
    marks+='<ellipse transform="'+place(p.x,p.z,-p.yaw*180/Math.PI)+'" rx="'+n(p.w/2)+'" ry="'+n(p.d/2)+'" fill="#709397" opacity=".62"/>';
  }
  marks+=path('M-19 -52h3m-1 1h2M-12.5 -54.6h5m-4 1.1h1.7M-12 -49.6h4.8','stroke="#9abbb3" stroke-width=".3" opacity=".74"');
  const {x,z,yaw,half,curb}=FOOTBRIDGE;
  return marks+'<g transform="'+place(x,z,-yaw*180/Math.PI)+'">'+
    box(-curb,-half,curb*2,half*2,'fill="#a9a48d" stroke="#5d655b" stroke-width=".22"')+
    path('M-'+curb+' -3.88v7.76M'+curb+' -3.88v7.76','stroke="#ece1c3" stroke-width=".46"')+
    path('M-.85 -2h1.7M-.85 0h1.7M-.85 2h1.7','stroke="#756e5f" stroke-width=".26"')+'</g>';
}
function cars(){
  return CAR_PLOTS.map(({x,z,yaw,w,d,type})=>
    '<g transform="'+place(x,z,-yaw*180/Math.PI)+'">'+
      box(-w/2,-d/2,w,d,'rx=".36" fill="#343f3b" stroke="#b3b39e" stroke-width=".21"')+
      box(-w*.38,-d*.28,w*.76,d*(type==='van'?.62:.5),'rx=".18" fill="#7c877b"')+
      path('M'+n(-w*.34)+' '+n(d*.32)+'h'+n(w*.68),'stroke="#a2aea0" stroke-width=".25"')+'</g>'
  ).join('');
}

let base='';
export function surveyBase(){
  if(base)return base;
  const routes=PATHS.map(({width,points})=>'<polyline points="'+pts(points)+'" fill="none" stroke="#848973" opacity=".8" stroke-width="'+n(width)+'" stroke-linecap="round" stroke-linejoin="round"/>').join('');
  base=[
    '<defs>',
    '<pattern id="qd-hatch" width="1.8" height="1.8" patternUnits="userSpaceOnUse" patternTransform="rotate(-32)"><path d="M.6 0v1.8" stroke="#303b37" stroke-width=".39" opacity=".7"/></pattern>',
    '<pattern id="qd-survey" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M0 10V0H10" fill="none" stroke="#f0ebce" stroke-width=".2" opacity=".27"/><path d="M0 1V0H1M0 9v1h1M9 10h1V9M9 0h1v1" fill="none" stroke="#f0ebce" opacity=".32" stroke-width=".26"/></pattern>',
    '<g id="qd-elm" stroke="#9ead90" stroke-width=".24" fill="#394e41">',
      '<path d="M-1.65 -.6Q-2.1 -2 -.8 -2Q.3 -2.8 1.5 -1.3Q2.7 -.4 1.8 .7Q2 2 .7 2Q-.1 2.8 -1.1 1.8Q-2.6 1 -1.65 -.6Z"/>',
      '<path d="M-1.2 -1L1 1M-1 1.2L.9 -.9M-.1 -1.5L.1 1.7" fill="none" opacity=".65"/>',
    '</g>',
    '<clipPath id="qd-district"><rect x="-32" y="-70" width="64" height="108"/></clipPath>',
    '<linearGradient id="qd-paper" x2="0.07" y2="1"><stop stop-color="#455843"/><stop offset=".56" stop-color="#424f46"/><stop offset="1" stop-color="#3d4943"/></linearGradient>',
    '</defs>',
    '<g clip-path="url(#qd-district)">',
    box(-32,-70,64,108,'fill="url(#qd-paper)"'),
    trees(),routes,
    path('M-8 39V1H-30V-4H-16V-19H-10V-4H-6V-22H6V-4H32V1H8V39Z','fill="#555f55"'),
    path('M-5.38 38V1M5.38 38V1M-5.38 -4V-21M5.38 -4V-21M-28 1H-8M8 1H31','stroke="#9da798" fill="none" stroke-width=".25"'),
    path('M0 39V-19','stroke="#c1bba1" fill="none" stroke-width=".23" stroke-dasharray="2.25 1.6"'),
    water(),buildings(),cars(),
    box(-14.94,-47.08,1.72,4.32,'fill="#93816b" stroke="#bdaf91" stroke-width=".25"'),
    path('M-14.86 -46.5h1.58M-14.86 -45.8h1.58M-14.86 -45.1h1.58M-14.86 -44.4h1.58M-14.86 -43.7h1.58','stroke="#4a5143" stroke-width=".18"'),
    box(-32,-70,64,108,'fill="url(#qd-survey)"'),
    '</g>',
    box(-32,-70,64,108,'fill="none" stroke="#a1ad95" stroke-width=".28"'),
    path('M-32 -67V-70H-29M29 -70H32V-67M-32 35V38H-29M29 38H32V35','fill="none" stroke="#d7ddc7" stroke-width=".44"'),
    '<g class="qd-map-labels">',
      label(1,-59,'ПАРК'),label(-20,-24.5,'ДОМ','end'),label(12.4,-5.7,'ЧАСОВНЯ','start'),
      '<g transform="translate(-13 19) rotate(-90)">'+label(0,0,'ГЛАВНАЯ УЛИЦА')+'</g>',
      label(-17,-6.8,'ПЕРЕУЛОК','end'),
      label(16,-26,'ОРАНЖЕРЕЯ','start'),
      '<g class="qd-sketch-notes">'+label(-24.4,-45,'МОСТ','start')+label(-12.2,-44,'НАСТИЛ','start')+'</g>',
    '</g>',
    '<g transform="translate(24 -60)" fill="#e2e4cf" stroke="#e2e4cf" stroke-width=".32">',
      '<path d="M0 -3.4L-1.75 2.7L0 1.15L1.75 2.7Z" fill="none"/><path d="M0 -3.4V1.15L-1.75 2.7Z"/>',
      '<text font-size="3.1" font-weight="700" text-anchor="middle" stroke="none" y="-4.8">С</text>',
    '</g>',
    '<g transform="translate(16.5 31.7)" fill="#e2e4cf"><path d="M0 0v1.2h10V0M5 0v1.2" stroke="#e2e4cf" stroke-width=".43" fill="none"/><text x="5" y="-1.12" font-size="2.9" text-anchor="middle" font-weight="700">10 м</text></g>'
  ].join('');
  return base;
}

export function marker(x,z,id,selected,found,walkTo=false) {
  const icon = walkTo ? '<path d="M0 -1.72 1.46 1.06H-1.46Z" stroke="currentColor" stroke-width=".58" stroke-linejoin="round" fill="none"/>'
    : found
    ? '<path d="M-1.8 -.1L-.46 1.26L1.9 -1.35" fill="none" stroke="currentColor" stroke-width=".9" stroke-linecap="round" stroke-linejoin="round"/>'
    : '<circle fill="currentColor" r=".97"/>';
  return '<g class="qd-map-pin'+(selected?' picked':'')+(found?' found':'')+(walkTo?' walk':'')+'" data-place="'+id+'" transform="'+place(x,z)+'">'+
    '<circle class="qd-pin-hit" r="5.6" fill="transparent"/>'+
    (selected?'<circle r="4.25" fill="none" stroke="#f5d485" stroke-width=".35"/>':'')+
    '<circle class="qd-pin-ring" r="2.8" stroke-width=".5"/>'+icon+'</g>';
}

export function bearing(position,yaw) {
  return '<g class="qd-player" transform="'+place(position.x,position.z,-yaw*180/Math.PI)+'">'+
    '<circle r="3.2" fill="#203936" stroke="#a5efea" stroke-width=".4"/>'+
    path('M0 -2.6L-1.84 1.85L0 1.07L1.84 1.85Z','fill="#c9fffb" stroke="#b6e4df" stroke-width=".24"')+'</g>';
}

export function trail(route){
  if(!route||route.length<2)return '';
  const shape='M'+pts(route.map(p=>[p.x,p.z]));
  return '<g class="qd-trail" fill="none" stroke-linecap="round" stroke-linejoin="round">'+
    path(shape,'stroke="#24322d" stroke-width="1.28" opacity=".78"')+
    path(shape,'stroke="#f5cc73" stroke-width=".62" stroke-dasharray="1.2 1.25"')+'</g>';
}
