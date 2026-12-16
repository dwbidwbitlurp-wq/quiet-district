import {foliagePainter} from './foliage-mesh.js';
import {woodPainter} from './wood.js';
import {makeGroves} from './groves.js';
import {paintMeadow} from './meadow.js';
import {makeBlades} from './blades.js';
import {createPlantView} from './visibility.js';
import {makeBrush} from './brush.js';

export function makeFlora(ctx,atlas,bark){
  const T=ctx.THREE;
  const parent=new T.Group();
  parent.name='Растительность';
  parent.userData.softwareKind='flora';
  const view=createPlantView(ctx);
  const brush=makeBrush(ctx);
  const leaves=foliagePainter(ctx,parent,atlas,view,brush);
  const wood=woodPainter(T,parent,view,bark);
  const blades=makeBlades(ctx,parent,view,brush);
  const groves=makeGroves(ctx,leaves,wood);
  groves.place();
  const meadow=paintMeadow(ctx,leaves,blades,groves.shadeAt);
  leaves.finish();wood.finish();
  ctx.scene.add(parent);
  const stats={...groves.count,...meadow,cards:leaves.cards,woodTriangles:wood.triangles,
    batches:leaves.batches,bladeTufts:blades?.plants||0,flowerHeads:blades?.flowers||0};
  return {
    parent,stats,brushTrail:brush.uniform.value,
    update(t,p,shadow){
      brush.update(t,p);
      view?.update(p,shadow);leaves.update(t,p);blades?.update(t,p);
    },
    setQuality(q){
      brush.setQuality(q);
      view?.setQuality(q);view?.update(ctx.camera.position,q!=='low');
      leaves.setQuality(q);wood.setQuality(q);blades?.setQuality(q);
    },
    dispose(){
      ctx.scene.remove(parent);
      leaves.dispose();wood.dispose();groves.dispose();blades?.dispose();
    }
  };
}
