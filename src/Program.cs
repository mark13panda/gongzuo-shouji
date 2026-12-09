using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;

public class Options
{
    public string DataDir;
    public string LegacyPath;
    public string OutDir;
    public string ImagePath;
    public bool RealInput;
    public bool ImportOnly;
    public bool DevTools;
    public bool Help;
    public string Error;

    public static Options Parse(string[] args)
    {
        var o = new Options();
        string exeDir = AppDomain.CurrentDomain.BaseDirectory;
        o.DataDir = Path.Combine(exeDir, "data");
        o.LegacyPath = Path.GetFullPath(Path.Combine(exeDir, "..", "daily-todo-desktop", "data", "state.json"));
        for (int i = 0; i < args.Length; i++)
        {
            string a = args[i];
            if (a == "--help" || a == "-h") { o.Help = true; }
            else if (a == "--realinput") { o.RealInput = true; }
            else if (a == "--import") { o.ImportOnly = true; }
            else if (a == "--devtools") { o.DevTools = true; }
            else if (a == "--data" && i + 1 < args.Length) { o.DataDir = args[++i]; }
            else if (a == "--legacy" && i + 1 < args.Length) { o.LegacyPath = args[++i]; }
            else if (a == "--out" && i + 1 < args.Length) { o.OutDir = args[++i]; }
            else if (a == "--img" && i + 1 < args.Length) { o.ImagePath = args[++i]; }
            else { o.Error = "无法识别的参数：" + a; return o; }
        }
        if (o.RealInput && string.IsNullOrEmpty(o.OutDir)) { o.Error = "--realinput 需要同时给出 --out <目录>"; return o; }
        if (!File.Exists(o.LegacyPath)) o.LegacyPath = null;
        return o;
    }

    public static string Usage()
    {
        return "工作手记\r\n\r\n" +
               "直接双击即可使用。\r\n\r\n" +
               "可选参数：\r\n" +
               "  --data <目录>      指定数据目录（默认程序旁的 data）\r\n" +
               "  --legacy <文件>    指定旧版 state.json 路径（仅读取）\r\n" +
               "  --out <目录>       验证输出目录\r\n" +
               "  --realinput        运行真实鼠标键盘验证流程并截图\r\n" +
               "  --import           首次导入旧版数据后自动退出\r\n" +
               "  --devtools         允许开发者工具\r\n";
    }
}

internal static class Program
{
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    [STAThread]
    static int Main(string[] args)
    {
        try { SetProcessDPIAware(); } catch { }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        var opts = Options.Parse(args);
        if (opts.Error != null) { MessageBox.Show(opts.Error + "\r\n\r\n" + Options.Usage(), "工作手记", MessageBoxButtons.OK, MessageBoxIcon.Warning); return 2; }
        if (opts.Help) { MessageBox.Show(Options.Usage(), "工作手记", MessageBoxButtons.OK, MessageBoxIcon.Information); return 0; }
        try
        {
            var storage = new Storage(opts.DataDir, opts.LegacyPath);
            string lockPath = Path.Combine(storage.Dir, "instance.lock");
            FileStream guard;
            try
            {
                guard = new FileStream(lockPath, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
            }
            catch (IOException)
            {
                MessageBox.Show("工作手记已经在运行（或另一个窗口正在使用这份数据）。\r\n请先关闭已打开的窗口。", "工作手记", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return 1;
            }
            using (guard)
            using (var window = new MainForm(opts, storage))
            {
                Application.Run(window);
            }
            return 0;
        }
        catch (Exception ex)
        {
            MessageBox.Show("工作手记未能正常运行。\r\n\r\n" + ex.Message, "工作手记", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 1;
        }
    }
}
