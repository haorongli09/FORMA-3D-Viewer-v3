// Offline frame capture of the real application. No interpolation or stored frame sequence.
// Run from an existing isolated snapshot with FORMA_TEST_ISOLATED_ROOT, FORMA_VIDEO_OUT,
// and FORMA_LLM_OFFLINE=1. The live/private backend is never used.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {launchBrowser} from './browser-test.mjs';
import {startTestServers} from './test-servers.mjs';
assert.equal(process.cwd(),process.env.FORMA_TEST_ISOLATED_ROOT);
assert.equal(process.env.FORMA_LLM_OFFLINE,'1');
const OUT=process.env.FORMA_VIDEO_OUT,FPS=60,video=path.join(OUT,'FORMA-showcase-60fps.mp4');
await fs.mkdir(OUT,{recursive:true});
assert.equal(await fs.stat(video).then(()=>true,()=>false),false,'Never replace an existing video');
const report={fps:FPS,size:[1920,1080],method:'Real app, deterministic 1/60 s RAF steps; streamed JPEG frames into H.264. No interpolation. Loading/preparation omitted between shots.',chapters:[],errors:[],nodePeakRSS:0};
let servers,browser,encoder,encodeDone,encodeLog='';
try{
 servers=await startTestServers();browser=await launchBrowser();const p=await browser.newPage();
 await p.setViewport({width:1920,height:1080,deviceScaleFactor:1});
 p.on('pageerror',e=>report.errors.push(e.message));
 await p.evaluateOnNewDocument(()=>{
  const raf=window.requestAnimationFrame.bind(window),caf=window.cancelAnimationFrame.bind(window),realNow=performance.now.bind(performance);
  const callbacks=new Map();let serial=0,manual=false,time=0;
  window.requestAnimationFrame=cb=>{const id=++serial,entry={cb,native:0};callbacks.set(id,entry);if(!manual)entry.native=raf(t=>{if(!manual&&callbacks.delete(id))cb(t);});return id;};
  window.cancelAnimationFrame=id=>{const entry=callbacks.get(id);if(entry){caf(entry.native);callbacks.delete(id);}};
  const schedule=(id,entry)=>{entry.native=raf(t=>{if(!manual&&callbacks.delete(id))entry.cb(t);});};
  window.__record={
   begin(){manual=true;time=realNow();for(const entry of callbacks.values())caf(entry.native);Object.defineProperty(performance,'now',{configurable:true,value:()=>time});},
   step(){time+=1000/60;const pending=[...callbacks.values()];callbacks.clear();for(const entry of pending)entry.cb(time);},
   end(){delete performance.now;manual=false;for(const [id,entry] of callbacks)schedule(id,entry);},
  };
 });
 encoder=spawn('ffmpeg',['-hide_banner','-loglevel','warning','-n','-f','image2pipe','-framerate',String(FPS),'-vcodec','mjpeg','-i','pipe:0','-vf','scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709','-an','-c:v','libx264','-preset','fast','-crf','19','-threads','2','-pix_fmt','yuv420p','-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-profile:v','high','-level:v','4.2','-fps_mode','passthrough','-movflags','+faststart',video],{windowsHide:true,stdio:['pipe','ignore','pipe']});
 encoder.stderr.on('data',b=>{encodeLog=(encodeLog+b).slice(-5000);});
 encodeDone=once(encoder,'exit');encoder.stdin.on('error',()=>{});
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const ready=()=>p.waitForFunction(()=>window.__FORMA.studio.core.state.selectionStatus==='ready'&&!window.__FORMA.studio.core.state.converting);
 const nav=async route=>{await p.goto(servers.BASE+'/#'+route,{waitUntil:'networkidle0'});};
 let frameCount=0;
 async function shot(id,title,seconds){
  await wait(450);
  await p.evaluate(title=>{
   let caption=document.getElementById('record-caption');if(!caption){caption=document.createElement('div');caption.id='record-caption';caption.style.cssText='position:fixed;bottom:12px;left:50%;transform:translateX(-50%);padding:10px 22px;background:rgba(9,12,14,.94);border:1px solid #786c50;color:#e9e3d4;font:17px Microsoft YaHei,sans-serif;white-space:nowrap;z-index:99999;pointer-events:none';document.body.append(caption);}caption.textContent=title;
   window.__record.begin();
  },title);
  const start=frameCount/FPS,hashes=new Set(),wall=Date.now();
  for(let f=0;f<Math.round(seconds*FPS);f++){
   await p.evaluate(()=>window.__record.step());
   const jpg=await p.screenshot({type:'jpeg',quality:94,optimizeForSpeed:true});
   hashes.add(crypto.createHash('sha256').update(jpg).digest('hex'));
   await new Promise((resolve,reject)=>encoder.stdin.write(jpg,e=>e?reject(e):resolve()));
   frameCount++;report.nodePeakRSS=Math.max(report.nodePeakRSS,process.memoryUsage().rss);
   if(f===0)await fs.writeFile(path.join(OUT,id+'.jpg'),jpg);
  }
  const state=await p.evaluate(()=>{const v=window.__FORMA.viewer,s=window.__FORMA.studio.core.state;return {route:location.hash,entry:v.currentEntry?.id,asset:s.selectedAsset,version:s.selectedVersion,geometry:v.renderer.info.memory,heap:performance.memory?.usedJSHeapSize};});
  await p.evaluate(()=>window.__record.end());
  const chapter={id,title,start,seconds,frames:seconds*FPS,uniqueFrames:hashes.size,captureSeconds:(Date.now()-wall)/1000,state};report.chapters.push(chapter);
  await fs.writeFile(path.join(OUT,'capture-progress.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(chapter));
 }
 if(process.env.FORMA_RECORD_COMPARE_ASSET){
  await nav('/studio');await p.waitForFunction(()=>window.__FORMA.studio.core.state.status==='online');
  await p.evaluate(async({id,version})=>{const c=window.__FORMA.studio.core;await c.selectAsset(id,version);await c.compareVersions(0,version);},{id:process.env.FORMA_RECORD_COMPARE_ASSET,version:Number(process.env.FORMA_RECORD_COMPARE_VERSION)});
  await ready();await p.click('.st-tab[data-pane="material"]');
  await shot('14-compare','14  Before / After · Original 与处理结果对比',4);
  encoder.stdin.end();assert.equal((await encodeDone)[0],0,encodeLog);
 }else{
 await nav('/');await p.waitForFunction(()=>document.querySelector('.cur-stage')?.dataset.modelState==='ready');
 await shot('01-home','01  数字策展首页 · 五件真实琼剧模型',6);
 if(process.env.FORMA_RECORD_PROBE==='1'){encoder.stdin.end();assert.equal((await encodeDone)[0],0);}
 else{
  await p.click('[data-scroll="curPrologue"]');await wait(700);await shot('02-prologue','02  从舞台角色，到数字空间',2);
  await p.evaluate(()=>document.querySelector('.cur-detail')?.scrollIntoView({behavior:'instant',block:'center'}));await shot('03-details','03  冠饰、脸谱与服饰 · 真实模型细节',3);
  await nav('/works');await p.waitForFunction(()=>[...document.querySelectorAll('.cat-work img')].every(e=>e.complete));await shot('04-collection','04  五相图录 · 独立作品浏览',3);
  await p.click('.cat-work[data-work="dan"]');await p.waitForSelector('.v5-work-stage[data-state="ready"]');await shot('05-detail','05  作品详情 · 近距离观察',3);
  const galleryLink='.v5-layer:not([hidden]) .v5-work-actions a[href="#/gallery?work=dan"]';
  await p.$eval(galleryLink,e=>e.scrollIntoView({behavior:'instant',block:'center'}));await wait(450);await p.click(galleryLink);
  console.log('gallery navigation',await p.evaluate(()=>({hash:location.hash,current:window.__FORMA.current?.id})));
  await p.waitForFunction(()=>window.__FORMA.current?.id==='dan');await p.click('#glAdvanced');await shot('06-gallery','06  Gallery · 右侧设置与模型同时可操作',4);
  for(const [id,name] of [['sheng','生角'],['jing-red','净角 · 红谱'],['jing-yellow','净角 · 黄谱'],['jing-white','净角 · 白谱']]){
   await p.click('.gl-selection .asset[data-id="'+id+'"]');await p.waitForFunction(id=>window.__FORMA.current.id===id,{},id);await shot('07-'+id,'07  五件作品 · '+name,2);
  }
  await nav('/studio?demo=aether');await ready();await p.click('#stLayoutReset');
  for(const id of ['aether','flux','prism']){
   await p.click('.asset[data-id="'+id+'"]');await ready();await p.click('.st-tab[data-pane="asset"]');await shot('08-'+id,'08  Technical Playground · '+({aether:'Aether Core',flux:'Flux Sculpture',prism:'Prism Array'}[id]),3);
  }
  await p.click('.asset[data-id="aether"]');await ready();await p.click('.st-tab[data-pane="material"]');await p.click('.st-mat-row');
  await p.$eval('[data-material-number="roughness"]',e=>{e.value='.43';e.dispatchEvent(new Event('input',{bubbles:true}));});await shot('09-live-material','09  实时材质实验 · 尚未写入资产版本',2);
  await p.click('#stConvertPlayground');await p.waitForFunction(()=>!!window.__FORMA.studio.core.state.selectedAsset);await ready();
  report.original=await p.evaluate(()=>({...window.__FORMA.studio.core.state.selection}));
  const originalPath=path.join(process.cwd(),report.original.path),sha=async file=>crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex');report.originalHash=await sha(originalPath);
  await p.click('.st-tab[data-pane="asset"]');await shot('10-original','10  转换为真实 GLB · Original 原始版本',3);
  await p.click('#stAnalyzeBtn2');await shot('11-analyze','11  几何与材质分析 · 真实资产数据',2);
  await p.$$eval('#stOps input[type="checkbox"]',es=>es.forEach(e=>{if(e.checked!==(e.value==='weld'))e.click();}));await p.click('#stRunBtn');
  await p.waitForFunction(()=>window.__FORMA.studio.core.state.selectedVersion>0&&window.__FORMA.studio.core.state.selectionStatus==='ready');await shot('12-process','12  Weld 几何处理 · 保存为新版本',3);
  if(await p.$('#stCompareClose'))await p.$eval('#stCompareClose',e=>{if(e.getClientRects().length)e.click();});
  await p.click('.st-tab[data-pane="material"]');await p.click('.st-mat-row');await p.$eval('[data-material-number="roughness"]',e=>{e.value='.85';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await p.click('#stMatSave');await p.waitForSelector('#stConfirmMaterialSave');await shot('13-confirm','13  保存前确认 · 保留 Original 与已有版本',2);
  await p.click('#stConfirmMaterialSave');await p.waitForFunction(()=>!!window.__FORMA.studio.core.state.rig&&window.__FORMA.studio.core.state.selectedVersion>1);
  await p.evaluate(()=>{const c=window.__FORMA.studio.core;return c.compareVersions(0,c.state.selectedVersion);});
  await shot('14-compare','14  Before / After · Original 与处理结果对比',4);
  await p.click('#stCompareClose');await p.click('.st-tab[data-pane="export"]');await p.click('#stExportBtn');await p.waitForSelector('#stExportRun');await p.click('#stExportRun');
  await p.waitForFunction(()=>!!window.__FORMA.studio.core.state.lastExport);report.export=await p.evaluate(()=>window.__FORMA.studio.core.state.lastExport);await shot('15-export','15  实际导出 GLB · 灯光和屏幕辉光不烘焙进模型',3);
  await (await p.$('#studioFileInput')).uploadFile(path.join(process.cwd(),report.export.afterPath));await ready();await p.waitForFunction(id=>window.__FORMA.studio.core.state.selectedAsset!==id,{},report.original.assetId);
  await p.click('.st-tab[data-pane="asset"]');await shot('16-reimport','16  导出后重新导入 · 完整本地资产工作流',3);
  assert.equal(await sha(originalPath),report.originalHash);report.originalUnchanged=true;
  encoder.stdin.end();assert.equal((await encodeDone)[0],0,encodeLog);
 }
 }
 report.totalFrames=frameCount;report.seconds=frameCount/FPS;assert.equal(report.errors.length,0);
}finally{
 encoder?.stdin.end();if(encoder?.exitCode===null)encoder.kill();await browser?.close();servers?.be.kill();servers?.serve.kill();
 report.encoderLog=encodeLog;await fs.writeFile(path.join(OUT,'capture-report.json'),JSON.stringify(report,null,2));
}
