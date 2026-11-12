// FORMA 本地完整版一键启动器
// 职责：拉起 AI 管线后端(8787) + 静态前端(5173)，打开浏览器进入展览首页；
// 退出（Ctrl+C / 关窗口）时安全清理本次启动的子进程，不影响用户其他程序。
// 用法：双击 FORMA.bat（内部执行 node tools/launch.mjs）
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BACKEND_PORT = Number(process.env.FORMA_BACKEND_PORT || 8787);
const FRONT_PORT = Number(process.env.PORT || 5173);
const children = [];
let shuttingDown = false;

const say = (msg) => process.stdout.write(msg + '\n');
// 沙箱/便携环境下 process.execPath 可能不可 spawn，回退 PATH 中的 node
const NODE_EXE = fs.existsSync(process.execPath) ? process.execPath : 'node';

function portInUse(port) {
  return new Promise((resolve) => {
    const s = createServer();
    s.once('error', () => resolve(true));
    s.once('listening', () => s.close(() => resolve(false)));
    s.listen(port, '127.0.0.1');
  });
}

function waitHealthy(url, child, timeoutMs = 15000) {
  const t0 = Date.now();
  return new Promise((resolve) => {
    const probe = async () => {
      if(shuttingDown || child.exitCode !== null) return resolve(false);
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(1500) });
        if (r.ok) return resolve(true);
      } catch { /* 未就绪继续探测 */ }
      if (Date.now() - t0 > timeoutMs) return resolve(false);
      setTimeout(probe, 500);
    };
    probe();
  });
}

function start(name, args, env, color) {
  const child = spawn(NODE_EXE, args, {
    cwd: ROOT,
    windowsHide: true,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.push(child);
  const tag = `[${name}]`;
  child.stdout.on('data', (b) => process.stdout.write(b.toString().split('\n').filter(Boolean).map((l) => `${tag} ${l}`).join('\n') + '\n'));
  child.stderr.on('data', (b) => process.stderr.write(b.toString().split('\n').filter(Boolean).map((l) => `${tag} ${l}`).join('\n') + '\n'));
  child.on('exit', (code) => {
    if (!shuttingDown) { say(`\n!! ${name} 意外退出 (code=${code})。请检查上方日志；常见原因：端口被占用或依赖缺失。`); cleanup(1); }
  });
  child.on('error',error=>{say(`!! ${name} 启动失败：${error.message}`);cleanup(1);});
  return child;
}

async function cleanup(exitCode=0) {
  if (shuttingDown) return;
  shuttingDown = true;
  say('\n正在停止 FORMA 服务…');
  for (const c of children) {
    try { c.kill(); } catch { /* 已退出 */ }
  }
  // 给子进程一点时间退出；Windows 上 node 的 kill() 发送终止信号即可
  return new Promise(()=>setTimeout(() => process.exit(exitCode), 600));
}

process.on('SIGINT', ()=>cleanup());
process.on('SIGTERM', ()=>cleanup());
process.on('exit', () => { for (const c of children) { try { c.kill(); } catch { /* noop */ } } });

say('==============================================');
say('  FORMA V5 · 本地完整版');
say('  数字展厅 + AI 资产管线（分析/优化/导出）');
say('==============================================\n');

// Never reuse an occupied port: it may belong to another checkout or private workspace.
if(![BACKEND_PORT,FRONT_PORT].every(p=>Number.isInteger(p)&&p>0&&p<=65535)||BACKEND_PORT===FRONT_PORT){
  say('✗ PORT 与 FORMA_BACKEND_PORT 必须是不同的有效端口（1–65535）。');process.exit(1);
}
for(const [label,port,variable] of [['后端',BACKEND_PORT,'FORMA_BACKEND_PORT'],['前端',FRONT_PORT,'PORT']]){
  if(await portInUse(port)){
    say(`✗ ${label}端口 ${port} 已被占用，未启动或打开任何页面。`);
    say(`  请使用已确认的原服务地址，或设置 ${variable} 为空闲端口后重试；其他服务保持运行。`);
    process.exit(1);
  }
}
say(`工程目录：${ROOT}\n`);
say(`• 启动 AI 管线后端 :${BACKEND_PORT} …`);
const backend=start('后端',['backend/server.mjs'],{FORMA_BACKEND_PORT:String(BACKEND_PORT)});
if(!await waitHealthy(`http://127.0.0.1:${BACKEND_PORT}/api/health`,backend)){
  say('✗ 后端未就绪，本次启动已停止；请检查日志和项目依赖。');await cleanup(1);
}
say(`  ✓ 后端就绪 (http://127.0.0.1:${BACKEND_PORT})\n`);
say(`• 启动前端服务 :${FRONT_PORT} …`);
const frontend=start('前端',['serve.mjs'],{PORT:String(FRONT_PORT),FORMA_BACKEND:`http://127.0.0.1:${BACKEND_PORT}`});
if(!await waitHealthy(`http://127.0.0.1:${FRONT_PORT}/`,frontend)){
  say('✗ 前端未就绪，本次启动已停止；请检查日志。');await cleanup(1);
}

const url = `http://127.0.0.1:${FRONT_PORT}/#/`;
say(`\n✓ 启动完成：${url}`);
say(process.env.FORMA_NO_OPEN==='1'?'  自动打开已关闭；按 Ctrl+C 停止本次服务。\n':'  浏览器将自动打开；关闭本窗口或按 Ctrl+C 停止本次服务。\n');

// 打开默认浏览器（Windows）
if (process.platform === 'win32' && process.env.FORMA_NO_OPEN !== '1') {
  spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
}

// 保活：后端/前端任一意外退出时提示（不自动拉起，避免端口竞争）
setInterval(() => { /* keepalive；真实事件由 child exit 监听处理 */ }, 60000);
