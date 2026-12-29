@echo off
setlocal EnableExtensions
chcp 936 >nul
title StudyPal Launcher
cd /d "%~dp0"

echo ============================================================
echo   StudyPal 本地开发环境一键启动
echo ============================================================
echo.

rem 1. Check backend virtualenv
if not exist "backend\.venv\Scripts\python.exe" (
    echo [错误] 未找到 backend\.venv\Scripts\python.exe
    echo 请先执行：
    echo   cd backend
    echo   python -m venv .venv
    echo   .venv\Scripts\python.exe -m pip install -r requirements.txt
    pause
    exit /b 1
)

rem 2. Check frontend node_modules
if not exist "node_modules\vite\bin\vite.js" (
    echo [提示] 未找到前端依赖，正在执行 npm install ...
    call npm install
    if errorlevel 1 (
        echo [错误] npm install 失败，请检查 Node.js 是否已安装并加入 PATH。
        pause
        exit /b 1
    )
)

rem 3. Apply database migrations
echo [1/4] 正在检查并应用数据库迁移 (alembic upgrade head) ...
pushd backend
".venv\Scripts\python.exe" -m alembic upgrade head
if errorlevel 1 (
    popd
    echo [错误] 数据库迁移失败，请检查上方错误信息。
    pause
    exit /b 1
)
popd

rem 4. Start backend if port 8000 is free
echo [2/4] 检查并启动后端服务 (端口 8000) ...
netstat -ano | findstr /R /C:":8000 .*LISTENING" >nul
if not errorlevel 1 (
    echo      端口 8000 已有服务在监听，跳过后端重复启动。
) else (
    pushd backend
    start "StudyPal-Backend" cmd /k "title StudyPal-Backend && .venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000"
    popd
)

rem 5. Start frontend if port 3000 is free
echo [3/4] 检查并启动前端服务 (端口 3000) ...
netstat -ano | findstr /R /C:":3000 .*LISTENING" >nul
if not errorlevel 1 (
    echo      端口 3000 已有服务在监听，跳过前端重复启动。
) else (
    start "StudyPal-Frontend" cmd /k "title StudyPal-Frontend && node node_modules\vite\bin\vite.js --host localhost --port 3000 --strictPort"
)

rem 6. Wait briefly and open browser
echo [4/4] 等待服务就绪 ...
ping -n 5 127.0.0.1 >nul
start "" "http://localhost:3000/MyWebsite/"

echo.
echo ============================================================
echo   启动完成！
echo   前端地址: http://localhost:3000/MyWebsite/
echo   后端文档: http://127.0.0.1:8000/docs
echo   测试账号: study_user   密码: StudyPal123
echo   关闭服务: 双击 stop.bat 或直接关闭两个服务窗口
echo ============================================================
echo.
pause
