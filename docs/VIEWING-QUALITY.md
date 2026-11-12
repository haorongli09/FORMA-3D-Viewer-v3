# 电脑端观看质量候选 · 2026-11-12

本轮基于用户选定的 Technical Playground `bb756c97738c56226bc955422910a6806b82028b`，保留数字策展首页、独立图录、非模态 Gallery 右栏、专业 Studio、正式 A / Spatial Construction V2。先完成有实际证据的观看与可靠性改善，电脑端视觉效果仍由用户审阅。手机专门设计等待电脑端确定。

## 工程、启动与回退

- 工作区：`D:\haorongli09\FORMA-3D-Viewer-琼剧五手办版\FORMA-3D-Viewer-v3-viewing-quality`。
- 分支：`feature/codex-v5-viewing-quality`；运行代码提交：`9f22c33863e7a417de08a44fd0682d0d8673e4e8`。后续文档提交不改变运行代码；交付包 SOURCE.json 记录完整源码 HEAD。
- 本轮只在新 worktree 修改，原 `studio-playground` 的 tracked 文件保持干净，三个原有未跟踪接续文件保留。quality、原工程和所有历史包未覆盖。
- 本地/远程 main 本轮只读核验均为 `0b7c3d00ae47ac7fe385dbfa8dc8868f93d1e14a`。没有合并、推送或部署。
- 完整候选入口：[首页](http://127.0.0.1:5282/#/)、[作品](http://127.0.0.1:5282/#/works)、[生角详情](http://127.0.0.1:5282/#/work/sheng)、[Gallery](http://127.0.0.1:5282/#/gallery?work=sheng)、[Studio](http://127.0.0.1:5282/#/studio?demo=aether)。后端 8882，测试 AI 离线。

在本工作区 PowerShell 启动（当前服务运行时无需重复）：

```powershell
$env:PORT='5282'
$env:FORMA_BACKEND_PORT='8882'
$env:FORMA_LLM_OFFLINE='1'
npm start
```

现有依赖通过 junction 复用，无升级。启动器核对两端口与 HTTP 健康后才报成功；占用即停止，不终止或误用别的工程。移到新机器时按锁文件 `npm ci`，然后启动。查看终端实际目录及地址。

回退使用保留的 `FORMA-3D-Viewer-v3-studio-playground` / `bb756c9` 和独立空闲端口，或从该提交建立独立 worktree。不要 reset 当前目录或覆盖工作区数据。新候选的用户资产和旧私人工作区相互独立。

## 实际改善与前后证据

| 问题 | 本轮实现 | 直接查看 |
|---|---|---|
| 详情加载失败只显示错误，参数长期等待，没有恢复入口 | 真实作品图作载入预览，明确结束失败状态并原位重试；WebGL 中断也可恢复 | [之前](evidence/viewing-quality/before-detail-failed.png) / [恢复入口](evidence/viewing-quality/after-detail-retry.png) |
| 详情缺暂停/复位；键盘观察不清楚 | 模型下方提供自动旋转/暂停、最佳视角、返回作品集；聚焦后方向键 / Home / Space，减少动态偏好即时生效 | [1366×768 实景](evidence/viewing-quality/after-detail-desktop.png) |
| 从 Gallery 经 Studio 返回原作品，缓存 root 仍 hidden，只剩台座 | 重新挂载缓存展品时恢复实际模型可见性 | [之前](evidence/viewing-quality/before-gallery-return.png) / [之后](evidence/viewing-quality/after-gallery-return.png) |
| 换作品加载失败，URL 与视口不一致；旧失败清除新进度 | 保留实际在看的作品和地址，显示非模态重试；请求序号同时保护进度与错误状态 | `tools/gallery-recovery-test.mjs` 的真实请求阻塞/失败注入 |
| 全局 Space 抢走导航按钮和公共页的操作 | 只处理可见主视口，保留按钮/输入/链接的原生键盘行为，Esc 仍关闭帮助 | 首页 Hero、Gallery 设置和帮助真实键盘操作通过 |
| 端口占用仍尝试复用，可能打开另一个旧工程 | 在启动前检查两端口，拒绝复用；日志明确根目录、健康失败返回非零 | 实际占用前端/后端测试，已有服务仍存活 |

Gallery 的观展设置仍在正常右栏，主视口保持亮度和操作能力：[当前实景](evidence/viewing-quality/after-gallery-settings.png)。未重做首页、图录或 Studio，也没有修改五件模型与材质。

## 本轮实际验证

完整机器记录在 [viewing-quality-results.json](audit/viewing-quality-results.json)。原始日志/截图在 `test-out/viewing-quality/`；测试写资产的操作仅发生在一次创建、后续复用的隔离快照中，未使用私人资产库。

- Windows / Node 24.22.0 / Edge 157.0.4341.42 / RTX 4060 Laptop：1440×900 和 1366×768 桌面真实浏览器。首页五模型群像、独立图录、五件详情/Gallery 身份与三角形数量、导航/返回/刷新、反复进出、右栏无全屏遮罩、键盘与减少动态偏好均检查。
- 五件详情手动停止并等待阻尼稳定后，各 500ms 采样为 0 WebGL draw calls；按键改变真实渲染画面，离开详情释放其 canvas。没有推算整体 FPS、续航或真机温度改善。
- 固定 512×512、相同归一化几何/机位/灯光/曝光/材质条件：详情与 Gallery 平均 RGB 通道差 0.52–1.43（0–255 标度），低于已有 1.5 阈值；诊断图包含原贴图无光/带光/灰模/法线。模型哈希、数据保留、单位法线与 Khronos 结构检查通过。旦角/白谱的残留面片仍在，不宣称已经修复。
- 三个实验对象分别进行了实际材质预览、灯光入口、GLB 转换与独立 Khronos 校验：Aether 25 网格/52,864 三角形；Flux 4/40,528；Prism 11/13,172；三者均 0 error / 0 warning。UV UNUSED_OBJECT 信息不代表文件失败。
- 一件真实生角 GLB：导入 → 47,512 三角形分析 → 粗糙度预览的未保存状态 → 确认保存新版本 → 实际版本比较 → 导出 → 重导入，贴图和修改参数保留，Original SHA-256 未变。转换后的 Aether 还执行了适用的真实 weld 算子。没有外部 AI 调用。
- 静态包逐文件哈希验证、五件详情和 Gallery、刷新保持、正式 A、V2 播放、减少动态静态图、动效模块故意缺失后的静态回退通过。Studio 明确为介绍页且不发起后端请求。44 项通过，0 失败；它不代表静态包具备资产处理后端。
- 本轮早期已有 390px 桌面浏览器模拟回归记录；在用户追加“先电脑端”后停止手机专门设计，静态最终验收仅跑桌面。没有手机真机验收。

新增测试命令：`node tests/run.mjs --only=viewing-quality`（隔离快照）。本轮实际分别执行相关子脚本；初次整组运行曾因过期测试选择器失败，未冒充整组全绿。独立静态包使用 `FORMA_STATIC_CANDIDATE` 指定现有包运行 `node tools/static-pack-test.mjs`；`FORMA_TEST_DESKTOP_ONLY=1` 只检查桌面，默认保留原有多尺寸覆盖。旧测试中的单件 Hero/首页五卡片断言已更新为当前批准的群像与独立图录；500px 硬编码改为实际 canvas 填满现有布局且占过半屏幕的检查，没有改变产品布局去迎合旧断言。

## 来源、保护与限制

来源和三点取舍见 [QUALITY-SOURCES.md](QUALITY-SOURCES.md)。复用 Three.js OrbitControls；参考官方加载状态模式和藏品导航层级。外站模型/大图未成功运行的部分如实记为未验证。Product Design 方法用于真实审计；Figma/ MagicPath 只读检查连接/额度，没有生成原型、额外依赖或付费服务。

正式品牌五个文件全部匹配 `assets/brand/PROVENANCE.json`。原始模型、展示资产、第三方 vendor 和正式品牌均无修改。源码/静态包的文件清单与常见凭据模式检查未发现匹配；这不是全面安全审计。私人 workspace、凭据、node_modules 与测试缓存不进入源码快照或静态包。

教师制作原始模型，用户参与项目制作与 3D 打印；详细署名和授权仍待确认。这里只作本地交付，不公开分发。手机真机、Safari、读屏器、长时间压力和外部 AI 未验证；复杂 FBX 等既有边界继续见 KNOWN-ISSUES.md。

## 交付

独立本地交付目录：`D:\FORMA-deliveries\2026-11-12-viewing-quality`。源码快照、静态候选 ZIP、SOURCE.json、SHA256SUMS.txt 和启动说明放在同一目录；已有包不覆盖。静态解压后 `node serve.mjs`，可设置空闲 PORT，地址以日志为准；本地完整 Studio 使用源码候选。

下一步是用户查看电脑端候选并给出具体视觉反馈。手机专门设计不提前实施；不得把本轮工程验证或历史“已批准”文档等同于用户对当前画面的最终认可。
