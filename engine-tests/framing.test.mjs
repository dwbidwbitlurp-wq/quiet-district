import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera} from '../dist/vendor/three.module.js';
import {arrivalWindow,liftPrompt} from '../dist/engine/framing.js';

test('phone action prompts move above nearby collectibles without crossing the reticle',()=>{
  const near=(width,height,x,y,raised=false)=>liftPrompt({x:x*2/width-1,y:1-y*2/height,z:.95},width,height,raised);
  assert.equal(near(390,844,195,651),true,'chapel');
  assert.equal(near(390,844,164,543),false,'bag');
  assert.equal(near(390,844,198,427),false,'near reticle');
  assert.equal(near(320,568,125,373),true,'small portrait');
  assert.equal(near(568,320,241,140),false,'landscape');
  assert.equal(near(844,390,371,244),false,'wide');
  assert.equal(near(768,1024,352,788),true,'tablet center');
  assert.equal(near(768,1024,548+40,788),false,'tablet edge');
  assert.equal(near(390,844,190,554),false,'normal threshold');
  assert.equal(near(390,844,190,554,true),true,'hysteresis');
  assert.equal(liftPrompt({x:0,y:-.54,z:1.2},390,844),false,'behind');
});

test('near hints only disappear when the horizontal bearing fits the actual camera',()=>{
  for(const aspect of [320/568,390/844,1,1.5,2.4]){
    for(const fov of [46,65,84,93]){
      const cam=new PerspectiveCamera(fov,aspect,.04,600);
      const a=arrivalWindow(cam);
      assert.ok(Math.tan(a)*cam.projectionMatrix.elements[0]<=.921);
      assert.ok(a>0&&a<=.86);
    }
  }
  assert.equal(arrivalWindow(),.86);
});
