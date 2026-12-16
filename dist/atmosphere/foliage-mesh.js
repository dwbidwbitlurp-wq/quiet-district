import {clamp} from './math.js';
import {GUTTER, SPRITE, paintFoliage} from './atlas.js';
import {indexBin} from './visibility.js';
import {brushVertex} from './brush.js';

const QUAD=[0,1,2,2,1,3];
const CELL=20;
const colorscale=2.2;

// Dense, static batches. The camera gets finer detail nearby by changing one
// index count per cell, never by rebuilding geometry or moving any obstacles.
class Cards {
  constructor(streamed=false) {
    this.count=0;
    this.indices=[[],[],[]];
    this.bins=streamed?new Map():null;
    this.capacity=0;
    this.reserve(180);
  }
  reserve(n) {
    if(n<=this.capacity)return;
    const grow=(old,Class,stride)=>{
      const v=new Class(n*4*stride);
      if(old)v.set(old);
      return v;
    };
    this.xyz=grow(this.xyz,Float32Array,3);
    this.rgb=grow(this.rgb,Uint8Array,3);
    this.nrm=grow(this.nrm,Int8Array,3);
    this.uv=grow(this.uv,Uint16Array,2);
    this.flex=grow(this.flex,Uint8Array,1);
    this.capacity=n;
  }
  push(tile,x,y,z, ux,uy,uz,vx,vy,vz, brightness,lod, opts) {
    if(this.count===this.capacity)this.reserve(this.capacity*2);
    const base=4*this.count++;
    const indices=this.bins?indexBin(this.bins,x+vx*.5,z+vz*.5,lod):this.indices[lod];
    for(let i=0;i<6;i++)indices.push(base+QUAD[i]);
    const cx=tile%4,cy=3-Math.floor(tile/4);
    const tint=opts.tint, flip=opts.flip;
    const nx=opts.nx||0,ny=opts.ny??1,nz=opts.nz||0;
    const wrap=opts.wrap ? opts.wrap/(Math.sqrt(ux*ux+uy*uy+uz*uz)||1):0;
    // Keep an elevated plant's breeze but do not treat it as underfoot
    // vegetation. Both renderers reserve flex > .09 for brush pressure.
    const raised=y>.15&&!opts.hanging&&tile!==SPRITE.lime&&tile!==SPRITE.oak;
    const wind=Math.min(opts.wind??.25,raised?.08:1);
    const root=tile<=SPRITE.daisies?(opts.root??.61):
      tile===SPRITE.reeds||tile===SPRITE.nettles||tile===SPRITE.fern?.74:1;
    let wx=0,wy=0,wz=0;
    if(opts.warp){
      wx=uy*vz-uz*vy;wy=uz*vx-ux*vz;wz=ux*vy-uy*vx;
      const bend=opts.warp/(Math.hypot(wx,wy,wz)||1);
      wx*=bend;wy*=bend;wz*=bend;
    }
    for(let i=0;i<4;i++){
      const left=(i&1)===0, up=i>1;
      const side=left?-.5:.5, h=up?1:0;
      const spread=side*(up?1:root);
      const a=base+i, b=a*3;
      // A folded blade has real depth at the two loose corners, not a
      // planar decal. The two triangles share a diagonal through the rib.
      const bend=(left!==up)?0:(up?1:.32);
      this.xyz[b]=x+ux*spread+vx*h+wx*bend;
      this.xyz[b+1]=Math.max(opts.minY??-Infinity,y+uy*spread+vy*h+wy*bend);
      this.xyz[b+2]=z+uz*spread+vz*h+wz*bend;
      // Smooth a spray into its neighbours rather than lighting each leaf
      // cluster like a flat sheet. Normals are baked, not evaluated per frame.
      const rx=nx+wrap*(ux*side+vx*(h-.5))-wx*side;
      const ry=ny+wrap*.64*(uy*side+vy*(h-.5))-wy*side;
      const rz=nz+wrap*(uz*side+vz*(h-.5))-wz*side;
      const nl=127/(Math.sqrt(rx*rx+ry*ry+rz*rz)||1);
      this.nrm[b]=Math.round(rx*nl);
      this.nrm[b+1]=Math.round(ry*nl);
      this.nrm[b+2]=Math.round(rz*nl);
      // The ground-facing end of each clump bakes its local occlusion in.
      const value=brightness*(up?(opts.top??1):(opts.bottom??.68))*(255/colorscale);
      this.rgb[b]=clamp(Math.round(value*(tint?.[0]??1)),0,255);
      this.rgb[b+1]=clamp(Math.round(value*(tint?.[1]??1)),0,255);
      this.rgb[b+2]=clamp(Math.round(value*(tint?.[2]??1)),0,255);
      this.uv[a*2]=Math.round((cx+((left!==!!flip)?GUTTER:1-GUTTER))*16383.75);
      this.uv[a*2+1]=Math.round((cy+(up?1-GUTTER:GUTTER))*16383.75);
      this.flex[a]=Math.round(clamp(wind*(opts.hanging?(1-h):h))*255);
    }
  }
  geometry(T) {
    const n=this.count;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(this.xyz.slice(0,n*12),3));
    g.setAttribute('color',new T.BufferAttribute(this.rgb.slice(0,n*12),3,true));
    g.setAttribute('normal',new T.BufferAttribute(this.nrm.slice(0,n*12),3,true));
    g.setAttribute('uv',new T.BufferAttribute(this.uv.slice(0,n*8),2,true));
    g.setAttribute('flex',new T.BufferAttribute(this.flex.slice(0,n*4),1,true));
    g.computeBoundingSphere();
    g.boundingSphere.radius+=.13;
    if(this.bins)return {g,bins:this.bins};
    const ix=n*4>=65535?new Uint32Array(6*n):new Uint16Array(6*n);
    const levels=[];
    let at=0;
    for(const part of this.indices){
      ix.set(part,at); at+=part.length; levels.push(at);
    }
    g.setIndex(new T.BufferAttribute(ix,1));
    return {g,levels};
  }
}
function leafMaterial(T,map,time,brush) {
  const mat=new T.MeshLambertMaterial({
    map,side:T.DoubleSide,alphaTest:.32,alphaToCoverage:true,
    vertexColors:true,transparent:false,depthWrite:true
  });
  mat.name='Листва · мягкое просвечивание';
  mat.color.setRGB(colorscale,colorscale,colorscale);
  mat.customProgramCacheKey=()=> 'quiet-leaves-r7';
  // Leaves are thin. Using the same slowly varying upward normal on both
  // sides gives a diffuse, transmissive reading, not black card backs.
  mat.onBeforeCompile=(shader)=>{
    shader.uniforms.windTime=time;
    shader.uniforms.brushTrail=brush.uniform;
    shader.vertexShader=brushVertex+'attribute float flex;\nuniform float windTime;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`
        #include <begin_vertex>
        float phase = position.x*.57 + position.z*.74 + position.y*.11;
        float gust = sin(phase+windTime*.93) + .36*sin(phase*2.1+windTime*2.38);
        transformed.x += flex*(gust*.084+.023);
        transformed.z -= flex*gust*.037;
        // Only the top edge of an upright plant can fold. In particular
        // the free ends of the hanging vines must not stretch to the floor.
        vec2 dFoot=position.xz-cameraPosition.xz;
        float distance2=dot(dFoot,dFoot);
        if(flex>.09 && position.y>.045 && position.y<2.22 && normal.y>.58 &&
            distance2<8. && fract(uv.y*4.)>.5){
          float force=min(1.,flex*2.22)*(1.-smoothstep(.76,1.6,position.y));
          vec3 touch=footPressure(position.xz,force);
          transformed.xz+=touch.xz;
          transformed.y-=min(.31,.43*position.y)*touch.y;
          // Taller stems part around the shoulders, including when
          // crouched. Keep the same pressure profile while taking a photo.
          if(position.y>.84){
            float contact=1.-smoothstep(.24,2.42,distance2);
            float bend=max(0.,position.y-.67*cameraPosition.y);
            bend*=smoothstep(.86,1.18,position.y)*brushTrail.w;
            transformed.y=min(transformed.y,position.y-bend*contact);
          }
        }
      `);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        // A broad spray seen edge-on should break up into small leaflets,
        // not become a bright spear. Use the actual face here; the smooth
        // outward normals are for light only. The first two tiles in row
        // two are the tree silhouettes, not the vines or the grass.
        vec3 axisX=dFdx(vViewPosition),axisY=dFdy(vViewPosition);
        if(vMapUv.x<.5 && vMapUv.y>.5 && vMapUv.y<.75){
          vec3 plane=cross(axisX,axisY);
          float facing=dot(plane,vViewPosition);
          vec2 offset=fract(vMapUv*4.)-.5;
          float edge=.19*(.36+1.68*dot(offset,offset)+.22*diffuseColor.g);
          edge*=max(1.e-19,dot(plane,plane)*dot(vViewPosition,vViewPosition));
          diffuseColor.a*=smoothstep(edge*.21,edge,facing*facing);
        }
      `)
      .replace('#include <alphatest_fragment>',`
        #include <alphatest_fragment>
        // A foreground leaf cannot fill the whole lens at centimetre range.
        if(vViewPosition.z<.28) discard;
      `)
      .replace('#include <normal_fragment_begin>',`
        #include <normal_fragment_begin>
        normal *= faceDirection;
      `)
      .replace('#include <lights_lambert_pars_fragment>',
        T.ShaderChunk.lights_lambert_pars_fragment.replace(
          'vec3 irradiance = dotNL * directLight.color;',`
          // A thin leaf glows at grazing angles, but only where light
          // reaches it. The renderer has already applied the shadow
          // term to directLight; no extra map or unshadowed emission.
          float forward=max(0.,dot(-directLight.direction,geometryViewDir));
          float through=forward*forward*forward*(1.-.72*dotNL);
          vec3 irradiance=(dotNL + .175 * through * vec3(1.,.96,.68))*directLight.color;
          #ifdef USE_MAP
            // Rain has made the waxy ivy and nettle cuticles glossier
            // than the grass. The lobe is broad and subdued, not a mirror.
            float wax = step(.25,vMapUv.y)*(1.-step(.50,vMapUv.y));
            wax = max(wax, .38*step(.25,vMapUv.x)*(1.-step(.5,vMapUv.x))*(1.-step(.25,vMapUv.y)));
            if(wax>.0 && dot(geometryPosition,geometryPosition)<576.){
              vec3 halfRay=normalize(directLight.direction+geometryViewDir+vec3(0.,0.,.0001));
              float highlight=pow(max(0.,dot(geometryNormal,halfRay)),24.);
              float close=1.-smoothstep(4.,24.,length(geometryPosition));
              reflectedLight.directDiffuse+=directLight.color*(wax*close*.035*highlight);
            }
          #endif
          `)
      );
  };
  return mat;
}
export function foliagePainter(ctx,parent,texture,view,brush){
  const T=ctx.THREE;
  const atlas=texture||paintFoliage(T,ctx.renderer,ctx.quality);
  const time={value:0}, material=leafMaterial(T,atlas,time,brush);
  const cells=new Map(), rendered=[];
  let quality=2, cards=0, heldX=Infinity,heldZ=Infinity;
  function batch(x,z,tall){
    const ix=Math.floor((x+10)/CELL),iz=Math.floor((z+10)/CELL);
    const key=view?(tall?0:z< -20?1:2):ix+':'+iz+':'+(tall?1:0);
    if(!cells.has(key))cells.set(key,{cx:ix*CELL,cz:iz*CELL,high:tall,cards:new Cards(!!view)});
    return cells.get(key).cards;
  }
  function card(id,x,y,z,w,h,yaw,value,opts={}){
    const cs=Math.cos(yaw), sn=Math.sin(yaw);
    const flat=opts.flat;
    let ux=cs*w,uy=opts.rise||0,uz=sn*w;
    let vx=flat?-sn*h:opts.leanX||0,vy=flat?0:h,vz=flat?cs*h:opts.leanZ||0;
    if(!flat&&(opts.roll||opts.pitch)){
      // Real rotation in an orthogonal local frame, not a skewed texture.
      // Keep the leaf rooted at the selected point along its vine.
      const sr=Math.sin(opts.roll||0),cr=Math.cos(opts.roll||0);
      const sp=Math.sin(opts.pitch||0),cp=Math.cos(opts.pitch||0);
      ux=w*(cs*cr-sn*sp*sr); uy=w*cp*sr; uz=w*(sn*cr+cs*sp*sr);
      vx=h*(-cs*sr-sn*sp*cr); vy=h*cp*cr; vz=h*(-sn*sr+cs*sp*cr);
    }
    cards++;
    batch(x,z,!!opts.tall).push(id,x+(flat?sn*h*.5:0),y,z-(flat?cs*h*.5:0),
      ux,uy,uz,vx,vy,vz,value,opts.level||0,opts);
  }
  function finish(){
    for(const {cx,cz,high,cards:batch} of cells.values()){
      const {g,levels,bins}=batch.geometry(T);
      const mesh=new T.Mesh(g,material);
      mesh.name=(high?'Кроны и плющ ':'Луг ')+(view?(high?'· район':cz< -20?'· парк':'· улица'):cx+' : '+cz);
      mesh.userData.softwareGrass=!high;
      mesh.matrixAutoUpdate=false;
      mesh.castShadow=high;
      mesh.receiveShadow=true;
      mesh.raycast=()=>{};
      if(view)view.bind(mesh,bins,high?'crowns':'grass');
      parent.add(mesh);
      rendered.push({mesh,cx,cz,levels,high});
    }
    cells.clear();
  }
  function setQuality(q) {
    quality=q==='high'?2:q==='medium'?1:0;
    heldX=heldZ=Infinity;
    update(time.value,ctx.camera?.position||{x:0,z:32});
  }
  function update(t,pos) {
    time.value=t;
    if(view)return;
    if((pos.x-heldX)**2+(pos.z-heldZ)**2 < .42)return;
    heldX=pos.x;heldZ=pos.z;
    for(const {mesh,cx,cz,levels,high} of rendered){
      const d=(cx-pos.x)**2+(cz-pos.z)**2;
      const limit=high?100:quality===0?36:quality===1?52:69;
      mesh.visible=d<limit*limit;
      const level=high?quality:
        d>42**2?0:d>25**2?Math.min(1,quality):quality;
      mesh.geometry.setDrawRange(0,levels[level]);
    }
  }
  function dispose() {
    material.dispose(); atlas.dispose();
    for(const {mesh} of rendered) mesh.geometry.dispose();
    rendered.length=0;
  }
  return {card,finish,setQuality,update,dispose,get cards(){return cards;},get batches(){return rendered.length;}};
}
