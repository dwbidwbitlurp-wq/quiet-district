import {test} from 'node:test';
import assert from 'node:assert/strict';
import {journalState,routeCaption,nearestUnfound} from '../dist/cartography.js';
import {OBSERVATIONS} from '../dist/engine/observations.js';
import {CLUES} from '../dist/engine/story.js';

test('journal hides unread notes and separates observed entries from the main route',()=>{
  const ctx={clues:CLUES,found:new Set(),observed:new Set()};
  let s=journalState(ctx);
  assert.deepEqual(s.notes,[]);
  assert.equal(s.count,0);
  assert.equal(s.items.length,3);
  assert.ok(!s.items.some(c=>c.id==='giraffe'));
  for(const entry of OBSERVATIONS) {
    ctx.observed.add(entry.id);
    s=journalState(ctx);
    assert.deepEqual(s.notes.map(n=>n.id),[...ctx.observed]);
    assert.equal(s.count,0);
    assert.equal(s.items.length,3);
  }
  ctx.found.add('home');
  assert.equal(journalState(ctx,'chapel').focus.id,'chapel');
  assert.equal(journalState(ctx,'giraffe').focus.id,'alley');
  ctx.found.add('alley');ctx.found.add('chapel');
  s=journalState(ctx);
  assert.equal(s.focus.id,'giraffe');
  assert.equal(s.items.length,4);assert.equal(s.total,3);assert.equal(s.count,3);
  ctx.found.add('giraffe');s=journalState(ctx);
  assert.ok(s.items.every(c=>c.found));assert.equal(s.count,3);
  assert.equal(s.notes.length,OBSERVATIONS.length);
});
test('journal route labels round up like the HUD and give correct bearings',()=>{
  const zero={x:0,z:0};
  assert.equal(routeCaption([]),'');
  assert.equal(routeCaption([zero]),'Уже рядом');
  assert.equal(routeCaption([zero,{x:0,z:-63.22}]),'64 м · Сначала на север');
  assert.equal(routeCaption([zero,{x:-10,z:-10}]),'15 м · Сначала на северо-запад');
  assert.equal(routeCaption([zero,{x:6,z:0},{x:6,z:12}]),'18 м · Сначала на восток');
  assert.equal(routeCaption([zero,{x:0,z:15}]),'15 м · Сначала на юг');
});
test('nearest objective uses the walkable route rather than the direct distance, without exposing extras',()=>{
  const start={x:0,z:0};
  const items=[{id:'first',x:3,z:0},{id:'second',x:8,z:0},{id:'seen',found:true},{id:'park',walkTo:true}];
  const lookup=item=>{
    if(item.id==='first')return [start,{x:2,z:5},item];
    if(item.id==='second')return [start,item];
    throw Error('looked up a found or optional destination');
  };
  assert.deepEqual(nearestUnfound(items,lookup),{item:items[1],metres:8});
  assert.equal(nearestUnfound(items,()=>null),null);
});

test('postcard, origami and backpack remain the only three counts after extra walks appear',()=>{
  const ctx={clues:CLUES,found:new Set(CLUES.map(c=>c.id)),observed:new Set()};
  let s=journalState(ctx,'bridge');
  assert.equal(s.walks.length,0);
  assert.equal(s.locations.length,4);
  assert.equal(s.focus.id,'giraffe');
  ctx.found.add('giraffe');
  for(const name of ['bridge','dock','greenhouse','nursery']){
    s=journalState(ctx,name);
    assert.equal(s.items.length,4);
    assert.equal(s.locations.length,8);
    assert.equal(s.walks.length,4);
    assert.equal(s.focus.id,name);
    assert.equal(s.focus.walkTo,true);
    assert.equal(s.focus.radius,1.10);
    assert.equal(s.count,3);
    assert.equal(s.total,3);
    assert.ok(!s.items.includes(s.focus));
    assert.deepEqual(s.notes,[]);
  }
  assert.equal(journalState(ctx).focus.id,'giraffe');
  ctx.found.clear();
  assert.equal(journalState(ctx,'greenhouse').locations.length,3);
});
