import {describeSurface,textureBank,TILE} from './surface.js';

const STRIDE=8;
const srgb=l=>l<=0?0:l<.0031308?l*12.92:1.055*Math.pow(l,.4166666667)-.055;
const linearLight=new Float32Array(4097);
for(let i=0;i<linearLight.length;i++)linearLight[i]=srgb(i/1024);
const encode=c=>linearLight[c>=4?4096:c<=0?0:Math.round(c*1024)];
const UP_X=.655,UP_Y=.596,UP_Z=-.462;
// Match the material UV projection in interiors.js. A tile may span a
// hundred repeats over a merged wall, so never wrap at the vertices.
const roomU=[0,3.48,2.30,3.60,0,0,0,0,3.48,2.68,0,0,0,3.48,3.60,0,1.33,1.33,1.82,1.82,0,0];
const roomV=[0,3.48,1.94,2.46,0,0,0,0,3.48,2.53,0,0,0,3.48,3.60,0,1.69,1.69,1.82,1.82,0,0];
const roomId=[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,10,10,4,4,12,5];
function motionBounds(mesh) {
  let cameraSpace=false,dynamic=false,padding=0;
  for(let n=mesh;n;n=n.parent){
    if(n.isCamera)cameraSpace=true;
    if(n.userData?.softwareKind==='giraffe'||n.userData?.softwareDynamic===true)dynamic=true;
    const extra=n.userData?.softwarePadding;
    if(Number.isFinite(extra)&&extra>padding)padding=extra;
  }
  return {cameraSpace,dynamic:dynamic||cameraSpace,padding:dynamic?(padding||4):.05};
}
function makePacket(mesh,material,instance,group,T,textures,roomShade,floors) {
  const geo=mesh.geometry, attr=geo.attributes, count=attr.position.count;
  if(!count)return null;
  const {cameraSpace,dynamic,padding}=motionBounds(mesh);
  const mat=describeSurface(material,mesh,textures,T,dynamic);
  if(mat.skip)return null;
  const world=new Float32Array(count*STRIDE);
  const liquid=mat.kind===TILE.water||mat.kind===TILE.pond;
  const flags=attr.roomTile||liquid?new Uint8Array(count):null;
  const roomTiles=mat.roomBank?new Uint8Array(count):null;
  const wind=attr.flex?new Uint32Array(count):null;
  const grass=!!wind&&!!mesh.userData.softwareGrass;
  const index=geo.index?.array||null;
  const start=group?.start||0;
  const end=Math.min(start+(group?.count??Infinity),index?.length??count);
  const transform=new T.Matrix4(), normal=new T.Matrix3(),temp=new T.Color(),instTint=new T.Color();
  const head={mesh,material,mat,world,flags,roomTiles,wind,brushRange:0,index,start,end,count,dynamic,cameraSpace,instance,
    cells:[],view:new Float32Array(count*6),mask:new Uint8Array(count),stamp:new Uint32Array(count)};
  function refresh(initial=false) {
    if(instance>=0){
      mesh.getMatrixAt(instance,transform);
      transform.premultiply(mesh.matrixWorld);
      if(mesh.instanceColor)mesh.getColorAt(instance,instTint);
    }else transform.copy(mesh.matrixWorld);
    normal.getNormalMatrix(transform);
    const m=transform.elements,n=normal.elements;
    const pos=attr.position,nor=attr.normal,uv=attr.uv,col=mat.vertexColors&&attr.color,tile=attr.roomTile;
    const texGain=roomTiles?255/180:1;
    // A rough limestone face scatters more light than polished concrete.
    // Keep the ghost sign legible over its sunlit old brickwork.
    const diffuse=mat.name==='District / lime'?.67:1;
    const color=mat.color,cR=color.r*instTint.r*diffuse,cG=color.g*instTint.g*diffuse,cB=color.b*instTint.b*diffuse;
    const er=(mat.emissive?.r||0)*mat.eScale,eg=(mat.emissive?.g||0)*mat.eScale,eb=(mat.emissive?.b||0)*mat.eScale;
    const uvm=mat.uv, leaf=mat.kind===TILE.foliage;
    for(let i=0,o=0;i<count;i++,o+=STRIDE) {
      const px=pos.getX(i),py=pos.getY(i),pz=pos.getZ(i);
      const x=m[0]*px+m[4]*py+m[8]*pz+m[12];
      const y=m[1]*px+m[5]*py+m[9]*pz+m[13];
      const z=m[2]*px+m[6]*py+m[10]*pz+m[14];
      world[o]=x;world[o+1]=y;world[o+2]=z;
      if(liquid){
        // Water does not need a full intermediate colour. Red carries the
        // linear bank coverage, and 4 spare bits identify a local probe.
        const probe=attr.probeIndex?.getX(i)??0;
        flags[i]=mat.kind|((probe&15)<<4);
        world[o+5]=col?col.getX(i):1;
        continue;
      }
      if(wind){
        const phase=(Math.round((x*.57+z*.74+y*.11)*1024/(Math.PI*20)))&1023;
        const flex=attr.flex.getX(i);
        // Phase, gust strength, foot pressure and shoulder pressure occupy
        // 10 + 8 + 8 + 6 bits: no extra storage per grass vertex.
        let press=0,shoulder=0;
        // A hanging vine flexes at its lower end, but must never take
        // ground pressure. Only the raised edge folds around the camera.
        const top=uv?.normalized?(uv.getY(i)*4)%1>.5:grass;
        if(top&&flex>.09&&y>.045&&y<2.22&&(!nor||nor.getY(i)>.58)){
          const h=Math.max(0,Math.min(1,(y-.76)/.84));
          press=Math.round(255*Math.min(1,flex*2.22)*(1-h*h*(3-2*h)));
          const k=Math.max(0,Math.min(1,(y-.86)/.32));
          shoulder=Math.round(63*k*k*(3-2*k));
          head.brushRange=Math.max(head.brushRange,shoulder?1.64:.59);
        }
        wind[i]=phase|(Math.round(255*flex)<<10)|(press<<18)|(shoulder<<26);
      }
      if(initial && uv) {
        const a=uv.getX(i),b=uv.getY(i);
        const u=uvm?uvm[0]*a+uvm[3]*b+uvm[6]:a;
        const v=uvm?uvm[1]*a+uvm[4]*b+uvm[7]:b;
        world[o+3]=u;world[o+4]=mat.flipY?1-v:v;
      }
      let nx=0,ny=1,nz=0;
      if(nor) {
        const a=nor.getX(i),b=nor.getY(i),c=nor.getZ(i);
        nx=n[0]*a+n[3]*b+n[6]*c;ny=n[1]*a+n[4]*b+n[7]*c;nz=n[2]*a+n[5]*b+n[8]*c;
        const d=1/Math.sqrt(nx*nx+ny*ny+nz*nz||1);
        nx*=d;ny*=d;nz*=d;
      }
      let r=cR*(col?col.getX(i):1),g=cG*(col?col.getY(i):1),b=cB*(col?col.getZ(i):1);
      if(tile) {
        const t=Math.round(tile.getX(i));
        flags[i]=t===16||t===17||t===18?TILE.window:TILE.room;
        if(roomTiles){
          roomTiles[i]=roomId[t]??0;
          if(roomU[t]) {
            const floor=Math.abs(ny)>.67;
            world[o+3]=(floor||Math.abs(nx)<=Math.abs(nz)?x:z)/roomU[t];
            world[o+4]=(floor?z:y)/roomV[t];
          }
        }
        if(floors&&(t===3||t===14)&&ny>.999&&y>.11&&y<.22){
          flags[i]=TILE.floor;
        }else if(roomShade) {
          roomShade(t,x,y,z,nx,ny,nz,r,g,b,temp);
          r=temp.r;g=temp.g;b=temp.b;
        }else{
          const light=t>=16&&t<=18?2.15:t===20?1.2:x<0?.22:.43;
          r*=light;g*=light;b*=light;
        }
      } else if(!mat.unlit && mat.kind!==TILE.water&&mat.kind!==TILE.pond){
        const diff=nx*UP_X+ny*UP_Y+nz*UP_Z;
        const key=Math.max(0,diff)*.99;
        const sky=.59+.22*ny;
        // Keep the sunlit tips bright without clipping the whole meadow.
        let leafGain=leaf?(y<1.38?.72:.90):1;
        if(leaf&&x>-18.7&&x< -6.8&&z> -30.2&&z< -26.4&&y<4.96){
          const sheltered=Math.min(1,(z+30.2)*1.5,(-26.4-z)*1.1,y*1.1);
          leafGain*=1-.70*Math.max(0,sheltered);
        }
        r*=leafGain*(sky*.96+key*1.14);
        g*=leafGain*(sky+key*1.04);
        b*=leafGain*(sky*1.045+key*.84);
      }
      world[o+5]=encode(r+er)*texGain;world[o+6]=encode(g+eg)*texGain;world[o+7]=encode(b+eb)*texGain;
    }
  }
  refresh(true);
  head.refresh=refresh;
  // Sorting by triangle centres lets a single merged city mesh be culled in
  // neighbourhood-sized cells, including meshes spanning the whole district.
  const chunks=new Map(),big=end-start>950&&!dynamic, span=mat.kind===TILE.foliage?7:9;
  for(let k=start;k+2<end;k+=3) {
    const a=STRIDE*(index?index[k]:k),b=STRIDE*(index?index[k+1]:k+1),c=STRIDE*(index?index[k+2]:k+2);
    const x0=world[a],x1=world[b],x2=world[c];
    const y0=world[a+1],y1=world[b+1],y2=world[c+1];
    const z0=world[a+2],z1=world[b+2],z2=world[c+2];
    let key=0;
    if(big)key=Math.floor((x0+x1+x2)/(3*span))+
        Math.floor((z0+z1+z2)/(3*span))*512+Math.floor((y0+y1+y2)/(span*6))*262144;
    let group=chunks.get(key);
    if(!group){
      group={head,indices:[],minX:x0,minY:y0,minZ:z0,maxX:x0,maxY:y0,maxZ:z0,first:k};
      chunks.set(key,group);
    }
    group.indices.push(k);
    group.minX=Math.min(group.minX,x0,x1,x2);group.maxX=Math.max(group.maxX,x0,x1,x2);
    group.minY=Math.min(group.minY,y0,y1,y2);group.maxY=Math.max(group.maxY,y0,y1,y2);
    group.minZ=Math.min(group.minZ,z0,z1,z2);group.maxZ=Math.max(group.maxZ,z0,z1,z2);
  }
  for(const g of chunks.values()){
    g.indices=new Uint32Array(g.indices);
    g.x=.5*(g.minX+g.maxX);g.y=.5*(g.minY+g.maxY);g.z=.5*(g.minZ+g.maxZ);
    g.radius=.5*Math.hypot(g.maxX-g.minX,g.maxY-g.minY,g.maxZ-g.minZ)+padding;
    g.dx=.5*(g.maxX-g.minX);g.dy=.5*(g.maxY-g.minY);g.dz=.5*(g.maxZ-g.minZ);
    if(wind){g.radius+=.18;g.dx+=.14;g.dz+=.06;}
    // The oversized plane under the district and towers beyond the
    // perimeter would otherwise cover the whole frame before the road or
    // floor. Draw them after the district but before transparent decals.
    g.backdrop=mat.name==='District / distant'||(mat.name==='District / soil'&&g.radius>160);
    g.depth=0;head.cells.push(g);
  }
  return head;
}

