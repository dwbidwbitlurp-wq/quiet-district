/*
 * A fixed refresh cap should not turn into 20 FPS on 60 Hz panels or 24
 * on 120 Hz panels. Keep deadlines in display time (not callback counts),
 * carry sub-frame remainders and discard debt after an inactive tab.
 */
export function frameLimit(ctx) {
  const economical=ctx.software||ctx.settings.battery;
  if(ctx.mode==='title')return economical?15:30;
  if(economical)return 30;
  return ctx.mobile?60:120;
}
export function resolutionTarget(ctx) {
  if(ctx.software||ctx.settings.battery)return 28;
  // A phone browser may cap all tabs at 30 Hz. Don't continuously reduce
  // resolution if it is meeting that budget exactly.
  return ctx.mobile?37:52;
}
export function createPacer() {
  let last,deadline,hz=0;
  function reset(){last=undefined;deadline=undefined;hz=0;}
  function step(now,limit,force=false) {
    if(!Number.isFinite(now)||!Number.isFinite(limit)||!(limit>0))return 0;
    const interval=1000/limit;
    if(force||last===undefined||now<last||limit!==hz){
      const dt=force||last===undefined||now<=last?1:now-last;
      last=now;deadline=now+interval;hz=limit;
      return dt;
    }
    if(now+.85<deadline||now===last)return 0;
    const elapsed=now-last;
    last=now;
    deadline+=interval;
    if(deadline<now+.35)deadline=now+interval;
    return elapsed;
  }
  return {step,reset};
}
