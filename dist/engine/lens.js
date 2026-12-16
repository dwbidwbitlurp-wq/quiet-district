import {localAir,roomAt,smooth} from '../atmosphere/math.js';
import {parkAirWindow,viewVolume,VOLUME_GLSL} from '../atmosphere/volume.js';
// Smooth transitions over several metres prevent exposure jumps at doors.
function balance(position,q) {
  const {x,z}=position;
  const air=localAir(x,z);
  // Anticipate a doorway when looking through it. Extract the camera's
  // forward vector directly: matrixWorld can still describe the last frame.
  const north=q?1-2*(q.x*q.x+q.y*q.y):0;
  const east=q?-2*(q.x*q.z+q.w*q.y):0;
  const alley=Math.max(air.alley,roomAt(x,z,-16.3,-9.6,-7.2,-1.35,1.55)*smooth(.28,.83,north));
  const chapel=Math.max(air.chapel,roomAt(x,z,5.25,9.3,-15.4,-8.6,1.84)*smooth(.26,.88,east));
  const district=Math.max(air.street*.96,alley*.84,
    roomAt(x,z,-23,-7,-20.4,-1.7,4.2)*.75,
    roomAt(x,z,-9,10,-12,14,7)*.53);
  const interior=Math.max(air.hall,chapel*.95);
  return [district,interior,air.park*(1-air.grove),Math.max(air.clearing,air.grove),alley,chapel,air.clearing];
}

/*
 * Optional film path, one fullscreen pass on the balanced profile. The
 * basic path never depends on floating point framebuffer extensions. A tiny, separate bloom pyramid avoids a blur over millions of
 * pixels, and depth-based contact shading does not require a G-buffer.
 */
export const SCREEN_VERTEX = `
varying vec2 vUV;
void main(){
  vUV = position.xy * .5 + .5;
  gl_Position = vec4(position.xy,0.,1.);
}`;

export const BRIGHT_FRAGMENT = `
uniform sampler2D image;
uniform vec2 pixel;
uniform vec2 kneeRange;
varying vec2 vUV;
vec3 highlight(vec2 offset){
  vec3 c = texture2D(image,vUV+offset*pixel).rgb;
  float y = dot(c,vec3(.2126,.7152,.0722));
  float knee = smoothstep(kneeRange.x,kneeRange.y,y);
  return min(c,vec3(3.8))*knee;
}
void main(){
  vec3 light = highlight(vec2(-.9,-.9))+highlight(vec2(-.9,.9))
             + highlight(vec2(.9,-.9))+highlight(vec2(.9,.9));
  gl_FragColor=vec4(light*.25,1.);
}`;

export const BLUR_FRAGMENT = `
uniform sampler2D image;
uniform vec2 axis;
varying vec2 vUV;
void main() {
  vec3 value = texture2D(image,vUV).rgb*.227027;
  vec2 step0 = axis*1.384615;
  vec2 step1 = axis*3.230769;
  value += .316216 * (texture2D(image,vUV+step0).rgb + texture2D(image,vUV-step0).rgb);
  value += .070270 * (texture2D(image,vUV+step1).rgb + texture2D(image,vUV-step1).rgb);
  gl_FragColor=vec4(value,1.);
}`;

