/** Native dialogs on modern browsers, with a deliberately small fallback
 * for embedded mobile engines that do not yet implement showModal(). */
const stack=[];
function intercept(e) {
  const panel=stack[stack.length-1];
  if(!panel)return;
  if(e.type==='keydown'){
    if(e.key==='Escape'){
      e.preventDefault();e.stopImmediatePropagation();
      if(panel.dispatchEvent(new Event('cancel',{cancelable:true})))hideModal(panel);
      return;
    }
    if(e.key==='Tab'){
      const controls=[...panel.querySelectorAll('button:not(:disabled),a[href],input,select')]
        .filter(el=>el.getClientRects().length);
      const selected=controls.indexOf(panel.ownerDocument.activeElement);
      if(controls.length){
        const index=selected<0?0:(selected+(e.shiftKey?-1:1)+controls.length)%controls.length;
        controls[index].focus();
      }
      e.preventDefault();e.stopImmediatePropagation();
      return;
    }
  }
  if(!panel.contains(e.target)){e.stopImmediatePropagation();e.preventDefault();}
}
const events=['pointerdown','click','keydown','contextmenu'];
export function showModal(panel) {
  if(panel.open||panel.hasAttribute('open'))return;
  if(typeof panel.showModal==='function'){panel.showModal();return;}
  panel.setAttribute('open','');
  panel.classList.add('inset-modal');
  panel.style.zIndex=String(1000+stack.length);
  if(!stack.length) for(const key of events)panel.ownerDocument.addEventListener(key,intercept,true);
  stack.push(panel);
  const target=panel.querySelector('[autofocus],button:not(:disabled),a[href]');
  target?.focus({preventScroll:true});
}
export function hideModal(panel) {
  if(typeof panel.close==='function'){panel.close();return;}
  if(!panel.hasAttribute('open'))return;
  panel.removeAttribute('open');
  panel.classList.remove('inset-modal');
  const index=stack.indexOf(panel);
  if(index>=0)stack.splice(index,1);
  if(!stack.length)for(const key of events)panel.ownerDocument.removeEventListener(key,intercept,true);
  panel.dispatchEvent(new Event('close'));
}
