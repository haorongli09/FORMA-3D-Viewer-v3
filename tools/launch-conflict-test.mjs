import {createServer} from 'node:net';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
const checks=[];
async function reserve(){const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));return s;}
async function launch(front,back){
 const child=spawn(process.execPath,['tools/launch.mjs'],{windowsHide:true,env:{...process.env,PORT:String(front),FORMA_BACKEND_PORT:String(back),FORMA_NO_OPEN:'1'},stdio:['ignore','pipe','pipe']});
 let output='';for(const s of [child.stdout,child.stderr])s.on('data',b=>output+=b);
 const timer=setTimeout(()=>child.kill(),8000);
 const code=await new Promise((r,j)=>{child.once('error',j);child.once('exit',r);});clearTimeout(timer);
 return {code,output};
}
for(const occupied of ['front','back']){
 const a=await reserve(),b=await reserve(),front=a.address().port,back=b.address().port;
 const held=occupied==='front'?a:b,free=occupied==='front'?b:a;
 await new Promise(r=>free.close(r));
 try{
  const r=await launch(front,back);assert.equal(r.code,1);assert.match(r.output,/已被占用/);assert.doesNotMatch(r.output,/启动完成|启动 AI 管线后端/);
  assert.ok(held.listening);checks.push(occupied+' conflict exits before starting or opening another checkout');
 }finally{await new Promise(r=>held.close(r));}
}
const invalid=await launch(5282,5282);assert.equal(invalid.code,1);assert.match(invalid.output,/不同的有效端口/);checks.push('invalid configuration fails before spawning services');
console.log(checks.join('\n'));
if(process.env.FORMA_TEST_OUTPUT_DIR)await fs.writeFile(path.join(process.env.FORMA_TEST_OUTPUT_DIR,'launcher.json'),JSON.stringify({checks},null,2));