export const LENS_FRAGMENT = `
uniform sampler2D image;
uniform sampler2D glow;
uniform sampler2D depthImage;
uniform vec2 pixel;
uniform vec2 nearFar;
uniform vec2 plane;
uniform vec2 viewShift;
uniform mat4 viewToWorld;
uniform vec3 vaporBands;
uniform float bankWindow;
uniform vec4 strength;
uniform vec4 region;
uniform vec4 accent;
uniform vec4 optical;
varying vec2 vUV;

float worldDepth(float d){
  return nearFar.x*nearFar.y/(nearFar.y-d*(nearFar.y-nearFar.x));
}
vec3 eyePosition(vec2 uv,float z) {
  return vec3((uv*2.-1.+viewShift)*z*plane, -z);
}
${VOLUME_GLSL}
#ifndef LIGHTWEIGHT
float blocker(vec3 center, vec3 norm, vec2 offset) {
  vec2 uv=clamp(vUV+offset,vec2(.0001),vec2(.9999));
  float other=worldDepth(texture2D(depthImage,uv).r);
  vec3 v=eyePosition(uv,other)-center;
  float d2=max(dot(v,v),.0001);
  // A sample on the same plane should contribute zero at any camera pitch.
  float angle=dot(v,norm)*inversesqrt(d2);
  return max(0.,angle-.09)*(1.-smoothstep(.006,.43,d2));
}
float ambientContact(vec3 p,vec3 n, float z) {
  float scale=clamp(.17/(max(.1,z)*plane.y*pixel.y),2.8,24.);
  vec2 r=scale*pixel;
  float a=blocker(p,n,r*vec2(.13,.21))+blocker(p,n,r*vec2(-.13,-.21));
  a+=blocker(p,n,r*vec2(-.29,.19))+blocker(p,n,r*vec2(.29,-.19));
  a+=blocker(p,n,r*vec2(.58,.11))+blocker(p,n,r*vec2(-.58,-.11));
  a+=blocker(p,n,r*vec2(.35,-.91))+blocker(p,n,r*vec2(-.35,.91));
  return min(.34,(1.-smoothstep(8.,24.,z))*a*.103);
}
#endif
// A bounded, monotone S-curve. The strength stays below one so the
// shoulder can reveal lettering on bright masonry without flattening it.
float roll(float y,float white,float pivot,float width) {
  float t=y-pivot;
  return y*max(0.,1.-y/white)*t*inversesqrt(t*t+width);
}
// Estimate coverage in perceptual light with four neighbours. Taking
// the root before averaging avoids a fringe from the overcast HDR sky.
// A crossing gradient preserves the edge; isolated glints blend more.
vec3 edgeSignal(vec3 c){return sqrt(max(c,vec3(0.)));}
float metric(vec3 g){return dot(g,vec3(.25,.65,.10));}
vec3 edgeTap(vec2 p){return edgeSignal(texture2D(image,vUV+pixel*p).rgb);}
vec3 softenEdge(vec3 c){
  vec3 center=edgeSignal(c);
  vec3 l=edgeTap(vec2(-1.,0.)),r=edgeTap(vec2(1.,0.));
  vec3 b=edgeTap(vec2(0.,-1.)),t=edgeTap(vec2(0.,1.));
  float cy=metric(center),yl=metric(l),yr=metric(r),yt=metric(t),yb=metric(b);
  float high=max(cy,max(max(yl,yr),max(yt,yb)));
  float low=min(cy,min(min(yl,yr),min(yt,yb)));
  float contrast=max(high-low,.001);
  vec3 avg=(l+r+t+b)*.25;
  float delta=(cy-metric(avg))/contrast;
  float grade=(abs(yl-yr)+abs(yt-yb))/contrast;
  // A diagonal silhouette crosses both axes at once. Estimate its partial
  // coverage without turning a single bright wire into a band of colour.
  float area=mix(0.12,0.466,smoothstep(.014,0.13,contrast));
  area+=0.069*smoothstep(.88,1.88,grade);
  area+=0.068*clamp(delta*3.5,-1.,1.)*smoothstep(.19,.57,contrast);
  float amount=area*smoothstep(0.024,0.33,abs(delta));
  // Approximate the shoulder of the following tone map so a pale gap
  // between two leaves does not light the rest of the canopy.
  amount*=clamp((cy+.5)/(metric(avg)+.5),.44,1.33);
  vec3 light=mix(center,avg,min(.86,amount)*strength.z);
  return light*light;
}
void main(){
  float d=texture2D(depthImage,vUV).r;
  float z=worldDepth(d);
  vec3 color=softenEdge(texture2D(image,vUV).rgb);
  vec3 p=eyePosition(vUV,z);
  #ifndef LIGHTWEIGHT
  vec3 raw=cross(dFdx(p),dFdy(p));
  vec3 n=raw*inversesqrt(max(dot(raw,raw),1.e-14));
  if(dot(n,p)>0.) n=-n;
  // Depth from the opposite side of a wire is not a contact shadow.
  // Normal derivatives remain reliable along a genuinely steep plane,
  // but reject jumps that cross a near silhouette into the far world.
  float stepSize=2.*z*max(plane.x*pixel.x,plane.y*pixel.y);
  float support=1.-smoothstep(3.2,12.,max(abs(dFdx(z)),abs(dFdy(z)))/max(.001,stepSize));
  if(z<24. && support>.002 && strength.x>0.)
    color*=1.-strength.x*support*ambientContact(p,n,z);
  vec3 haze=texture2D(glow,vUV).rgb;
  float halo=1.-accent.w*smoothstep(.35,.76,metric(color));
  vec3 scatter=mix(vec3(1.000,.985,.954),vec3(1.050,.933,.756),accent.y*.83);
  color+=haze*scatter*(strength.y*halo);
  #endif
  // A true low layer over the road and meadow. Reconstruct the world ray
  // instead of sticking a translucent bank to the frame or all far depth.
  // Leave the procedural sky at its own white point; the layer tapers as
  // the ray climbs out of it and ends naturally against the horizon.
  if(d<.9999999){
    vec3 outPoint=(viewToWorld*vec4(p,1.)).xyz;
    float shelter=canopyShelter(outPoint);
    if(shelter>0.)color*=mix(vec3(1.),vec3(.31,.385,.46),shelter);
    if(accent.z>0.)color*=vec3(1.)+vec3(.36,.43,.21)*(accent.z*gladeSunbelt(outPoint));
    vec3 eye=viewToWorld[3].xyz;
    float veiling=worldVeil(eye,outPoint,length(p),vaporBands);
    if(accent.w>0.)veiling+=(1.-veiling)*accent.w*gladeOpening(eye,outPoint);
    if(bankWindow>0.&&veiling>0.)veiling*=1.-.43*bankWindow*parkDryRelief(outPoint);
    if(optical.w>0.) {
      float k=smoothstep(14.,24.,z);
      color=mix(color,optical.rgb,1.-exp(-optical.w*z*z*k));
    }
    if(veiling>0.){
      // The pond's low bank sits below the bright part of the sky.
      // Use shaded radiance and a partial perceptual transfer rather
      // than letting this bank lift every dark tree through the HDR toe.
      // Optical depth remains world-space; keep the backlit arch linear.
      float park=region.z*(1.-accent.w)*(1.-region.y);
      if(park>0.){
        float bankY=mix(viewToWorld[3].y,outPoint.y,.62);
        float shade=park*(1.-smoothstep(2.2,8.7,bankY));
        vec3 vaporColor=VAPOR_COLOR*(1.-.27*shade);
        vec3 scatter=mix(color,vaporColor,veiling);
        vec3 soft=mix(sqrt(max(color,vec3(0.))),sqrt(vaporColor),veiling);
        color=mix(scatter,soft*soft,.80*park);
      }else color=mix(color,VAPOR_COLOR,veiling);
    }
  }
  // Preserve the artist-authored horizon. It is the only depth=1 surface.
  vec3 sky=color;
  gl_FragColor=vec4(color,1.);
  #include <tonemapping_fragment>
  if(d>.9999999)gl_FragColor.rgb=sky;

  #include <colorspace_fragment>
  vec3 c=gl_FragColor.rgb;
  float y=clamp(dot(c,vec3(.2126,.7152,.0722)),0.,1.);
  // Daylight is reflected by pale concrete. Bias the middle of the curve
  // without bleaching the overcast sky or turning black leaves grey.
  float bell=4.*y*(1.-y);
  float mask=bell*smoothstep(.070,.39,y)*(1.-smoothstep(.55,.91,y));
  float falloff=(1.-.32*smoothstep(12.,35.,z))*(1.-smoothstep(50.,110.,z));
  float sunny=roll(y,.941,.159,.010)*.974;
  float brick=roll(y,.886,.153,.0052)*.893;
  float lift=falloff*(mix(sunny,brick,accent.x)*region.x+.039*region.z*mask);
  c+=mix(vec3(1.),c/max(.006,y),lift>0. ? .17 : 1.)*lift;
  c+=region.x*(1.-smoothstep(.12,.62,y))*vec3(.002,.006,.009);
  c=mix(c,vec3(dot(c,vec3(.2126,.7152,.0722))),region.x*.049+region.z*.051);
  // A cool green reflection over water and the warm shadow of old timber.
  c+=bell*region.z*vec3(-.008,.000,.024);
  c+=bell*accent.x*vec3(-.002,.007,.013);
  c*=1.-accent.x*.042*smoothstep(.42,.88,y);
  c*=mix(vec3(1.),vec3(.99,.88,.84),region.y*(1.-smoothstep(.55,.93,y)));
  c*=1.-(.26*region.y+.43*region.w)*(1.-smoothstep(.090,.46,y));
  // Far apertures stay bright; the unlit foreground and the warm near floor
  // retain detail without sharing the window shoulder.
  float roomToe=region.y*(1.-smoothstep(4.5,13.2,z))*(1.-smoothstep(.035,.334,y));
  c*=1.-roomToe*.19;
  c+=mask*region.w*vec3(.091,.096,.038);
  // Backlit leaves read as a silhouette while the pale walls and sky
  // keep their hue. Restrict this to the arbour, not the whole clearing.
  vec2 edge=2.*vUV-1.;
  float ivy=smoothstep(.15,.80,dot(edge,edge));
  c*=1.-accent.z*(.21+.42*ivy)*(1.-smoothstep(.075,.32,y));
  // Backlit blades in the foreground keep their dark side against the
  // opening. Distant trees and the animal retain their own mist and hue.
  float blades=accent.w*(1.-smoothstep(1.04,3.8,z))*(1.-smoothstep(.42,.85,y));
  c*=1.-blades*(.26+.37*ivy);
  c*=mix(vec3(1.),vec3(.976,.99,1.016),blades);
  c*=1.-accent.y*.064;
  // Ease the white point when looking out through an opening. A bounded
  // shoulder protects the detail in dirty glass without clipping the sun.
  float lit=dot(c,vec3(.2126,.7152,.0722));
  float over=max(0.,lit-.705);
  float excess=over*(1.-inversesqrt(1.+over*over*28.));
  c*=1.-region.y*excess/max(.70,lit);
  const vec3 matte=vec3(.995,.94,.88);
  c*=mix(vec3(1.),matte,region.y*(1.-smoothstep(.23,.66,y)));
  c*=1.-region.z*.18*(1.-smoothstep(.14,.41,y));
  float mapped=dot(c,vec3(.2126,.7152,.0722));
  float top=max(c.r,max(c.g,c.b));
  if(top>1.)c=mix(vec3(mapped),c,clamp((1.-mapped)/max(.001,top-mapped),0.,1.));
  // Interleaved quantisation dither, below one display code value. Keep
  // black apertures and the user's optional film-grain setting independent.
  vec3 dither=vec3((fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.);
  gl_FragColor=vec4(clamp(c+dither*smoothstep(.012,.065,mapped),0.,1.),strength.w);
}
`;

