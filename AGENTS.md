# 栖屿工作台开发指南

项目根目录为 `D:\desktop\workbench`。使用中文沟通，优先复用现有实现。以下路径和命令都相对于项目根目录。

## 窗口与页面

- `Workbench.cs` 是 Windows x64 WPF 宿主。它用 WebView2CompositionControl 将 `web/` 映射到 `https://qiyu-workbench.example`，加载 `web/cyber.html`。
- 主窗口覆盖主屏幕，保持无边框、非置顶、无任务栏入口。通过 WindowBottom 放在普通窗口下方。保留中文输入和退出按钮。用 Win+M 检查窗口层级，Win+D 可能直接显示桌面壁纸。
- `web/desktop.js` 负责任务、日期、状态、层级、完成记录和筛选。`web/board.js` 负责退出。`web/cyber.js` 负责时钟、上班进度、金币统计和应用列表。`web/links.js` 负责网页快捷方式。
- 修改界面时保留现有元素 ID、表单字段、事件绑定及宿主消息格式。上班进度按本地时间 08:30 至 18:00 计算。

## 样式与预览

- 正式页面按 `desktop.css`、`cyber.css`、`glow.css`、`cyan.css` 顺序加载样式。当前主题为黑底细网格、青绿面板和底部光带。金币数字用黄色。快捷应用面板同时带有 `.shortcut-panel` 和 `.app-panel`。
- `previews/cyan.html` 直接打开正式页面。`previews/radiance.html` 是已合入项目的光晕试稿。`previews/bento.html` 是独立的浅色卡片试稿，最后加载 `previews/bento.css`。
- 新试稿放在 `previews/`，复用项目脚本和页面内容。用户确认后才将样式合入 `web/`。更改正式页面结构时核对独立预览的正文和资源路径。

## 数据与快捷方式

- 桌面任务存放在 `data/profile/` 的 WebView2 localStorage，键为 `qiyu.desktop.quests.v1`。保留旧数据兼容性、已有金币值和 `earnedOn` 日期。浏览器预览使用浏览器自己的存储。
- 宿主扫描 `shortcuts/` 顶层的 `.lnk` 和 `.url`，通过已登记的 ID 查找文件并交给 Windows Shell 打开。保留旧网页数据迁移、编辑和两个列表各自的滚动行为。
- 测试使用 `data/smoke/`。保护用户的 `data/profile/` 和 `shortcuts/`，不要把真实任务、快捷方式或日志放入示例和发布文件。

## 构建与检查

仅修改前端时重新打开工作台即可。修改 C# 后运行 `.\build.ps1`。正式程序运行期间用 `.\build.ps1 -Staging` 生成 `Workbench-Update.exe`。

```powershell
& .\Workbench.exe --check | Out-Null
$LASTEXITCODE
Get-Content .\Workbench.log -Encoding UTF8 -Tail 20
```

检查退出码和本次日志。自检覆盖任务编辑、持久化、快捷方式和列表滚动。若 WebView2 创建窗口失败，记录错误并单独验证前端。样式修改要检查小屏布局、长任务、独立滚动和退出按钮。
