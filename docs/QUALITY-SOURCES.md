# 技术来源与兼容性

## 2026-11-12 电脑端信息与操作整理

- [Three.js Editor](https://threejs.org/editor/)：真实浏览器 1440×900 实际操作“添加 → 网格 → 正方体”，观察当前对象、属性 / 几何 / 材质分组与视口的对应关系。页面显示 r187；FORMA 仍沿用原有 r186，不复制编辑器代码、不升级依赖。对应问题是 Studio 名称 / 版本 / 临时预览混在一起，以及同一材质被误呈现为多个独立条目；实际采用清楚的对象身份、版本标识与共享材质语义。原始观察在本机 `test-out/desktop-clarity-20261112/reference-editor.json` 与对应截图，不打包他站素材。
- [model-viewer Scene Graph 官方示例](https://modelviewer.dev/examples/scenegraph/)：阅读材质修改与导出边界说明。FORMA 的程序化实时场景与磁盘资产具有不同生命周期，采用明确的预览 / 转换 / 新版本说明，未引入其运行库。本次只读文档，未把该页面三维交互计为实测。
- Product Design 审计方法以及布局 / 字体检查用于本机真实页面。Figma / MagicPath 沿用上一阶段只读连接检查结论，本阶段未调用生成或上传，未消耗额外生成额度。没有新开源依赖、字体、图标、模型或贴图；原 Three.js MIT 及全部原许可保留。

## 2026-11-12 观看质量候选

本轮未增加依赖、第三方素材或修改 vendored 代码，仍使用项目 Three.js 0.186.1 / MIT。实际运行 Node 24.22.0、Windows Edge 157.0.4341.42、RTX 4060 Laptop。下表区分采用与未验证，不把参考页面的品牌或艺术素材纳入交付。

| 参考 | 解决的问题 / FORMA 的对应问题 / 实际采用 |
|---|---|
| [Three.js OrbitControls 官方 API](https://threejs.org/docs/pages/OrbitControls.html)及本地 r186 实现 | 自动旋转与阻尼更新、键盘旋转和停止渲染；详情原先持续运行且无明显暂停/复位；复用现有 controls，增加状态控件与按需渲染，没有新查看器库。 |
| [model-viewer 加载示例](https://modelviewer.dev/examples/loading/)与[官方文档](https://modelviewer.dev/docs/index.html) | 海报、加载、可恢复错误的分离；FORMA 详情失败只有报错与持续骨架；采用真实缩略图 + 载入状态 + 原位重试。官方示例网页已尝试真实浏览器按钮，但模型可见等待超时，未声称实测其三维交互。仅借鉴公开文档模式，无资源/源码复制。 |
| [Rijksmuseum 藏品浏览](https://www.rijksmuseum.nl/en/collection) | 藏品与返回路径的持续可发现性；详情缺明确返回与底部仍用机器 ID；实际打开藏品页和检视其导航/信息层级，保留 FORMA 已有视觉并补清楚的控制/返回名称。大图未成功加载，不作为其画质/缩放体验已经验证的依据。 |

已按项目要求查看 awesome 与 awesome-selfhosted 目录；现有 Three.js 足够解决这批问题，没有引入新的开源项目。Product Design 的真实页面审计方法用于故障与层级检查。Figma 仅进行了连接/账号只读核查（Starter / View），MagicPath 仅查询额度；本轮没有使用它们生成设计，也没有上传私人资料或消费生成额度。明确问题直接在隔离原生工程内实现并以真实页面前后验证。

## 历史：第三阶段

未增加新的生产依赖，继续使用锁文件内的 Three.js 0.186.1（MIT）、glTF Transform 4.5.1（MIT）、meshoptimizer 1.3.0（MIT）、Sharp 0.35.5（Apache-2.0）、Khronos glTF Validator 2.0.0-dev.3.10（Apache-2.0）。测试模型与美术资源许可单独记录于 `test-assets/licensed/README.md`；软件库许可不推定覆盖任意艺术素材。

## 本轮采用

- 静态包沿用 postprocessing 6.39.5（Zlib）和 Three.js 内嵌 fflate 0.8.2（MIT）。原许可分别保存在 `vendor/postprocessing/LICENSE.md`（从已锁定 npm 包逐字复制）、`vendor/fflate/LICENSE`（[上游 v0.8.2](https://github.com/101arrowz/fflate/blob/v0.8.2/LICENSE)，Git blob e84f0d6caca033c62946025c0237a499459af698）、既有 `vendor/three/LICENSE`，均纳入静态清单。未修改第三方实现代码。

- [glTF 2.0 规范](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html)：按 bufferView/byteStride/sparse/normalized 与节点 TRS/矩阵语义修正实际读取和场景边界。复用 Three.js 的矩阵计算，没有新增数学依赖。
- [Blender 2.93 FBX 导出器](https://github.com/blender/blender-addons/blob/blender-v2.93-release/io_scene_fbx/export_fbx_bin.py)：核对 alpha、roughness、metallic 的 FBX 连接命名，仅使用文件格式语义，没有复制 GPL 源码。适配器只对已核实 Blender 2.93.x 实施，其他导出器不猜测映射。
- [Three.js GLTFExporter](https://threejs.org/docs/pages/GLTFExporter.html) 与 [MeshStandardMaterial](https://threejs.org/docs/pages/MeshStandardMaterial.html)：沿用浏览器导入与导出，服务端用既有 glTF Transform/Sharp 恢复和打包通道，保持原资产只读。
- Puppeteer Core **25.16.0 / Apache-2.0** 替换开发依赖 22.15.x，移除受影响旧下载/代理链。准确版本与传递依赖在 package-lock.json；[官方运行要求](https://pptr.dev/guides/system-requirements) 为 Node 22.12+。实测 Node 24.22.0、Windows Edge 155/CDP；不宣称所有 Node/浏览器版本均通过。无浏览器自动下载、无生产库升级。

## 评估后暂不引入

- [ufbx](https://github.com/ufbx/ufbx)：MIT/公有领域选项的 C 库，语义覆盖较广；Node 服务需原生/WASM 桥接和 Windows 构建验证。当前已证实的五通道问题可由现有依赖修复，不值得为单个样本引入二进制维护成本。厂商材质、复杂动画/骨骼作为后续专项。
- [Khronos KTX-Software](https://github.com/KhronosGroup/KTX-Software)：主项目采用 [Apache-2.0，第三方组件保留各自许可](https://github.com/KhronosGroup/KTX-Software/blob/main/LICENSE.md)，采用时还需按实际分发版本复核。KTX2/Basis 可解决 GPU 压缩和传输成本，但需要编码器分发、颜色空间/法线质量与浏览器转码矩阵验证。当前 JPEG/WebP 仅是文件压缩，本轮不冒称 KTX2 已实现。

最终 Logo 不属于这些技术来源。只有用户确认的文件或提交可进入 `assets/brand/`，现有品牌组件保留文字回退。
