// Standard Gamepad API layout only. Unknown devices retain mouse/touch controls
// rather than accidentally treating a flight stick or steering wheel as a pad.
const finite=x=>Number.isFinite(x)?Math.max(-1,Math.min(1,x)):0;
const pressed=b=>b?.pressed===true || (Number.isFinite(b?.value)&&b.value>.64);
const empty=()=>({right:0,forward:0,turn:0,tilt:0,run:false});

export function radialStick(x,y,deadZone=.17,curve=1.16){
  x=finite(x);y=finite(y);
  const radius=Math.hypot(x,y);
  if(radius<=deadZone)return [0,0];
  const power=Math.pow((Math.min(radius,1)-deadZone)/(1-deadZone),curve)/radius;
  return [x*power,y*power];
}

export function padAction(mode,edge){
  if(mode==='play'){
    for(const [button,action] of [[9,'pause'],[8,'journal'],[0,'interact'],[1,'crouch'],[2,'flashlight'],[3,'photo']])
      if(edge(button))return action;
    return null;
  }
  if(mode==='title'||mode==='pause'){
    if(edge(12))return 'menuUp';
    if(edge(13))return 'menuDown';
    if(edge(0))return 'menuChoose';
    if(mode==='pause'&&(edge(1)||edge(9)))return 'back';
  }
  if(mode==='journal'){
    if(edge(1)||edge(8)||edge(9))return 'back';
    if(edge(12)||edge(14))return 'menuUp';
    if(edge(13)||edge(15))return 'menuDown';
    if(edge(0))return 'menuChoose';
    if(edge(2))return 'mapGuide';
  }
  if(mode==='clue'){
    if(edge(8))return 'journal';
    if(edge(0)||edge(1)||edge(9))return 'back';
  }
  if(mode==='finale'){
    if(edge(0))return 'menuChoose';
    if(edge(1)||edge(9))return 'back';
  }
  if(mode==='photo'){
    if(edge(1)||edge(9))return 'back';
    if(edge(0))return 'capture';
  }
  if((mode==='settings'||mode==='help'||mode==='confirm')&&(edge(1)||edge(9)))return 'back';
  return null;
}

export function createGamepad(getPads){
  let active=null,arms=false,last=[],state=empty(),nextProbe=0;
  function reset(){
    arms=false;last=[];state=empty();
  }
  function reconnect(){active=null;nextProbe=0;reset();}
  function poll(now,mode,settings){
    if(active==null&&now<nextProbe)return null;
    let pads;
    try {pads=getPads()||[];}catch {pads=[];}
    const pad=(active==null?null:pads[active])||Array.from(pads).find(item=>item?.connected&&item.mapping==='standard');
    if(!pad?.connected||pad.mapping!=='standard'){
      active=null;nextProbe=now+450;reset();return null;
    }
    if(pad.index!==active){reset();active=pad.index;}
    const move=radialStick(pad.axes?.[0],pad.axes?.[1]);
    const look=radialStick(pad.axes?.[2],pad.axes?.[3],.19,1.30);
    const buttons=Array.from(pad.buttons||[],pressed);
    const neutral=move[0]===0&&move[1]===0&&look[0]===0&&look[1]===0&&!buttons.some(Boolean);
    // Connecting a held pad, leaving a menu, and focus loss all require
    // an ordinary release before movement or an interaction can resume.
    if(!arms){if(neutral)arms=true;last=buttons;state=empty();return null;}
    const edge=i=>buttons[i]&&!last[i];
    const gain=(settings.sensitivity??100)/100;
    const play=mode==='play',photo=mode==='photo';
    state=play||photo?{
      right:play?move[0]:0,forward:play?-move[1]:0,
      turn:-look[0]*gain,tilt:look[1]*gain*(settings.invertY?1:-1),run:play&&!!buttons[10]
    }:empty();
    const action=buttons.some((down,i)=>down&&!last[i])?padAction(mode,edge):null;
    last=buttons;
    return action;
  }
  return {poll,reset,reconnect,maskMotion:()=>{state=empty();},sample:()=>state,get connected(){return active!=null;}};
}
