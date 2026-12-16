import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createArchive,defaultSettings,validSave} from '../dist/engine/story.js';
import {CROUCH_HEIGHT,EYE_HEIGHT} from '../dist/engine/physics.js';
import {journalState} from '../dist/cartography.js';
import {createGuide} from '../dist/engine/guide.js';
import {makeWorld} from '../tests/world.mjs';

function database() {
  const values=new Map();
  return {
    lock:false,denied:false,
    getItem(k){if(this.denied)throw Error('disabled');return values.get(k)??null;},
    setItem(k,v){if(this.lock||this.denied)throw Error('full');values.set(k,String(v));},
    removeItem(k){values.delete(k);}
  };
}
const walk=(n,ids=[],delta={})=>({
  found:new Set(ids),observed:['seeds'],time:n,distance:2*n,
  player:{x:0,z:30-n*.2,yaw:.15,pitch:-.06,crouched:true},
  activeGuide:'chapel',flashlight:{visible:true},...delta
});

test('legacy saves still work, transient or locked goals cannot be smuggled into a restored route',()=>{
  const old=validSave({version:1,position:{x:0,z:32,pitch:.02,yaw:0},found:['alley']});
  assert.equal(old.activeGuide,null);assert.equal(old.crouched,false);assert.equal(old.lamp,false);
  for(const id of ['giraffe','toString','frames','seeds','unknown',42,null]){
    const record=validSave({...old,activeGuide:id,crouched:'yes',lamp:1});
    assert.equal(record.activeGuide,null);assert.equal(record.lamp,false);assert.equal(record.crouched,false);
  }
  const done=validSave({...old,found:['home','alley','chapel'],activeGuide:'giraffe'});
  assert.equal(done.activeGuide,'giraffe');
  assert.equal(validSave({...done,lastSaved:Infinity}).lastSaved,0);
});

test('resume preserves light, posture and chosen route, but not sprint velocity or old world geometry',()=>{
  const c=makeWorld({quality:'medium',software:true});
  const db=database();
  const a=createArchive(db),first=createGuide(c);
  assert.equal(a.openWalk(),null);
  c.player.place({x:-13,z:-16,yaw:1,pitch:-.29},true);
  c.player.vz=-5;c.player.isRunning=true;
  const entry=journalState(c).items.find(v=>v.id==='chapel');
  assert.ok(first.set(entry));
  a.writeSave({...c,time:38.2,distance:57.6,flashlight:{visible:true}});
  c.player.place(c.spawn);c.player.syncCamera(c.settings);
  assert.ok(!c.player.crouched&&c.player.standing===EYE_HEIGHT);
  const reopened=createArchive(db);
  const save=reopened.openWalk();
  assert.ok(save.lamp&&save.crouched);
  c.player.place(save.position,save.crouched);c.player.syncCamera(c.settings);
  assert.equal(c.player.standing,CROUCH_HEIGHT);
  assert.equal(c.camera.position.y,CROUCH_HEIGHT+c.player.floor);
  assert.notEqual(c.player.pitch,0);assert.equal(c.player.vz,0);assert.equal(c.player.isRunning,false);
  assert.equal(save.activeGuide,'chapel');
  const next=createGuide(c);
  assert.ok(next.set(journalState(c).items.find(i=>i.id===save.activeGuide)));
  assert.equal(next.plans,1);assert.ok(next.step().meters>1);
  next.clear();reopened.writeSave(c);
  assert.equal(createArchive(db).readSave().activeGuide,null);
});

test('an older page must not replace a more recent walk in another tab',()=>{
  const db=database(),a=createArchive(db),b=createArchive(db);
  assert.equal(a.openWalk(),null);
  a.writeSave(walk(20,['home']));
  const base=b.openWalk();
  assert.equal(base.time,20);
  b.writeSave(walk(32,['home','alley']));
  const newer=b.readSave();
  assert.ok(newer.lastSaved>base.lastSaved);
  // A passive title read cannot grant the old game permission to overwrite.
  assert.equal(a.readSave().time,32);
  a.writeSave(walk(26,['home']));
  assert.equal(a.persistent,false);assert.equal(a.conflict,true);
  assert.equal(a.readSave().time,26);
  assert.equal(b.readSave().time,32);
  a.writeSave(walk(42,['home','chapel']));b.writeSave(walk(47,['home','alley']));
  assert.equal(a.readSave().time,42);assert.equal(b.readSave().time,47);
  assert.equal(createArchive(db).readSave().time,47);
});

test('readable local progress survives a full quota and later settings fallback',()=>{
  const db=database(),a=createArchive(db);
  const prefs={...defaultSettings(true),master:38,steering:true};
  a.writeSettings(prefs);a.writeSave(walk(39,['alley']));
  db.lock=true;
  const b=createArchive(db);
  assert.equal(b.persistent,false);
  assert.deepEqual(b.readSettings(),prefs);
  assert.equal(b.openWalk().time,39);
  b.writeSave(walk(44,['alley','home']));
  assert.equal(b.readSave().time,44);
  db.lock=false;const c=createArchive(db);
  assert.equal(c.openWalk().time,39);
  db.lock=true;c.writeSettings({...prefs,master:11});
  assert.equal(c.readSave().time,39);
  assert.equal(c.readSettings().master,11);
});

test('mid-walk storage revocation preserves both records and never mislabels quota as a conflict',()=>{
  const db=database(),a=createArchive(db);
  a.writeSettings({...defaultSettings(),master:62});
  a.writeSave(walk(11));db.denied=true;
  a.writeSave(walk(17));assert.equal(a.persistent,false);
  assert.equal(a.conflict,false);assert.equal(a.readSave().time,17);
  assert.equal(a.readSettings().master,62);
  db.denied=false;
  const b=createArchive(db);assert.equal(b.readSave().time,11);
  b.openWalk();b.writeSave(walk(0));assert.equal(b.readSave().time,0);
  assert.ok(b.persistent);
});
