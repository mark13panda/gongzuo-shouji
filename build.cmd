@echo off
setlocal
cd /d "%~dp0"
set "CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
rem csc arguments must stay ASCII: compile to worknote.exe, then rename.
rem System.IO.Compression* and System.Web.Extensions ship with .NET Framework 4.x; no third-party library is used.
set "BUILD_FLAGS="
if /i "%~1"=="--share" set "BUILD_FLAGS=/define:SHARE_BUILD"
"%CSC%" %BUILD_FLAGS% /nologo /win32icon:assets\WorkLog.ico /target:winexe /optimize+ /out:worknote.exe /r:Microsoft.Web.WebView2.Core.dll /r:Microsoft.Web.WebView2.WinForms.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Core.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:System.Web.Extensions.dll src\Storage.cs src\Program.cs src\MainForm.cs src\Export.cs
if errorlevel 1 (echo BUILD FAILED & exit /b 1)
powershell -NoProfile -ExecutionPolicy Bypass -Command "$n=[char]0x5DE5+[char]0x4F5C+[char]0x624B+[char]0x8BB0+[char]0x2E+[char]0x65+[char]0x78+[char]0x65; Move-Item -LiteralPath worknote.exe -Destination $n -Force"
if errorlevel 1 (echo RENAME FAILED & exit /b 1)
echo BUILD OK
