/**
 * Exercise the shipped entry point with real browser controls. Optional
 * development tool: supply Playwright on Node's module path and CHROME if
 * using an existing headless browser. No game code or dependencies patched.
 */
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
const dist=path.resolve(__dirname,'../dist');
const srv=http.createServer(async(req,res)=>{
  const uri=new URL(req.url,'http://127.0.0.1');
  const file=path.resolve(dist,'.'+(uri.pathname==='/'?'/index.html':uri.pathname));
  if(!file.startsWith(dist+path.sep)){res.writeHead(403).end();return;}
  const types={html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',
    svg:'image/svg+xml',webp:'image/webp',woff:'font/woff',png:'image/png',webmanifest:'application/manifest+json'};
  try{
    const bytes=await fs.readFile(file);
    res.writeHead(200,{'Content-Type':types[path.extname(file).slice(1)]||'application/octet-stream'}).end(bytes);
  }catch{res.writeHead(404).end();}
});
const cases=[
  {render:'webgl',mobile:false,width:832,height:520,quality:'low'},
  {render:'canvas',mobile:true,width:412,height:844,quality:'low'}
].filter(item=>!process.env.RENDER||item.render===process.env.RENDER);
async function exercise(browser,origin,{render,mobile,width,height,quality}){
  const canvas=render==='canvas';
  const context=await browser.newContext({hasTouch:mobile,isMobile:mobile,
    viewport:{width,height},deviceScaleFactor:1,reducedMotion:'reduce'});
  const page=await context.newPage();
  page.setDefaultTimeout(90000);
  const errors=[];
  page.on('pageerror',error=>errors.push(String(error)));
  page.on('console',message=>{
    if(message.type()==='error')errors.push(message.text());
    if(message.text().startsWith('Quiet District photo:'))console.warn(message.text());
  });
  page.on('response',response=>{if(response.status()>=400&&!response.url().endsWith('/favicon.ico'))errors.push(String(response.status())+' '+response.url())});
  await page.addInitScript(quality=>{
    localStorage.setItem('quiet-district:1:settings',JSON.stringify({quality,audio:false,motion:false,lock:false,autoResolution:false}));
  },quality);
  const wait=(s,state='visible')=>page.locator(s).waitFor({state,timeout:120000});
  const press=async(s)=>mobile?page.locator(s).tap():page.locator(s).click();
  try{
    console.log(render,'loading entry point');
    await page.goto(origin+(canvas?'/#quiet-canvas':'/'),{waitUntil:'domcontentloaded'});
    await wait('#start');
    assert.equal(await page.locator('html').getAttribute('data-renderer'),render);
    await press('#start');
    await wait('#hud');
    console.log(render,'game started');
    if(process.env.SETTINGS_ONLY==='1'){
      if(mobile)await press('#hud-pause');else await page.keyboard.press('Escape');
      await wait('#pause');
      await press('#pause [data-open=settings]');
      await wait('#quality-label');
      const readMode=()=>page.locator('#quality-label').textContent();
      const expected=canvas?'Качество графики · Canvas 2D':'Качество графики · WebGL 2';
      assert.equal(await readMode(),expected);
      await press('[data-quality=medium]');
      assert.equal(await readMode(),expected);
      assert.equal(await page.locator('[data-quality=medium]').getAttribute('aria-pressed'),'true');
      assert.deepEqual(errors.filter(error=>!error.includes('favicon.ico')),[]);
      console.log(render,'OK: renderer label and preset selector');
      return;
    }
    const routeChecks=process.env.PHOTO_ONLY!=='1';
    if(routeChecks){
    if(mobile)await press('#light');else await page.keyboard.press('f');
    assert.equal(await page.locator('#light').getAttribute('aria-pressed'),'true');
    if(mobile)await press('#hud-journal');else await page.keyboard.press('m');
    await wait('.qd-guide');
    const fit=page.locator('.qd-fit'),plan=page.locator('.qd-plan');
    const overview=await plan.getAttribute('viewBox');
    await press('.qd-fit');
    assert.equal(await fit.getAttribute('aria-pressed'),'true');
    assert.notEqual(await plan.getAttribute('viewBox'),overview);
    if(process.env.MAP_PROOF_DIR){
      await fs.mkdir(process.env.MAP_PROOF_DIR,{recursive:true});
      await page.screenshot({path:path.join(process.env.MAP_PROOF_DIR,render+'-map.png')});
    }
    await press('.qd-locate');
    assert.equal(await fit.getAttribute('aria-pressed'),'false');
    await press('.qd-guide');
    await wait('#hud-route');
    console.log(render,'route ready');
    const distance=await page.locator('#route-distance').textContent();
    assert.match(distance,/\d/);
    if(mobile){
      await wait('#joystick');
      const {x,y,width,height}=await page.locator('#joystick').boundingBox();
      const client=await context.newCDPSession(page);
      const fire=(type,points)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:points});
      const cx=x+width*.5,cy=y+height*.5;
      await fire('touchStart',[{x:cx,y:cy}]);
      await fire('touchMove',[{x:cx,y:cy-height*.36}]);
      try{
        await page.waitForFunction(d=>document.getElementById('route-distance').textContent!==d,distance,{timeout:25000});
      }finally{await fire('touchEnd',[]);}
    }else{
      await page.keyboard.down('ArrowUp');
      try{
        await page.waitForFunction(d=>document.getElementById('route-distance').textContent!==d,distance,{timeout:25000});
      }finally{await page.keyboard.up('ArrowUp');}
    }
    // At headless speeds an exact distance is not meaningful, so only check
    // for a changed route distance, not assumed simulation frame count.
    console.log(render,'movement confirmed');
    if(process.env.MAP_ONLY==='1'){
      assert.deepEqual(errors.filter(error=>!error.includes('favicon.ico')),[]);
      console.log(render,'OK: map fit, locate, live route and player movement');
      return;
    }
    }
    if(mobile)await press('#hud-pause');else await page.keyboard.press('Escape');
    await wait('#pause');
    await press('#pause [data-open=photo]');
    await wait('#capture');
    await press('#toggle-grid');
    assert.equal(await page.locator('#toggle-grid').getAttribute('aria-pressed'),'true');
    console.log(render,'photo controls ready');
    await press('#capture');
    console.log(render,'shutter pressed');
    await page.waitForFunction(()=>document.querySelector('#print-sheet[open]')||
      document.querySelector('#toast:not([hidden])')?.textContent?.includes('Не удалось подготовить снимок'),null,{timeout:45000});
    assert.equal(await page.locator('#print-sheet[open]').count(),1,
      'photo failed: '+await page.locator('#toast').textContent());
    await page.waitForFunction(()=>[...document.querySelectorAll('#print-sheet img')]
      .some(img=>img.complete&&img.naturalWidth>100),null,{timeout:15000});
    await press('#print-album');
    await page.waitForFunction(()=>document.querySelector('#print-album').textContent==='К альбому');
    await press('#print-album');
    await wait('#album-sheet[open]');
    await press('#album-close');
    await wait('#capture');
    await press('#end-photo');
    await wait('#pause');
    await press('#resume');
    await wait('#hud');
    await page.goto(origin+'/?resume=1'+(canvas?'#quiet-canvas':''),{waitUntil:'domcontentloaded'});
    await wait('#start');
    assert.match(await page.locator('#start').textContent(),/Продолжить/);
    await press('#start');
    await wait(routeChecks?'#hud-route':'#hud');
    assert.deepEqual(errors.filter(error=>!error.includes('favicon.ico')),[]);
    console.log(render,mobile?'portrait touch':'desktop','OK: load, move, map guidance, photo/album and reload');
  }catch(error){
    const state=await page.locator('html').evaluate(node=>({
      ready:node.dataset.loading,renderer:node.dataset.renderer,mode:node.dataset.mode,
      route:node.querySelector('#route-distance')?.textContent,hidden:document.hidden,
      error:node.querySelector('#error:not([hidden])')?.textContent?.trim()
    })).catch(()=>({}));
    console.error({render,state,errors});
    throw error;
  }finally{await context.close();}
}
(async()=>{
  await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
    browser=await chromium.launch({executablePath:process.env.CHROME||undefined,headless:true,
      args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
    for(const run of cases)await exercise(browser,'http://127.0.0.1:'+srv.address().port,run);
  }finally{await browser?.close();srv.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
