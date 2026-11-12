# CODEX-HANDOFF — 当前工程交接

## 2026-11-12 60 fps 展示接续

先读 [SMOOTH60.md](SMOOTH60.md)。用户已把网页与视频的目标调整为先尝试 60 fps；当前只改帧调度，不重做设计。1080p / 60 秒 / 60 fps 新片位于 `D:\FORMA-deliveries\2026-11-12-smooth60`，保留旧视频，录制写入仅在测试快照。源码前一回退点 f495ec7，预览仍为 5282 / 8882。手机专项暂缓，未合并 main 或公开发布。

## 2026-11-12 最新用户反馈

电脑端尚未获用户定稿认可，手机版继续暂缓。在 `7477be4` 基础上按四项明确要求完成导航随滚动方向显隐（仅首页 / 作品列表）、删除首页暂停动态按钮、移除页脚指定非商业用途前缀、联系区增加微信及复制。技术说明、版权说明、真实模型与减少动态回退保留。详细范围和本次实际浏览器证据见 TASK_STATE.md 最新段、`test-out/desktop-feedback-20261112/report.json`；当前预览 5282，旧独立包未覆盖。继续以当前 worktree 最新提交工作，不能用旧 ZIP 覆盖；下一步接收本次电脑端修订的反馈。

## 2026-11-12 当前接续：电脑端信息与操作整理

在下述观看质量候选上继续，代码 `b5b8546ef42f77a8fa12c2ba3a225230c5b648f9`。Gallery 压缩重复操作占用并补充真实作品说明；Studio 资产名 / 实时状态 / 版本分开，Material Lab 共享材质去重、选中与摘要同步，预览和落盘边界明确。保留原渲染、资产与处理逻辑。当前测试与少量前后证据以 [VIEWING-QUALITY.md](VIEWING-QUALITY.md) 最新段为准。

同一 worktree / 分支，完整服务 5282 + 8882。`backend/workspace` 已有用户使用过的资产，不得再视为可清空的空测试库；写入验收仅用 `test-out/suite-2026-11-12T08-05-48-722Z/project`。新本地交付 `D:\FORMA-deliveries\2026-11-12-desktop-clarity`；旧源码备份和候选包保留。没有合并、推送、部署。

用户最新顺序：手机版纳入后续完整交付，但先由用户确认电脑端设计。当前已给出真实桌面截图并询问是否可作为手机端基线；没有答复不能当作批准。下一步接收电脑端反馈；确认后才开始手机设计与触摸 / 响应式验收。当前完整目标仍未完成。

## 2026-11-12 上一阶段：观看可靠性

有效候选工作区为 `D:\haorongli09\FORMA-3D-Viewer-琼剧五手办版\FORMA-3D-Viewer-v3-viewing-quality`，分支 `feature/codex-v5-viewing-quality`；运行代码 `9f22c33863e7a417de08a44fd0682d0d8673e4e8`，基于用户选定 `bb756c97738c56226bc955422910a6806b82028b`。当前入口 5282/8882，离线 AI、独立数据。先读 [阶段记录](VIEWING-QUALITY.md) 和 TASK_STATE.md 当前段。

详情操作与失败恢复、Gallery 缓存隐藏和异步加载状态、启动器端口误用已修复并实际验证。三个实验对象、真实 GLB 材质保存/比较/导出/重导入、独立静态包与 A/V2 已复测。原模型和私人数据未改；面片问题仅诊断，未宣称修复。电脑端候选等待用户审阅，手机专门设计延期到电脑端确定后。没有合并 main、推送或公开部署。

下面为历史交接原文；其工作区、版本、环境和通过数量不代表当前状态。

## 2026-10-24 历史交接

2026-10-24：当前发布前收尾基线为实际本地/远程一致的 `c22c14e`，工作分支 `feature/codex-v5-release-closeout`。当前交付以 [发布前收尾报告](RELEASE-CLOSEOUT.md) 为准。上一轮已完成批准的 UX 与正式 A/V2 接入。历史接入详情见 [设计接入验收](DESIGN-INTEGRATION.md)、[Logo 接入约定](LOGO-INTEGRATION.md) 与 [剩余问题](../KNOWN-ISSUES.md) 为准。[RC1 作品集验收](RC1-PORTFOLIO-ACCEPTANCE.md)、第三阶段 [品质报告](V5-QUALITY.md)、阶段 2 [生产闭环记录](V5-PRODUCTION-WORKFLOW.md) 与第一轮审计保留追溯。

## Git 与资产

本轮已核验基线 `c22c14eb0684f4eb1c533400a5f004b4a75c0455`；分阶段提交、完整测试与新候选包来源见发布前收尾报告。上一轮设计实施基线为 `253a1abfe92681f4c093118eace55e6b899be339`。历史 RC1 完整基线为 `83453aafbc1dd8f8885f05d5ab9d1c3215218b65`，作品集代码为 `17ac8ff`。WorkBuddy 完全退出后的早期 Agent 7/7 保留为历史记录；此次收尾重新使用现有配置完成真实 Agent 7/7。外部 compatible 供应商仍未配置。原 RC1 和 RC2 分支/包均保留，没有强制重置或覆盖原工程。

