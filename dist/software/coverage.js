/*
 * Conservative hierarchical Z culling for large static, merged meshes.
 * A tile hides geometry only when ALL of its 8×8 pixels are occupied by
 * closer geometry this frame. Holes, window panes and cutouts stay open.
 * Samples can go stale inside a frame only in the safe (less occlusion)
 * direction. We never reuse the previous camera's depth.
 */
export function resetCoverage(f) {
  const columns=Math.ceil(f.width/8),rows=Math.ceil(f.height/8);
  f.gridColumns=columns;f.gridRows=rows;
  if(!f.coverage||f.coverage.length!==columns*rows)f.coverage=new Float32Array(columns*rows);
  f.coverage.fill(0);
  f.ready=false;f.occludedCells=0;f.occludedTris=0;
}

export function reduceCoverage(f) {
  const w=f.width,h=f.height,Z=f.depth,occ=f.coverage,C=f.gridColumns;
  for(let top=0,base=0;top+7<h;top+=8,base+=C){
    for(let x=0,tile=base;x+7<w;x+=8,tile++){
      let nearest=Infinity,k=top*w+x;
      for(let y=0;y<8&&nearest>0;y++,k+=w) {
        nearest=Math.min(nearest,Z[k],Z[k+1],Z[k+2],Z[k+3],Z[k+4],Z[k+5],Z[k+6],Z[k+7]);
      }
      occ[tile]=nearest;
    }
  }
  f.ready=true;
}

function hiddenRect(f,left,top,right,bottom,closest) {
  const bins=f.coverage,cols=f.gridColumns;
  const x0=Math.max(0,left>>3),x1=Math.min(cols-1,right>>3);
  const y0=Math.max(0,top>>3),y1=Math.min(f.gridRows-1,bottom>>3);
  if(x1<x0||y1<y0)return false;
  const start=y0*cols+x0;
  if(bins[start]<=closest||bins[y1*cols+x1]<=closest)return false;
  if(x0===x1&&y0===y1)return true;
  const w=x1-x0;
  for(let y=y0,i=start;y<=y1;y++,i+=cols){
    for(let j=i;j<=i+w;j++)if(bins[j]<=closest)return false;
  }
  return true;
}

export function hiddenCell(f,g) {
  if(g.head.dynamic)return false;
  const m=f.matrix,{x,y,z,dx,dy,dz}=g;
  const distance=-(m[2]*x+m[6]*y+m[10]*z+m[14]);
  const ez=Math.abs(m[2])*dx+Math.abs(m[6])*dy+Math.abs(m[10])*dz;
  if(distance-ez<=f.near||(g.head.brushRange&&f.brush&&distance-ez<=3.8))return false;
  const wallX=m[0]*x+m[4]*y+m[8]*z+m[12],wallY=-(m[1]*x+m[5]*y+m[9]*z+m[13]);
  const ex=Math.abs(m[0])*dx+Math.abs(m[4])*dy+Math.abs(m[8])*dz;
  const ey=Math.abs(m[1])*dx+Math.abs(m[5])*dy+Math.abs(m[9])*dz;
  const near=1/(distance-ez),far=1/(distance+ez);
  const xl=wallX-ex,xh=wallX+ex,yl=wallY-ey,yh=wallY+ey;
  return hiddenRect(f,
    f.hw+f.fx*xl*(xl<0?near:far)-.05,
    f.hh+f.fy*yl*(yl<0?near:far)-.05,
    f.hw+f.fx*xh*(xh>0?near:far)+.05,
    f.hh+f.fy*yh*(yh>0?near:far)+.05,near*1.001);
}

export function hiddenFace(f,x0,x1,x2,top,bottom,q) {
  return hiddenRect(f,Math.min(x0,x1,x2),top,Math.max(x0,x1,x2),bottom,q*1.001);
}
