/**
 * Render additional exterior close-ups with the same CPU backend as the game.
 * From the repository root, with @napi-rs/canvas installed:
 *   node tools/view-street.mjs start silver tire lane
 *   node tools/view-street.mjs --list
 * QD_TEST_OUT sets an optional output directory; the default is a unique
 * temporary folder. No network, server, GPU or browser required.
 */
import {spawnSync} from 'node:child_process';
import {mkdtemp,mkdir,rename,rmdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

const views={
  start:[0,1.64,32,0,1.93,14],
  mobile:[0,1.64,33.35,0,1.971,15.35,83,390,844],
  square:[0,1.64,32,0,1.93,14,64,800,800],
  silver:[-.95,1.64,29.89,-4.21,.92,26.8,53],
  tire:[-.19,1.06,24.08,-3.11,1.15,22.72,53],
  moss:[-4.1,1.64,18.3,-4.03,1.02,22.77,55],
  van:[.07,1.64,18.62,2.29,1.35,12.36,51],
  crash:[-1.42,1.64,20.01,1.4,1.02,12.65,60],
  overpass:[0,1.64,9.23,1.33,2.61,-6.14],
  cross:[0,1.64,-1.23,-13,1.67,-1.02],
  lane:[-12.06,1.64,-3.96,-16.319,2.635,-11.817,64,800,800],
  bag:[-13.32,1.64,-12.47,-15.36,1.19,-12.53,54],
  bagclose:[-14.44,1.147,-12.25,-15.35,1.17,-12.47,56],
  trail:[-1.3,1.64,-28.9,5.46,2.6,-53.64],
  pond:[-11.93,1.64,-41.37,-14.38,1.35,-64.7,62],
  skyline:[-15.066,1.64,-37.752,-9.438,8.654,-62.557,64,800,800],
  park:[2.11,1.64,-41.5,6.55,3.8,-51.03],
  glass:[9.5,1.64,-20.4,9.62,1.89,-27.07,62],
  table:[10.61,1.64,-26.91,12.29,.89,-28.51,55],
  backwards:[.11,1.64,-15.8,.12,3,7],
  east:[3.39,1.64,19.93,9.03,7.36,6.11,65],
  rear:[.5,1.64,32,0,2.14,39],
  down:[0,1.64,31.42,-.8,.2,28.42,56],
  bridge:[-26.54,1.64,-44.12,-26.44,.706,-49.866],
  dock:[-14.08,1.828,-46.3,-7.82,6.521,-66.21],
  lily:[-4.732,.851,-51.522,-5.242,.046,-51.579,28]
};
const labels=process.argv.slice(2);
if(labels.includes('--list')) {
  console.log(Object.keys(views).join(' '));
}else{
  for(const name of labels)if(!Object.hasOwn(views,name))throw new Error('Unknown view: '+name);
  const frames=fileURLToPath(new URL('../tests/frames.mjs',import.meta.url));
  const dest=process.env.QD_TEST_OUT?resolve(process.env.QD_TEST_OUT):await mkdtemp(join(tmpdir(),'quiet-street-'));
  await mkdir(dest,{recursive:true});
  for(const name of (labels.length?labels:['start','lane','skyline'])){
    const [x,y,z,tx,ty,tz,fov=64,width=1024,height=640]=views[name];
    const pose=[x,y,z,Math.atan2(x-tx,z-tz),Math.atan2(ty-y,Math.hypot(tx-x,tz-z))];
    const folder=await mkdtemp(join(dest,'.render-'));
    const result=spawnSync(process.execPath,[frames,'custom'],{
      env:{...process.env,PHOTO:'1',FRAME_DIR:folder,WIDTH:String(width),HEIGHT:String(height),
        FOV:String(fov),POSE:pose.join(',')},encoding:'utf8'
    });
    if(result.error)throw result.error;
    if(result.status!==0)throw new Error(result.stderr||result.stdout||'Renderer failed: '+name);
    const file=join(dest,name+'.png');
    await rename(join(folder,'custom.png'),file);
    await rmdir(folder);
    console.log(file);
  }
}
