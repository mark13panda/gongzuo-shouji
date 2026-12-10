using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Web.Script.Serialization;

// 导出与备份：
//   · xlsx：手写最小 OOXML（ZIP + XML），只用 .NET Framework 自带的 System.IO.Compression，
//     不引入任何第三方 Excel 库，程序离线可用。
//   · 备份：把 store.json 与 images\*.txt 打成 zip。
//   · 恢复：从备份 zip 还原 store.json 与其中的图片；备份里没有的多余图片也一并删除，恢复后与备份完全一致。
public class ExportColumn
{
    public string Title;
    public double Width;
    public string Kind;   // t=自动换行文本  c=居中文本  n=数字  p=百分比
}

public class ExportSheet
{
    public string Name;
    public List<ExportColumn> Cols = new List<ExportColumn>();
    public List<object[]> Rows = new List<object[]>();
}

public static class Exporter
{
    static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    const string NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    const string RNS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const string PNS = "http://schemas.openxmlformats.org/package/2006/relationships";
    const string CNS = "http://schemas.openxmlformats.org/package/2006/content-types";

    static Exporter()
    {
        Json.MaxJsonLength = int.MaxValue;
        Json.RecursionLimit = 100;
    }

    public static string Serialize(object o) { return Json.Serialize(o); }

    // ---------------- 解析界面发来的导出内容 ----------------

    public static string ParseSheets(string payload, out List<ExportSheet> sheets)
    {
        sheets = new List<ExportSheet>();
        object rootObj = Json.DeserializeObject(payload ?? "");
        var root = rootObj as Dictionary<string, object>;
        if (root == null) throw new InvalidDataException("导出数据格式不正确。");
        string fileName = Text(root.ContainsKey("fileName") ? root["fileName"] : null);
        if (!IsSafeFileName(fileName)) throw new InvalidDataException("导出文件名不合法。");
        var rawSheets = root.ContainsKey("sheets") ? root["sheets"] as object[] : null;
        if (rawSheets == null || rawSheets.Length == 0) throw new InvalidDataException("没有可导出的内容。");
        if (rawSheets.Length > 20) throw new InvalidDataException("工作表数量过多。");
        foreach (object sObj in rawSheets)
        {
            var sd = sObj as Dictionary<string, object>;
            if (sd == null) throw new InvalidDataException("导出数据格式不正确。");
            var sheet = new ExportSheet();
            sheet.Name = SafeSheetName(Text(sd.ContainsKey("name") ? sd["name"] : null));
            var cols = sd.ContainsKey("cols") ? sd["cols"] as object[] : null;
            if (cols == null || cols.Length == 0 || cols.Length > 60) throw new InvalidDataException("工作表「" + sheet.Name + "」的列不正确。");
            foreach (object cObj in cols)
            {
                var cd = cObj as Dictionary<string, object>;
                if (cd == null) throw new InvalidDataException("导出数据格式不正确。");
                var col = new ExportColumn();
                col.Title = Text(cd.ContainsKey("t") ? cd["t"] : null);
                col.Width = Number(cd.ContainsKey("w") ? cd["w"] : null, 12);
                if (col.Width < 4) col.Width = 4;
                if (col.Width > 120) col.Width = 120;
                col.Kind = Text(cd.ContainsKey("k") ? cd["k"] : null);
                if (col.Kind != "t" && col.Kind != "c" && col.Kind != "n" && col.Kind != "p") col.Kind = "t";
                sheet.Cols.Add(col);
            }
            var rows = sd.ContainsKey("rows") ? sd["rows"] as object[] : null;
            if (rows != null)
            {
                foreach (object rObj in rows)
                {
                    var cells = rObj as object[];
                    if (cells == null) cells = new object[] { rObj };
                    sheet.Rows.Add(cells);
                }
            }
            sheets.Add(sheet);
        }
        return fileName;
    }

    // ---------------- 写 xlsx ----------------

