using System;
using System.Diagnostics;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

internal static class Workbench
{
    internal static readonly string DirectoryPath = AppDomain.CurrentDomain.BaseDirectory;

    [STAThread]
    private static int Main(string[] args)
    {
        bool check = Array.IndexOf(args, "--check") >= 0;
        bool created;
        var name = check ? @"Local\Qiyu.TaskWorkbench.Check" : @"Local\Qiyu.TaskWorkbench";
        using (var instance = new Mutex(false, name, out created))
        {
            if (!created) return 0;
            var app = new Application { ShutdownMode = ShutdownMode.OnMainWindowClose };
            var window = new TaskWindow(check);
            app.Run(window);
            return window.ExitCode;
        }
    }

    internal static void Log(string message)
    {
        File.AppendAllText(Path.Combine(DirectoryPath, "Workbench.log"),
            DateTime.Now.ToString("s") + " " + message + Environment.NewLine);
    }
}

internal sealed class TaskWindow : Window
{
    private const string AssetHost = "qiyu-workbench.example";
    private const int WindowPositionChanging = 0x0046;
    private const uint NoZOrder = 0x0004;
    private const uint NoActivate = 0x0010;
    private static readonly IntPtr WindowBottom = new IntPtr(1);

    private readonly WebView2CompositionControl webView = new WebView2CompositionControl();
    private readonly bool check;
    private const string boardUrl = "https://" + AssetHost + "/cyber.html";
    private readonly JavaScriptSerializer json = new JavaScriptSerializer();
    private readonly string shortcutsDirectory;
    private readonly Dictionary<string, AppShortcut> shortcuts = new Dictionary<string, AppShortcut>(StringComparer.OrdinalIgnoreCase);
    private string lastAppList;
    private string lastWebList;
    private IntPtr handle;
    private bool placing;
    private bool closed;
    internal int ExitCode { get; private set; }

    internal TaskWindow(bool check)
    {
        this.check = check;
        shortcutsDirectory = Path.Combine(Workbench.DirectoryPath, check ? @"data\smoke\shortcuts" : "shortcuts");
        Title = "栖屿 · 任务工作台";
        ShowInTaskbar = false;
        ShowActivated = false;
        WindowStyle = WindowStyle.None;
        ResizeMode = ResizeMode.NoResize;
        AllowsTransparency = true;
        Background = Brushes.Transparent;
        WindowStartupLocation = WindowStartupLocation.Manual;
        UseLayoutRounding = true;
        webView.DefaultBackgroundColor = System.Drawing.Color.Transparent;
        Left = 0;
        Top = 0;
        Width = SystemParameters.PrimaryScreenWidth;
        Height = SystemParameters.PrimaryScreenHeight;
        Content = webView;
        Loaded += LoadBoard;
    }

    protected override void OnSourceInitialized(EventArgs e)
    {
        base.OnSourceInitialized(e);
        handle = new WindowInteropHelper(this).Handle;
        HwndSource.FromHwnd(handle).AddHook(HandleWindowMessage);
    }

