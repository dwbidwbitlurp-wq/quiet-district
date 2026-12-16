/*
 * The atlas uses world metres directly (SVG y is scene z). Detail mode
 * changes the viewBox, never raster scales, so field notes remain sharp.
 */
const bounds={left:-35,right:35,top:-73,bottom:41};
const overview=[bounds.left,bounds.top,bounds.right-bounds.left,bounds.bottom-bounds.top];
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi));
const mid=([x,z,w,h])=>({x:x+w/2,z:z+h/2});

export function atlasFrame(width,height,focus=null,clearance=58) {
  const scale=Math.min(width/overview[2],height/overview[3]);
  if(!focus||!(scale>0))return {box:overview.slice(),scale:scale>0?scale:1};
  // Legible labels even on a 320 px landscape screen. Leave enough room
  // north of the park to reveal it from under the floating controls.
  const px=Math.max(6.3,scale*1.72),top=bounds.top-clearance/px;
  const w=Math.min(width/px,overview[2]),h=Math.min(height/px,bounds.bottom-top);
  const x=clamp(focus.x-w/2,bounds.left,bounds.right-w);
  const z=clamp(focus.z-h/2,top,bounds.bottom-h);
  return {box:[x,z,w,h],scale:px};
}

export function atlasDrag(frame,dx,dy){
  const c=mid(frame.box);
  return {x:c.x-dx/frame.scale,z:c.z-dy/frame.scale};
}

/** Drag only in detail mode. Otherwise preserve portrait journal scrolling. */
export function createViewport({plan,zoom,locate,position}){
  let anchor=null,frame=null,drag=null,swallowClick=false;
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;
  const setLabel=(button,label)=>{
    button.setAttribute('aria-label',label);
    button.title=label;
  };
  function render(){
    const b=plan.getBoundingClientRect();
    if(anchor&&(!b.width||!b.height))return;
    const inset=anchor?Math.max(58,zoom.getBoundingClientRect().bottom-b.top+6):0;
    frame=atlasFrame(b.width,b.height,anchor,inset);
    if(anchor)anchor=mid(frame.box);
    const value=frame.box.map(v=>+v.toFixed(5)).join(' ');
    if(plan.getAttribute('viewBox')!==value)plan.setAttribute('viewBox',value);
  }
  function resize(){
    if(!anchor)return;
    cancelDrag();render();
  }
  function setFocus(next){
    const wasZoomed=!!anchor;
    anchor=next;
    if(!!anchor!==wasZoomed){
      plan.classList.toggle('qd-detail',!!anchor);
      zoom.classList.toggle('qd-zoomed',!!anchor);
      locate.hidden=!anchor;
      setLabel(zoom,anchor?'Показать весь район':'Увеличить карту');
    }
    render();
  }
  function toggle(){cancelDrag();setFocus(anchor?null:position());}
  function center(){cancelDrag();setFocus(position());}
  function onKey(e){
    if(!anchor)return;
    if(e.key==='Home')center();
    else{
      const dx=e.key==='ArrowRight'?-1:e.key==='ArrowLeft'?1:0;
      const dz=e.key==='ArrowDown'?-1:e.key==='ArrowUp'?1:0;
      if(!dx&&!dz)return;
      const [, ,w,h]=frame.box;
      setFocus(atlasDrag(frame,dx*w*frame.scale*.2,dz*h*frame.scale*.2));
    }
    e.preventDefault();e.stopPropagation();
  }
  function down(e){
    if(!anchor||drag||e.button!==0||e.isPrimary===false)return;
    swallowClick=false;
    // Capture on the actual pin (or path), not the SVG: a short tap
    // must still reach the selected pin's normal click handler.
    const element=e.target;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,element,active:false};
    element.setPointerCapture?.(drag.id);
  }
  function move(e){
    if(!drag||drag.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.active&&dx*dx+dy*dy<25)return;
    if(!drag.active){
      drag.active=true;swallowClick=true;
      plan.classList.add('qd-dragging');
    }
    drag.x=e.clientX;drag.y=e.clientY;
    setFocus(atlasDrag(frame,dx,dy));
  }
  function cancelDrag(e){
    if(!drag||(e&&drag.id!==e.pointerId))return;
    const last=drag;drag=null;
    plan.classList.remove('qd-dragging');
    if(last.element.hasPointerCapture?.(last.id))last.element.releasePointerCapture(last.id);
  }
  function blockDragClick(e){
    if(!swallowClick)return;
    swallowClick=false;e.preventDefault();e.stopPropagation();
  }
  function reset(){
    cancelDrag();swallowClick=false;
    if(anchor)setFocus(null);
  }
  setLabel(zoom,'Увеличить карту');
  setLabel(locate,'Показать, где я');
  zoom.addEventListener('click',toggle);
  locate.addEventListener('click',center);
  zoom.addEventListener('keydown',onKey);
  locate.addEventListener('keydown',onKey);
  plan.addEventListener('pointerdown',down);
  plan.addEventListener('pointermove',move);
  for(const name of ['pointerup','pointercancel','lostpointercapture'])plan.addEventListener(name,cancelDrag);
  plan.addEventListener('click',blockDragClick,true);
  if(observer)observer.observe(plan);
  else window.addEventListener('resize',resize);
  return {
    reset,
    focus(item){if(anchor&&item){cancelDrag();setFocus({x:item.x,z:item.z});}},
    // The local controls and their listeners leave the DOM with the dialog.
    destroy(){reset();observer?.disconnect();if(!observer)window.removeEventListener('resize',resize);}
  };
}
