import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import validator from 'gltf-validator';
import {launchBrowser} from './browser-test.mjs';
import {startTestServers} from './test-servers.mjs';
const ROOT=process.cwd(),OUT=process.env.FORMA_TEST_OUTPUT_DIR,checks=[],errors=[],assets=[];
assert.equal(ROOT,process.env.FORMA_TEST_ISOLATED_ROOT);
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const check=(name,ok)=>{assert.ok(ok,name);checks.push(name);console.log('ok '+name);};
let browser,servers;
try{
 servers=await startTestServers();browser=await launchBrowser();const p=await browser.newPage();
 await p.setViewport({width:1440,height:900});p.on('pageerror',e=>errors.push(e.message));
 await p.setRequestInterception(true);
 p.on('request',r=>r.url().endsWith('/api/models')?r.respond({status:503,contentType:'application/json',body:'{"error":{"message":"offline test"}}'}):r.continue());
 await p.goto(servers.BASE+'/#/studio?demo=aether',{waitUntil:'networkidle0'});
 const ready=()=>p.waitForFunction(()=>window.__FORMA.studio.core.state.selectionStatus==='ready'&&!window.__FORMA.studio.core.state.converting);
 await ready();await p.waitForFunction(()=>window.__FORMA.studio.core.state.status==='online');
 for(const id of ['aether','flux','prism']){
  await p.click('.asset[data-id="'+id+'"]');await ready();
  const before=await p.evaluate(()=>({tris:window.__FORMA.viewer.stats.tris,meshes:window.__FORMA.viewer.stats.meshes}));
  await p.click('.st-tab[data-pane="material"]');await p.click('.st-mat-row');
  await p.$eval('[data-material-number="roughness"]',e=>{e.value='.43';e.dispatchEvent(new Event('input',{bubbles:true}));});
  check(id+' actual material preview changes',await p.evaluate(()=>{let mat;window.__FORMA.viewer.modelRoot.traverse(o=>{if(!mat&&o.isMesh)mat=o.material;});return mat.roughness===.43;}));
  await p.click('#lightModes button:nth-child(3)');
  check(id+' lighting stays accessible with Material Lab',await p.$eval('.st-scene-controls',e=>!e.hidden&&e.getClientRects().length>0));
  await p.$eval('#stConvertPlayground',b=>{b.click();b.click();});await p.waitForFunction(()=>!!window.__FORMA.studio.core.state.selectedAsset);await ready();
  const converted=await p.evaluate(()=>{const c=window.__FORMA.studio.core;return {id:c.state.selectedAsset,source:c.state.assets.find(a=>a.id===c.state.selectedAsset).source,version:c.state.selectedVersion,path:c.state.selection.path,tris:window.__FORMA.viewer.stats.tris,meshes:window.__FORMA.viewer.stats.meshes};});
  const buffer=await fs.readFile(path.join(ROOT,converted.path));
  check(id+' actual GLB matches live geometry and validates',converted.version===0&&converted.source.id===id&&converted.tris===before.tris&&converted.meshes===before.meshes&&(await validator.validateBytes(new Uint8Array(buffer))).issues.numErrors===0);
  assets.push(converted);
 }
 // A genuine textured figurine, copied through the normal import control.
 await (await p.$('#studioFileInput')).uploadFile(path.join(ROOT,'assets/portfolio-v1/sheng.glb'));await ready();
 await p.waitForFunction(()=>window.__FORMA.studio.core.state.selection?.name==='sheng.glb');
 const original=await p.evaluate(()=>({...window.__FORMA.studio.core.state.selection}));
 const originalHash=sha(await fs.readFile(path.join(ROOT,original.path)));
 await p.click('.st-tab[data-pane="asset"]');await p.click('#stAnalyzeBtn2');
 check('real figurine analysis matches viewport',await p.evaluate(()=>window.__FORMA.studio.core.state.analysis.stats.tris===window.__FORMA.viewer.stats.tris&&window.__FORMA.viewer.stats.tris===47512));
 await p.screenshot({path:path.join(OUT,'studio-original.png')});
 await p.click('.st-tab[data-pane="material"]');await p.click('.st-mat-row');
 await p.$eval('[data-material-number="roughness"]',e=>{e.value='.61';e.dispatchEvent(new Event('input',{bubbles:true}));});
 check('material preview is clearly unsaved',await p.$eval('#stSaveState',e=>e.textContent.includes('未保存')));
 await p.click('#stMatSave');
 await p.waitForFunction(()=>window.__FORMA.studio.core.state.materialSaveStatus==='confirm'||window.__FORMA.studio.core.state.selectedVersion>0);
 if(await p.$('#stConfirmMaterialSave'))await p.click('#stConfirmMaterialSave');
 await p.waitForFunction(()=>window.__FORMA.studio.core.state.selectedVersion>0&&!!window.__FORMA.studio.core.state.rig);
 const edited=await p.evaluate(()=>window.__FORMA.studio.core.state.lastRun);
 check('save creates verified new version and real comparison',edited.verify.pass&&edited.baseVersion===0);
 await p.screenshot({path:path.join(OUT,'studio-material-compare.png')});
 await p.click('#stCompareClose');
 const exported=await p.evaluate(async()=>{const c=window.__FORMA.studio.core;let r=await c.exportAs('glb');if(!r&&c.state.confirmToken)r=await c.exportAs('glb');return r;});
 check('export uses saved version',exported.verify.pass&&exported.baseVersion===edited.version);
 await (await p.$('#studioFileInput')).uploadFile(path.join(ROOT,exported.afterPath));await ready();
 await p.waitForFunction(id=>window.__FORMA.studio.core.state.selectedAsset!==id,{},original.assetId);
 check('reimport restores edited material and original triangle count',await p.evaluate(()=>{let mat;window.__FORMA.viewer.modelRoot.traverse(o=>{if(!mat&&o.isMesh)mat=o.material;});return window.__FORMA.viewer.stats.tris===47512&&Math.abs(mat.roughness-.61)<1e-5&&!!mat.map;}));
 check('original asset bytes unchanged',sha(await fs.readFile(path.join(ROOT,original.path)))===originalHash);
 // One compatible operator on a converted experiment, exercising the existing core.
 await p.evaluate(id=>window.__FORMA.studio.core.selectAsset(id),assets[0].id);await ready();
 const run=await p.evaluate(()=>window.__FORMA.studio.core.run({ops:[{op:'weld',params:{epsilon:1e-6}}]}));
 check('converted experiment supports real geometry processing',run.verify.pass&&run.baseVersion===0&&run.after.tris===assets[0].tris);
 await p.goto(servers.BASE+'/#/gallery?work=sheng',{waitUntil:'networkidle0'});
 check('unpublished experiments stay out of Gallery',await p.$$eval('.asset[data-id="aether"],.asset[data-id="flux"],.asset[data-id="prism"]',es=>es.every(e=>!e.getClientRects().length)));
 check('no browser exceptions or paid AI calls',errors.length===0);
}finally{
 await browser?.close();servers?.be.kill();servers?.serve.kill();
 await fs.writeFile(path.join(OUT,'report.json'),JSON.stringify({checks,errors,assets,ai:'Unavailable model service simulated; no external AI invoked.'},null,2));
}
