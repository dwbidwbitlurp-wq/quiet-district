/**
 * The street's directional shadow map cannot see through opaque-looking
 * stained glass. For indoor furniture, bake two local Chiaroscuro depth
 * fields at load time. Project every solid onto y=0 parallel to each light.
 * The highest point along the matching ray blocks the light; a model can
 * therefore shade another model or the boards underneath it.
 *
 * One 2 MiB RGBA8 texture for both rooms, no draw passes or per-frame CPU
 * work. Horizontal halves: chapel / house. Channels: direct depth, amber
 * reflected depth, broad contact, softened ground penumbra, respectively.
 * The house needs no reflected light. Its spare green channel holds two
 * small, sharper, softened silhouettes for the altar and the sideboard.
 */
const bounds=[
  {x:4.5,z:-21.5,w:27,d:19},
  {x:-20.5,z:-34.5,w:18,d:17}
];
const rays=[[34/31,-24/31],[1/.449,.392/.449],[0,0]];
const maxHeight=8.5;
// The short axis of each worktop takes half the free channel's width.
// Match these origins with the detail lookups in roomVisibility.
const worktops=[
  {x:24.36,z:-13.65,w:1.28,d:3.3,y:.969},
  {x:-10.18,z:-28.96,w:3.5,d:1.17,y:1.005}
];

export function bakeRoomShadows(T,rooms,size=512,details=false){
  const pitch=size*2;
  const pixels=new Uint8Array(pitch*size*4);
  for(const entry of rooms){
    const room=entry.group??entry;
    const side=room.userData.area==='chapel'?0:1;
    const area=bounds[side];
    const sx=size/area.w, sz=size/area.d;
    for(const mesh of room.children){
      // A building's apertures are already represented in the lighting
      // shader. Only modelled objects inside those walls should cast here.
      if(mesh.userData.detail!==1&&mesh.userData.detail!==2)continue;
      const geometry=mesh.geometry,mat=geometry?.attributes.roomTile;
      if(!mat||!geometry.index)continue;
      const p=geometry.attributes.position, indices=geometry.index.array;
      const xx=new Float32Array(p.count),zz=new Float32Array(p.count);
      for(let pass=0;pass<(details?4:3);pass++){
        if(pass===1&&side===1)continue;
        const detail=pass===3,channel=detail?1:pass;
        const [dx,dz]=rays[detail?0:pass];
        const width=detail?size>>1:size;
        const left=detail?size+side*width:side*size;
        if(detail){
          const t=worktops[side];
          // Reproject on the table, not the underlying floor. One board is
          // long in x and one in z; transpose the home patch to match.
          for(let v=0;v<p.count;v++){
            const h=p.getY(v)-t.y;
            const x=(p.getX(v)-h*dx-t.x)/t.w;
            const z=(p.getZ(v)-h*dz-t.z)/t.d;
            xx[v]=(side?z:x)*width-.5;
            zz[v]=(side?x:z)*size-.5;
          }
        }else{
          for(let v=0;v<p.count;v++){
            const y=p.getY(v);
            xx[v]=(p.getX(v)-y*dx-area.x)*sx-.5;
            zz[v]=(p.getZ(v)-y*dz-area.z)*sz-.5;
          }
        }
        for(let k=0;k<indices.length;k+=3){
          const a=indices[k],b=indices[k+1],c=indices[k+2];
          const tile=mat.getX(a);
          if(tile>=16&&tile<=19)continue;
          const ya=p.getY(a),yb=p.getY(b),yc=p.getY(c);
          if(Math.max(ya,yb,yc)<.2||(channel===2&&Math.min(ya,yb,yc)>2.35))continue;
          const x0=xx[a], z0=zz[a],x1=xx[b],z1=zz[b],x2=xx[c],z2=zz[c];
          if(detail){
            const h=Math.max(ya,yb,yc);
            if(h<worktops[side].y+.008||h>1.79)continue;
          }
          const loX=Math.max(0,Math.ceil(Math.min(x0,x1,x2))),hiX=Math.min(width-1,Math.floor(Math.max(x0,x1,x2)));
          const loZ=Math.max(0,Math.ceil(Math.min(z0,z1,z2))),hiZ=Math.min(size-1,Math.floor(Math.max(z0,z1,z2)));
          if(loX>hiX||loZ>hiZ)continue;
          const abx=x1-x0,abz=z1-z0,acx=x2-x0,acz=z2-z0;
          const det=abx*acz-abz*acx;
          if(Math.abs(det)<.00001)continue;
          const ux=acz/det,uz=-acx/det,vx=-abz/det,vz=abx/det;
          for(let row=loZ;row<=hiZ;row++){
            let u=(loX-x0)*ux+(row-z0)*uz,v=(loX-x0)*vx+(row-z0)*vz;
            let index=((row*pitch+left+loX)<<2)+channel;
            for(let col=loX;col<=hiX;col++,index+=4,u+=ux,v+=vx){
              if(u<-.00001||v<-.00001||u+v>1.00001)continue;
              const y=ya+(yb-ya)*u+(yc-ya)*v;
              if(y<=.184)continue;
              const value=detail?Math.min(255,(y-worktops[side].y-.007)*9360):
                channel===2?Math.max(0,265-y*107):Math.min(255,y*255/maxHeight);
              if(value>pixels[index])pixels[index]=Math.round(value);
            }
          }
        }
      }
    }
  }
  for(let i=0;i<pixels.length;i+=4)pixels[i+3]=pixels[i]>7?255:0;
  // Separable running averages. Padding keeps each room isolated.
  const scratch=new Uint8Array(pitch*size);
  const blur=[[2,3,0],[3,1,0]];
  if(details)blur.push([1,Math.max(1,Math.round(size/286)),size]);
  for(const [ch,radius,start] of blur){
    const inv=1/(radius*2+1);
    for(let row=0;row<size;row++){
      const cursor=row*pitch;
      let sum=0;
      for(let x=start-radius;x<pitch;x++){
        if(x+radius<pitch)sum+=pixels[4*(cursor+x+radius)+ch];
        if(x-radius>start)sum-=pixels[4*(cursor+x-radius-1)+ch];
        if(x>=start)scratch[cursor+x]=Math.round(sum*inv);
      }
    }
    for(let col=start;col<pitch;col++){
      let sum=0;
      for(let row=-radius;row<size;row++){
        if(row+radius<size)sum+=scratch[(row+radius)*pitch+col];
        if(row-radius>0)sum-=scratch[(row-radius-1)*pitch+col];
        if(row>=0)pixels[4*(row*pitch+col)+ch]=Math.round(sum*inv);
      }
    }
  }
  const texture=new T.DataTexture(pixels,pitch,size);
  texture.name='Historic rooms · aperture occlusion';
  texture.minFilter=texture.magFilter=T.LinearFilter;
  texture.generateMipmaps=false;
  texture.needsUpdate=true;
  return texture;
}

