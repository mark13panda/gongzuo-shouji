using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

public class MainForm : Form
{
    readonly Options opts;
    readonly Storage storage;
    readonly string appDir;
    WebView2 wv;
    CoreWebView2Environment env;
    bool pageReady;
    bool flushing;
    bool harnessStarted;
    bool inDialog;   // 正在和文件对话框交互，期间不抢前台
    readonly List<string> log = new List<string>();

    const char SEP = '\u0001';
    const char ARG = '\u0002';

    public MainForm(Options options, Storage store)
    {
        opts = options;
        storage = store;
        appDir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "app");
        Text = "工作手记";
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(1240, 820);
        MinimumSize = new Size(960, 640);
        BackColor = Color.FromArgb(245, 244, 241);
        DoubleBuffered = true;
        KeyPreview = false;
        wv = new WebView2();
        wv.Dock = DockStyle.Fill;
        wv.BackColor = BackColor;
        Controls.Add(wv);
        Shown += OnShown;
        FormClosing += OnFormClosing;
    }

    async void OnShown(object sender, EventArgs e)
    {
        try
        {
            string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "GongZuoShouJi", "WebView2");
            Directory.CreateDirectory(profile);
            env = await CoreWebView2Environment.CreateAsync(null, profile, null);
            await wv.EnsureCoreWebView2Async(env);
            var core = wv.CoreWebView2;
            core.SetVirtualHostNameToFolderMapping("app.local", appDir, CoreWebView2HostResourceAccessKind.Allow);
            core.Settings.AreDefaultContextMenusEnabled = true;
            core.Settings.AreDevToolsEnabled = opts.DevTools;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            wv.ZoomFactor = 1.0;
            core.WebMessageReceived += OnWebMessage;
            core.Navigate("https://app.local/index.html");
        }
        catch (Exception ex)
        {
            MessageBox.Show("界面组件初始化失败。\r\n\r\n" + ex.Message, "工作手记", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            Close();
        }
    }

    async void OnFormClosing(object sender, FormClosingEventArgs e)
    {
        if (flushing) return;
        if (wv == null || wv.CoreWebView2 == null) return;
        e.Cancel = true;
        flushing = true;
        try { await wv.CoreWebView2.ExecuteScriptAsync("window.__app&&window.__app.flush&&window.__app.flush()"); } catch { }
        await Task.Delay(300);
        Close();
    }

    // ---------------- 桥接 ----------------

    void OnWebMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        string raw = null;
        try { raw = e.TryGetWebMessageAsString(); } catch { }
        if (string.IsNullOrEmpty(raw)) return;
        int i1 = raw.IndexOf(SEP);
        if (i1 < 0) return;
        int i2 = raw.IndexOf(SEP, i1 + 1);
        if (i2 < 0) return;
        string id = raw.Substring(0, i1);
        string cmd = raw.Substring(i1 + 1, i2 - i1 - 1);
        string payload = raw.Substring(i2 + 1);
        string result = null;
        string error = null;
        try { result = Dispatch(cmd, payload); }
        catch (Exception ex) { error = ex.Message; }
        Reply(id, error == null, error == null ? (result ?? "") : error);
    }

    void Reply(string id, bool ok, string payload)
    {
        if (IsDisposed) return;
        if (InvokeRequired) { try { BeginInvoke((MethodInvoker)delegate { Reply(id, ok, payload); }); } catch { } return; }
        try { wv.CoreWebView2.PostWebMessageAsString(id + SEP + (ok ? "ok" : "err") + SEP + (payload ?? "")); }
        catch { }
    }

    string Dispatch(string cmd, string payload)
    {
        switch (cmd)
        {
            case "ready":
                pageReady = true;
                if (opts.RealInput && !harnessStarted) { harnessStarted = true; var t = RunScenario(); }
                else if (opts.ImportOnly) { BeginInvoke((MethodInvoker)delegate { Close(); }); }
                return "ok";
            case "load":
                return storage.Read() ?? "";
            case "save":
                storage.Write(payload);
                return "saved";
            case "legacy":
                return storage.ReadLegacy() ?? "";
            case "legacyPath":
                return storage.LegacyPath ?? "";
            case "copyImages":
                return storage.CopyLegacyImages(payload);
            case "saveImage":
                {
                    int k = payload.IndexOf(ARG);
                    if (k < 0) throw new InvalidDataException("参数不足。");
                    storage.SaveImage(payload.Substring(0, k), payload.Substring(k + 1));
                    return "ok";
                }
            case "image":
                return storage.ImageDataUrl(payload) ?? "";
            case "deleteImage":
                storage.DeleteImage(payload);
                return "ok";
            case "report":
                {
                    int k = payload.IndexOf(ARG);
                    if (k < 0) throw new InvalidDataException("参数不足。");
                    storage.WriteReport(payload.Substring(0, k), payload.Substring(k + 1));
                    return "ok";
                }
            case "theme":
                ApplyTheme(payload);
                return "ok";
            case "capture":
                {
                    var t = CaptureAsync(payload);
                    return "ok";
                }
            case "log":
                Log("page: " + payload);
                return "ok";
            case "exit":
                BeginInvoke((MethodInvoker)delegate { Close(); });
                return "ok";
        }
        throw new InvalidOperationException("未知指令：" + cmd);
    }

    void ApplyTheme(string theme)
    {
        bool dark = string.Equals(theme, "dark", StringComparison.OrdinalIgnoreCase);
        if (InvokeRequired) { BeginInvoke((MethodInvoker)delegate { ApplyTheme(theme); }); return; }
        try
        {
            BackColor = dark ? Color.FromArgb(22, 23, 26) : Color.FromArgb(245, 244, 241);
            if (wv != null) wv.BackColor = BackColor;
            int v = dark ? 1 : 0;
            DwmSetWindowAttribute(this.Handle, 20, ref v, 4);
        }
        catch { }
    }

    async Task CaptureAsync(string label)
    {
        try
        {
            string dir = opts.OutDir;
            if (string.IsNullOrEmpty(dir)) return;
            Directory.CreateDirectory(dir);
            string file = Path.Combine(dir, label + ".png");
            using (var fs = new FileStream(file, FileMode.Create, FileAccess.Write))
            {
                await wv.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, fs);
            }
            Log("shot " + label);
        }
        catch (Exception ex) { Log("shot failed " + label + ": " + ex.Message); }
    }

    void Log(string line)
    {
        string text = DateTime.Now.ToString("HH:mm:ss.fff") + "  " + line;
        log.Add(text);
        try
        {
            if (!string.IsNullOrEmpty(opts.OutDir))
            {
                Directory.CreateDirectory(opts.OutDir);
                File.AppendAllText(Path.Combine(opts.OutDir, "harness.log"), text + Environment.NewLine, new UTF8Encoding(false));
            }
        }
        catch { }
    }

    // ---------------- 原生输入 ----------------

    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, IntPtr lpdwProcessId);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern bool SetCursorPos(int X, int Y);
    [DllImport("user32.dll")] static extern void mouse_event(uint dwFlags, int dx, int dy, uint dwData, UIntPtr dwExtraInfo);
    [DllImport("user32.dll")] static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

    const uint MOUSEEVENTF_LEFTDOWN = 0x0002, MOUSEEVENTF_LEFTUP = 0x0004;
    const uint KEYEVENTF_KEYUP = 0x0002, KEYEVENTF_UNICODE = 0x0004;

    [StructLayout(LayoutKind.Sequential)]
    struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)]
    struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)]
    struct HARDWAREINPUT { public uint uMsg; public ushort wParamL; public ushort wParamH; }
    [StructLayout(LayoutKind.Explicit)]
    struct INPUTUNION
    {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
        [FieldOffset(0)] public HARDWAREINPUT hi;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct INPUT { public uint type; public INPUTUNION u; }

    void FocusWindow()
    {
        for (int attempt = 0; attempt < 3; attempt++)
        {
            try { TopMost = true; } catch { }
            try { Activate(); } catch { }
            // 附着到当前前台线程后再抢占前台，避免第一次点击被系统吃掉
            try
            {
                IntPtr fg = GetForegroundWindow();
                uint fgThread = GetWindowThreadProcessId(fg, IntPtr.Zero);
                uint myThread = GetCurrentThreadId();
                bool attached = false;
                if (fgThread != 0 && fgThread != myThread) attached = AttachThreadInput(fgThread, myThread, true);
                try { SetForegroundWindow(this.Handle); } catch { }
                try { BringToFront(); } catch { }
                if (attached) AttachThreadInput(fgThread, myThread, false);
            }
            catch { }
            Thread.Sleep(200);
            try { wv.Focus(); } catch { }
            Thread.Sleep(250);
            if (GetForegroundWindow() == this.Handle) break;
        }
    }

    float Scale()
    {
        try { using (var g = Graphics.FromHwnd(this.Handle)) return g.DpiX / 96f; }
        catch { return 1f; }
    }

    async Task<string> Eval(string js)
    {
        string r = await wv.CoreWebView2.ExecuteScriptAsync(js);
        return Unquote(r);
    }

    static string Unquote(string s)
    {
        if (s == null) return "";
        s = s.Trim();
        if (s == "null" || s == "undefined") return "";
        if (s.Length >= 2 && s[0] == '"' && s[s.Length - 1] == '"')
        {
            s = s.Substring(1, s.Length - 2);
            s = s.Replace("\\n", " ").Replace("\\\"", "'").Replace("\\\\", "\\");
        }
        return s;
    }

    static long CountOf(string s) { long v; return long.TryParse(s, out v) ? v : -1; }

    void SetClipboardImage()
    {
        try
        {
            using (var bmp = new Bitmap(420, 260))
            using (var g = Graphics.FromImage(bmp))
            {
                g.Clear(Color.FromArgb(255, 246, 238));
                using (var br = new SolidBrush(Color.FromArgb(47, 107, 222))) g.FillRectangle(br, 24, 24, 140, 70);
                using (var br2 = new SolidBrush(Color.FromArgb(46, 158, 107))) g.FillRectangle(br2, 180, 24, 140, 70);
                using (var f = new Font("Microsoft YaHei", 18)) g.DrawString("粘贴的截图", f, Brushes.Black, 24, 120);
                Clipboard.SetImage(bmp);
            }
            Log("clipboard image set");
        }
        catch (Exception ex) { Log("clipboard failed: " + ex.Message); }
    }

    static string JsStr(string s)
    {
        var sb = new StringBuilder("'");
        foreach (char c in s)
        {
            if (c == '\\') sb.Append("\\\\");
            else if (c == '\'') sb.Append("\\'");
            else if (c < 32) sb.Append(' ');
            else sb.Append(c);
        }
        sb.Append("'");
        return sb.ToString();
    }

    async Task<int[]> RectAsync(string selector)
    {
        string js = "(function(){var e=document.querySelector(" + JsStr(selector) + ");if(!e)return 'NORECT';var r=e.getBoundingClientRect();if(r.width<2||r.height<2)return 'NORECT';return 'RECT,'+Math.round(r.left)+','+Math.round(r.top)+','+Math.round(r.width)+','+Math.round(r.height);})()";
        string r = await Eval(js);
        if (!r.StartsWith("RECT,")) throw new Exception("找不到可点击元素：" + selector);
        string[] p = r.Substring(5).Split(',');
        return new int[] { int.Parse(p[0]), int.Parse(p[1]), int.Parse(p[2]), int.Parse(p[3]) };
    }

    async Task ClickAsync(string selector)
    {
        await Eval("(function(){var e=document.querySelector(" + JsStr(selector) + ");if(e&&e.scrollIntoView){e.scrollIntoView({block:'center',inline:'nearest'});}return 'OK';})()");
        await Task.Delay(180);
        int[] r = await RectAsync(selector);
        float s = Scale();
        Point origin = wv.PointToScreen(Point.Empty);
        int x = origin.X + (int)((r[0] + r[2] / 2.0) * s);
        int y = origin.Y + (int)((r[1] + r[3] / 2.0) * s);
        string hit = await Eval("(function(){var e=document.elementFromPoint(" + (int)((r[0] + r[2] / 2.0)) + "," + (int)((r[1] + r[3] / 2.0)) + ");if(!e)return 'NONE';return e.tagName+'.'+String(e.className||'').replace(/[^A-Za-z0-9 _-]/g,'')+'#'+(e.id||'');})()");
        Log("point " + x + "," + y + " hit=" + hit);
        await InstallProbe(selector);
        for (int attempt = 0; attempt < 3; attempt++)
        {
            // 窗口不在前台时，一次物理点击可能被系统当成“激活窗口 + 真实点击”派发两次，
            // 第二次会落到已经变化过的页面上，所以点击前先确认前台。
            if (GetForegroundWindow() != this.Handle)
            {
                Log("窗口不在前台，先激活再点击");
                FocusWindow();
                await Task.Delay(300);
            }
            int[] rr = attempt == 0 ? r : await RectAsync(selector);
            int px = origin.X + (int)((rr[0] + rr[2] / 2.0) * s);
            int py = origin.Y + (int)((rr[1] + rr[3] / 2.0) * s);
            await Eval("window.__probeReset()");
            SetCursorPos(px - 4, py - 4);
            Thread.Sleep(50);
            SetCursorPos(px, py);
            Thread.Sleep(90);
            mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, UIntPtr.Zero);
            Thread.Sleep(60);
            mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, UIntPtr.Zero);
            await Task.Delay(320);
            string[] f = (await Eval("window.__probeRead()")).Split('|');
            long n = f.Length > 0 ? CountOf(f[0]) : 0;
            bool ok = f.Length > 2 && f[1] == "1";
            bool same = f.Length > 2 && f[2] == "1";
            string tag = f.Length > 3 ? f[3] : "";
            string dn = f.Length > 4 ? f[4] : "";
            string up = f.Length > 5 ? f[5] : "";
            bool okAny = f.Length > 6 && f[6] == "1";
            if (ok)
            {
                Log("click " + selector + " -> " + tag + (same ? "" : " (元素已重建)") + " n=" + n + " dn=" + dn + " up=" + up);
                return;
            }
            Log("click retry " + attempt + " for " + selector + " n=" + n + " any=" + okAny + " got=" + tag + " dn=" + dn + " up=" + up);
        }
        Log("click gave up: " + selector);
    }

    async Task InstallProbe(string selector)
    {
        string js = "(function(){window.__probeSel=" + JsStr(selector) + ";" +
            "if(window.__probeReady)return 'OK';window.__probeReady=true;" +
            "window.__probe={n:0,ok:false,same:false,okAny:false,tag:'',dn:'',up:''};" +
            "var d=function(t){if(!t)return 'NONE';return ((t.tagName||'?')+'#'+(t.id||'')+'.'+(typeof t.className==='string'?t.className:'')).replace(/[^A-Za-z0-9_#.-]/g,'').slice(0,60);};" +
            "document.addEventListener('mousedown',function(e){window.__probe.dn=d(e.target);},true);" +
            "document.addEventListener('mouseup',function(e){window.__probe.up=d(e.target);},true);" +
            "document.addEventListener('click',function(e){if(!e.isTrusted)return;var p=window.__probe;p.n++;var t=e.target||{};p.tag=d(t);" +
            "var m=t.closest?t.closest(window.__probeSel):null;p.ok=!!m;p.same=!!m&&m===document.querySelector(window.__probeSel);p.okAny=p.okAny||p.ok;},true);" +
            "window.__probeReset=function(){var p=window.__probe;p.n=0;p.ok=false;p.same=false;p.okAny=false;p.tag='';p.dn='';p.up='';return 'OK';};" +
            "window.__probeRead=function(){var p=window.__probe;return [p.n,p.ok?1:0,p.same?1:0,p.tag,p.dn,p.up,p.okAny?1:0].join('|');};" +
            "return 'OK';})()";
        await Eval(js);
    }

    void KeyDownRaw(ushort vk) { SendKey(vk, 0); }
    void KeyUpRaw(ushort vk) { SendKey(vk, KEYEVENTF_KEYUP); }

    void SendKey(ushort vk, uint flags)
    {
        var input = new INPUT();
        input.type = 1;
        input.u.ki.wVk = vk;
        input.u.ki.wScan = 0;
        input.u.ki.dwFlags = flags;
        input.u.ki.time = 0;
        input.u.ki.dwExtraInfo = IntPtr.Zero;
        SendInput(1, new INPUT[] { input }, Marshal.SizeOf(typeof(INPUT)));
    }

    void SendChar(char c)
    {
        var down = new INPUT();
        down.type = 1;
        down.u.ki.wVk = 0;
        down.u.ki.wScan = (ushort)c;
        down.u.ki.dwFlags = KEYEVENTF_UNICODE;
        var up = down;
        up.u.ki.dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP;
        SendInput(2, new INPUT[] { down, up }, Marshal.SizeOf(typeof(INPUT)));
    }

    void TypeText(string text)
    {
        foreach (char c in text)
        {
            // 打字中途窗口可能被别的窗口抢走前台，逐字确认一次
            if (!inDialog && GetForegroundWindow() != this.Handle) { Log("打字前窗口不在前台，重新激活"); FocusWindow(); }
            if (c == '\n') { Press(0x0D, false, false, false); continue; }
            SendChar(c);
            Thread.Sleep(18);
        }
        Thread.Sleep(120);
        Log("type " + text);
    }

    void Press(ushort vk, bool ctrl, bool shift, bool alt)
    {
        if (!inDialog && GetForegroundWindow() != this.Handle) FocusWindow();
        if (ctrl) KeyDownRaw(0x11);
        if (shift) KeyDownRaw(0x10);
        if (alt) KeyDownRaw(0x12);
        KeyDownRaw(vk);
        Thread.Sleep(30);
        KeyUpRaw(vk);
        if (alt) KeyUpRaw(0x12);
        if (shift) KeyUpRaw(0x10);
        if (ctrl) KeyUpRaw(0x11);
        Thread.Sleep(140);
    }

    async Task ShotAsync(string label)
    {
        await Task.Delay(260);
        await CaptureAsync(label);
    }

    void ShotWindow(string label)
    {
        try
        {
            BringToFront();
            Thread.Sleep(300);
            var b = Bounds;
            using (var bmp = new Bitmap(b.Width, b.Height))
            using (var g = Graphics.FromImage(bmp))
            {
                g.CopyFromScreen(b.Location, Point.Empty, b.Size);
                Directory.CreateDirectory(opts.OutDir);
                bmp.Save(Path.Combine(opts.OutDir, label + ".png"), ImageFormat.Png);
            }
            Log("window-shot " + label);
        }
        catch (Exception ex) { Log("window-shot failed " + label + ": " + ex.Message); }
    }

    async Task AssertAsync(string expr, string label)
    {
        string js = "(function(){var clean=function(s){return String(s).replace(/[^A-Za-z0-9 .:_\\-]/g,' ').slice(0,160);};try{var v=(" + expr + ");return v?'OK':'ERR:'+clean(v);}catch(e){return 'ERR:'+clean(e.message);}})()";
        string r = await Eval(js);
        if (r == "OK") Log("PASS  " + label);
        else { Log("FAIL  " + label + "  => " + r); throw new Exception("断言失败：" + label + " " + r); }
    }

    async Task<string> TextAsync(string expr)
    {
        string js = "(function(){try{return String(" + expr + ").replace(/[^A-Za-z0-9 .:_\\-]/g,' ').slice(0,200);}catch(e){return 'ERR';}})()";
        return await Eval(js);
    }

    // ---------------- 真实输入验证流程 ----------------

    // 用左侧小日历翻到指定日期所在的月份（真实点击）
    async Task NavigateMiniTo(string date)
    {
        string mk = date.Substring(0, 7);
        for (int i = 0; i < 36; i++)
        {
            string cur = await TextAsync("window.__app.month()");
            if (cur == mk) return;
            await ClickAsync(cur.CompareTo(mk) > 0 ? "#mini-prev" : "#mini-next");
            await Task.Delay(320);
        }
    }

    async Task RunScenario()
    {
        string outDir = opts.OutDir;
        Directory.CreateDirectory(outDir);
        Log("==== 真实输入验证开始 ====");
        bool failed = false;
        try
        {
            for (int i = 0; i < 120 && !pageReady; i++) await Task.Delay(100);
            await Task.Delay(900);
            FocusWindow();
            await AssertAsync("window.__app && window.__app.ready()===true", "界面已就绪");
            await ShotAsync("00-启动");
            try { await ClickAsync("#modal [data-modal-act=\"0\"]"); }
            catch (Exception ex) { Log("modal click: " + ex.Message); }
            await Task.Delay(400);
            string modalOpen = await Eval("document.getElementById('modal').hidden===false?'OPEN':'CLOSED'");
            if (modalOpen == "OPEN")
            {
                try { await ClickAsync("#modal [data-modal-act=\"0\"]"); }
                catch (Exception ex) { Log("modal click 2: " + ex.Message); }
                await Task.Delay(400);
                Log("modal still open after first click; clicked again");
            }
            modalOpen = await Eval("document.getElementById('modal').hidden===false?'OPEN':'CLOSED'");
            if (modalOpen == "OPEN") { Press(0x0D, false, false, false); await Task.Delay(400); Log("modal still open; pressed Enter"); }
            await AssertAsync("document.getElementById('modal').hidden===true", "关闭导入报告弹窗");
            // 主题记在 localStorage（跨次运行保留），先把初值归一到浅色，后面的断言才稳定
            string th0 = await TextAsync("window.__app.theme()");
            if (th0 == "dark")
            {
                Log("初始为深色，先切回浅色");
                await ClickAsync("#theme-toggle");
                await Task.Delay(400);
                await AssertAsync("window.__app.theme()==='light'", "初始切回浅色");
            }
            await ShotAsync("01-今天-初始");
            ShotWindow("01b-窗口全貌");

            // 1) 回车新增三条
            await ClickAsync("#quick-add");
            TypeText("测试待办一");
            Press(0x0D, false, false, false);
            await Task.Delay(300);
            await AssertAsync("window.__app.count(window.__app.date())===1", "回车新增第 1 条");
            TypeText("测试待办二");
            Press(0x0D, false, false, false);
            await Task.Delay(300);
            TypeText("测试待办三");
            Press(0x0D, false, false, false);
            await Task.Delay(300);
            await AssertAsync("window.__app.count(window.__app.date())===3", "回车新增第 3 条");
            await ShotAsync("02-今天-新增三条");

            // 2) 鼠标点圆圈完成两条
            await ClickAsync(".task-row .task-check");
            await Task.Delay(350);
            await AssertAsync("window.__app.done(window.__app.date())===1", "点击完成第 1 条");
            await ClickAsync(".task-row:not(.is-done) .task-check");
            await Task.Delay(350);
            await AssertAsync("window.__app.done(window.__app.date())===2", "点击完成第 2 条");
            await ShotAsync("03-今天-完成两条");

            // 3) 今日小结
            await ClickAsync("#note-input");
            TypeText("上午处理测试事项，下午整理测试资料。");
            await Task.Delay(900);
            await AssertAsync("window.__app.note(window.__app.date()).length>10", "小结自动保存");

            // 4) 记录一条问题
            await ClickAsync("#issue-add");
            await Task.Delay(300);
            await ClickAsync("#issue-project");
            TypeText("测试项目");
            await ClickAsync("#issue-owner");
            TypeText("测试责任人");
            await ClickAsync("#issue-content");
            TypeText("测试问题内容");
            await ClickAsync("#issue-save");
            await Task.Delay(500);
            await AssertAsync("window.__app.issues(window.__app.date())===1", "新增一条问题记录");
            await ShotAsync("04-今天-小结与问题");

            // 5) 月度回顾：本月
            await ClickAsync(".nav-item[data-view=\"month\"]");
            await Task.Delay(500);
            await AssertAsync("window.__app.view()==='month'", "切换到月度回顾");
            await AssertAsync("window.__app.month()===window.__app.thisMonth()", "默认显示本月");
            await ShotAsync("05-月度回顾-本月");

            // 6) 上个月（具体月份由数据决定，不写死）
            string m0 = await TextAsync("window.__app.month()");
            await ClickAsync("#month-prev");
            await Task.Delay(450);
            string m1 = await TextAsync("window.__app.month()");
            await AssertAsync("window.__app.month()===" + JsStr(m1) + " && window.__app.month()!==" + JsStr(m0), "切到上个月");
            await ShotAsync("06-月度回顾-上个月");

            // 7) 再上个月
            await ClickAsync("#month-prev");
            await Task.Delay(450);
            string m2 = await TextAsync("window.__app.month()");
            await AssertAsync("window.__app.month()===" + JsStr(m2) + " && window.__app.month()!==" + JsStr(m1), "再切到上个月");
            await ShotAsync("07-月度回顾-再上个月");

            // 8) 回到上个月，点开有数据的一天
            await ClickAsync("#month-next");
            await Task.Delay(400);
            string targetDay = await Eval("window.__app.dayWithData(" + JsStr(m1) + ")");
            if (targetDay.Length == 0) throw new Exception("上个月没有可点开的日子");
            await ClickAsync(".cal-cell[data-date=\"" + targetDay + "\"]");
            await Task.Delay(450);
            await AssertAsync("window.__app.selectedDay()===" + JsStr(targetDay), "点开有数据的一天");
            await AssertAsync("window.__app.dayPanelCount()>0", "当天清单有内容");
            await ShotAsync("08-月度回顾-点开某天");

            // 9) 从月度回顾进入那一天
            await ClickAsync("#day-open");
            await Task.Delay(500);
            await AssertAsync("window.__app.view()==='today' && window.__app.date()===" + JsStr(targetDay), "进入这一天");
            await ShotAsync("09-跨月查看-当天");

            // 10) 完成时间线
            await ClickAsync(".nav-item[data-view=\"timeline\"]");
            await Task.Delay(500);
            await AssertAsync("window.__app.view()==='timeline'", "切换到完成时间线");
            await AssertAsync("window.__app.timelineItems()>0", "时间线有已完成事项");
            await ShotAsync("10-完成时间线-全部");

            // 11) 时间线只看某个月（月份由数据决定）
            string tlMonth = await Eval("window.__app.firstTimelineMonth()");
            if (tlMonth.Length == 0) throw new Exception("时间线没有可筛选的月份");
            await ClickAsync("[data-tl-month=\"" + tlMonth + "\"]");
            await Task.Delay(450);
            await AssertAsync("window.__app.timelineMonth()===" + JsStr(tlMonth), "时间线按月份筛选");
            await ShotAsync("11-完成时间线-按月筛选");

            // 12) 待办视图
            await ClickAsync(".nav-item[data-view=\"open\"]");
            await Task.Delay(450);
            await AssertAsync("window.__app.view()==='open'", "切换到待办");
            await ShotAsync("12-待办-全部未完成");

            // 13) 深色主题
            await ClickAsync("#theme-toggle");
            await Task.Delay(500);
            await AssertAsync("window.__app.theme()==='dark'", "切换深色主题");
            await ShotAsync("13-深色-待办");
            ShotWindow("13b-深色窗口全貌");

            // 14) 搜索
            await ClickAsync("#search-input");
            TypeText("测试");
            await Task.Delay(500);
            await AssertAsync("window.__app.searchHits()>0", "搜索有结果");
            await ShotAsync("14-深色-搜索");
            Press(0x1B, false, false, false);
            await Task.Delay(300);

            // 15) 回到今天，删除并撤销
            await ClickAsync(".nav-item[data-view=\"today\"]");
            await Task.Delay(450);
            await ClickAsync("#day-today");
            await Task.Delay(400);
            await AssertAsync("window.__app.date()===window.__app.today()", "回到今天");
            await ClickAsync(".task-row .task-text");
            await Task.Delay(300);
            await ShotAsync("15-选中一条待办");
            Press(0x2E, false, false, false);
            await Task.Delay(450);
            await AssertAsync("window.__app.count(window.__app.date())===2", "删除一条待办");
            await ShotAsync("16-删除后出现撤销");
            await ClickAsync("#toast-undo");
            await Task.Delay(450);
            await AssertAsync("window.__app.count(window.__app.date())===3", "撤销删除恢复");
            await ShotAsync("17-撤销后恢复");

            // 16) 键盘：n 聚焦输入框，Esc 退出
            Press(0x4E, false, false, false);
            await Task.Delay(300);
            await AssertAsync("document.activeElement && document.activeElement.id==='quick-add'", "按 n 聚焦新增输入框");
            TypeText("键盘新增的一条");
            Press(0x1B, false, false, false);
            await Task.Delay(250);
            await AssertAsync("window.__app.count(window.__app.date())===3", "Esc 取消输入不写入");
            Press(0x4E, false, false, false);
            await Task.Delay(250);
            TypeText("键盘新增的一条");
            Press(0x0D, false, false, false);
            await Task.Delay(350);
            await AssertAsync("window.__app.count(window.__app.date())===4", "键盘回车新增成功");
            await ShotAsync("18-键盘新增");

            // 17) 图片：选中今天第一条待办，上传本地图片、粘贴截图、放大、删除
            string imgList = await Eval("window.__app.imageEntryList()");
            string[] imgEntries = imgList.Length == 0 ? new string[0] : imgList.Split(';');
            Log("带图片的条目数: " + imgEntries.Length);
            await AssertAsync("window.__app.storeCounts().images>=" + imgEntries.Length, "数据里的图片都在");
            await ClickAsync(".task-row .task-text");
            await Task.Delay(450);
            await AssertAsync("window.__app.selectedKind()==='task'", "选中一条待办");
            for (int attempt = 0; attempt < 2; attempt++)
            {
                inDialog = false;
                await ClickAsync("#d-add-img");
                inDialog = true;
                await Task.Delay(1700);
                TypeText(opts.ImagePath);
                await Task.Delay(400);
                Press(0x0D, false, false, false);
                inDialog = false;
                await Task.Delay(2600);
                string cnt = await Eval("String(window.__app.imageCount(window.__app.date(),'task',window.__app.selectedId()))");
                Log("upload attempt " + attempt + " -> " + cnt);
                if (cnt == "1") break;
            }
            await AssertAsync("window.__app.imageCount(window.__app.date(),'task',window.__app.selectedId())===1", "上传本地图片");
            await ShotAsync("20-图片-本地上传");

            SetClipboardImage();
            await ClickAsync("#detail .detail-head");
            await Task.Delay(350);
            Press(0x56, true, false, false);
            await Task.Delay(2200);
            await AssertAsync("window.__app.imageCount(window.__app.date(),'task',window.__app.selectedId())===2", "粘贴截图");
            await ShotAsync("21-图片-粘贴截图");

            await ClickAsync("#detail .shot img");
            await Task.Delay(550);
            await AssertAsync("window.__app.lightboxOpen()===true", "点开大图");
            await ShotAsync("22-图片-放大");
            await ClickAsync(".lightbox");
            await Task.Delay(450);
            await AssertAsync("window.__app.lightboxOpen()===false", "关闭大图");

            await ClickAsync("#detail .shot button");
            await Task.Delay(800);
            await AssertAsync("window.__app.imageCount(window.__app.date(),'task',window.__app.selectedId())===1", "删除一张图片");
            await ShotAsync("23-图片-删除后");

            // 18) 数据里的图片核对（最多看 3 条，具体哪条由数据决定）
            await ClickAsync("#detail-close");
            await Task.Delay(350);
            int shown = 0;
            foreach (string entry in imgEntries)
            {
                if (shown >= 3) break;
                string[] parts = entry.Split('|');
                if (parts.Length < 3) continue;
                string eDate = parts[0], eKind = parts[1], eId = parts[2];
                await NavigateMiniTo(eDate);
                await ClickAsync("[data-mini-date=\"" + eDate + "\"]");
                await Task.Delay(700);
                await AssertAsync("window.__app.date()===" + JsStr(eDate), "跳到有图片的那天");
                await ClickAsync((eKind == "issue" ? ".issue-row[data-id=\"" : ".task-row[data-id=\"") + eId + "\"]");
                await Task.Delay(900);
                await AssertAsync("window.__app.imgReady(" + JsStr(eDate) + "," + JsStr(eKind) + "," + JsStr(eId) + ")===true", "图片可见");
                if (shown == 0)
                {
                    await ShotAsync("24-图片-可见");
                    await ClickAsync("#detail .shot img");
                    await Task.Delay(650);
                    await AssertAsync("window.__app.lightboxOpen()===true", "图片可放大");
                    await ShotAsync("25-图片-放大");
                    await ClickAsync(".lightbox");
                    await Task.Delay(450);
                }
                else
                {
                    await ShotAsync("26-图片-第" + (shown + 1) + "条");
                }
                shown++;
            }
            if (shown == 0) Log("数据里没有图片，跳过图片核对");

            // 19) 备忘录：新增两条（一条带密码）、显示全文、复制、编辑、删除、搜索
            await ClickAsync(".nav-item[data-view=\"memo\"]");
            await Task.Delay(450);
            await AssertAsync("window.__app.view()==='memo'", "切换到备忘录");
            await AssertAsync("window.__app.memos()===0", "备忘录初始为空");
            await ShotAsync("30-备忘录-空状态");

            await ClickAsync("#memo-new");
            await Task.Delay(350);
            await ClickAsync("#memo-title");
            TypeText("测试账号");
            await Task.Delay(150);
            await ClickAsync("#memo-content");
            TypeText("网址 https://example.com\n账号 test_user\n密码 Test@123456");
            await Task.Delay(250);
            await ClickAsync("#memo-save");
            await Task.Delay(500);
            await AssertAsync("window.__app.memos()===1", "新增第 1 条备忘录（带密码）");

            await ClickAsync("#memo-new");
            await Task.Delay(350);
            await ClickAsync("#memo-title");
            TypeText("测试常用信息");
            await Task.Delay(150);
            await ClickAsync("#memo-content");
            TypeText("前台电话 0000-0000000\n备注：测试用");
            await Task.Delay(250);
            await ClickAsync("#memo-save");
            await Task.Delay(500);
            await AssertAsync("window.__app.memos()===2", "新增第 2 条备忘录");

            string memoPlain = await Eval("window.__app.memoIdAt(0)");
            string memoPwd = await Eval("window.__app.memoIdAt(1)");
            Log("memo ids: " + memoPlain + " / " + memoPwd);

            await AssertAsync("window.__app.memoMasked(" + JsStr(memoPwd) + ")===true", "带密码的备忘录默认不显示全文");
            await ShotAsync("31-备忘录-两条");

            await ClickAsync(".memo-row[data-id=\"" + memoPwd + "\"] [data-memo-act=\"toggle\"]");
            await Task.Delay(400);
            await AssertAsync("window.__app.memoShown(" + JsStr(memoPwd) + ")===true", "点显示看全文");
            await ShotAsync("32-备忘录-显示全文");

            await ClickAsync(".memo-row[data-id=\"" + memoPwd + "\"] [data-memo-act=\"copy\"]");
            await Task.Delay(700);
            string clip = "";
            try { clip = Clipboard.GetText(); } catch (Exception ex) { Log("clipboard read failed: " + ex.Message); }
            string codes = await Eval("String(window.__app.memoContentCodes(" + JsStr(memoPwd) + "))");
            string expect = "";
            foreach (string part in codes.Split(','))
            {
                int code;
                if (part.Length > 0 && int.TryParse(part, out code)) expect += (char)code;
            }
            // Windows 剪贴板会把换行规整成 CRLF，比对前先归一为 LF
            string clipNorm = clip.Replace("\r\n", "\n").Replace("\r", "\n");
            Log("clipboard length=" + clip.Length + " normalized=" + clipNorm.Length + " expected=" + expect.Length);
            if (clipNorm != expect || clipNorm.IndexOf("Test@123456", StringComparison.Ordinal) < 0)
            {
                Log("FAIL  复制内容  clip=[" + clipNorm.Replace("\n", "\\n") + "] expect=[" + expect.Replace("\n", "\\n") + "]");
                throw new Exception("断言失败：复制内容");
            }
            Log("PASS  复制内容（换行归一后与原文逐字一致，含密码）");
            await ShotAsync("33-备忘录-已复制");

            await ClickAsync(".memo-row[data-id=\"" + memoPlain + "\"] [data-memo-act=\"edit\"]");
            await Task.Delay(400);
            await ClickAsync("#memo-title");
            await Task.Delay(200);
            Press(0x23, false, false, false);
            TypeText("（已改）");
            await Task.Delay(200);
            await ClickAsync("#memo-save");
            await Task.Delay(500);
            await AssertAsync("window.__app.memoTitle(" + JsStr(memoPlain) + ").indexOf('已改')>=0", "编辑标题已保存");
            await ShotAsync("34-备忘录-编辑后");

            await ClickAsync(".memo-row[data-id=\"" + memoPlain + "\"] [data-memo-act=\"delete\"]");
            await Task.Delay(500);
            await AssertAsync("window.__app.memos()===1", "删除一条备忘录");
            await ShotAsync("35-备忘录-删除后");
            await ClickAsync("#toast-undo");
            await Task.Delay(500);
            await AssertAsync("window.__app.memos()===2", "撤销删除恢复");

            await ClickAsync("#search-input");
            TypeText("Test@123456");
            await Task.Delay(500);
            await AssertAsync("window.__app.searchHits()>0", "搜索命中备忘录内容");
            await ShotAsync("36-备忘录-搜索命中");
            await ClickAsync("#search-panel .hit");
            await Task.Delay(600);
            await AssertAsync("window.__app.view()==='memo' && window.__app.memoShown(" + JsStr(memoPwd) + ")===true", "点搜索结果跳到备忘录并展开");
            await ShotAsync("37-备忘录-搜索跳转");
            Press(0x1B, false, false, false);
            await Task.Delay(300);

            // 20) 切回浅色并收尾
            await ClickAsync("#theme-toggle");
            await Task.Delay(400);
            await ShotAsync("38-最终-备忘录");
            await ClickAsync(".nav-item[data-view=\"today\"]");
            await Task.Delay(450);
            await ShotAsync("39-最终-今天");
            string counts = await TextAsync("JSON.stringify(window.__app.storeCounts())");
            Log("store counts: " + counts);
            File.WriteAllText(Path.Combine(outDir, "store-counts.txt"), counts, new UTF8Encoding(false));
            Log("==== 全部通过 ====");
            File.WriteAllText(Path.Combine(outDir, "harness-report.txt"), "PASS" + Environment.NewLine + string.Join(Environment.NewLine, log.ToArray()), new UTF8Encoding(false));
        }
        catch (Exception ex)
        {
            Log("==== 失败 ==== " + ex.Message);
            File.WriteAllText(Path.Combine(outDir, "harness-report.txt"), "FAIL: " + ex.Message + Environment.NewLine + string.Join(Environment.NewLine, log.ToArray()), new UTF8Encoding(false));
            failed = true;
        }
        if (failed) { try { await CaptureAsync("99-失败现场"); } catch { } }
        await Task.Delay(500);
        try { TopMost = false; } catch { }
        Close();
    }
}
