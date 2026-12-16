/*
 * The distant atlas is also visible at 18° through the camera. Add a
 * single row of samples along long neck spans and the rounder ribs.
 * Adapt the shoulder pass in topology.py to the UV-split shared atlas.
 */
export function curveBank(T,geo) {
  const {position:p,normal:n,uv}=geo.attributes,idx=geo.index.array;
  const midpoints=[],cuts=new Map(),index=[];
  function split(a,b){
    if(a>b){const k=a;a=b;b=k;}
    // Only the body chart. Hooves, planted lower limbs, the mane and the
    // head retain their original indices and silhouette.
    if(uv.getX(a)>.667||uv.getX(b)>.667||p.getY(a)<1.89||p.getY(b)<1.89)return -1;
    // Do not widen the sharp ridge beneath the mane.
    if(p.getY(a)>2.7&&p.getY(b)>2.7&&Math.abs(p.getZ(a))+Math.abs(p.getZ(b))<.04)return -1;
    const key=a*p.count+b;
    if(cuts.has(key))return cuts.get(key);
    const x=p.getX(b)-p.getX(a),y=p.getY(b)-p.getY(a),z=p.getZ(b)-p.getZ(a);
    const left=-(x*n.getX(a)+y*n.getY(a)+z*n.getZ(a));
    const right=x*n.getX(b)+y*n.getY(b)+z*n.getZ(b);
    const long=p.getX(a)+p.getX(b)<.14&&Math.abs(.954*y-.298*x)>.25;
    if(!long&&left+right<.09)return -1;
    const i=p.count+midpoints.length;
    cuts.set(key,i);midpoints.push({a,b,left,right});
    return i;
  }
  function span(a,b){
    const x=p.getX(b)-p.getX(a),y=p.getY(b)-p.getY(a),z=p.getZ(b)-p.getZ(a);
    return x*x+y*y+z*z;
  }
  function seam(a,b,c,ab,bc){
    // Use the short diagonal on both the original and mirrored flank.
    if(bc<0)index.push(a,ab,c, ab,b,c);
    else if(span(a,b)>=span(b,c))index.push(a,ab,c, ab,b,bc, ab,bc,c);
    else index.push(a,ab,bc, ab,b,bc, a,bc,c);
  }
  for(let i=0;i<idx.length;i+=3){
    const a=idx[i],b=idx[i+1],c=idx[i+2];
    const ab=split(a,b),bc=split(b,c),ca=split(c,a);
    if(ab>=0&&ca<0)seam(a,b,c,ab,bc);
    else if(bc>=0&&ab<0)seam(b,c,a,bc,ca);
    else if(ca>=0&&bc<0)seam(c,a,b,ca,ab);
    else if(ab>=0)index.push(a,ab,ca, ab,b,bc, ca,bc,c, ab,bc,ca);
    else index.push(a,b,c);
  }
  // All channels, including duplicated edges on the UV seams, get the
  // same interpolation. Full Hermite tension would overinflate the coat
  // after decimation. Lower tension stays closer to the original sculpt.
  for(const [name,source] of Object.entries(geo.attributes)){
    const {itemSize:k,array:base,normalized}=source;
    const out=new base.constructor(base.length+k*midpoints.length);
    out.set(base);
    let at=base.length;
    for(const {a,b,left,right} of midpoints){
      for(let j=0;j<k;j++){
        let v=.5*(base[k*a+j]+base[k*b+j]);
        if(source===p)v+=.046*(left*n.array[k*a+j]+right*n.array[k*b+j]);
        out[at++]=v;
      }
      if(source===n){
        const length=Math.hypot(out[at-3],out[at-2],out[at-1])||1;
        for(let j=at-3;j<at;j++)out[j]/=length;
      }
    }
    geo.setAttribute(name,new T.BufferAttribute(out,k,normalized));
  }
  geo.setIndex(index);
}