export const roomShadeGLSL=`
  uniform sampler2D roomShadow;
  vec2 roomTap(vec2 pos,bool chapel){
    vec2 uv=chapel?(pos-vec2(4.5,-21.5))/vec2(27.,19.)
                   :(pos-vec2(-20.5,-34.5))/vec2(18.,17.);
    uv=clamp(uv,vec2(.007),vec2(.993));
    return vec2(uv.x*.5+(chapel?.0:.5),uv.y);
  }
  vec3 roomVisibility(vec3 p,bool chapel){
    vec2 v0=roomTap(p.xz-p.y*vec2(34./31.,-24./31.),chapel);
    vec4 depth=texture2D(roomShadow,v0);
    float lit=1.-smoothstep(.043,.106,depth.r*8.5-p.y);
    float bounced=1.,contact=0.;
    if(chapel){
      vec2 uv=roomTap(p.xz-p.y*vec2(1./.449,.392/.449),true);
      bounced=1.-smoothstep(.046,.124,texture2D(roomShadow,uv).g*8.5-p.y);
    }
    if(chapel&&abs(p.y-.968)<.009&&abs(p.z+12.)<1.59&&abs(p.x-25.)<.6){
      vec2 uv=(p.xz-vec2(24.36,-13.65))/vec2(1.28,3.3);
      lit=1.-texture2D(roomShadow,vec2(.5+uv.x*.25,uv.y)).g;
    }else if(!chapel&&abs(p.y-1.005)<.004&&abs(p.x+8.427)<1.695&&abs(p.z+28.375)<.518){
      vec2 uv=(p.zx-vec2(-28.96,-10.18))/vec2(1.17,3.5);
      lit=1.-texture2D(roomShadow,vec2(.75+uv.x*.25,uv.y)).g;
    }
    if(p.y<.24){
      lit=mix(lit,1.-depth.a,.44);
      contact=texture2D(roomShadow,roomTap(p.xz,chapel)).b;
    }
    return vec3(.12+.88*lit,.19+.81*bounced,1.-.62*contact);
  }
`;

