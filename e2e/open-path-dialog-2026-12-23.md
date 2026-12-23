# 2026-12-23 内置打开路径组件专项验收

## 改动范围

- `打开文件` / `打开目录`（工具栏、空态按钮、Ctrl+O、命令面板、侧栏添加根目录）统一先弹出内置 `OpenPathDialog`。
- 对话框只保留：一个路径输入框、最近 5 条历史下拉、「打开」按钮、「选择」按钮（调用系统文件/目录选择器）、取消。
- 文件与目录历史分开，各保留最近 5 条；去重对 Windows 路径不区分大小写；持久化到 `open-history.json`（浏览器预览用 localStorage），与 session/config 分离。
- 手动输入的路径做标准化：去包裹引号、统一分隔符、折叠 `.`/`..`（不越过盘符根 / POSIX 根 / UNC 前缀）、保留 UNC 与盘符大小写、去掉多余尾斜杠。

## 验证方法

启动 dev server（17973）→ 真实浏览器操作 → 截图目视判定 → 单测与构建 → 关闭 dev server、关闭标签页恢复现场。以下为 Web 预览态（虚拟工作区）真实浏览器操作，非 Tauri 实机；系统选择器分支由代码审阅与单测覆盖，未在预览态实际调起。

## 已验证状态项

- 点工具栏「打开」：先出现内置「打开文件」对话框，含路径输入、最近打开下拉（初始禁用显示「暂无历史记录」）、打开 / 选择 / 取消。截图：`.tmp/screenshots/open-path-dialog-file-light.png`。
- 路径标准化：输入 `   "web-demo\docs\.\advanced.md"   ` 成功切到「进阶示例」文档，说明引号、反斜杠、`.` 段被正确清洗。
- 历史记录：再次打开对话框，下拉出现标准化后的 `web-demo/docs/advanced.md`；用下拉选中后路径输入框正确回填。
- 空路径与失败路径：对话框内联展示可读错误，不弹全局 banner、不出现原始技术报错。截图：`.tmp/screenshots/open-path-dialog-error.png`。
- 点工具栏「目录」：先出现内置「打开目录」对话框，标题 / 占位文案 / 按钮正确，且历史与文件历史互不干扰。截图：`.tmp/screenshots/open-path-dialog-directory.png`。
- 「选择」按钮：预览态目录选择器不可用，点击后静默返回、无控制台报错；页面与对话框保持可操作。
- 暗色主题截图对比度正常，无布局塌陷、无低对比元素；控制台无应用级报错。
- 全量单测 1192 通过（`npm test`），`npm run build` 通过（`tsc --noEmit` + vite build）。

## 新增单测

- `tests/unit/pathNormalization.spec.ts`：19 例，覆盖引号、UNC、`\\?\` 前缀、盘符根、POSIX 根、相对路径与 `..` 边界。
- `tests/unit/openHistory.spec.ts`：4 例，覆盖 5 条上限、Windows 大小写去重、按种类隔离。
- `tests/unit/openPathActions.spec.ts`：5 例，覆盖标准化后打开、空输入、失败仅记录成功项、预览态可读提示、预览态目录拒绝。
