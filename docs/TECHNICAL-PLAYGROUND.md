# Technical Playground / 技术实验区候选

日期：2026-10-27（Asia/Shanghai）。本轮实际实现与验证记录；不代表用户审美验收。

## 基线与启动

- 基线：`feature/codex-v5-collection-catalog` / `185c63665ab49d112ba45d60c184901a5a37402a`，检查时源码干净，仅未跟踪 AGENTS.md 和 PROJECT_RECOVERY.md。
- 本轮分支：`feature/codex-v5-studio-playground`。
- 独立工作区：`D:\haorongli09\FORMA-3D-Viewer-琼剧五手办版\FORMA-3D-Viewer-v3-studio-playground`。
- 双击 `FORMA-Candidate.bat`：完整源码前端 5279、后端 8879；也可在 PowerShell 设置 `$env:PORT='5279'; $env:FORMA_BACKEND_PORT='8879'; npm start`。
- 入口：`http://127.0.0.1:5279/#/studio?demo=aether`。可将 demo 换成 flux 或 prism。
- 当前工作区复用 quality 的 node_modules；新解压包需要 Node >=22.12，并在包内运行 `npm ci`，不升级锁文件。
- 此工作区的 backend/workspace、pipeline-out 与 assets/library 均为本轮隔离验证数据。没有复制或写入私人资产库。源码包不包含这些数据、依赖、凭据或旧候选包。

## 已实现

Gallery 默认选择器与键盘切换只包含五件正式作品及已发布资产。实验入口位于 Studio 独立分组 Technical Playground / 技术实验区。`#aether`、`#/gallery?work=flux`、`#/work/prism` 等旧演示链接迁移到相应 Studio 实验，不再请求不存在的 GLB。

实时实验复用现有 Viewer、Material Lab、Geometry Lab、灯光与视图控制。Asset Inspector 显示实际网格、顶点、三角面、材质数量。无需后端即可观察、调节材质、灯光、环境、线框、网格及辉光。实时实验是临时预览，重新选择对象会重置材质；需要保留时使用顶部转换按钮。

转换从当前真实模型树复制几何、层级、变换和 PBR 材质，由现有 THREE.GLTFExporter 输出 GLB，不包含 Viewer 的辅助对象。后端使用已有 Khronos glTF Validator 校验后再写入新资产。来源、Original、文件清单、SHA256 与校验结果保存在资产元数据；模型节点 extras 也记录来源。相同文件按现有内容哈希复用，转换中的重复点击受阻。

转换后直接进入已有资产工作流，不另建 Studio。处理、材质版本保存、版本比较、导出沿用现有实现。主动确认发布才增加本地 Gallery 资产；重复发布相同版本不会重复添加侧栏条目。

## 本次实际验证

真实 Microsoft Edge（Puppeteer 驱动，非模拟渲染），1600×1000、1366×768、390×844。

| 对象 | 网格 | 三角面 | GLB 校验 | 实际流程 |
| --- | ---: | ---: | --- | --- |
| Aether Core | 25 | 52,864 | 0 错误、0 警告 | 导入、分析、weld、材质确认保存、比较、GLB 导出、重新导入 |
| Flux Sculpture | 4 | 40,528 | 0 错误、0 警告 | 同上 |
| Prism Array | 11 | 13,172 | 0 错误、0 警告 | 同上 |

三者转换前后网格和三角面相同。处理及重新导入后保留三角面数量，三者 Original 文件哈希均未改变。分别实际操作材质粗糙度、灯光预设、线框、网格、鼠标旋转、滚轮缩放和重置。断开后端时三者仍可进入实时预览，导入按钮明确不可用。

还验证了重复转换不增加相同资产、损坏 GLB 在落盘前拒绝、发布取消与确认、已发布资产在 Gallery 载入、快速手办→实验/资产→实验切换、延迟处理版本返回不会接管较新的实验选择、Dock 结果清空、移动端选中后自动收起资产栏、右侧灯光与视图不随 Lab 标签消失。

连续两轮切换三个实验对象后：缓存 3，几何资源 47，纹理资源 20，第二轮未增长。这是有限切换检查，不是长时间压力测试。

五件正式 GLB 均分别在 Gallery 和 Studio 载入，三角面为 47,512 / 46,828 / 49,178 / 47,852 / 46,939；Studio 对应资产和分析报告正常。首页、作品、Gallery 往返无路由错误，Gallery 右侧设置无暗幕且模型继续可操作。

浏览器未记录脚本异常或资源 404。材质保存与导出首次 409 是既有确认协议，第二次确认成功；AI 模型列表在验收中被故意返回 503，未调用外部 AI。

## 修复的根因

- 程序化条目以前被拒绝导入或导航到 Gallery；现在是 Studio 选择状态中的实时模式。
- 选择请求在 await 后缺少代次复核，旧导入/比较可能覆盖新对象；已统一检查选择代次及 Viewer 载入代次。
- 切到实验后 Dock 仍显示前一资产结果；现在同步清空并回到处理说明。
- 实验切换后原资产树、顶部、中央与 Lab 未统一；现在选中对象、来源、资产版本和视口一致。
- 小屏选中模型后资产面板遮挡视口；选择成功自动收起，关闭按钮保持可达。

## 保留与边界

未修改 src/models/procedural.js，未修改任何原始或展示模型、材质贴图、首页/作品样式、正式 Logo 或 Spatial Construction V2 文件。已有五个 Lab、Dock、原始资产保护、确认保存、比较、GLB/GLTF/OBJ/FBX 支持边界及 Agent 入口保留。

导出保存基础 PBR 属性（含颜色、金属度、粗糙度和自发光），不烘焙灯光、环境反射、辉光、辅助网格/台座或相机自动旋转。当前三个生成器没有自定义 shader、蒙皮或动画片段；本轮没有扩展任意自定义着色器/程序动画的导出。实时辉光关闭后的外观更适合与普通 GLB 查看器比较。

本轮实际验证转换资产的 GLB 导出；其他格式和收费/外部 AI 服务未重新实测。移动端使用浏览器窄屏模拟，手机真机及长期 GPU 压力测试待验。

## 证据与回退

本机证据：`D:\ChatGPT\2026-10-26\forma-codex-forma-forma-forma-3d\outputs\playground`。workflow.json、regression.json、interaction.json、final-check.json 记录当前实测，*-studio.png / studio-1366.png / studio-mobile-final.png 为真实截图，*-original.glb / *-export.glb 为真实转换和导出样本。

复现脚本位于同一会话目录的 work/playground，使用候选 5279 与隔离数据。测试期间 FORMA_LLM_OFFLINE=1，拦截模型列表；正常候选启动脚本不设置该开关。未改正式 AI 配置。

回退对照保留原 collection-catalog 工作区及 185c636 完整提交。需要比较时打开原目录 5278，不在有未提交修改的目录执行重置。新 ZIP 根目录 SOURCE.json 记录最终提交及逐文件哈希。未合并 main、未推送、未公开部署。
