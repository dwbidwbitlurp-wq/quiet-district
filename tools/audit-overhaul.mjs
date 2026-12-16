/**
 * Confirm a full working copy against a trusted original checkout, without
 * hashing dependencies or temporary previews into the deliverable.
 * Usage: node tools/audit-overhaul.mjs path/to/original
 */
import {readdir,readFile,lstat} from 'node:fs/promises';
import {relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const baseline=resolve(process.argv[2]||'');
assert.ok(process.argv[2],'provide the path to the untouched original checkout');
const updated=fileURLToPath(new URL('../',import.meta.url));
const skipped=new Set(['.git','node_modules','screenshots','frames','output','.cache','__pycache__']);
async function tree(root){
  const files=new Map();
  async function visit(dir){
    for(const entry of await readdir(dir,{withFileTypes:true})){
      if(skipped.has(entry.name))continue;
      const file=resolve(dir,entry.name),rel=relative(root,file).split(sep).join('/');
      if(entry.isDirectory())await visit(file);
      else if(entry.isFile()){
        files.set(rel,{hash:createHash('sha256').update(await readFile(file)).digest('hex'),
          perm:(await lstat(file)).mode&0o100});
      }else throw Error('Unsupported file type: '+rel);
    }
  }
  await visit(root);
  return files;
}
const [old,newer]=await Promise.all([tree(baseline),tree(updated)]);
const missing=[],modified=[],added=[];
for(const [name,info] of old){
  if(!newer.has(name)){missing.push(name);continue;}
  const next=newer.get(name);
  if(name.startsWith('references/')){
    assert.deepEqual(next,info,'Reference unexpectedly changed: '+name);
  }
  if(next.hash!==info.hash||next.perm!==info.perm)modified.push(name);
}
for(const [name,info] of newer)if(!old.has(name)){
  assert.ok(!name.startsWith('references/'),'Private reference folder unexpectedly expanded: '+name);
  added.push(name);
}
const references=new Set([...old].filter(([name])=>name.startsWith('references/')&&!name.endsWith('.md')).map(([,info])=>info.hash));
for(const [name,info] of newer){
  if(name.startsWith('dist/')){
    assert.ok(!references.has(info.hash),'Private source screenshot in playable build: '+name);
  }
}
assert.deepEqual(missing,[],'Original tracked files must be retained');
console.log(JSON.stringify({original:old.size,changed:modified.sort(),added:added.sort(),references:references.size},null,2));