// Build the same deterministic packet order in the synchronous tests and
// the interactive loader. Only yield at a whole-mesh boundary, so an item
// never exposes a partially decoded atlas or a half-built group.
export function* packScene(scene,T,roomShade,compact=false,floors=null) {
  scene.updateMatrixWorld(true);
  const textures=textureBank(compact),packets=[],excluded=new Set();
  let vertices=0,triangles=0,drawCells=0;
  const meshes=[];
  scene.traverse(mesh=>{
    if(mesh.isMesh&&mesh.geometry?.attributes.position&&mesh.material)meshes.push(mesh);
  });
  let slice=performance.now();
  for(let i=0;i<meshes.length;i++){
    const mesh=meshes[i];
    const multi=Array.isArray(mesh.material);
    const pieces=multi?mesh.geometry.groups:[null];
    for(const group of pieces){
      const material=multi?mesh.material[group.materialIndex]:mesh.material;
      if(!material)continue;
      const instances=mesh.isInstancedMesh?mesh.count:1;
      for(let k=0;k<instances;k++){
        const packet=makePacket(mesh,material,mesh.isInstancedMesh?k:-1,group,T,textures,roomShade,floors);
        if(!packet){
          if(material.isShaderMaterial)excluded.add(material.name||mesh.name||'shader');
          continue;
        }
        packets.push(packet);vertices+=packet.count;triangles+=(packet.end-packet.start)/3;
        drawCells+=packet.cells.length;
      }
    }
    if(i+1<meshes.length&&performance.now()-slice>=96){
      yield (i+1)/meshes.length;
      slice=performance.now();
    }
  }
  return {packets,stats:{vertices,triangles,drawCells,packets:packets.length,
    textures:textures.stats,excluded:[...excluded],warnings:textures.warnings}};
}

