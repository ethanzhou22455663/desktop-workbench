# 栖屿 · Windows 桌面工作台

把任务看板、时钟、上班进度和常用入口放在桌面上。工作台以无边框窗口覆盖主屏幕，普通应用可以在它上方正常打开和最大化。

## 快速开始

已有 `Workbench.exe` 时，双击即可启动。点击任务看板左下角的 **退出工作台** 关闭程序。

从源码构建需要 64 位 Windows、Windows PowerShell、带 WPF 的 .NET Framework 4.x 和 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。在本目录打开 PowerShell，依次执行：

```powershell
.\build.ps1
Start-Process -FilePath .\Workbench.exe
```

首次构建会从 NuGet 下载 WebView2 SDK 到 `packages/`，随后用系统的 C# 编译器生成程序。运行时请将 `web/` 和 WebView2 DLL 与程序放在同一目录。

## 浏览器预览

在 Chrome 或 Edge 中打开以下 HTML 文件。预览可以编辑任务、筛选和管理网页链接。Windows 快捷方式的读取与启动需要桌面版。

| 预览 | 样式 |
| --- | --- |
| [当前工作台](previews/cyan.html) | 黑底网格、青绿光带和任务卡内侧光晕 |
| [光晕试稿](previews/radiance.html) | 已合入当前工作台的面板底色与光晕 |
| [Bento Grid](previews/bento.html) | 浅色圆角卡片，上方是时间和统计，下方是任务与快捷入口 |

## 使用方法

| 功能 | 操作 |
| --- | --- |
| 新建任务 | 选择主线或支线，填写任务名称、状态和可选的截止日期。添加日期自动记录。 |
| 编辑任务 | 点击标题直接修改。通过下拉菜单调整类型和状态，包括进行中、等待中、等待验收和已取消等。 |
| 拆分任务 | 点击 **添加进度点**，再用行尾的 **＋** 添加下级。勾选父项会同步下级，全部下级完成后父项也会完成。 |
| 筛选 | 可同时按任务类型和完成情况筛选。 |
| 金币 | 创建任务或进度点时自动分配金币。完成后记入当天，取消勾选会撤回相应奖励。面板显示累计、今日和最近 7 天的统计。 |
| 上班进度 | 按本地时间 08:30 至 18:00 计算，显示进度和剩余时间。 |
| 快捷网页 | 点击 **添加链接**，填写网址和可选备注。备注为空时显示网址。点击 **编辑** 可修改或删除。 |
| 快捷应用 | 点击 **打开文件夹**，将 Windows 的 `.lnk` 快捷方式放入文件夹顶层。列表会自动刷新，点击名称即可启动。 |

## 数据与备份

| 内容 | 位置 |
| --- | --- |
| 桌面任务、进度和金币 | `data/profile/` 中的 WebView2 本地存储 |
| 应用和网页快捷方式 | `shortcuts/` 中的 `.lnk` 和 `.url` 文件 |
| 运行日志 | `Workbench.log` |
| 自检数据 | `data/smoke/` |

备份前先退出工作台，再复制 `data/profile/` 和 `shortcuts/`。浏览器预览使用独立存储，和桌面版分开保存。

## 开发与自检

[Workbench.cs](Workbench.cs) 负责窗口、WebView2 和 Windows 快捷方式。[web/cyber.html](web/cyber.html) 是实际页面，[web/](web/) 包含样式和交互脚本。修改前端后重新打开工作台即可，修改 C# 后重新运行 [build.ps1](build.ps1)。

按 **Win+M** 可最小化普通窗口。按 **Win+D** 时，Windows 可能直接显示桌面壁纸。

以下命令检查任务编辑、持久化、快捷方式和滚动。退出码为 `0` 表示通过。

```powershell
& .\Workbench.exe --check | Out-Null
$LASTEXITCODE
Get-Content .\Workbench.log -Encoding UTF8 -Tail 20
```

如果窗口创建失败，查看日志中的 WebView2 初始化错误。浏览器预览可以单独检查前端显示。
