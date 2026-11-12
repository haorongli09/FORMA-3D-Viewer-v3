// Focused browser regression: real models and disposable backend, never user data.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {launchBrowser} from './browser-test.mjs';
import {startTestServers} from './test-servers.mjs';
const OUT=process.env.FORMA_TEST_OUTPUT_DIR;
assert.equal(process.cwd(),process.env.FORMA_TEST_ISOLATED_ROOT);
const checks=[],errors=[],metrics={};
const check=(name,value)=>{assert.ok(value,name);checks.push(name);console.log('ok '+name);};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const active='.v5-layer:not([hidden]) ',stage=active+'.v5-work-stage';
let browser,servers;
try{
 servers=await startTestServers();browser=await launchBrowser();const p=await browser.newPage();
 p.on('pageerror',e=>errors.push(e.message));
 await p.setViewport({width:1366,height:768,deviceScaleFactor:1});
 await p.evaluateOnNewDocument(()=>{
  const get=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(...args){
   const gl=get.apply(this,args);
   if(gl&&args[0].startsWith('webgl')&&!gl.__counted){
    gl.__counted=true;this.__draws=0;
    for(const key of ['drawElements','drawArrays']){const fn=gl[key];gl[key]=(...a)=>{this.__draws++;return fn.apply(gl,a);};}
   }
   return gl;
  };
 });
 const goto=route=>p.goto(servers.BASE+'/#'+route,{waitUntil:'networkidle0'});
 const ready=()=>p.waitForSelector(stage+'[data-state="ready"]');
 await goto('/');
 await p.waitForSelector('.cur-stage[data-model-state="ready"]');
 check('home renders all five real figures',await p.$eval('.cur-stage',e=>e.dataset.figures==='5'));
 // Use the actual visible motion button even if a later style renames it.
 await p.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.getClientRects().length&&b.textContent.includes('暂停动态')).focus());
 await p.keyboard.press('Space');
 check('Space activates focused Hero button instead of hidden Gallery',await p.$eval('.cur-motion',b=>b.getAttribute('aria-pressed')==='true'));
 await p.screenshot({path:path.join(OUT,'home.png')});
 await goto('/works');
 check('collection has five detail links',await p.$$eval('a[href^="#/work/"]',es=>new Set(es.filter(e=>e.getClientRects().length).map(e=>e.hash)).size===5));
 for(const id of ['sheng','dan','jing-red','jing-yellow','jing-white']){
  await goto('/work/'+id);await ready();
  check(id+' real detail and geometry report',await p.$eval('#v5Tech-'+id,e=>e.textContent.includes('真实解析')));
  await p.click(active+'.v5-work-tools button');await delay(700);
  const draws=await p.$eval(stage+' canvas',e=>e.__draws);await delay(500);
  const extra=await p.$eval(stage+' canvas',e=>e.__draws)-draws;
  metrics[id]={pausedDrawsOver500ms:extra};check(id+' pause stops continuous rendering',extra===0);
  const before=await (await p.$(stage)).screenshot();
  await p.focus(stage+' canvas');await p.keyboard.press('ArrowRight');await delay(450);
  check(id+' keyboard changes actual rendered view',!before.equals(await (await p.$(stage)).screenshot()));
  await p.keyboard.press('Home');await delay(100);
  if(id==='sheng')await p.screenshot({path:path.join(OUT,'detail-desktop.png')});
  await p.click(active+'a[href="#/gallery?work='+id+'"]');
  await p.waitForFunction(id=>window.__FORMA.current?.id===id&&window.__FORMA.info.modelTris>40000,{},id);
  check(id+' Gallery identity matches requested detail',await p.evaluate(id=>window.__FORMA.viewer.currentEntry.id===id&&document.querySelector('.asset.selected')?.dataset.id===id,id));
  check(id+' detail canvas released on leaving',await p.$$eval('.v5-work-stage canvas',es=>es.length===0));
 }
 await p.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='观展设置').focus());
 await p.keyboard.press('Space');
 check('Gallery settings opens with keyboard and no modal shade',await p.evaluate(()=>document.querySelector('#shade').hidden&&[...document.querySelectorAll('button')].some(b=>b.textContent==='返回信息'&&b.getClientRects().length)));
 await p.screenshot({path:path.join(OUT,'gallery.png')});
 await goto('/work/sheng');await ready();
 await p.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);await delay(700);
 check('live reduced-motion preference pauses detail',await p.$eval(active+'.v5-work-tools button',e=>e.getAttribute('aria-pressed')==='false'));
 await p.focus(stage+' canvas');await p.keyboard.press('ArrowLeft');
 check('reduced-motion detail remains keyboard operable',await p.$eval(stage+' canvas',e=>e===document.activeElement));
 await goto('/works');await p.goBack({waitUntil:'networkidle0'});await ready();
 await p.goForward({waitUntil:'networkidle0'});
 check('browser Back and Forward preserve independent collection route',await p.evaluate(()=>location.hash==='#/works'));
 await goto('/work/dan');await ready();await p.reload({waitUntil:'networkidle0'});await ready();
 check('detail refresh and reentry render the selected work',await p.$eval(active+'.v5-work-info h1',e=>e.textContent.includes('旦角')));
 // Hold the actual request: verify poster, failure, retry and context-loss recovery.
 await p.setCacheEnabled(false);await p.setRequestInterception(true);let held;
 const intercept=r=>{if(r.url().endsWith('/portfolio-v1/jing-red.glb'))held=r;else if(r.url().endsWith('/api/models'))r.respond({status:503,contentType:'application/json',body:'{"error":{"message":"offline test"}}'});else r.continue();};
 p.on('request',intercept);
 await p.goto(servers.BASE+'/#/work/jing-red',{waitUntil:'domcontentloaded'});
 await p.waitForSelector(stage+'[data-state="loading"]');
 await p.waitForFunction(s=>document.querySelector(s+' img')?.naturalWidth>0,{},stage);
 check('slow real GLB has a visible poster and honest loading state',await p.$eval(stage,e=>e.getAttribute('aria-busy')==='true'&&!e.querySelector('img').hidden));
 await p.screenshot({path:path.join(OUT,'detail-loading.png')});
 assert.ok(held);await held.abort('failed');
 await p.waitForSelector(stage+'[data-state="error"]');
 check('failure ends skeleton and offers retry',await p.$eval(stage,e=>{const work=e.closest('.v5-work');return work.textContent.includes('暂时无法读取')&&work.textContent.includes('重新加载')&&!work.querySelector('.v5-skeleton');}));
 await p.screenshot({path:path.join(OUT,'detail-retry.png')});
 p.off('request',intercept);await p.setRequestInterception(false);
 await p.focus(stage+' button');await p.keyboard.press('Space');await ready();
 check('keyboard retry loads actual model without route reload',await p.$eval('#v5Tech-jing-red',e=>e.textContent.includes('49,178')));
 await p.$eval(stage+' canvas',c=>c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
 await p.waitForSelector(stage+'[data-state="error"]');
 await p.click(stage+' button');await ready();check('lost WebGL context can recover through same retry',true);
 for(const width of [1440,390]){
  await p.setViewport({width,height:width===390?844:900});
  for(const route of ['/','/works','/work/dan','/gallery?work=dan','/studio?demo=prism']){
   await goto(route);
   if(route.startsWith('/work/'))await ready();
   if(route.startsWith('/studio'))await p.waitForFunction(()=>window.__FORMA.current?.id==='prism');
   check(route+' at '+width+' has no horizontal overflow',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(width===390&&route==='/work/dan'){
    await p.hover(stage);await p.mouse.wheel({deltaY:400});await delay(500);
    check('wheel over detail scrolls the page',await p.evaluate(()=>document.querySelector('.v5-layer:not([hidden])').scrollTop>0||scrollY>0||document.querySelector('#v5Outlet').scrollTop>0));
    await p.$eval(stage,e=>e.scrollIntoView({block:'start'}));await p.screenshot({path:path.join(OUT,'detail-mobile.png')});
   }
  }
 }
 await p.setViewport({width:1366,height:768});await goto('/studio?demo=aether');
 await p.waitForFunction(()=>window.__FORMA.studio.core.state.selectionStatus==='ready');
 for(const id of ['aether','flux','prism']){
  await p.evaluate(id=>window.__FORMA.select(id),id);
  await p.waitForFunction(id=>window.__FORMA.current?.id===id&&window.__FORMA.studio.core.state.selectionStatus==='ready',{},id);
  check(id+' live playground selection is consistent',await p.evaluate(id=>window.__FORMA.viewer.currentEntry.id===id&&window.__FORMA.studio.core.state.playground.id===id&&document.querySelectorAll('.asset.selected').length===1,id));
 }
 await p.screenshot({path:path.join(OUT,'studio.png')});
 await goto('/');check('home returns after Studio with no exceptions',errors.length===0);
}finally{
 await browser?.close();servers?.be.kill();servers?.serve.kill();
 await fs.writeFile(path.join(OUT,'report.json'),JSON.stringify({checks,errors,metrics,device:'Installed desktop Edge; mobile emulation only, no physical phone.'},null,2));
}
