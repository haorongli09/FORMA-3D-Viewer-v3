import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {launchBrowser} from './browser-test.mjs';
import {startTestServers} from './test-servers.mjs';
const OUT=process.env.FORMA_TEST_OUTPUT_DIR,checks=[],errors=[],metrics={};
assert.equal(process.cwd(),process.env.FORMA_TEST_ISOLATED_ROOT);
const check=(name,value)=>{assert.ok(value,name);checks.push(name);console.log('ok '+name);};
let browser,servers,baseline;
try{
 servers=await startTestServers();browser=await launchBrowser();const p=await browser.newPage();
 await p.setViewport({width:1366,height:768});p.on('pageerror',e=>errors.push(e.message));
 const ready=()=>p.waitForFunction(()=>window.__FORMA?.studio.core.state.selectionStatus==='ready'&&!window.__FORMA.studio.core.state.converting);
 const settled=()=>p.waitForFunction(()=>!document.querySelector('#toastWrap .toast'));
 if(process.env.FORMA_BASELINE_DIR){
  baseline=spawn(process.execPath,['serve.mjs'],{cwd:process.env.FORMA_BASELINE_DIR,env:{...process.env,PORT:'0',HOST:'127.0.0.1'},windowsHide:true,stdio:['ignore','pipe','pipe']});
  const url=await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Baseline startup timeout')),10000);baseline.stdout.on('data',b=>{const m=String(b).match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(t);resolve(m[0]);}});baseline.once('error',reject);});
  await p.goto(url+'/#/gallery?work=sheng',{waitUntil:'networkidle0'});await p.waitForFunction(()=>window.__FORMA?.info.modelTris===47512);
  await p.click('#autoRotateBtn');await p.click('#glReset');
  metrics.baselineViewport=await p.$eval('#viewport',e=>({width:e.clientWidth,height:e.clientHeight}));
  await settled();
  await p.screenshot({path:path.join(OUT,'gallery-before-1366.png')});
 }
 await p.goto(servers.BASE+'/#/gallery?work=sheng',{waitUntil:'networkidle0'});await p.waitForFunction(()=>window.__FORMA?.info.modelTris===47512);
 await p.click('#autoRotateBtn');await p.click('#glReset');
 metrics.candidateViewport=await p.$eval('#viewport',e=>({width:e.clientWidth,height:e.clientHeight}));
 if(metrics.baselineViewport)check('desktop model gains at least 30px with same viewport width',metrics.candidateViewport.height>=metrics.baselineViewport.height+30&&metrics.candidateViewport.width===metrics.baselineViewport.width);
 check('one visible reset control with every quick operation retained',await p.evaluate(()=>['autoRotateBtn','wireframeQuick','gridQuick','plinthQuick','captureBtn','glReset','glAdvanced'].every(id=>document.getElementById(id).getClientRects().length)&&!document.getElementById('resetChip').getClientRects().length));
 await settled();
 await p.screenshot({path:path.join(OUT,'gallery-after-1366.png')});
 for(const id of ['sheng','dan','jing-red','jing-yellow','jing-white']){
  await p.click('.gl-selection .asset[data-id="'+id+'"]');await p.waitForFunction(id=>window.__FORMA.current?.id===id,{},id);
  check(id+' reading and detail link match actual model',await p.evaluate(id=>!document.getElementById('glReading').hidden&&document.getElementById('glReadingCopy').textContent.length>25&&document.getElementById('glDetailLink').getAttribute('href')==='#/work/'+id&&window.__FORMA.info.modelTris>40000,id));
 }
 await p.click('#glDetailLink');await p.waitForSelector('.v5-layer:not([hidden]) .v5-work-stage[data-state="ready"]');
 check('Gallery detail link reaches corresponding real work',await p.$eval('#v5Tech-jing-white',e=>e.textContent.includes('46,939')));
 await p.goBack({waitUntil:'networkidle0'});await p.waitForFunction(()=>window.__FORMA.current?.id==='jing-white');
 await p.click('#glAdvanced');
 check('right settings retain normal model brightness and interaction',await p.evaluate(()=>!document.getElementById('glDrawer').hidden&&document.getElementById('shade').hidden&&window.__FORMA.viewer.controls.enabled));
 await p.click('#glDrawerClose');
 check('close settings returns to artwork reading',await p.$eval('#glReading',e=>e.getClientRects().length>0));
 await p.goto(servers.BASE+'/#/studio?demo=aether',{waitUntil:'networkidle0'});await ready();await p.waitForFunction(()=>window.__FORMA.studio.core.state.status==='online');
 for(const id of ['aether','flux','prism']){
  await p.click('.asset[data-id="'+id+'"]');await ready();
  check(id+' identity separates live scene from disk version',await p.evaluate(()=>document.getElementById('stCurrentVersion').textContent==='实时实验'&&document.getElementById('stSaveState').textContent.includes('临时预览')));
  await p.click('.st-tab[data-pane="material"]');
  check(id+' Material Lab describes actual live conversion boundary',await p.$eval('#stMaterialPurpose',e=>e.textContent.includes('实时实验')&&!e.textContent.includes('Edited')));
  const materials=await p.evaluate(()=>{const groups=new Map();window.__FORMA.viewer.modelRoot.traverse(o=>{if(!o.isMesh)return;for(const m of new Set(Array.isArray(o.material)?o.material:[o.material])){const entry=groups.get(m.uuid);if(entry)entry.uses++;else groups.set(m.uuid,{uuid:m.uuid,uses:1,roughness:m.roughness});}});return [...groups.values()];});
  check(id+' one editable entry per actual material object',await p.$$eval('.st-mat-row',(rows,materials)=>rows.length===materials.length&&materials.every(m=>rows.some(r=>r.dataset.mat===m.uuid)),materials));
  const shared=materials.filter(m=>m.uses>1).sort((a,b)=>b.uses-a.uses)[0];
  await p.click('.st-mat-row[data-mat="'+shared.uuid+'"]');
  check(id+' shared material clearly identifies affected meshes',await p.$eval('#stMatEdit',(e,uses)=>e.textContent.includes(uses+' 个网格共享'),shared.uses));
  await p.$eval('[data-material-number="roughness"]',e=>{e.value='.47';e.dispatchEvent(new Event('input',{bubbles:true}));});
  check(id+' shared edit reaches all its meshes without changing other materials',await p.evaluate(({materials,shared})=>{let uses=0,valid=true;window.__FORMA.viewer.modelRoot.traverse(o=>{if(!o.isMesh)return;for(const m of new Set(Array.isArray(o.material)?o.material:[o.material])){if(m.uuid===shared.uuid){uses++;valid&&=m.roughness===.47;}else valid&&=m.roughness===materials.find(old=>old.uuid===m.uuid).roughness;}});return valid&&uses===shared.uses;},{materials,shared}));
  check(id+' selected material and displayed roughness follow actual edit',await p.$$eval('.st-mat-row.is-active',(rows,uuid)=>rows.length===1&&rows[0].dataset.mat===uuid&&rows[0].getAttribute('aria-pressed')==='true'&&rows[0].textContent.includes('R0.47'),shared.uuid));
  metrics[id]={materialEntries:materials.length,sharedMeshes:shared.uses};
  check(id+' preview keeps lighting visible without claiming saved version',await p.evaluate(()=>document.getElementById('stMatSave').hidden&&document.querySelector('.st-scene-controls').getClientRects().length>0&&document.getElementById('stCurrentVersion').textContent==='实时实验'));
 }
 await settled();await p.screenshot({path:path.join(OUT,'studio-live-1366.png')});
 await p.click('#stConvertPlayground');await p.waitForFunction(()=>!!window.__FORMA.studio.core.state.selectedAsset);await ready();
 check('real conversion is labeled Original with original file identity',await p.evaluate(()=>document.getElementById('stCurrentVersion').textContent==='Original'&&document.getElementById('stAssetName').textContent===window.__FORMA.studio.core.state.selection.name&&window.__FORMA.studio.core.state.selectedVersion===0));
 check('asset Material Lab explains new version instead of overwriting',await p.$eval('#stMaterialPurpose',e=>e.textContent.includes('Edited')&&e.textContent.includes('保留 Original')));
 await p.click('.st-mat-row');await p.$eval('[data-material-number="roughness"]',e=>{e.value='.62';e.dispatchEvent(new Event('input',{bubbles:true}));});
 check('dirty draft stays explicitly unsaved on Original',await p.evaluate(()=>document.getElementById('stSaveState').textContent.includes('未保存')&&document.getElementById('stCurrentVersion').textContent==='Original'));
 await p.click('#stSaveTop');await p.waitForSelector('#stConfirmMaterialSave');await p.click('#stConfirmMaterialSave');
 await p.waitForFunction(()=>window.__FORMA.studio.core.state.selectedVersion>0&&!!window.__FORMA.studio.core.state.rig);
 check('saved badge follows actual verified version',await p.evaluate(()=>document.getElementById('stCurrentVersion').textContent==='v'+window.__FORMA.studio.core.state.selectedVersion&&window.__FORMA.studio.core.state.lastRun.verify.pass));
 await p.click('#stCompareClose');await settled();await p.screenshot({path:path.join(OUT,'studio-version-1366.png')});
 const fullName='琼剧数字手办材质研究_完整冠饰与戏服_已确认的导出候选版本_20261112.glb';
 await p.$eval('#stAssetName',(e,name)=>e.textContent=name,fullName);
 check('long asset name remains visible and does not overlap state',await p.evaluate(()=>{const n=document.getElementById('stAssetName'),v=document.getElementById('stCurrentVersion'),s=document.getElementById('stSaveState');return n.scrollHeight<=n.clientHeight+1&&n.scrollWidth<=n.clientWidth+1&&n.getBoundingClientRect().right<=v.getBoundingClientRect().left&&v.getBoundingClientRect().bottom<=document.getElementById('studioToolbar').getBoundingClientRect().bottom&&s.getBoundingClientRect().right<=innerWidth;}));
 await p.setViewport({width:1440,height:900});await p.goto(servers.BASE+'/#/gallery?work=dan',{waitUntil:'networkidle0'});await p.waitForFunction(()=>window.__FORMA.current?.id==='dan');
 check('1440px Gallery keeps five works and footer actions in view',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.gl-selection').getBoundingClientRect().bottom<=innerHeight&&document.getElementById('glAdvanced').getClientRects().length));
 check('no uncaught browser exceptions',errors.length===0);
}finally{await browser?.close();servers?.be.kill();servers?.serve.kill();baseline?.kill();await fs.writeFile(path.join(OUT,'report.json'),JSON.stringify({checks,errors,metrics,scope:'Desktop only; phone-specific design awaits desktop approval.'},null,2));}