当前开发 worktree：D:\haorongli09\FORMA-3D-Viewer-琼剧五手办版\FORMA-3D-Viewer-v3-quality，分支 feature/codex-v5-release-closeout，从核验的 feature/codex-v5-design-integration 创建。原工程 FORMA-3D-Viewer-v3 保留 feature/codex-v5-audit 与原有未提交文档。不要在两个工作区交叉覆盖，不合并 main 或 force push。

docs/ARCHITECTURE.md 的接手前格式改动必须继续保留，未纳入任何功能提交。原始资产、仓库外 OBJ/MTL/PNG、既有用户工作区资产、凭据均不可覆盖；所有处理输出写新版本。

## 启动与测试

Windows / Node 24.22.0 / npm 11.19.1 / Edge 155 已实测。开发依赖要求 Node >=22.12.0。npm ci 后 npm start（或 FORMA.bat）启动前后端。默认 5173/8787，仅本机。

- npm test：快照隔离测试，不操作真实资产。新增文件先 git add 才会进入快照。
- npm run release:verify：验证静态闭包，不部署。
- node tests/run.mjs --only=workflow：实际 Edge 资产闭环，模型服务被设为不可用以验证普通功能独立。
- node tests/run.mjs --only=agent-live：真实 deepseek-v4-pro 工具调用与实际算子；和故障注入测试分开。
- node tests/run.mjs --only=production-visual：390px/1024px/1600px、对比尺度/裁剪/显存、同机位截图。
- node tests/run.mjs --only=quality：联系/品牌、材质编辑、FBX 通道、无 AI 服务的实际处理与最终截图。
- node tests/run.mjs --only=portfolio：实际五件详情/Gallery、迟到请求、导航循环、刷新、窄屏加载完成后的截图；portfolio-models 检查法线与非破坏输出；node tools/portfolio-render.mjs 做固定条件的模型前后对照。
- providers、fbx-materials、local-security、geometry-semantics：针对性故障与语义回归；cdp、performance 为单独执行的连接/性能验收。

浏览器路径变量 FORMA_BROWSER。测试输出 test-out/suite-*/；不自动清理历史证据。发布打包只允许新目录。静态站点只有展示，处理和真实 Agent 需要本地后端。

## 当前状态约定

选中资产由 core.state.selection 的 assetId/version/path 定义，version=0 为 Original。任何处理、材质保存、导出都从该版本开始。selectAsset 异步切换用请求序号防止旧响应覆盖新状态；作品列表、拖放导入、版本树和已发布条目也走同一身份。

runAssetPipeline 原子保留版本目录；version.json 记录 baseVersion/kind/status。失败产物保留供检查，不能视为通过或发布。GLTF 下载 ZIP 含依赖；发布写独立完整包。

Material Lab 预览不落盘；撤销/重做限定当前材质，保存生成 Edited 版本，切换资产/路由前保护未保存修改；环境反射为预览参数。FBX/OBJ 先在浏览器用匹配版本的 Three.js GLTFExporter 生成新 GLB，经验证后处理，原始资源不变。已核实 Blender 2.93 FBX 的 PBR 通道由服务端恢复；通道报告与风险保存在版本中。

Agent 每个任务独立追踪通过后验的版本；需要风险确认时保存真实待调用工具，使用 resumeRunId 和 token 恢复一次。超时/取消有明确日志，不自动重放失败写入。同步算子只能在安全边界停止。

## WorkBuddy 与许可证

保留现有 WorkBuddy SDK 和服务，真实调用已验证；可替换服务尚未配置外部凭据，其合约测试不等于供应商实连。第三阶段只有 Puppeteer 开发依赖升级，无新生产依赖；许可证与采用/暂缓理由见 QUALITY-SOURCES.md。Avocado 测试模型 CC0，FBX 测试模型使用 ufbx MIT 许可，来源和哈希在 test-assets/licensed/README.md。

## 尚需工作

复杂 FBX 的全部动画/约束/特殊材质、动态变形 bounds、KTX2 GPU 压缩、手机真机性能、批任务取消恢复、持续压力与 worker 隔离仍未完成。不可把固定模型测试扩展成所有格式/模型都无损的承诺。正式 A/V2 已从交接包接入；后续品牌更新仍需经批准的正式交接文件，V3 不接入网页。

详情与 Gallery 已统一渲染基准并通过五件固定条件复测。P1-05 仍有局部几何/基础色贡献，本轮旦角 34 顶点试验只另存候选，未替换展示模型。联系保留公共页脚入口，成功/失败复制反馈已测。原生浏览器 200% 已实测；真机与读屏器待验，六步人工流程见收尾报告。

静态包的显式 showcase 模式只在打包产物中设置；/studio 是实录介绍页，不探测后端决定模式。本地 local 模式始终使用真实工作区。此次 WorkBuddy 已配置服务的真实 Agent 7/7 通过；OpenAI-compatible 外部供应商仍未配置。