export function prepareScene(...args){
  const stages=packScene(...args);
  let result=stages.next();
  while(!result.done)result=stages.next();
  return result.value;
}

export function visibleCells(world,frame,quality){
  const solid=[],blended=[], leafDistance=quality===0?32:quality===1?52:78;
  const {matrix:m,viewX,viewY}=frame;
  const xOut=Math.sqrt(1+viewX*viewX),yOut=Math.sqrt(1+viewY*viewY);
  for(const head of world.packets){
    const object=head.mesh;
    if(!head.material.visible)continue;
    let shown=true;
    for(let node=object;node;node=node.parent) if(!node.visible){shown=false;break;}
    if(!shown)continue;
    const range=object.geometry.drawRange,first=range.start,last=first+range.count;
    head.first=first;head.last=last;
    const target=head.mat.transparent?blended:solid;
    let dynamicVisible=false;
    for(const cell of head.cells){
      if(cell.first>=last)continue;
      if(head.cameraSpace){
        cell.depth=frame.near;target.push(cell);dynamicVisible=true;continue;
      }
      const {x,y,z,radius}=cell;
      const d=-(m[2]*x+m[6]*y+m[10]*z+m[14]);
      const r=head.brushRange&&frame.brush&&d-radius<3.8?radius+head.brushRange:radius;
      if(d+r<frame.near||d-r>frame.far)continue;
      if(Math.abs(m[0]*x+m[4]*y+m[8]*z+m[12])>d*viewX+r*xOut ||
         Math.abs(m[1]*x+m[5]*y+m[9]*z+m[13])>d*viewY+r*yOut)continue;
      if(head.mat.kind===TILE.foliage&&d-r>leafDistance)continue;
      cell.depth=d-.4*r+(cell.backdrop?1024:0);
      target.push(cell);dynamicVisible=true;
    }
    if(head.dynamic && dynamicVisible)head.refresh();
  }
  solid.sort((a,b)=>a.depth-b.depth);
  blended.sort((a,b)=>a.head.mesh.renderOrder-b.head.mesh.renderOrder||b.depth-a.depth);
  return [solid,blended];
}
