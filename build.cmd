@echo off
setlocal
set "CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
set "ROOT=%~dp0"
"%CSC%" /nologo /target:winexe /optimize+ /out:"%ROOT%工作手记.exe" /r:"%ROOT%Microsoft.Web.WebView2.Core.dll" /r:"%ROOT%Microsoft.Web.WebView2.WinForms.dll" /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Core.dll "%ROOT%src\Storage.cs" "%ROOT%src\Program.cs" "%ROOT%src\MainForm.cs"
if errorlevel 1 (echo BUILD FAILED & exit /b 1)
echo BUILD OK