    private async void LoadBoard(object source, RoutedEventArgs e)
    {
        Loaded -= LoadBoard;
        placing = true;
        try
        {
            if (!SetWindowPos(handle, WindowBottom, 0, 0, 0, 0, NoActivate | 0x0001u | 0x0002u))
                Workbench.Log("SetWindowPos failed: " + Marshal.GetLastWin32Error());
        }
        finally { placing = false; }

        try
        {
            var profile = Path.Combine(Workbench.DirectoryPath, "data", check ? "smoke" : "profile");
            var environment = await CoreWebView2Environment.CreateAsync(null, profile);
            if (closed) return;
            await webView.EnsureCoreWebView2Async(environment);
            if (closed) return;
            var core = webView.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.SetVirtualHostNameToFolderMapping(AssetHost, Path.Combine(Workbench.DirectoryPath, "web"),
                CoreWebView2HostResourceAccessKind.Deny);
            core.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs args)
            {
                args.Cancel = !String.Equals(args.Uri, boardUrl, StringComparison.Ordinal);
                if (!args.Cancel) lastAppList = lastWebList = null;
            };
            core.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs args)
            {
                args.Handled = true;
            };
            core.WebMessageReceived += delegate(object sender, CoreWebView2WebMessageReceivedEventArgs args)
            {
                if (args.Source != boardUrl) return;
                if (args.WebMessageAsJson == "\"close\"") Close();
                else if (args.WebMessageAsJson.StartsWith("{", StringComparison.Ordinal))
                    HandleWebLinks(args.WebMessageAsJson);
                else if (args.WebMessageAsJson.StartsWith("\"", StringComparison.Ordinal))
                    LaunchShortcut(args.TryGetWebMessageAsString());
            };
            core.NavigationCompleted += BoardLoaded;
            core.Navigate(boardUrl);
        }
        catch (Exception error)
        {
            if (!closed) Fail(error.ToString());
        }
    }

    private async void BoardLoaded(object sender, CoreWebView2NavigationCompletedEventArgs args)
    {
        if (!args.IsSuccess)
        {
            Fail("Navigation: " + args.WebErrorStatus);
            return;
        }
        try
        {
            var ready = await webView.ExecuteScriptAsync(
                "document.querySelector('.board[aria-labelledby=board-title]') !== null && document.querySelectorAll('.task').length > 0");
            if (ready != "true")
            {
                var emptyBoard = await webView.ExecuteScriptAsync(
                    "document.querySelector('#task-list .empty') !== null");
                if (emptyBoard != "true")
                {
                    Fail("Task board did not render.");
                    return;
                }
            }
            Workbench.Log("Board ready; theme=Cyber; fullscreen=True; window=" + Width + "x" + Height +
                "; board=" + webView.ActualWidth + "x" + webView.ActualHeight + "; check=" + check);
            if (check)
            {
                await CheckBoard();
                Close();
            }
        }
        catch (Exception error)
        {
            if (!closed) Fail(error.ToString());
        }
    }

    private void LaunchShortcut(string message)
    {
        if (message.StartsWith("apps:", StringComparison.Ordinal))
        {
            HandleApps(message);
            return;
        }
    }

    private sealed class AppShortcut
    {
        public string Id;
        public string Path;
        public string Fingerprint;
        public long Size;
        public DateTime Modified;
        public WebLink Link;
    }

    private sealed class WebLink
    {
        public string Id { get; set; }
        public string Note { get; set; }
        public string Address { get; set; }
        public string Url { get; set; }
    }

    private sealed class LinkCommand
    {
        public string Type { get; set; }
        public string Action { get; set; }
        public WebLink Entry { get; set; }
        public List<WebLink> Items { get; set; }
    }

    private static Uri WebAddress(string value)
    {
        Uri target;
        if (!Uri.TryCreate(value, UriKind.Absolute, out target) ||
            (target.Scheme != Uri.UriSchemeHttp && target.Scheme != Uri.UriSchemeHttps) ||
            target.UserInfo.Length != 0 || String.IsNullOrEmpty(target.Host))
            throw new InvalidOperationException("只支持 HTTP 或 HTTPS 网页。");
        return target;
    }

    private static WebLink ReadWebLink(string path)
    {
        var fields = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        string section = "";
        foreach (string raw in File.ReadAllLines(path, Encoding.Default))
        {
            string line = raw.Trim();
            if (line.StartsWith("[") && line.EndsWith("]"))
            {
                section = line;
                continue;
            }
            int separator = line.IndexOf('=');
            if (separator <= 0) continue;
            string key = section + line.Substring(0, separator).Trim();
            if (fields.ContainsKey(key)) throw new InvalidOperationException("快捷方式包含重复字段。");
            fields[key] = line.Substring(separator + 1).Trim();
        }
        string url, note, address;
        if (!fields.TryGetValue("[InternetShortcut]URL", out url))
            throw new InvalidOperationException("快捷方式缺少网址。");
        var target = WebAddress(url);
        return new WebLink {
            Url = target.AbsoluteUri,
            Address = fields.TryGetValue("[Qiyu]Address", out address) ? Uri.UnescapeDataString(address) : url,
            Note = fields.TryGetValue("[Qiyu]Note", out note) ? Uri.UnescapeDataString(note) : Path.GetFileNameWithoutExtension(path)
        };
    }

    private void WriteWebLink(WebLink link, string existingPath)
    {
        var target = WebAddress(link.Url);
        var note = (link.Note ?? "").Trim();
        var address = (link.Address ?? "").Trim();
        if (note.Length > 120 || address.Length == 0 || address.Length > 2048)
            throw new InvalidOperationException("请检查备注和链接长度。");
        string path = existingPath;
        if (path == null)
        {
            var name = note.Length == 0 ? target.Host : note;
            foreach (char invalid in Path.GetInvalidFileNameChars()) name = name.Replace(invalid, '_');
            if (name.Length > 60) name = name.Substring(0, 60);
            path = Path.Combine(shortcutsDirectory, "网页-" + name + "-" + Guid.NewGuid().ToString("N").Substring(0, 8) + ".url");
        }
        var contents = "[InternetShortcut]\r\nURL=" + target.AbsoluteUri +
            "\r\n[Qiyu]\r\nNote=" + Uri.EscapeDataString(note) +
            "\r\nAddress=" + Uri.EscapeDataString(address) + "\r\n";
        var staged = Path.Combine(shortcutsDirectory, Guid.NewGuid().ToString("N") + ".tmp");
        try
        {
            File.WriteAllText(staged, contents, new UTF8Encoding(false));
            if (existingPath == null) File.Move(staged, path);
            else File.Replace(staged, path, null);
        }
        finally { if (File.Exists(staged)) File.Delete(staged); }
    }

    private void HandleWebLinks(string message)
    {
        try
        {
            var command = json.Deserialize<LinkCommand>(message);
            if (command == null || command.Type != "links") return;
            EnsureShortcutFolder();
            if (command.Action == "migrate")
            {
                RefreshApps();
                if (command.Items == null) return;
                foreach (var link in command.Items)
                {
                    if (link == null) continue;
                    bool exists = false;
                    foreach (var item in shortcuts.Values)
                        if (item.Link != null && item.Link.Address == link.Address && item.Link.Note == link.Note)
                            exists = true;
                    if (!exists) WriteWebLink(link, null);
                }
            }
            else if (command.Action == "save" || command.Action == "delete" || command.Action == "open")
            {
                var link = command.Entry;
                AppShortcut existing = null;
                if (link != null && !String.IsNullOrEmpty(link.Id))
                {
                    foreach (var item in shortcuts.Values)
                        if (item.Link != null && item.Id == link.Id) existing = item;
                    if (existing == null || !File.Exists(existing.Path) ||
                        (File.GetAttributes(existing.Path) & FileAttributes.ReparsePoint) != 0 ||
                        Fingerprint(existing.Path) != existing.Fingerprint)
                        throw new InvalidOperationException("网页快捷方式已变化，请刷新后再操作。");
                }
                if (command.Action == "save" && link != null)
                    WriteWebLink(link, existing == null ? null : existing.Path);
                else if (command.Action == "delete" && existing != null)
                    File.Delete(existing.Path);
                else if (command.Action == "open" && existing != null)
                {
                    Process.Start(new ProcessStartInfo(existing.Path) { UseShellExecute = true });
                    return;
                }
                else return;
            }
            else return;
            RefreshApps();
            webView.CoreWebView2.PostWebMessageAsJson(json.Serialize(new { type = "link-saved", action = command.Action }));
        }
        catch (Exception error)
        {
            Workbench.Log("Web shortcut: " + error.Message);
            webView.CoreWebView2.PostWebMessageAsJson(json.Serialize(new {
                type = "link-error", message = error is InvalidOperationException ? error.Message : "网页快捷方式操作失败，请检查文件夹权限。"
            }));
        }
    }

    private void EnsureShortcutFolder()
    {
        Directory.CreateDirectory(shortcutsDirectory);
        if ((File.GetAttributes(shortcutsDirectory) & FileAttributes.ReparsePoint) != 0)
            throw new InvalidOperationException("快捷方式目录必须是本地文件夹。");
    }

    private void RefreshApps()
    {
        var current = new Dictionary<string, AppShortcut>(StringComparer.OrdinalIgnoreCase);
        var paths = Directory.GetFiles(shortcutsDirectory, "*", SearchOption.TopDirectoryOnly);
        Array.Sort(paths, StringComparer.CurrentCultureIgnoreCase);
        var items = new List<object>();
        var webItems = new List<WebLink>();
        foreach (var path in paths)
        {
            var file = new FileInfo(path);
            bool isWeb = String.Equals(file.Extension, ".url", StringComparison.OrdinalIgnoreCase);
            if (!file.Exists || (!isWeb && !IsLocalShortcut(path)) ||
                (file.Attributes & (FileAttributes.ReparsePoint | FileAttributes.Hidden | FileAttributes.System)) != 0)
                continue;
            AppShortcut entry;
            if (!shortcuts.TryGetValue(path, out entry) || entry.Size != file.Length || entry.Modified != file.LastWriteTimeUtc)
            {
                entry = new AppShortcut {
                    Id = Guid.NewGuid().ToString("N"), Path = path, Fingerprint = Fingerprint(path),
                    Size = file.Length, Modified = file.LastWriteTimeUtc
                };
                if (isWeb)
                {
                    try { entry.Link = ReadWebLink(path); }
                    catch (InvalidOperationException) { continue; }
                    entry.Link.Id = entry.Id;
                }
            }
            current.Add(path, entry);
            if (isWeb) webItems.Add(entry.Link);
            else items.Add(new { entry.Id, Name = Path.GetFileNameWithoutExtension(path) });
        }
        shortcuts.Clear();
        foreach (var pair in current) shortcuts.Add(pair.Key, pair.Value);
        var list = json.Serialize(new { type = "apps", items });
        if (list != lastAppList)
        {
            lastAppList = list;
            webView.CoreWebView2.PostWebMessageAsJson(list);
        }
        var webList = json.Serialize(new { type = "links", items = webItems });
        if (webList != lastWebList)
        {
            lastWebList = webList;
            webView.CoreWebView2.PostWebMessageAsJson(webList);
        }
    }

    private void HandleApps(string message)
    {
        try
        {
            EnsureShortcutFolder();
            if (message == "apps:list")
            {
                RefreshApps();
                return;
            }
            if (message == "apps:folder")
            {
                Process.Start(new ProcessStartInfo(shortcutsDirectory) { UseShellExecute = true });
                return;
            }

            const string prefix = "apps:open:";
            Guid id;
            if (!message.StartsWith(prefix, StringComparison.Ordinal) ||
                !Guid.TryParseExact(message.Substring(prefix.Length), "N", out id)) return;
            foreach (var app in shortcuts.Values)
            {
                if (app.Link != null || app.Id != id.ToString("N")) continue;
                if (!File.Exists(app.Path) || (File.GetAttributes(app.Path) & FileAttributes.ReparsePoint) != 0)
                    throw new InvalidOperationException("快捷方式已移除或失效。");
                if (!String.Equals(Fingerprint(app.Path), app.Fingerprint, StringComparison.Ordinal))
                    throw new InvalidOperationException("快捷方式已变更，请等待列表刷新后重新点击。");
                Process.Start(new ProcessStartInfo(app.Path) { UseShellExecute = true });
                return;
            }
            throw new InvalidOperationException("快捷方式列表已更新，请重新点击。");
        }
        catch (Exception error)
        {
            Workbench.Log("App shortcuts (" + message.Split(':')[1] + "): " + error.Message);
            webView.CoreWebView2.PostWebMessageAsJson(json.Serialize(
                new { type = "app-error", message = error is InvalidOperationException
                    ? error.Message : "应用操作失败，请确认快捷方式可用。" }));
        }
    }

    private static bool IsLocalShortcut(string path)
    {
        return path != null && path.Length > 3 && path[1] == ':' && path[2] == '\\' &&
            String.Equals(Path.GetExtension(path), ".lnk", StringComparison.OrdinalIgnoreCase);
    }

    private static string Fingerprint(string path)
    {
        using (var sha = SHA256.Create())
        using (var file = File.OpenRead(path))
            return Convert.ToBase64String(sha.ComputeHash(file));
    }

    private async System.Threading.Tasks.Task CheckBoard()
    {
        EnsureShortcutFolder();
        var webProbe = new WebLink {
            Note = "工作台测试-" + Guid.NewGuid().ToString("N").Substring(0, 8),
            Address = "example.com/test", Url = "https://example.com/test"
        };
        var migration = json.Serialize(new LinkCommand {
            Type = "links", Action = "migrate", Items = new List<WebLink> { webProbe }
        });
        HandleWebLinks(migration);
        HandleWebLinks(migration);
        var matches = new List<AppShortcut>(shortcuts.Values).FindAll(item =>
            item.Link != null && item.Link.Note == webProbe.Note);
        if (matches.Count != 1 || matches[0].Link.Address != webProbe.Address)
            throw new InvalidOperationException("Shortcut migration or note round trip failed.");
        var webPath = matches[0].Path;
        webProbe.Id = matches[0].Id;
        webProbe.Note = "";
        HandleWebLinks(json.Serialize(new LinkCommand { Type = "links", Action = "save", Entry = webProbe }));
        if (shortcuts[webPath].Link.Note != "" || shortcuts[webPath].Link.Url != webProbe.Url)
            throw new InvalidOperationException("Shortcut edit failed.");
        webProbe.Id = shortcuts[webPath].Id;
        HandleWebLinks(json.Serialize(new LinkCommand { Type = "links", Action = "delete", Entry = webProbe }));
        if (File.Exists(webPath) || shortcuts.ContainsKey(webPath))
            throw new InvalidOperationException("Shortcut removal failed.");
        Workbench.Log("PASS: web shortcut migration, .url round trip, edit, deletion and duplicate prevention.");
        var probe = Path.Combine(shortcutsDirectory, Guid.NewGuid().ToString("N") + ".lnk");
        File.WriteAllText(probe, "Folder listing test only");
        try
        {
            RefreshApps();
            var id = shortcuts[probe].Id;
            RefreshApps();
            if (shortcuts[probe].Id != id) throw new InvalidOperationException("Shortcut ID changed unexpectedly.");
            File.AppendAllText(probe, "Updated");
            RefreshApps();
            if (shortcuts[probe].Id == id) throw new InvalidOperationException("Shortcut change was not detected.");
        }
        finally { File.Delete(probe); }
        RefreshApps();
        if (shortcuts.ContainsKey(probe)) throw new InvalidOperationException("Stale shortcut in list.");
        Workbench.Log("PASS: shortcut folder listing, stable IDs, change detection and removal.");
        var geometry = await webView.ExecuteScriptAsync(@"(() => {
                const rect = document.querySelector('main.dashboard').getBoundingClientRect();
                const width = document.documentElement.clientWidth;
                const height = document.documentElement.clientHeight;
                return { viewport: [width, height], scale: devicePixelRatio,
                    panel: [rect.width, rect.height], origin: [rect.x, rect.y],
                    scrollHeight: document.documentElement.scrollHeight,
                    footerBottom: document.querySelector('.board-footer').getBoundingClientRect().bottom };
            })()");
        Workbench.Log("Dashboard geometry: " + geometry);
        var scrolling = await webView.ExecuteScriptAsync(@"(() => {
            for (const id of ['links-list', 'apps-list']) {
                const list = document.getElementById(id);
                const header = list.parentElement.querySelector('.shortcut-heading');
                const top = header.getBoundingClientRect().top;
                const original = [...list.children];
                try {
                    list.replaceChildren(...Array.from({length: 40}, () => {
                        const row = document.createElement('li');
                        row.style.height = '48px';
                        return row;
                    }));
                    if (list.clientHeight === 0 || list.scrollHeight <= list.clientHeight ||
                        getComputedStyle(list).overflowY !== 'auto') return id + ' overflow';
                    list.scrollTop = list.scrollHeight;
                    if (list.scrollTop <= 0 || header.getBoundingClientRect().top !== top) return id + ' scroll';
                } finally {
                    list.replaceChildren(...original);
                    list.scrollTop = 0;
                }
            }
            return 'PASS';
        })()");
        if (scrolling != "\"PASS\"") throw new InvalidOperationException("Shortcut scrolling: " + scrolling);
        Workbench.Log("PASS: independent scrolling in both shortcut lists.");
        const string test = @"(() => {
            const assert = (value, label) => { if (!value) throw new Error(label); };
            const key = 'qiyu.desktop.quests.v1';
            const oldValue = localStorage.getItem(key);
            try {
                const todayTokens = document.getElementById('today-tokens');
                assert(todayTokens, 'today tokens');
                assert(document.getElementById('clock').textContent.trim(), 'clock');
                assert(document.getElementById('shift-progress') && document.getElementById('total-tokens'), 'shift and lifetime totals');
                assert(document.querySelector('.board-footer button.primary#close-workbench'), 'exit button');
                assert(document.querySelectorAll('[data-completion]').length === 3, 'completion filters');
                assert(document.getElementById('open-shortcuts') && document.getElementById('new-link'), 'shortcut controls');
                assert(document.querySelectorAll('[data-shortcut]').length === 0, 'no preset shortcuts');
                document.getElementById('new-task').click();
                const form = document.getElementById('task-form');
                form.elements.title.value = 'Workbench smoke check';
                form.elements.kind.value = 'side';
                form.elements.status.value = 'review';
                form.elements.due.value = '2030-01-02';
                form.requestSubmit();
                const task = () => document.querySelector('#task-list .task');
                assert(task().querySelector('.task-title').value === 'Workbench smoke check', 'create');
                assert(task().querySelector('.date-field').value === '2030-01-02', 'date');
                task().querySelector('.task-bottom button').click();
                task().querySelector('.point-row .small-action').click();
                const nested = task().querySelector('.points .points .point-title');
                nested.value = 'Edited nested step';
                nested.dispatchEvent(new Event('change'));
                task().querySelector('.points .points .tick').click();
                assert(task().querySelector('.task-header .tick').checked, 'parent completion');
                const saved = JSON.parse(localStorage.getItem(key))[0];
                assert(saved.children[0].children[0].title === 'Edited nested step', 'persistence');
                assert(saved.status === 'review' && saved.createdAt === localDate(), 'status and creation date');
                const today = localDate();
                const tokens = allItems().filter(entry => entry.earnedOn === today).reduce((sum, entry) => sum + entry.reward, 0);
                const lifetime = allItems().filter(entry => entry.earnedOn).reduce((sum, entry) => sum + entry.reward, 0);
                assert(todayTokens.textContent === '◆ ' + tokens, 'today tokens');
                assert(document.getElementById('total-tokens').textContent === '◆ ' + lifetime, 'lifetime tokens');
                assert(document.querySelectorAll('#token-history li').length === 7, 'weekly history');
                document.querySelector('[data-completion=open]').click();
                assert(![...document.querySelectorAll('.task-title')].some(input => input.value === saved.title), 'completed task hidden');
                document.querySelector('[data-completion=done]').click();
                assert([...document.querySelectorAll('.task-title')].some(input => input.value === saved.title), 'completed task shown');
                document.querySelector('[data-completion=all]').click();
                document.querySelector('[data-filter=main]').click();
                assert(![...document.querySelectorAll('.task-title')].some(input => input.value === saved.title), 'filter');
                return 'PASS';
            } catch (error) {
                return error.message;
            } finally {
                if (oldValue === null) localStorage.removeItem(key);
                else localStorage.setItem(key, oldValue);
            }
        })()";
        var result = await webView.ExecuteScriptAsync(test);
        if (result != "\"PASS\"")
            throw new InvalidOperationException("Board verification failed: " + result);
        Workbench.Log("PASS: task creation, dates, nested edits, completion, filters and local persistence.");
    }

    private void Fail(string message)
    {
        ExitCode = 1;
        Workbench.Log(message);
        if (!check) MessageBox.Show("无法加载任务工作台。详情见 Workbench.log。", Title);
        Close();
    }

    protected override void OnClosed(EventArgs e)
    {
        closed = true;
        webView.Dispose();
        base.OnClosed(e);
    }

    private IntPtr HandleWindowMessage(IntPtr window, int message, IntPtr wParam, IntPtr lParam, ref bool handled)
    {
        if (!placing && message == WindowPositionChanging && lParam != IntPtr.Zero)
        {
            var position = (WindowPosition)Marshal.PtrToStructure(lParam, typeof(WindowPosition));
            position.Flags |= NoZOrder;
            Marshal.StructureToPtr(position, lParam, false);
        }
        return IntPtr.Zero;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct WindowPosition
    {
        internal IntPtr Window, InsertAfter;
        internal int X, Y, Width, Height;
        internal uint Flags;
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y,
        int width, int height, uint flags);
}
