const RB=0xff00ff,G=0xff00;
// Suppress single-pixel steps while keeping continuous lines crisp.
// The green channel is an inexpensive luminance proxy. The ratio of
// the two second differences distinguishes corners from straight edges.
export function smoothEdges(f){
  const {pixels:p,width:w,height:h}=f;
  if(w<3||h<3)return;
  // Retain a single unfiltered row, not a second full-resolution photo.
  if(!f.edgeRow||f.edgeRow.length!==w)f.edgeRow=new Uint32Array(w);
  const old=f.edgeRow;old.set(p.subarray(0,w));
  for(let y=1;y<h-1;y++){
    let left=p[y*w];
    for(let x=1,i=y*w+1;x<w-1;x++,i++){
      const c=p[i],l=left,r=p[i+1],u=old[x],b=p[i+w];
      old[x]=left=c;
      const g=(c&G)<<1;
      const dx=(l&G)+(r&G)-g,dy=(u&G)+(b&G)-g;
      if(Math.abs(dx+dy)<33*256)continue;
      const strong=dx*dy>100*65536;
      const shift=strong?3:4,k=strong?4:12,bias=strong?4:8;
      const rb=((c&RB)*k+(l&RB)+(r&RB)+(u&RB)+(b&RB)+bias*0x10001)>>>shift;
      const green=(c&G)+((dx+dy+(bias<<8))>>shift);
      p[i]=0xff000000|(rb&RB)|(green&G);
    }
  }
}
