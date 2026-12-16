/** Horizontal half-angle safely inside the screen. A bearing that fits a
 * laptop can still lie well beyond the right edge of a portrait phone. */
export function arrivalWindow(camera) {
  const scale=camera?.projectionMatrix?.elements[0];
  return scale>0?Math.min(.86,Math.atan(.92/scale)):.86;
}

/** Keep the action under the player's thumb unless it hides the actual
 * clue. The two bands include hysteresis so standing still, head bob and
 * small touches at the threshold do not make a moving target. */
export function liftPrompt(ndc,width,height,raised=false) {
  if(!(width>0&&height>width&&ndc.z>-1&&ndc.z<1))return false;
  const x=ndc.x*width*.5;
  const y=(1-ndc.y)*height*.5;
  if(Math.abs(x)>Math.min(width*.54,174)+(raised?24:0))return false;
  const center=height-200;
  const margin=Math.max(68,Math.min(96,height*.09))+(raised?30:0);
  return y>height*(raised?.515:.55) && y<height+6 && Math.abs(y-center)<margin;
}
