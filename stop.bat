@echo off
setlocal EnableExtensions
chcp 936 >nul
title StudyPal Stopper
cd /d "%~dp0"

echo ============================================================
echo   StudyPal 本地服务一键停止 (端口 8000 / 3000)
echo ============================================================
echo.

echo [1/2] 按监听端口结束前后端进程及其父启动器进程树 ...
powershell -NoProfile -Command "$conns = Get-NetTCPConnection -LocalPort 8000,3000 -State Listen -ErrorAction SilentlyContinue; $pids = @($conns | Select-Object -ExpandProperty OwningProcess -Unique); foreach ($p in $pids) { if ($p -gt 0) { $parent = (Get-CimInstance Win32_Process -Filter \"ProcessId=$p\" -ErrorAction SilentlyContinue).ParentProcessId; & taskkill /PID $p /T /F 2>$null | Out-Null; if ($parent -gt 4) { $proc = Get-CimInstance Win32_Process -Filter \"ProcessId=$parent\" -ErrorAction SilentlyContinue; if ($proc -and ($proc.Name -match 'python|node')) { & taskkill /PID $parent /T /F 2>$null | Out-Null } } } }"

echo [2/2] 清理对应的命令行窗口 (若有) ...
taskkill /FI "WINDOWTITLE eq StudyPal-Backend*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq StudyPal-Frontend*" /T /F >nul 2>&1

ping -n 2 127.0.0.1 >nul
netstat -ano | findstr /R /C:":8000 .*LISTENING" >nul
if not errorlevel 1 (
    echo [提示] 端口 8000 仍在被其他进程占用，请手动检查。
) else (
    echo [OK] 后端端口 8000 已释放。
)

netstat -ano | findstr /R /C:":3000 .*LISTENING" >nul
if not errorlevel 1 (
    echo [提示] 端口 3000 仍在被其他进程占用，请手动检查。
) else (
    echo [OK] 前端端口 3000 已释放。
)

echo.
echo 服务停止完成。
