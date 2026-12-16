/*
 * Dependency-free preflight for a local copy of the static build. Files are
 * read, parsed and linked, not executed. No runtime network access required.
 * node tests/verify-release.mjs [path/to/dist] [--same-as=second/dist]
 */
import * as vm from 'node:vm';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,relative,dirname,extname,sep} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
if(!vm.SourceTextModule){
  const child=spawnSync(process.execPath,['--experimental-vm-modules','--no-warnings',fileURLToPath(import.meta.url),...process.argv.slice(2)],{stdio:'inherit'});
  process.exit(child.status??1);
}
const own=fileURLToPath(new URL('../dist/',import.meta.url));
const args=process.argv.slice(2),src=resolve(args.find(v=>!v.startsWith('--'))||own);
const dest=args.find(v=>v.startsWith('--same-as='))?.slice(10);
const except=(x,why)=>assert(!x,why);
const bytes=new Map(),files=new Map(),modules=new Map();
const links=new Map();
async function inspect(dir,root=dir,out=new Map()){
  for(const entry of (await fs.readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
    const path=resolve(dir,entry.name),rel=relative(root,path).split(sep).join('/');
    except(entry.name.startsWith('.')||entry.isSymbolicLink(),'hidden file or symlink: '+rel);
    if(entry.isDirectory()){await inspect(path,root,out);continue;}
    assert(entry.isFile(),'unexpected file type '+rel);
    const raw=await fs.readFile(path);
    assert(raw.length>0,'empty asset: '+rel);
    out.set(rel,raw);
  }
  return out;
}
await inspect(src,src,bytes);
if(dest){
  const other=await inspect(resolve(dest));
  assert.deepEqual([...bytes.keys()],[...other.keys()],'release file list differs from accepted build');
  for(const [name,raw] of bytes)assert.ok(raw.equals(other.get(name)),'mismatched release file: '+name);
}
const digest=createHash('sha256');let total=0;
for(const [file,raw] of bytes){
  const ext=extname(file).toLowerCase();
  assert.ok(['.css','.webp','.svg','.js','.woff','.woff2','.txt','.html','.png','.webmanifest'].includes(ext),'review unexpected asset '+file);
  if(ext==='.png'){
    assert.equal(raw.subarray(0,8).toString('hex'),'89504e470d0a1a0a','invalid PNG '+file);
    assert.equal(raw.subarray(12,16).toString(),'IHDR','missing PNG header '+file);
    assert.ok(raw.readUInt32BE(16)>0&&raw.readUInt32BE(20)>0,'empty PNG '+file);
    assert.equal(raw.subarray(-8,-4).toString(),'IEND','truncated PNG '+file);
  }
  if(ext==='.webp'){
    assert.equal(raw.subarray(0,4).toString(),'RIFF',file);
    assert.equal(raw.subarray(8,12).toString(),'WEBP',file);
    assert.equal(raw.readUInt32LE(4),raw.length-8,'truncated WebP '+file);
  }
  if(ext==='.woff'||ext==='.woff2') {
    assert.equal(raw.subarray(0,4).toString(),ext==='.woff'?'wOFF':'wOF2',file);
    assert.equal(raw.readUInt32BE(8),raw.length,'truncated font '+file);
  }
  digest.update(file+'\0'+raw.length+'\0').update(raw);
  total+=raw.length;links.set(file,new Set());
  if(!['.js','.css','.html','.svg','.webmanifest'].includes(ext))continue;
  const text=raw.toString('utf8');files.set(file,text);
  if(!file.startsWith('vendor/')) {
    except(/(?:localhost|127\.0\.0\.1|\/tmp\/|\/workspace\/|preview-entry|Проверка сцен|stubbedModules|QDListen|testViewport|benchOcc)/i.test(text),'development code in '+file);
    except(/(?:https?:\/\/|wss?:\/\/)/i.test(text.replace(/(['"])http:\/\/www\.w3\.org\/(?:2000\/svg|1999\/(?:xlink|xhtml))\1/g,'')),'nonlocal URL in '+file);
  }
  if(ext==='.js')modules.set(file,new vm.SourceTextModule(text,{identifier:file}));
}
function dependency(file,specifier){
  if(!specifier||specifier.startsWith('#')||specifier.startsWith('data:'))return;
  except(/^(?:[a-z][a-z0-9+.-]*:|\/|\\)/i.test(specifier),'non-relative ref in '+file+': '+specifier);
  const local=decodeURIComponent(specifier.split(/[?#]/)[0]);
  const target=relative(src,resolve(src,dirname(file),local)).split(sep).join('/');
  except(target.startsWith('../')||!bytes.has(target),'missing or external ref in '+file+': '+specifier);
  links.get(file).add(target);return target;
}
for(const [name,text] of files) {
  if(name.endsWith('.webmanifest')){
    const manifest=JSON.parse(text);
    assert.ok(manifest.name||manifest.short_name,'app name missing: '+name);
    const localUri=(uri,kind)=>{
      if(uri===undefined)return;
      assert.ok(typeof uri==='string'&&uri.length>0,kind+' must be a URL');
      const root='https://local.invalid/game/';
      const path=new URL(uri,root+name);
      assert.ok(path.href.startsWith(root),'external or non-portable '+kind+': '+uri);
    };
    for(const key of ['start_url','id','scope'])localUri(manifest[key],key);
    for(const link of manifest.shortcuts||[])localUri(link.url,'shortcut');
    const icons=[...(manifest.icons||[]),...(manifest.screenshots||[]),...(manifest.shortcuts||[]).flatMap(s=>s.icons||[])];
    assert.ok(manifest.icons?.length,'missing launcher icons: '+name);
    for(const item of icons){
      localUri(item.src,'icon');
      const target=dependency(name,item.src);
      assert.ok(target&&/\.(?:png|svg|webp)$/i.test(target),'missing or invalid icon: '+item.src);
      if(target.endsWith('.png')){
        if(item.type)assert.equal(item.type,'image/png','PNG icon type: '+target);
        const png=bytes.get(target);
        const real=png.readUInt32BE(16)+'x'+png.readUInt32BE(20);
        if(item.sizes)assert.ok(item.sizes.split(/\s+/).includes(real),'wrong PNG icon dimensions: '+target+' is '+real);
      }
    }
  }
  if(name.endsWith('.html')||name.endsWith('.svg')){
    for(const m of text.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/g))dependency(name,m[1]);
  }
  if(name.endsWith('.css')){
    for(const m of text.matchAll(/url\(\s*["']?([^)"'\s]+)["']?\s*\)/g))dependency(name,m[1]);
  }
  if(name.endsWith('.js')&&!name.startsWith('vendor/')){
    for(const m of text.matchAll(/new URL\(\s*["']([^"']+)["']\s*,\s*import\.meta\.url/g))dependency(name,m[1]);
    for(const m of text.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g))dependency(name,m[1]);
    if(name.startsWith('engine/'))for(const m of text.matchAll(/\$\(\s*["']([\w-]+)["']\s*\)/g))
      assert.ok(files.get('index.html').includes('id="'+m[1]+'"'),'missing HTML control '+m[1]+' in '+name);
  }
}
for(const mod of modules.values()){
  if(mod.status==='unlinked')await mod.link((spec,owner)=>{
    assert(spec.startsWith('.'),'bare import: '+spec);
    const dep=dependency(owner.identifier,spec);
    assert(modules.has(dep),'not an ESM source: '+dep);
    return modules.get(dep);
  });
  assert.equal(mod.status,'linked',mod.identifier);
}
const entry=files.get('index.html');
assert.ok(entry?.includes('src="./engine/main.js"'),'shipping main entry required');
const ids=[...entry.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(ids.length,new Set(ids).size,'duplicate control id');
for(const m of entry.matchAll(/href="#([^"]+)"/g))assert(ids.includes(m[1]),'missing symbol '+m[1]);
// Dynamic, local texture names used by the geometry builders.
const forge=files.get('street/forge.js');
for(const m of forge.matchAll(/\b(?:map|relief):\s*'([a-z0-9-]+)'/g))dependency('street/forge.js','./surfaces/'+m[1]+'.webp');
for(const m of files.get('interiors.js').matchAll(/'([\w-]+\.webp)'/g))dependency('interiors.js','./inside/'+m[1]);
for(const id of ['body','head','bodyLite','headLite','glove','gloveLite','canvas','herd'])dependency('giraffe.js','./assets/giraffe/'+id+'.webp');
for(const def of forge.matchAll(/\bmap:\s*'([a-z0-9-]+)'([^{}\n]*)\}/g)){
  if(def[2].includes('normal:')&&!def[2].includes('relief:'))dependency('street/forge.js','./surfaces/'+def[1]+'-n.webp');
}
for(const name of ['park-reflection','street-reflection','cross-reflection'])dependency('street/forge.js','./surfaces/'+name+'.webp');
for(const lic of ['vendor/three-license.txt','assets/Manrope-OFL.txt','assets/Oswald-OFL.txt'])assert.ok(bytes.has(lic),'missing license '+lic);
const reachable=new Set();
function trace(file){if(reachable.has(file))return;reachable.add(file);for(const n of links.get(file))trace(n);}
trace('index.html');
const unused=[...bytes.keys()].filter(file=>!reachable.has(file)&&!file.endsWith('.txt'));
console.log(JSON.stringify({files:bytes.size,modules:modules.size,bytes:total,controls:ids.length,unused,sha256:digest.digest('hex'),mirror:!!dest}));
if(args.includes('--strict'))assert.deepEqual(unused,[],'unreferenced files in the static build');
