# ops/deployment Specification

## Purpose

交付可在目标 Linux 服务器执行的 Docker / Compose / Nginx 部署配置文件与部署手册，并严格限定本机验证范围为配置静态检查与生产构建验证。

## Requirements

### Requirement: Docker 构建配置与密钥隔离约束
系统 SHALL 提供 `backend/Dockerfile`（基于 Python 3.12 slim 镜像安装 `requirements.txt` 并启动 uvicorn，启动前先运行 Alembic 迁移到最新版本）、`backend/.dockerignore` 和前端多阶段 `Dockerfile.frontend`（Node 构建阶段支持通过构建参数传入 `VITE_BASE` 与 `VITE_API_BASE_URL`，Nginx 运行阶段托管构建出的静态产物）。`backend/.dockerignore` 与前端构建上下文忽略规则 MUST 明确排除 `.env`、`.env.*`（示例文件 `.env.example` 可例外或不必要）、`.venv`、`__pycache__`、`*.db` 及 `data/`，确保本地密钥与 SQLite 数据库不被 `COPY` 进镜像层。

#### Scenario: 密钥与数据库被排除在构建上下文外（安全约束）
- **GIVEN** 仓库 `backend/` 下存在本地真实 `.env` 与 `data/studypal.db`
- **WHEN** 检查 `backend/.dockerignore` 文件内容
- **THEN** 文件至少包含 `.env`、`data`（或 `data/`）与 `.venv` 忽略条目，且后端 Dockerfile 不使用无忽略保护的整目录敏感拷贝

#### Scenario: 镜像构建不硬编码真实密钥（安全约束）
- **GIVEN** 后端 `Dockerfile`、`docker-compose.yml` 与 `Dockerfile.frontend`
- **WHEN** 扫描三个文件的文本内容
- **THEN** 文件中不存在任何 `sk-` 开头的真实 API Key 字符串，`MINIMAX_API_KEY` 与 `JWT_SECRET_KEY` 仅通过环境变量占位引用

### Requirement: 支持 SSE 的 Nginx 反代配置与 Compose 编排
系统 SHALL 提供 `deploy/nginx.conf` 与 `docker-compose.yml`：Nginx 配置 MUST 把 `/api/` 请求反向代理到后端服务，且针对流式接口（`/api/chat/stream` 或整个 `/api/`）显式配置 `proxy_buffering off`、`proxy_http_version 1.1` 与较长的 `proxy_read_timeout`（不小于 60 秒）以保证 SSE 实时透传不积压；前端路由回退到 `index.html`（如 `try_files ... /index.html`）。`docker-compose.yml` 定义前端 Nginx 服务与后端 FastAPI 服务两个服务，后端通过命名卷挂载持久化数据目录并依赖后端健康启动顺序，密钥通过环境变量或 `env_file` 从外部注入。

#### Scenario: Nginx SSE 配置完整
- **GIVEN** 读取 `deploy/nginx.conf` 文本
- **WHEN** 检查反向代理相关配置指令
- **THEN** 存在 `location /api`（含 `/api/`）反代配置、`proxy_pass` 指向后端地址、`proxy_buffering off` 和 `proxy_http_version 1.1` 指令

#### Scenario: Compose 缺少环境变量或配置语法可解析
- **GIVEN** 根目录 `docker-compose.yml` 文件
- **WHEN** 用 YAML 解析器解析文件结构
- **THEN** 解析成功且包含前后端两个服务定义；后端环境配置引用 `MINIMAX_API_KEY` 变量（允许 `${MINIMAX_API_KEY:-}` 空默认值形式以保证缺 Key 时其他服务仍可启动）

### Requirement: 部署手册完备与本机验证范围边界
系统 SHALL 提供 `deploy/README.md` 部署手册，至少包含：服务器前置依赖（Docker / Compose）、环境变量说明表（`MINIMAX_API_KEY`、`JWT_SECRET_KEY`、`MINIMAX_BASE_URL`、`MINIMAX_MODEL` 等）、构建与启动命令、数据库迁移与可选种子数据执行命令、日志查看/停止/升级与回滚步骤，以及 SSE 代理说明。`vite.config.ts` MUST 支持通过 `VITE_BASE` 环境变量覆盖构建 `base`（未设置时保持默认 `'/MyWebsite/'`）；本机验证只执行默认 `npm run build`、`VITE_BASE=/` 生产构建、YAML 语法解析与静态配置检查，**不执行 Docker 构建或外部平台发布**，并在手册或交付说明中如实注明本机未实测容器运行。

#### Scenario: VITE_BASE 默认兼容与生产覆盖验证
- **GIVEN** 项目根目录构建环境
- **WHEN** 先不设置环境变量执行 `npm run build`，再在 PowerShell/Bash 中设置 `VITE_BASE=/` 执行一次生产构建
- **THEN** 两次构建均零错误成功；默认构建产物的资源引用包含 `/MyWebsite/` 前缀，`VITE_BASE=/` 构建产物的资源引用以 `/assets/` 根路径开头，验证后可还原默认 `dist` 构建产物

#### Scenario: 手册关键章节齐全检查
- **GIVEN** 生成的 `deploy/README.md` 文件
- **WHEN** 检查文档标题与内容
- **THEN** 文档包含环境变量表、启动/停止/回滚命令以及「未在本机实测 Docker 容器」的明确说明