// Rotated subpixel pattern for a single, deliberate still. Coordinates
// are in *output* pixels and sum to zero in either direction.
const EXPOSURES=[[-.125,-.375],[.375,-.125],[.125,.375],[-.375,.125]];

function targetSamples(renderer) {
  // A positive MAX_SAMPLES is not sufficient for multisampled float colour.
  // Match the exact colour and depth formats used by the scene target.
  try{
    const gl=renderer.getContext();
    const float=gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA16F,gl.SAMPLES);
    const depth=gl.getInternalformatParameter(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,gl.SAMPLES);
    return [4,2].find(count=>float.includes(count)&&depth.includes(count))||0;
  }catch{return 0;}
}

export function createLens(ctx) {
  const {THREE:T,renderer,camera,scene}=ctx;
  let supported = !ctx.software && renderer.isWebGLRenderer &&
    !!renderer.extensions?.has('EXT_color_buffer_float');
  let active=false, profile=null, triangle;
  const pipelines=new Map();
  function direct(){
    if(ctx.software||!camera?.position||!Number.isFinite(renderer.toneMappingExposure)){
      renderer.render(scene,camera);return;
    }
    const exposure=renderer.toneMappingExposure;
    const [day,inside,park,grove]=balance(camera.position);
    renderer.toneMappingExposure=exposure*(1+.56*day-.07*inside+.16*park-.025*grove);
    try {renderer.render(scene,camera);}
    finally {renderer.toneMappingExposure=exposure;}
  }
  // A preset change does not change a compiled optical program. Keep the
  // two tiny pass configurations warm, but never keep their image/depth
  // buffers when another preset (or direct view) takes over.
  function pipeline(compact) {
    if(pipelines.has(compact))return pipelines.get(compact);
    if(!triangle){
      triangle=new T.BufferGeometry();
      triangle.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
    }
    const camera2D=new T.OrthographicCamera(-1,1,1,-1,0,2);
    const screen=new T.Scene();
    const material=(fragmentShader,uniforms,toneMapped=false)=>new T.ShaderMaterial({
      vertexShader:SCREEN_VERTEX, fragmentShader, uniforms, depthTest:false,depthWrite:false,toneMapped
    });
    const bright=compact?null:material(BRIGHT_FRAGMENT,{
      image:{value:null},pixel:{value:new T.Vector2()},kneeRange:{value:new T.Vector2()}
    });
    const blur=compact?null:material(BLUR_FRAGMENT,{image:{value:null},axis:{value:new T.Vector2()}});
    const result=material(LENS_FRAGMENT,{
      image:{value:null},glow:{value:null},depthImage:{value:null},
      pixel:{value:new T.Vector2()},nearFar:{value:new T.Vector2()},
      plane:{value:new T.Vector2()},viewShift:{value:new T.Vector2()},viewToWorld:{value:camera.matrixWorld},
      vaporBands:{value:new T.Vector3()},bankWindow:{value:0},accent:{value:new T.Vector4()},optical:{value:new T.Vector4()},
      region:{value:new T.Vector4()},strength:{value:new T.Vector4(1,.11,1,1)}
    },true);
    result.blendSrc=T.SrcAlphaFactor;result.blendDst=T.OneMinusSrcAlphaFactor;
    result.blendSrcAlpha=T.OneFactor;result.blendDstAlpha=T.OneMinusSrcAlphaFactor;
    if(compact)result.defines={LIGHTWEIGHT:1};
    const pass=new T.Mesh(triangle,bright||result);
    pass.frustumCulled=false;screen.add(pass);
    const passes={camera2D,screen,pass,bright,blur,result};
    pipelines.set(compact,passes);
    return passes;
  }
  function setup(compact) {
    const {camera2D,screen,pass,bright,blur,result}=pipeline(compact);
    const hdrOpts={
      type:T.HalfFloatType,format:T.RGBAFormat,magFilter:T.LinearFilter,minFilter:T.LinearFilter,
      colorSpace:T.LinearSRGBColorSpace,depthBuffer:false,stencilBuffer:false,
      generateMipmaps:false
    };
    const source=new T.WebGLRenderTarget(1,1,{...hdrOpts,depthBuffer:true});
    source.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
    source.depthTexture.minFilter=T.NearestFilter;source.depthTexture.magFilter=T.NearestFilter;
    const light=compact?null:new T.WebGLRenderTarget(1,1,hdrOpts);
    const scratch=compact?null:new T.WebGLRenderTarget(1,1,hdrOpts);
    const size=new T.Vector2();
    const maxSamples=compact||ctx.mobile?0:targetSamples(renderer);
    let noSample=false,enoughFrames=false,w=0,h=0;
    function inspect(target) {
      renderer.setRenderTarget(target);
      const gl=renderer.getContext();
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) {
        renderer.setRenderTarget(null);
        throw new Error('Видеодрайвер не поддерживает буфер глубины.');
      }
    }
    function run(weight=1,edge=1) {
      renderer.getDrawingBufferSize(size);
      const resized=w!==size.x||h!==size.y;
      // Use hardware coverage only for a bounded desktop buffer. If the
      // requested formats cannot actually resolve here, keep film optics
      // and use its inexpensive edge filter for the rest of the session.
      if(ctx.fps>=52)enoughFrames=true;
      if(ctx.fps>0&&ctx.fps<38&&source.samples)noSample=true;
      const budget=size.x*size.y*maxSamples<=5400000;
      const ask=!noSample&&!ctx.settings.battery&&budget&&(enoughFrames||ctx.mode==='photo')?maxSamples:0;
      if(resized||source.samples!==ask){
        if(!resized)source.dispose();
        source.samples=ask;
        w=size.x;h=size.y;
        source.setSize(w,h);
        try{inspect(source);}
        catch(error){
          if(!source.samples)throw error;
          source.dispose();
          source.samples=0;
          noSample=true;
          inspect(source);
        }
        if(!compact&&resized){
          light.setSize(Math.max(1,w>>2),Math.max(1,h>>2));
          scratch.setSize(light.width,light.height);
          inspect(light);inspect(scratch);
          bright.uniforms.image.value=source.texture;
          bright.uniforms.pixel.value.set(1/w,1/h);
          result.uniforms.glow.value=light.texture;
        }
        result.uniforms.image.value=source.texture;
        result.uniforms.depthImage.value=source.depthTexture;
        result.uniforms.pixel.value.set(1/w,1/h);
      }
      renderer.setRenderTarget(source);
      const [district,inside,park,grove,alley,chapel,clearing]=balance(camera.position,camera.quaternion);
      // Fog mixes in linear HDR here rather than the direct frame's display
      // space. Preserve contrast before the tone mapper compresses the sky.
      const fog=scene.fog;
      const mist=ctx.air?.mist||0;
      const density=fog?.density;
      if(density>0&&fog.color){
        const base=density*(1-.096*district-.055*clearing);
        const near=base*(1-.30*mist);
        const c=fog.color;
        result.uniforms.optical.value.set(c.r,c.g,c.b,base*base-near*near);
        fog.density=near;
      }else result.uniforms.optical.value.w=0;
      try{renderer.render(scene,camera);}
      finally{if(density>0)fog.density=density;}
      if(!compact){
        // Find the softer rim at an ivy opening without lifting the bright
        // sky itself or changing the number of draws and texture taps.
        const scatter=Math.max(mist,alley*.55,chapel*.56,inside*.23);
        bright.uniforms.kneeRange.value.set(.64-.421*scatter,1.37-.48*scatter);
        renderer.setRenderTarget(light);
        pass.material=bright;
        renderer.render(screen,camera2D);
        pass.material=blur;
        blur.uniforms.image.value=light.texture;
        blur.uniforms.axis.value.set(1.43/light.width,0);
        renderer.setRenderTarget(scratch);
        renderer.render(screen,camera2D);
        blur.uniforms.image.value=scratch.texture;
        blur.uniforms.axis.value.set(0,1.43/light.height);
        renderer.setRenderTarget(light);
        renderer.render(screen,camera2D);
      }
      pass.material=result;
      result.uniforms.plane.value.set(
        1/camera.projectionMatrix.elements[0],1/camera.projectionMatrix.elements[5]
      );
      result.uniforms.nearFar.value.set(camera.near,camera.far);
      result.uniforms.viewShift.value.set(camera.projectionMatrix.elements[8],camera.projectionMatrix.elements[9]);
      const vapor=viewVolume(camera.position.z);
      result.uniforms.vaporBands.value.set(vapor.street,vapor.basin,vapor.ravine);
      result.uniforms.bankWindow.value=parkAirWindow(camera.position.x,camera.position.z);

      result.uniforms.region.value.set(district,inside,park,grove);
      result.uniforms.accent.value.set(alley,chapel,clearing,mist);
      result.uniforms.strength.value.set(1,.087+.013*mist,edge*(source.samples?.62:1),weight);
      renderer.setRenderTarget(null);
      if(weight===1){renderer.render(screen,camera2D);return;}
      // Running average of the tone-mapped exposures directly on the
      // output surface. No new framebuffer, copy or CPU readback.
      const clear=renderer.autoClear,blend=result.blending;
      renderer.autoClear=false;
      result.blending=T.CustomBlending;
      try{renderer.render(screen,camera2D);}
      finally{result.blending=blend;renderer.autoClear=clear;}
    }
    function expose(){
      renderer.getDrawingBufferSize(size);
      const pm=camera.projectionMatrix,inv=camera.projectionMatrixInverse;
      const e=pm.elements,cx=e[8],cy=e[9],original=inv.clone();
      try{
        for(let i=0;i<EXPOSURES.length;i++){
          const [dx,dy]=EXPOSURES[i];
          e[8]=cx+2*dx/size.x;e[9]=cy-2*dy/size.y;
          inv.copy(pm).invert();
          run(1/(i+1),.16);
        }
      }finally{
        e[8]=cx;e[9]=cy;inv.copy(original);
      }
    }
    function release(){
      source.dispose();light?.dispose();scratch?.dispose();
      result.uniforms.image.value=result.uniforms.glow.value=result.uniforms.depthImage.value=null;
      if(!compact)bright.uniforms.image.value=blur.uniforms.image.value=null;
    }
    return {run,expose,release,compact,get samples(){return source.samples;}};
  }
  function releaseProfile() {
    profile?.release();
    profile=null;
    active=false;
  }
  function dispose() {
    releaseProfile();
    for(const {bright,blur,result} of pipelines.values()){
      bright?.dispose();blur?.dispose();result.dispose();
    }
    pipelines.clear();
    triangle?.dispose();triangle=null;
  }
  function render(still=false) {
    if(!supported || ctx.quality==='low' || ctx.settings.lens===false) {
      if(profile)releaseProfile();
      direct();
      return;
    }
    try{
      const compact=ctx.quality==='medium';
      if(profile&&profile.compact!==compact)releaseProfile();
      profile??=setup(compact);
      // Four samples are only for an explicitly requested high-quality
      // JPG. Keep previews, low-power and struggling devices single-pass.
      const steady=!(ctx.fps>0&&ctx.fps<20);
      if(still===true&&ctx.mode==='photo'&&!compact&&!ctx.settings.battery&&steady)profile.expose();
      else profile.run();
      active=true;
    } catch (error) {
      console.warn('Отключена дополнительная оптика:',error);
      renderer.setRenderTarget(null);
      dispose();
      supported=false;
      direct();
    }
  }
  return {render,dispose,get active(){return active;},get supported(){return supported;},get samples(){return profile?.samples||0;}};
}
