using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

// 本地数据目录：store.json（新版数据）、images\*.txt（base64 图片）、backups\（每日快照）。
// 旧版数据只读，绝不改写。
public class Storage
{
    static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);
    readonly string dir;
    readonly string path;
    readonly string bak;
    readonly string imagesDir;
    readonly string legacyState;
    readonly string legacyImages;

    public Storage(string dataDir, string legacyStatePath)
    {
        dir = Path.GetFullPath(dataDir);
        Directory.CreateDirectory(dir);
        imagesDir = Path.Combine(dir, "images");
        Directory.CreateDirectory(imagesDir);
        path = Path.Combine(dir, "store.json");
        bak = path + ".bak";
        legacyState = string.IsNullOrEmpty(legacyStatePath) ? null : Path.GetFullPath(legacyStatePath);
        legacyImages = legacyState == null ? null : Path.Combine(Path.GetDirectoryName(legacyState), "images");
    }

    public string Dir { get { return dir; } }
    public string StorePath { get { return path; } }
    public bool StoreExists { get { return File.Exists(path); } }
    public string LegacyPath { get { return legacyState; } }

    public static string Decode(byte[] bytes)
    {
        string s = Utf8.GetString(bytes);
        if (s.Length > 0 && s[0] == '\uFEFF') s = s.Substring(1);
        return s;
    }

    public string Read()
    {
        if (!File.Exists(path)) return null;
        return Decode(File.ReadAllBytes(path));
    }

    // 原子写：先写临时文件并落盘，再替换；替换时把上一版留成 .bak。
    public void Write(string text)
    {
        if (string.IsNullOrEmpty(text) || text.Trim().Length == 0) throw new InvalidDataException("拒绝写入空数据。");
        if (text.Length > 32 * 1024 * 1024) throw new InvalidDataException("数据超过大小上限。");
        byte[] data = Utf8.GetBytes(text);
        if (File.Exists(path)) SnapshotDaily();
        string tmp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        using (var f = new FileStream(tmp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
        {
            f.Write(data, 0, data.Length);
            f.Flush(true);
        }
        try
        {
            if (File.Exists(path)) File.Replace(tmp, path, bak);
            else File.Move(tmp, path);
        }
        catch
        {
            if (File.Exists(tmp)) { try { File.Delete(tmp); } catch { } }
            throw;
        }
    }

    void SnapshotDaily()
    {
        try
        {
            string dirB = Path.Combine(dir, "backups");
            Directory.CreateDirectory(dirB);
            string target = Path.Combine(dirB, "store-" + DateTime.Now.ToString("yyyyMMdd") + ".json");
            if (!File.Exists(target)) File.Copy(path, target, false);
        }
        catch { }
    }

    public string ReadLegacy()
    {
        if (legacyState == null || !File.Exists(legacyState)) return null;
        return Decode(File.ReadAllBytes(legacyState));
    }

    public static bool IsSafeId(string id)
    {
        if (string.IsNullOrEmpty(id) || id.Length > 80) return false;
        foreach (char c in id)
        {
            bool ok = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_' || c == '-';
            if (!ok) return false;
        }
        return true;
    }

    // 把旧版图片复制到新版目录（已存在的不覆盖）。返回 copied=..;missing=..
    public string CopyLegacyImages(string idsCsv)
    {
        int copied = 0, missing = 0, skipped = 0;
        if (legacyImages == null || !Directory.Exists(legacyImages)) return "copied=0;missing=0;skipped=0;nodir=1";
        foreach (string raw in (idsCsv ?? "").Split(new char[] { ',' }, StringSplitOptions.RemoveEmptyEntries))
        {
            string id = raw.Trim();
            if (!IsSafeId(id)) { missing++; continue; }
            string src = Path.Combine(legacyImages, id + ".txt");
            string dst = Path.Combine(imagesDir, id + ".txt");
            if (File.Exists(dst)) { skipped++; continue; }
            if (!File.Exists(src)) { missing++; continue; }
            File.Copy(src, dst, false);
            copied++;
        }
        return "copied=" + copied + ";missing=" + missing + ";skipped=" + skipped;
    }

    // 图片文件格式与旧版保持一致：整条 data URL（data:image/xxx;base64,....），
    // 这样旧版程序也能直接读取新版保存的图片；纯 base64 仍然兼容读取。
    public void SaveImage(string id, string dataUrlOrBase64)
    {
        if (!IsSafeId(id)) throw new InvalidDataException("图片标识不合法。");
        if (string.IsNullOrEmpty(dataUrlOrBase64)) throw new InvalidDataException("图片内容为空。");
        string text = dataUrlOrBase64.Trim();
        if (!text.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase))
        {
            string mime;
            if (!TrySniffMime(text, out mime)) throw new InvalidDataException("图片内容无法识别。");
            text = "data:" + mime + ";base64," + text;
        }
        File.WriteAllText(Path.Combine(imagesDir, id + ".txt"), text, Utf8);
    }

    public void DeleteImage(string id)
    {
        if (!IsSafeId(id)) return;
        string p = Path.Combine(imagesDir, id + ".txt");
        if (File.Exists(p)) File.Delete(p);
    }

    public string ImageDataUrl(string id)
    {
        if (!IsSafeId(id)) return null;
        string p = Path.Combine(imagesDir, id + ".txt");
        if (!File.Exists(p)) return null;
        string text = File.ReadAllText(p, Utf8).Trim();
        if (text.Length < 8) return null;
        if (text.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase)) return text;
        string mime;
        if (!TrySniffMime(text, out mime)) return null;
        return "data:" + mime + ";base64," + text;
    }

    static bool TrySniffMime(string b64, out string mime)
    {
        mime = null;
        int head = Math.Min(b64.Length, 64);
        head -= head % 4;
        if (head < 4) return false;
        try { mime = Sniff(Convert.FromBase64String(b64.Substring(0, head))); }
        catch { return false; }
        return mime != "application/octet-stream";
    }

    static string Sniff(byte[] b)
    {
        if (b.Length > 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "image/webp";
        if (b.Length > 3 && b[0] == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') return "image/png";
        if (b.Length > 2 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return "image/jpeg";
        if (b.Length > 3 && b[0] == 'G' && b[1] == 'I' && b[2] == 'F' && b[3] == '8') return "image/gif";
        return "application/octet-stream";
    }

    public void WriteReport(string name, string text)
    {
        if (string.IsNullOrEmpty(name)) throw new InvalidDataException("缺少文件名。");
        if (name.Length > 60) throw new InvalidDataException("文件名过长。");
        foreach (char c in name)
        {
            bool ok = char.IsLetterOrDigit(c) || c == '_' || c == '-' || c == '.';
            if (!ok) throw new InvalidDataException("文件名不合法。");
        }
        if (name.IndexOf("..", StringComparison.Ordinal) >= 0) throw new InvalidDataException("文件名不合法。");
        File.WriteAllText(Path.Combine(dir, name), text ?? "", Utf8);
    }
}
