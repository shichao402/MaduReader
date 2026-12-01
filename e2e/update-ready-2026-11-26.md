# 主界面「重启更新」入口验收

日期：2026-11-26。范围：后台自动下载完成后，主界面工具栏显示「重启更新」按钮，点击触发安装；安装失败时转到设置页「软件更新」区块。

## 环境与边界

- 本轮验证方式为隔离 IPC 注入：Windows 隔离 Edge 加载 Vite 开发页面 `.tmp/update-ready.html`，在 `main.tsx` 加载前注入 mock `__TAURI_INTERNALS__`，模拟 `update_status` / `update_apply` / `update-status` 事件推送。这不是安装后的 Tauri 实机验证，也没有真正调用 relkit-updater。
- 开发服务使用项目专用端口 17973；隔离浏览器调试端口 17975，配置目录独立。`read_data_file` / `write_data_file` 只读写内存，不碰正式配置。未使用 Playwright。
- Rust 侧只改了 `updater.rs` 中 `start()` 的文档注释，没有改动原生逻辑。

## 自动验证

| 命令 | 结果 |
| --- | --- |
| `npx vitest run` | 51 个文件、1123 项全部通过（含新增 `tests/unit/UpdateReadyButton.spec.ts`） |
| `npx tsc --noEmit` | 退出 0 |

## 浏览器实测（隔离 IPC）

| 状态 | 操作与观察 | 结果 |
| --- | --- | --- |
| idle / checking / available / downloading | 工具栏无「重启更新」按钮 | 通过 |
| downloaded（推送） | 按钮出现在主题切换与设置按钮左侧，文案「重启更新」，title 含版本号 0.1.8+9 | 通过 |
| 浅色主题 | 文字 rgb(146,64,14)、底色 rgb(254,243,199)，琥珀色提示清晰 | 通过 |
| 深色主题 | 文字 rgb(252,211,77)、底色 rgb(69,26,3)，无低对比 | 通过 |
| 点击安装 | 立即变为「正在安装」、转圈图标、按钮禁用；安装中再点击或双击，`update_apply` 仍只调用 1 次 | 通过 |
| 安装被接受 | 保持「正在安装」禁用态，不弹设置页（真实环境下随后由后端退出进程） | 通过 |
| 安装失败 | 按钮消失，自动打开设置页，「软件更新」区块红字显示「更新失败：安装目录中的文件正被占用：madureader.exe」，并提供「下载更新」重试 | 通过 |
| 失败后重试 | 点「下载更新」回到 downloaded，设置页显示「重启并安装」，工具栏按钮同步重新出现 | 通过 |

## 排障说明

首轮在 CDP 驱动下验证失败路径时，没有看到设置页打开。复查发现隔离 Edge 窗口被其他窗口遮挡后，页面进入 hidden 或冻结状态（标题停在 `[booting...]`、页内定时器不执行、事件推送后 UI 不刷新）。改用 `--disable-features=CalculateNativeWinOcclusion`、`--disable-backgrounding-occluded-windows`、`--disable-renderer-backgrounding` 重启浏览器后，页面可见，失败路径 3 次复现均正常打开设置页（程序化点击、CDP 真实双击、干净重启后的完整流程各 1 次）。冻结期间的截图不作为证据。源码未因此修改。

## 截图证据

以下截图均已目视检查，位于 `.tmp/screenshots/`。

| 文件 | 状态 |
| --- | --- |
| `update-ready-01-idle-dark.png` | idle，工具栏无入口 |
| `update-ready-02-downloaded-dark.png` | 深色主题，下载完成后出现「重启更新」 |
| `update-ready-03-downloaded-light.png` | 浅色主题「重启更新」 |
| `update-ready-04-applying-light.png` | 点击后「正在安装」禁用态 |
| `update-ready-05-error-settings-light.png` | 浅色主题，安装失败后自动打开设置页 |
| `update-ready-06-accepted-dark.png` | 深色主题，安装被接受，保持「正在安装」 |
| `update-ready-07-error-settings-dark.png` | 深色主题失败提示与重试按钮 |
| `update-ready-08-retry-dark.png` | 重新下载后设置页与工具栏入口同时恢复 |

## 仅单测覆盖与未验证项

- 首次快照与推送的竞态（迟到快照不覆盖已收到的推送）、卸载后取消订阅、`applyUpdate` 抛异常时打开设置页，由 `tests/unit/UpdateReadyButton.spec.ts` 覆盖。
- 未验证：安装后 Tauri 实机中 relkit-updater 的真实下载、替换和自动重启；`madu:hide-before-close` 落盘后退出的真实时序；托盘驻留时的退出行为。需要在下一个版本发布后做真机验收。

## 现场恢复

关闭隔离 Edge 和本轮 dev server，17973、17975 均无监听。验收页 `.tmp/update-ready.html` 和辅助脚本保留在 `.tmp`（已 gitignore）。
