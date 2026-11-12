import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {launchBrowser} from './browser-test.mjs';
import {startTestServers} from './test-servers.mjs';
const checks=[],errors=[],OUT=process.env.FORMA_TEST_OUTPUT_DIR;
const check=(name,value)=>{assert.ok(value,name);checks.push(name);console.log('ok '+name);};
let browser,servers;
try{
 servers=await startTestServers();browser=await launchBrowser();const p=await browser.newPage();
 await p.setViewport({width:1366,height:768});p.on('pageerror',e=>errors.push(e.message));
 for(const route of ['/gallery?work=sheng','/studio?demo=aether','/gallery?work=sheng'])await p.goto(servers.BASE+'/#'+route,{waitUntil:'networkidle0'});
 await p.waitForFunction(()=>window.__FORMA.current.id==='sheng'&&window.__FORMA.viewer.modelRoot.visible&&window.__FORMA.info.renderTriangles>40000);
 check('cached figurine actually visible after Studio return',await p.evaluate(()=>window.__FORMA.current.id==='sheng'&&window.__FORMA.viewer.modelRoot.visible&&window.__FORMA.info.renderTriangles>40000));
 await p.screenshot({path:path.join(OUT,'gallery-return.png')});
 const held=new Map(),waiting=new Map();
 await p.setCacheEnabled(false);await p.setRequestInterception(true);
 p.on('request',r=>{const name=new URL(r.url()).pathname.split('/').pop();if(waiting.has(name)){held.set(name,r);waiting.get(name)();waiting.delete(name);}else r.continue();});
 const request=id=>new Promise(resolve=>waiting.set(id+'.glb',resolve));
 let arrival=request('dan');await p.click('.asset[data-id="dan"]');await arrival;await held.get('dan.glb').abort('failed');
 await p.waitForSelector('#galleryLoadError:not([hidden])');
 check('failed selection preserves actual title, selection and URL',await p.evaluate(()=>location.hash==='#/gallery?work=sheng'&&window.__FORMA.current.id==='sheng'&&document.querySelector('.asset.selected').dataset.id==='sheng'&&window.__FORMA.viewer.modelRoot.visible));
 await p.screenshot({path:path.join(OUT,'gallery-retry.png')});
 await p.click('#galleryLoadError button');await p.waitForFunction(()=>window.__FORMA.current.id==='dan');
 check('retry switches to requested real figurine',await p.evaluate(()=>location.hash==='#/gallery?work=dan'&&window.__FORMA.info.modelTris===46828&&document.querySelector('#galleryLoadError').hidden));
 arrival=request('jing-red');await p.evaluate(()=>{window.__oldSelection=window.__FORMA.select('jing-red');});await arrival;
 arrival=request('jing-yellow');await p.evaluate(()=>{window.__newSelection=window.__FORMA.select('jing-yellow');});await arrival;
 await held.get('jing-red.glb').abort('failed');await p.evaluate(()=>window.__oldSelection);
 check('late failure cannot dismiss newer loading state',await p.evaluate(()=>!document.querySelector('#loader').hidden&&document.querySelector('#galleryLoadError').hidden));
 await held.get('jing-yellow.glb').continue();await p.evaluate(()=>window.__newSelection);
 check('newest request owns Gallery model and route',await p.evaluate(()=>window.__FORMA.current.id==='jing-yellow'&&window.__FORMA.viewer.modelRoot.visible&&location.hash.includes('work=jing-yellow')));
 arrival=request('jing-white');await p.evaluate(()=>{window.__leavingSelection=window.__FORMA.select('jing-white');});await arrival;
 await p.evaluate(()=>location.hash='#/');await p.waitForFunction(()=>document.querySelector('.cur-home:not([hidden])'));
 await held.get('jing-white.glb').abort('failed');await p.evaluate(()=>window.__leavingSelection);
 check('late failed request cannot show Gallery error on homepage',await p.evaluate(()=>document.querySelector('#galleryLoadError').hidden&&!document.querySelector('.cur-home').hidden));
 await p.goto(servers.BASE+'/#/gallery?work=jing-white',{waitUntil:'networkidle0'});
 await p.waitForFunction(()=>window.__FORMA.current.id==='jing-white'&&window.__FORMA.viewer.modelRoot.visible);
 check('reentry succeeds after cancelled request',await p.evaluate(()=>window.__FORMA.current.id==='jing-white'&&window.__FORMA.viewer.modelRoot.visible));
 // Escape must still close help while focus is on a button.
 await p.click('#helpBtn');await p.focus('#helpClose');await p.keyboard.press('Escape');
 check('Escape closes focused help dialog',await p.$eval('#helpModal',e=>e.hidden));
 check('no uncaught browser exceptions',errors.length===0);
}catch(error){
 const p=(await browser.pages()).at(-1);
 console.log(await p.evaluate(()=>({current:window.__FORMA.current?.id,viewer:window.__FORMA.info,visible:window.__FORMA.viewer.modelRoot?.visible,root:window.__FORMA.viewer.modelRoot?.parent?.type,display:getComputedStyle(window.__FORMA.viewer.canvas).display,post:window.__FORMA.viewer.post.active})));
 await p.screenshot({path:path.join(OUT,'failure.png')});throw error;
}finally{
 await browser?.close();servers?.be.kill();servers?.serve.kill();
 await fs.writeFile(path.join(OUT,'report.json'),JSON.stringify({checks,errors},null,2));
}