    public static string WriteWorkbook(string dir, string fileName, List<ExportSheet> sheets, out bool overwritten)
    {
        Directory.CreateDirectory(dir);
        string path = Path.Combine(dir, fileName);
        overwritten = File.Exists(path);
        string tmp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            using (var fs = new FileStream(tmp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            using (var zip = new ZipArchive(fs, ZipArchiveMode.Create))
            {
                AddText(zip, "[Content_Types].xml", ContentTypes(sheets.Count));
                AddText(zip, "_rels/.rels", RootRels());
                AddText(zip, "xl/workbook.xml", WorkbookXml(sheets));
                AddText(zip, "xl/_rels/workbook.xml.rels", WorkbookRels(sheets.Count));
                AddText(zip, "xl/styles.xml", StylesXml());
                for (int i = 0; i < sheets.Count; i++)
                    AddText(zip, "xl/worksheets/sheet" + (i + 1).ToString(CultureInfo.InvariantCulture) + ".xml", SheetXml(sheets[i]));
            }
            if (File.Exists(path)) File.Replace(tmp, path, null);
            else File.Move(tmp, path);
        }
        catch (Exception ex)
        {
            try { if (File.Exists(tmp)) File.Delete(tmp); } catch { }
            if (ex is IOException || ex is UnauthorizedAccessException)
                throw new IOException("文件没能写入，可能正在被 Excel 或其他程序打开，也可能没有写入权限。\r\n请先关掉它再试：\r\n" + path, ex);
            throw;
        }
        return path;
    }

    // ---------------- 备份 ----------------

    public static string WriteBackup(string dataDir, string exportDir, string fileName, out int images)
    {
        Directory.CreateDirectory(exportDir);
        string storePath = Path.Combine(dataDir, "store.json");
        if (!File.Exists(storePath)) throw new InvalidDataException("现在还没有任何数据可以备份。");
        string path = Path.Combine(exportDir, fileName);
        string tmp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        images = 0;
        try
        {
            using (var fs = new FileStream(tmp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            using (var zip = new ZipArchive(fs, ZipArchiveMode.Create))
            {
                AddBytes(zip, "store.json", File.ReadAllBytes(storePath));
                string imgDir = Path.Combine(dataDir, "images");
                if (Directory.Exists(imgDir))
                {
                    string[] files = Directory.GetFiles(imgDir, "*.txt");
                    Array.Sort(files, StringComparer.OrdinalIgnoreCase);
                    foreach (string f in files)
                    {
                        string name = Path.GetFileName(f);
                        if (!Storage.IsSafeId(Path.GetFileNameWithoutExtension(name))) continue;
                        AddBytes(zip, "images/" + name, File.ReadAllBytes(f));
                        images++;
                    }
                }
                AddText(zip, "备份说明.txt", BackupNote(fileName, images));
            }
            if (File.Exists(path)) File.Replace(tmp, path, null);
            else File.Move(tmp, path);
        }
        catch (Exception ex)
        {
            try { if (File.Exists(tmp)) File.Delete(tmp); } catch { }
            if (ex is IOException || ex is UnauthorizedAccessException)
                throw new IOException("备份文件没能写入，可能正在被其他程序打开，也可能没有写入权限。\r\n请先关掉它再试：\r\n" + path, ex);
            throw;
        }
        return path;
    }

    // ---------------- 恢复 ----------------

    // 只读备份：取出其中的 store.json 原文和图片数量，交给界面做对比与确认。
    public static void ReadBackup(string zipPath, out string store, out int images)
    {
        store = null;
        images = 0;
        if (!File.Exists(zipPath)) throw new InvalidDataException("找不到这个备份文件。");
        try
        {
            using (var zip = ZipFile.OpenRead(zipPath))
            {
                ZipArchiveEntry entry = FindStore(zip);
                if (entry == null) throw new InvalidDataException("这个文件不是工作手记的备份（里面没有 store.json）。");
                store = Storage.Decode(ReadAll(entry));
                foreach (ZipArchiveEntry e in zip.Entries) if (IsImageEntry(e)) images++;
            }
        }
        catch (InvalidDataException) { throw; }
        catch (Exception ex) { throw new InvalidDataException("这个备份文件读不出来，可能已损坏。\r\n" + ex.Message, ex); }
    }

    // 还原：先把当前数据另存一份，再原子替换 store.json，覆盖备份里的图片，
    // 最后删掉备份里没有的多余图片，让恢复后的数据与备份完全一致。
    public static void ApplyRestore(string dataDir, string zipPath, out int images, out int skipped, out int removed, out string snapshot, out string store)
    {
        images = 0; skipped = 0; removed = 0; snapshot = null; store = null;
        if (!File.Exists(zipPath)) throw new InvalidDataException("找不到这个备份文件。");
        string storePath = Path.Combine(dataDir, "store.json");
        var keep = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        using (var zip = ZipFile.OpenRead(zipPath))
        {
            ZipArchiveEntry entry = FindStore(zip);
            if (entry == null) throw new InvalidDataException("这个文件不是工作手记的备份（里面没有 store.json）。");
            string text = Storage.Decode(ReadAll(entry));
            if (string.IsNullOrEmpty(text) || text.Trim().Length < 2 || text.Trim()[0] != '{')
                throw new InvalidDataException("备份文件里的数据无法识别。");
            if (File.Exists(storePath))
            {
                string dirB = Path.Combine(dataDir, "backups");
                Directory.CreateDirectory(dirB);
                snapshot = Path.Combine(dirB, "store-还原前-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".json");
                File.Copy(storePath, snapshot, true);
            }
            var storage = new Storage(dataDir);
            storage.Write(text);
            store = text;
            foreach (ZipArchiveEntry e in zip.Entries)
            {
                if (!IsImageEntry(e)) continue;
                string id = Path.GetFileNameWithoutExtension(NormalizeName(e.FullName));
                if (!Storage.IsSafeId(id)) { skipped++; continue; }
                string dst = Path.Combine(dataDir, "images", id + ".txt");
                byte[] data = ReadAll(e);
                using (var f = new FileStream(dst, FileMode.Create, FileAccess.Write, FileShare.None)) f.Write(data, 0, data.Length);
                keep.Add(id + ".txt");
                images++;
            }
        }
        // 备份里没有的多余图片也删掉，恢复后 images 目录与备份完全一致
        string imgDir = Path.Combine(dataDir, "images");
        if (Directory.Exists(imgDir))
        {
            foreach (string f in Directory.GetFiles(imgDir, "*"))
            {
                string name = Path.GetFileName(f);
                if (!name.EndsWith(".txt", StringComparison.OrdinalIgnoreCase)) continue;
                if (keep.Contains(name)) continue;
                try { File.Delete(f); removed++; }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
        }
    }

    // ---------------- 内部工具 ----------------

    static ZipArchiveEntry FindStore(ZipArchive zip)
    {
        ZipArchiveEntry loose = null;
        foreach (ZipArchiveEntry e in zip.Entries)
        {
            string name = NormalizeName(e.FullName);
            if (string.Equals(name, "store.json", StringComparison.OrdinalIgnoreCase)) return e;
            if (name.EndsWith("/store.json", StringComparison.OrdinalIgnoreCase) && loose == null) loose = e;
        }
        return loose;
    }

    static bool IsImageEntry(ZipArchiveEntry e)
    {
        if (e == null || e.Length <= 0) return false;
        string name = NormalizeName(e.FullName);
        if (!name.EndsWith(".txt", StringComparison.OrdinalIgnoreCase)) return false;
        string[] parts = name.Split('/');
        if (parts.Length < 2) return false;
        return string.Equals(parts[parts.Length - 2], "images", StringComparison.OrdinalIgnoreCase);
    }

    static string NormalizeName(string name)
    {
        if (string.IsNullOrEmpty(name)) return "";
        return name.Replace('\\', '/').TrimStart('/');
    }

    static byte[] ReadAll(ZipArchiveEntry e)
    {
        using (var s = e.Open())
        using (var ms = new MemoryStream())
        {
            s.CopyTo(ms);
            return ms.ToArray();
        }
    }

    static void AddText(ZipArchive zip, string name, string text) { AddBytes(zip, name, Utf8.GetBytes(text)); }

    static void AddBytes(ZipArchive zip, string name, byte[] data)
    {
        ZipArchiveEntry e = zip.CreateEntry(name, CompressionLevel.Optimal);
        using (Stream s = e.Open()) s.Write(data, 0, data.Length);
    }

    static string BackupNote(string fileName, int images)
    {
        var sb = new StringBuilder();
        sb.Append("工作手记 · 数据备份\r\n");
        sb.Append("生成时间：").Append(DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss")).Append("\r\n");
        sb.Append("文件名称：").Append(fileName).Append("\r\n\r\n");
        sb.Append("里面有什么：\r\n");
        sb.Append("  store.json      全部数据（每天的待办、小结、问题、图片引用、备忘录）\r\n");
        sb.Append("  images\\*.txt    图片文件，共 ").Append(images).Append(" 个\r\n\r\n");
        sb.Append("怎么恢复：\r\n");
        sb.Append("  1. 打开「工作手记.exe」\r\n");
        sb.Append("  2. 点左下角「导出 / 备份」→「从备份恢复…」\r\n");
        sb.Append("  3. 选中本文件，确认覆盖即可\r\n\r\n");
        sb.Append("注意：恢复会覆盖当前数据；程序会先把当前数据另存一份到 data\\backups\\，之后还能找回。\r\n");
        sb.Append("      恢复后数据与本备份完全一致，备份里没有的多余图片也会被删除。\r\n");
        return sb.ToString();
    }

    static string ContentTypes(int sheetCount)
    {
        var sb = new StringBuilder();
        sb.Append("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>");
        sb.Append("<Types xmlns=\"").Append(CNS).Append("\">");
        sb.Append("<Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/>");
        sb.Append("<Default Extension=\"xml\" ContentType=\"application/xml\"/>");
        sb.Append("<Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/>");
        sb.Append("<Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/>");
        for (int i = 1; i <= sheetCount; i++)
            sb.Append("<Override PartName=\"/xl/worksheets/sheet").Append(i).Append(".xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>");
        sb.Append("</Types>");
        return sb.ToString();
    }

    static string RootRels()
    {
        return "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>" +
               "<Relationships xmlns=\"" + PNS + "\">" +
               "<Relationship Id=\"rId1\" Type=\"" + RNS + "/officeDocument\" Target=\"xl/workbook.xml\"/>" +
               "</Relationships>";
    }

    static string WorkbookXml(List<ExportSheet> sheets)
    {
        var sb = new StringBuilder();
        sb.Append("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>");
        sb.Append("<workbook xmlns=\"").Append(NS).Append("\" xmlns:r=\"").Append(RNS).Append("\">");
        sb.Append("<sheets>");
        for (int i = 0; i < sheets.Count; i++)
            sb.Append("<sheet name=\"").Append(Xml(sheets[i].Name)).Append("\" sheetId=\"").Append(i + 1).Append("\" r:id=\"rId").Append(i + 1).Append("\"/>");
        sb.Append("</sheets></workbook>");
        return sb.ToString();
    }

    static string WorkbookRels(int sheetCount)
    {
        var sb = new StringBuilder();
        sb.Append("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>");
        sb.Append("<Relationships xmlns=\"").Append(PNS).Append("\">");
        for (int i = 1; i <= sheetCount; i++)
            sb.Append("<Relationship Id=\"rId").Append(i).Append("\" Type=\"").Append(RNS).Append("/worksheet\" Target=\"worksheets/sheet").Append(i).Append(".xml\"/>");
        sb.Append("<Relationship Id=\"rId").Append(sheetCount + 1).Append("\" Type=\"").Append(RNS).Append("/styles\" Target=\"styles.xml\"/>");
        sb.Append("</Relationships>");
        return sb.ToString();
    }

    // 样式：0 默认；1 表头（加粗、底色、居中、换行）；2 文本（换行、顶对齐）；3 居中文本；
    //       4 数字（居中）；5 百分比（0%，居中）
    static string StylesXml()
    {
        var sb = new StringBuilder();
        sb.Append("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>");
        sb.Append("<styleSheet xmlns=\"").Append(NS).Append("\">");
        sb.Append("<numFmts count=\"1\"><numFmt numFmtId=\"164\" formatCode=\"0%\"/></numFmts>");
        sb.Append("<fonts count=\"2\">");
        sb.Append("<font><sz val=\"11\"/><color rgb=\"FF1F2328\"/><name val=\"等线\"/><family val=\"2\"/></font>");
        sb.Append("<font><b/><sz val=\"11\"/><color rgb=\"FF1F2328\"/><name val=\"等线\"/><family val=\"2\"/></font>");
        sb.Append("</fonts>");
        sb.Append("<fills count=\"3\">");
        sb.Append("<fill><patternFill patternType=\"none\"/></fill>");
        sb.Append("<fill><patternFill patternType=\"gray125\"/></fill>");
        sb.Append("<fill><patternFill patternType=\"solid\"><fgColor rgb=\"FFE8EEF9\"/><bgColor indexed=\"64\"/></patternFill></fill>");
        sb.Append("</fills>");
        sb.Append("<borders count=\"2\">");
        sb.Append("<border><left/><right/><top/><bottom/><diagonal/></border>");
        sb.Append("<border><left style=\"thin\"><color rgb=\"FFBFC9DA\"/></left><right style=\"thin\"><color rgb=\"FFBFC9DA\"/></right>");
        sb.Append("<top style=\"thin\"><color rgb=\"FFBFC9DA\"/></top><bottom style=\"thin\"><color rgb=\"FFBFC9DA\"/></bottom><diagonal/></border>");
        sb.Append("</borders>");
        sb.Append("<cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs>");
        sb.Append("<cellXfs count=\"6\">");
        sb.Append("<xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\"/>");
        sb.Append("<xf numFmtId=\"0\" fontId=\"1\" fillId=\"2\" borderId=\"1\" xfId=\"0\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment horizontal=\"center\" vertical=\"center\" wrapText=\"1\"/></xf>");
        sb.Append("<xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"1\" xfId=\"0\" applyBorder=\"1\" applyAlignment=\"1\"><alignment vertical=\"top\" wrapText=\"1\"/></xf>");
        sb.Append("<xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"1\" xfId=\"0\" applyBorder=\"1\" applyAlignment=\"1\"><alignment horizontal=\"center\" vertical=\"center\"/></xf>");
        sb.Append("<xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"1\" xfId=\"0\" applyBorder=\"1\" applyAlignment=\"1\"><alignment horizontal=\"center\" vertical=\"center\"/></xf>");
        sb.Append("<xf numFmtId=\"164\" fontId=\"0\" fillId=\"0\" borderId=\"1\" xfId=\"0\" applyNumberFormat=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment horizontal=\"center\" vertical=\"center\"/></xf>");
        sb.Append("</cellXfs>");
        sb.Append("<cellStyles count=\"1\"><cellStyle name=\"Normal\" xfId=\"0\" builtinId=\"0\"/></cellStyles>");
        sb.Append("</styleSheet>");
        return sb.ToString();
    }

    static string SheetXml(ExportSheet s)
    {
        int nCols = s.Cols.Count;
        int nRows = s.Rows.Count + 1;
        string lastCol = ColName(nCols);
        var sb = new StringBuilder();
        sb.Append("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>");
        sb.Append("<worksheet xmlns=\"").Append(NS).Append("\">");
        sb.Append("<dimension ref=\"A1:").Append(lastCol).Append(nRows).Append("\"/>");
        sb.Append("<sheetViews><sheetView workbookViewId=\"0\"><pane ySplit=\"1\" topLeftCell=\"A2\" activePane=\"bottomLeft\" state=\"frozen\"/>");
        sb.Append("<selection pane=\"bottomLeft\" activeCell=\"A2\" sqref=\"A2\"/></sheetView></sheetViews>");
        sb.Append("<sheetFormatPr defaultRowHeight=\"16\"/>");
        sb.Append("<cols>");
        for (int c = 0; c < nCols; c++)
            sb.Append("<col min=\"").Append(c + 1).Append("\" max=\"").Append(c + 1).Append("\" width=\"")
              .Append(s.Cols[c].Width.ToString("0.##", CultureInfo.InvariantCulture)).Append("\" customWidth=\"1\"/>");
        sb.Append("</cols>");
        sb.Append("<sheetData>");
        sb.Append("<row r=\"1\" ht=\"22\" customHeight=\"1\">");
        for (int c = 0; c < nCols; c++)
            sb.Append("<c r=\"").Append(ColName(c + 1)).Append("1\" s=\"1\" t=\"inlineStr\"><is><t xml:space=\"preserve\">").Append(Xml(CleanText(s.Cols[c].Title))).Append("</t></is></c>");
        sb.Append("</row>");
        for (int r = 0; r < s.Rows.Count; r++)
        {
            object[] cells = s.Rows[r];
            int rowNo = r + 2;
            sb.Append("<row r=\"").Append(rowNo).Append("\">");
            for (int c = 0; c < nCols; c++)
            {
                object v = c < cells.Length ? cells[c] : null;
                string kind = s.Cols[c].Kind;
                string cref = ColName(c + 1) + rowNo.ToString(CultureInfo.InvariantCulture);
                if (kind == "n" || kind == "p")
                {
                    string style = kind == "p" ? "5" : "4";
                    double num;
                    if (TryNumber(v, out num))
                        sb.Append("<c r=\"").Append(cref).Append("\" s=\"").Append(style).Append("\"><v>").Append(num.ToString("R", CultureInfo.InvariantCulture)).Append("</v></c>");
                    else
                        sb.Append("<c r=\"").Append(cref).Append("\" s=\"").Append(style).Append("\"/>");
                }
                else
                {
                    string style = kind == "c" ? "3" : "2";
                    string text = CleanText(Text(v));
                    if (text.Length == 0)
                        sb.Append("<c r=\"").Append(cref).Append("\" s=\"").Append(style).Append("\"/>");
                    else
                        sb.Append("<c r=\"").Append(cref).Append("\" s=\"").Append(style).Append("\" t=\"inlineStr\"><is><t xml:space=\"preserve\">").Append(Xml(text)).Append("</t></is></c>");
                }
            }
            sb.Append("</row>");
        }
        sb.Append("</sheetData>");
        if (s.Rows.Count > 0) sb.Append("<autoFilter ref=\"A1:").Append(lastCol).Append(nRows).Append("\"/>");
        sb.Append("<pageMargins left=\"0.7\" right=\"0.7\" top=\"0.75\" bottom=\"0.75\" header=\"0.3\" footer=\"0.3\"/>");
        sb.Append("</worksheet>");
        return sb.ToString();
    }

    static string ColName(int index)
    {
        var sb = new StringBuilder();
        while (index > 0)
        {
            int m = (index - 1) % 26;
            sb.Insert(0, (char)('A' + m));
            index = (index - 1) / 26;
        }
        return sb.ToString();
    }

    static string CleanText(string s)
    {
        if (string.IsNullOrEmpty(s)) return "";
        s = s.Replace("\r\n", "\n").Replace("\r", "\n");
        if (s.Length > 32767) s = s.Substring(0, 32767);
        return s;
    }

    static string Xml(string s)
    {
        var sb = new StringBuilder(s.Length + 16);
        foreach (char c in s)
        {
            if (c == '&') sb.Append("&amp;");
            else if (c == '<') sb.Append("&lt;");
            else if (c == '>') sb.Append("&gt;");
            else if (c == '\t' || c == '\n') sb.Append(c);
            else if (c < 32) { }
            else if (c == '\uFFFE' || c == '\uFFFF') { }
            else sb.Append(c);
        }
        return sb.ToString();
    }

    static string Text(object v)
    {
        if (v == null) return "";
        if (v is string) return (string)v;
        if (v is bool) return ((bool)v) ? "TRUE" : "FALSE";
        return Convert.ToString(v, CultureInfo.InvariantCulture);
    }

    static double Number(object v, double fallback)
    {
        double d;
        return TryNumber(v, out d) ? d : fallback;
    }

    static bool TryNumber(object v, out double d)
    {
        d = 0;
        if (v == null) return false;
        if (v is int) { d = (int)v; return true; }
        if (v is long) { d = (long)v; return true; }
        if (v is decimal) { d = (double)(decimal)v; return true; }
        if (v is double) { d = (double)v; return true; }
        if (v is float) { d = (float)v; return true; }
        string s = v as string;
        if (s == null) return false;
        s = s.Trim();
        if (s.Length == 0) return false;
        return double.TryParse(s, NumberStyles.Any, CultureInfo.InvariantCulture, out d);
    }

    static bool IsSafeFileName(string name)
    {
        if (string.IsNullOrEmpty(name) || name.Length > 80) return false;
        if (name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0) return false;
        if (name.IndexOf('/') >= 0 || name.IndexOf('\\') >= 0) return false;
        if (name.StartsWith(".", StringComparison.Ordinal)) return false;
        return name.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase);
    }

    static string SafeSheetName(string name)
    {
        if (string.IsNullOrEmpty(name)) name = "工作表";
        var sb = new StringBuilder();
        foreach (char c in name)
        {
            if (c == ':' || c == '\\' || c == '/' || c == '?' || c == '*' || c == '[' || c == ']' || c < 32) sb.Append('_');
            else sb.Append(c);
        }
        string s = sb.ToString();
        if (s.Length > 31) s = s.Substring(0, 31);
        if (s.Length > 0 && s[0] == '\'') s = "_" + s.Substring(1);
        if (s.Length > 0 && s[s.Length - 1] == '\'') s = s.Substring(0, s.Length - 1) + "_";
        return s;
    }
}
