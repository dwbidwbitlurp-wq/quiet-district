/* A short, rain-washed interruption in the soil, not a directional trail. */
const marks=[
  [3.77,-39.94,.322,.16,0],
  [4.205,-40.824,.344,-.145,1],
  [4.156,-40.765,.303,-.05,3],
  [3.998,-41.43,.321,-.26,2]
];
export function buildSpoor(ctx){
  const T=ctx.THREE;
  if(!T.TextureLoader||typeof document==='undefined')return null;
  const p=[],uv=[],idx=[];
  for(const [x,z,size,a,cell] of marks){
    const c=Math.cos(a),s=Math.sin(a),o=p.length/3;
    const h=(ctx.groundHeight?.(x,z)||0)+.017;
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      const r=size*(u-.5),f=size*(.5-v);
      p.push(x+r*c+f*s,h,z-r*s+f*c);
      uv.push(.5*(cell%2+.012+.976*u),.5*(1-Math.floor(cell/2)+.012+.976*v));
    }
    idx.push(o,o+1,o+2,o,o+2,o+3);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(idx);geo.computeVertexNormals();
  const mat=new T.MeshStandardMaterial({roughness:.93,transparent:true,opacity:.87,
    depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  mat.name='Следы в сыром песке';
  const mesh=new T.Mesh(geo,mat);
  mesh.name='Под сводом из веток';mesh.receiveShadow=true;mesh.visible=false;
  ctx.scene.add(mesh);
  let ready=false;
  // Already sub-pixel at normal eye level by the far edge. Fade out instead
  // of letting tiny high-contrast stamps mark a route through the foliage.
  function update() {
    const p=ctx.camera.position,dx=p.x-4,dz=p.z+40.8,d2=dx*dx+dz*dz;
    mesh.visible=ready&&d2<14*14;
    if(mesh.visible)mat.opacity=.87*Math.min(1,(14-Math.sqrt(d2))/5);
  }
  const loader=new T.TextureLoader(ctx.loading);
  const map=loader.load(new URL('./spoor.webp',import.meta.url).href,()=>{
    mat.needsUpdate=true;ready=true;update();ctx.invalidate?.();
  });
  // Claim the mask now, not only once it has loaded. A software pass
  // prepared during a timeout must skip the stamp, never bake a white quad.
  mat.map=map;
  map.colorSpace=T.SRGBColorSpace;
  map.name='Следы / почва';
  map.anisotropy=Math.min(2,ctx.renderer?.capabilities?.getMaxAnisotropy?.()||1);
  return update;
}

