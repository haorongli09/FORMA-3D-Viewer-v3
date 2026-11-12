// Real pointer/keyboard events, captured between actions at deterministic 60 fps.
// Requires a disposable snapshot; never connect this recorder to the user's backend.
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
const OUT=process.env.FORMA_VIDEO_OUT;assert.ok(OUT);
await fs.mkdir(OUT,{recursive:true});
const report={fps:60,viewport:[1600,850],dpr:1.2,clips:[],captions:[],events:[],errors:[],peakNodeRSS:0};
let browser,servers,encoder,done,log='',total=0,frames=0,x=780,y=450;
const hash=async file=>crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex');
try{
 servers=await startTestServers();browser=await launchBrowser();const p=await browser.newPage();
 await p.setViewport({width:1600,height:850,deviceScaleFactor:1.2});p.on('pageerror',e=>report.errors.push(e.message));
 await p.evaluateOnNewDocument(()=>{
  const raf=requestAnimationFrame.bind(window),caf=cancelAnimationFrame.bind(window),realNow=performance.now.bind(performance),callbacks=new Map();let id=0,manual=false,time=0;
  const schedule=(key,item)=>{item.native=raf(t=>{if(!manual&&callbacks.delete(key))item.cb(t);});};
  window.requestAnimationFrame=cb=>{const key=++id,item={cb,native:0};callbacks.set(key,item);if(!manual)schedule(key,item);return key;};
  window.cancelAnimationFrame=key=>{const item=callbacks.get(key);if(item){caf(item.native);callbacks.delete(key);}};
  window.__capture={
   begin(){manual=true;time=realNow();for(const c of callbacks.values())caf(c.native);Object.defineProperty(performance,'now',{configurable:true,value:()=>time});},
   step(){time+=1000/60;const pending=[...callbacks.values()];callbacks.clear();for(const c of pending)c.cb(time);},
   end(){delete performance.now;manual=false;for(const [key,c] of callbacks)schedule(key,c);},
  };
 });
 await p.goto(servers.BASE+'/#/',{waitUntil:'networkidle0'});await p.waitForSelector('.cur-stage[data-model-state="ready"]');
 await p.evaluate(()=>{
  const overlay=document.createElement('div');overlay.id='capture-pointer';overlay.style.cssText='position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;width:24px;height:30px;filter:drop-shadow(0 1px 2px #0008)';
  overlay.innerHTML='<svg viewBox="0 0 24 30"><path d="M2 2L2 25L8 19L12 28L17 26L13 17L22 17Z" fill="#fff" stroke="#15191b" stroke-width="1.5"/></svg>';
  const ring=document.createElement('div');ring.id='capture-click';ring.style.cssText='position:fixed;z-index:2147483646;pointer-events:none;width:34px;height:34px;border:2px solid #d8bd7f;border-radius:50%;opacity:0;box-sizing:border-box';
  document.body.append(ring,overlay);
 });
 let clickFrame=-1000,clickX=0,clickY=0;
 async function capture(count=1){for(let i=0;i<count;i++){
  await p.evaluate(({x,y,age,cx,cy})=>{__capture.step();const cursor=document.getElementById('capture-pointer'),ring=document.getElementById('capture-click');cursor.style.transform=`translate(${x}px,${y}px)`;ring.style.left=(cx-17)+'px';ring.style.top=(cy-17)+'px';ring.style.opacity=String(Math.max(0,1-age/22));ring.style.transform=`scale(${1+Math.min(age,22)/22*.7})`;},{x,y,age:frames-clickFrame,cx:clickX,cy:clickY});
  const bytes=await p.screenshot({type:'jpeg',quality:96,optimizeForSpeed:true});
  await new Promise((resolve,reject)=>encoder.stdin.write(bytes,e=>e?reject(e):resolve()));frames++;report.peakNodeRSS=Math.max(report.peakNodeRSS,process.memoryUsage().rss);
 }}
 const hold=seconds=>capture(Math.round(seconds*60));
 function caption(text){report.captions.push({time:(total+frames)/60,text});}
 async function move(tx,ty,seconds=.55){const sx=x,sy=y,n=Math.round(seconds*60);for(let i=1;i<=n;i++){const t=i/n,e=t*t*(3-2*t);x=sx+(tx-sx)*e;y=sy+(ty-sy)*e;await p.mouse.move(x,y);await capture();}}
 async function point(selector){
  const element=await p.$(selector);assert.ok(element,'Missing control '+selector);
  await element.evaluate(e=>{const r=e.getBoundingClientRect();if(r.top<65||r.bottom>innerHeight||r.left<0||r.right>innerWidth)e.scrollIntoView({behavior:'instant',block:'nearest'});});
  await capture(4);const r=await element.boundingBox();assert.ok(r&&r.width&&r.height,'Hidden control '+selector);return r;
 }
 async function click(selector){const r=await point(selector);await move(r.x+r.width/2,r.y+r.height/2);await hold(.16);clickFrame=frames;clickX=x;clickY=y;await p.mouse.down();await capture(6);await p.mouse.up();report.events.push({time:(total+frames)/60,action:'click',selector});await hold(.35);}
 async function slider(selector,fraction){const r=await point(selector),start=await p.$eval(selector,e=>(Number(e.value)-Number(e.min))/(Number(e.max)-Number(e.min)));await move(r.x+8+(r.width-16)*start,r.y+r.height/2);await p.mouse.down();clickFrame=frames;clickX=x;clickY=y;await move(r.x+8+(r.width-16)*fraction,y,.85);await p.mouse.up();report.events.push({time:(total+frames)/60,action:'drag-slider',selector,value:await p.$eval(selector,e=>e.value)});await hold(.8);}
 async function until(predicate,max=12){for(let i=0;i<max*5;i++){if(await p.evaluate(predicate))return;await hold(.2);}throw Error('State did not settle: '+predicate.toString());}
 const ready=()=>until(()=>window.__FORMA.studio.core.state.selectionStatus==='ready'&&!window.__FORMA.studio.core.state.converting);
 async function clip(id,fn){
  frames=0;clickFrame=-1000;log='';const file=path.join(OUT,id+'.mp4');assert.equal(await fs.stat(file).then(()=>true,()=>false),false,'Never overwrite a take');
  encoder=spawn('ffmpeg',['-hide_banner','-loglevel','warning','-n','-f','image2pipe','-framerate','60','-vcodec','mjpeg','-i','pipe:0','-vf','scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709','-an','-c:v','libx264','-preset','fast','-crf','16','-threads','2','-pix_fmt','yuv420p','-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-profile:v','high','-level:v','4.2','-movflags','+faststart',file],{windowsHide:true,stdio:['pipe','ignore','pipe']});
  encoder.stderr.on('data',b=>{log=(log+b).slice(-3000);});encoder.stdin.on('error',()=>{});done=once(encoder,'exit');
  await p.evaluate(()=>__capture.begin());await fn();await p.evaluate(()=>__capture.end());encoder.stdin.end();assert.equal((await done)[0],0,log);
  report.clips.push({id,file:path.basename(file),start:total/60,seconds:frames/60,frames});total+=frames;console.log(JSON.stringify(report.clips.at(-1)));await fs.writeFile(path.join(OUT,'record-report.json'),JSON.stringify(report,null,2));
 }
 await clip('01-browse',async()=>{
  caption('01 / 浏览作品   从数字策展首页，进入作品图录');await hold(2);
  await click('#v5Nav a[href="#/works"]');await until(()=>document.querySelector('.cat-work img')?.complete);await hold(1.5);
  await click('.cat-work[data-work="dan"]');await until(()=>!!document.querySelector('.v5-layer:not([hidden]) .v5-work-stage[data-state="ready"]'));await hold(1.5);
  caption('打开单件作品详情，再进入对应的数字展厅');
  await click('.v5-layer:not([hidden]) .v5-work-actions a[href="#/gallery?work=dan"]');await until(()=>window.__FORMA.current?.id==='dan');await hold(1.5);
 });
 await clip('02-gallery',async()=>{
  caption('02 / 自由观展   拖动模型，调整灯光；设置不遮挡视口');
  await click('#autoRotateBtn');await click('#glAdvanced');
  const r=await point('#viewport canvas');await move(r.x+r.width*.46,r.y+r.height*.48);await p.mouse.down();clickFrame=frames;clickX=x;clickY=y;await move(x+170,y-16,1.4);await p.mouse.up();await hold(.9);
  await slider('#lightKey',.65);await slider('#lightKey',.44);await click('#glReset');await hold(.8);
  caption('切换作品，继续观察五件手办的不同造型');await click('#glDrawerClose');
  for(const id of ['sheng','jing-red','jing-yellow','jing-white']){await click('.gl-selection .asset[data-id="'+id+'"]');await until(()=>!window.__FORMA.viewer.busy);await hold(.65);}
 });
 await clip('03-playground',async()=>{
  caption('03 / 技术实验   进入 AI Studio，切换三个实时三维对象');
  await click('#v5Nav a[href="#/studio"]');await until(()=>window.__FORMA.studio.core.state.status==='online');
  for(const key of ['assets','versions','local'])if(await p.$('[data-sect="'+key+'"] .st-sect-head[aria-expanded="true"]'))await click('[data-sect="'+key+'"] .st-sect-head');
  for(const id of ['aether','flux','prism']){await click('.asset[data-id="'+id+'"]');await ready();await hold(1.2);}
  await click('.asset[data-id="aether"]');await ready();
  caption('拖动材质参数，查看实时变化；此时尚未保存为资产版本');
  await click('.st-tab[data-pane="material"]');await click('.st-mat-row');await slider('#stMatEdit [data-material-param="roughness"]',.55);await hold(1.2);
 });
 await clip('04-process',async()=>{
  caption('04 / 真实资产   将当前实验对象转换为 GLB，保留 Original');
  await click('#stConvertPlayground');await until(()=>!!window.__FORMA.studio.core.state.selectedAsset);await ready();
  report.original=await p.evaluate(()=>({...window.__FORMA.studio.core.state.selection}));report.originalHash=await hash(path.join(process.cwd(),report.original.path));
  if(await p.$('[data-sect="versions"] .st-sect-head[aria-expanded="false"]'))await click('[data-sect="versions"] .st-sect-head');
  await click('.st-tab[data-pane="asset"]');await hold(1.3);await click('#stAnalyzeBtn2');await hold(1.5);
  caption('选择 Weld 算子并执行，检查真实处理结果和新版本');
  await click('.st-dock-tab[data-pane="process"]');
  const checked=await p.$$eval('#stOps input[type="checkbox"]:checked',es=>es.filter(e=>e.value!=='weld').map(e=>e.value));for(const op of checked)await click('#stOps input[value="'+op+'"]');
  if(!await p.$eval('#stOps input[value="weld"]',e=>e.checked))await click('#stOps input[value="weld"]');
  await click('#stRunBtn');await until(()=>window.__FORMA.studio.core.state.selectedVersion>0&&window.__FORMA.studio.core.state.selectionStatus==='ready');await hold(2);
  report.process=await p.evaluate(()=>window.__FORMA.studio.core.state.lastRun);assert.ok(report.process.verify.pass);
 });
 await clip('05-compare-export',async()=>{
  if(await p.$eval('#stCompareClose',e=>!!e.getClientRects().length))await click('#stCompareClose');
  caption('05 / 编辑与比较   修改粗糙度，确认保存为新版本');
  await click('.st-tab[data-pane="material"]');await click('.st-mat-row');await slider('#stMatEdit [data-material-param="roughness"]',.88);
  await click('#stSaveTop');await until(()=>!!document.getElementById('stConfirmMaterialSave'));await hold(1);await click('#stConfirmMaterialSave');await until(()=>!!window.__FORMA.studio.core.state.rig&&window.__FORMA.studio.core.state.selectionStatus==='ready');await hold(1);
  caption('明确选择 Original 与新版本，拖动分割条比较差异');
  await click('#stCompareVersions');await hold(.7);await slider('#stSplit',.2);await slider('#stSplit',.8);await slider('#stSplit',.5);
  await click('#stCompareClose');await click('.st-tab[data-pane="export"]');
  caption('导出当前版本，并完成必要的执行确认');
  await click('#stExportRun');await hold(1);await click('#stExportRun');await until(()=>!!window.__FORMA.studio.core.state.lastExport);await hold(1.4);
  report.export=await p.evaluate(()=>window.__FORMA.studio.core.state.lastExport);assert.ok(report.export.verify.pass);
  caption('重新导入刚导出的 GLB，核对可用资产；文件选择窗口不在采集画面中');
  const chooser=p.waitForFileChooser();await click('#stImportBtn');await (await chooser).accept([path.join(process.cwd(),report.export.afterPath)]);await until(()=>window.__FORMA.studio.core.state.selectedAsset!==null&&window.__FORMA.studio.core.state.selectedAsset!==window.__FORMA.studio.core.state.lastRun?.assetId);await ready();
  await click('.st-tab[data-pane="asset"]');await hold(2.5);
  report.reimport=await p.evaluate(()=>({...window.__FORMA.studio.core.state.selection}));
  assert.notEqual(report.reimport.assetId,report.original.assetId);assert.equal(await hash(path.join(process.cwd(),report.original.path)),report.originalHash);
  report.originalUnchanged=true;
 });
 report.frames=total;report.duration=total/60;assert.equal(report.errors.length,0);
 const assTime=t=>`${Math.floor(t/3600)}:${String(Math.floor(t/60)%60).padStart(2,'0')}:${(t%60).toFixed(2).padStart(5,'0')}`;
 const header='[Script Info]\nScriptType: v4.00+\nPlayResX: 1920\nPlayResY: 1080\n\n[V4+ Styles]\nFormat: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding\nStyle: Default,Microsoft YaHei,23,&H00DDDDE4,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,2,30,30,17,1\n\n[Events]\nFormat: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text\n';
 await fs.writeFile(path.join(OUT,'captions.ass'),header+report.captions.map((c,i)=>`Dialogue: 0,${assTime(c.time)},${assTime(report.captions[i+1]?.time??report.duration)},Default,,0,0,0,,${c.text}\n`).join(''));
 await fs.writeFile(path.join(OUT,'concat.txt'),report.clips.map(c=>`file '${c.file}'`).join('\n'));
}finally{
 if(encoder?.exitCode===null){encoder.stdin.end();await done;}
 if(browser){const pages=await browser.pages();await pages.at(-1)?.screenshot({path:path.join(OUT,'last-state.jpg'),type:'jpeg',quality:90}).catch(()=>{});await browser.close();}
 servers?.be.kill();servers?.serve.kill();report.encoderLog=log;await fs.writeFile(path.join(OUT,'record-report.json'),JSON.stringify(report,null,2));
}
