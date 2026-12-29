# StudyPal 部署手册（Docker Compose + Nginx）

> **重要说明（验证范围声明）**：本部署配置的开发机**未安装 Docker / Docker Compose**，因此本套配置**未在开发机上执行容器构建或启动实测**。交付前仅完成了 `docker-compose.yml` YAML 语法解析、`.dockerignore` 密钥隔离静态检查、Nginx SSE 指令检查，以及默认与 `VITE_BASE=/` 两种模式下的前端生产构建验证。请服务器首次启动时务必按本文命令观察 `docker compose logs` 确认服务正常。

---

## 1. 架构与端口拓扑

```text
Browser (http://<server-ip>:8080)
  |
  v
[frontend 容器: nginx:1.27-alpine]  (宿主机端口 ${APP_PORT:-8080} -> 容器 80)
  |-- 静态页面与 JS/CSS 资源: /usr/share/nginx/html (VITE_BASE=/)
  +-- /api/* 反向代理 ---> [backend 容器: FastAPI uvicorn :8000]
                             |-- SSE 接口 (/api/chat/stream): proxy_buffering off
                             +-- SQLite 文件: /app/data/studypal.db (命名卷 sqlite_data)
```

- **同源反代优势**：前端构建时 `VITE_API_BASE_URL=""`，浏览器统一请求相对路径 `/api/...` 由 Nginx 转发到 `backend:8000`，无浏览器跨域问题，也不暴露后端容器端口。
- **为什么单独把前端放 GitHub Pages 不够**：GitHub Pages 只能托管静态文件，不能运行 FastAPI 与 SQLite 聚合服务。使用本 Compose 方案时前后端在同一个服务栈里运行；如果坚持前端放 GitHub Pages，需要另行提供公网 HTTPS 后端地址并在构建时设置 `VITE_API_BASE_URL` 与后端 `CORS_ORIGINS`。

## 2. 服务器前置要求

- Docker Engine 20.10 及以上，Docker Compose v2（`docker compose version` 可用）。
- 开放宿主机 `APP_PORT`（默认 `8080`）给外部访问的防火墙/安全组规则。
- 网络能够拉取基础镜像（`python:3.12-slim`、`node:20-alpine`、`nginx:1.27-alpine`）及 npm / pip 包。

## 3. 环境变量说明

在**项目根目录**创建 `.env` 文件（Docker Compose 自动读取）。根 `.env` 已被 `.gitignore` 忽略，**严禁提交到 Git**。

| 变量名 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `MINIMAX_API_KEY` | 是（用 AI 对话时） | `""`（空时 AI 接口返回 503，其余功能正常） | MiniMax 平台 API Key，只注入后端容器环境，不进入前端包或镜像层 |
| `JWT_SECRET_KEY` | 强烈建议修改 | 占位开发值 | JWT 签名密钥，生产务必用随机长字符串 |
| `MINIMAX_BASE_URL` | 否 | `https://api.minimaxi.com/v1` | MiniMax OpenAI 兼容接口 BaseURL |
| `MINIMAX_MODEL` | 否 | `MiniMax-M3.1-Flash` | 模型 ID（运维侧环境变量配置，前端无切换入口） |
| `APP_PORT` | 否 | `8080` | 宿主机映射端口 |
| `CORS_ORIGINS` | 否 | `http://localhost:8080` | 额外允许跨域来源（同源 Nginx 反代下通常无需改） |

生成强随机 `JWT_SECRET_KEY` 命令：

```bash
openssl rand -hex 32
```

根目录 `.env` 示例（只写示例占位，不要把真实 key 贴进任何会被提交的文件）：

```dotenv
MINIMAX_API_KEY=在此填入你的MiniMaxKey
JWT_SECRET_KEY=此处替换为openssl生成的随机十六进制串
APP_PORT=8080
```

## 4. 构建与启动

在项目根目录执行：

```bash
# 校验配置语法
docker compose config

# 构建镜像并后台启动（后端容器启动时会自动先执行 alembic upgrade head）
docker compose up -d --build

# 确认服务状态
docker compose ps
```

启动后浏览器访问 `http://<服务器IP>:${APP_PORT:-8080}/`。
- 数据库文件持久化在 Docker 命名卷 `sqlite_data`（容器内 `/app/data`），`docker compose down` **不会**删除该卷数据。
- 本地 `backend/.env` 和本地 `backend/data/studypal.db` 不会打进容器镜像（`backend/.dockerignore` 已排除 `.env*`、`data/`、`*.db`）。

## 5. 可选：写入演示种子数据

种子脚本幂等（只给还没有任何学习记录的用户生成过去 35 天演示记录）：

```bash
docker compose exec backend python seed_study_records.py
```

正式环境如需真实数据，可不执行种子，改用 `POST /api/analytics/records` 接口录入学习分钟。

## 6. 日常运维命令

```bash
# 查看状态与实时日志
docker compose ps
docker compose logs -f backend
docker compose logs -f frontend

# 修改 .env 环境变量后让配置生效
docker compose up -d

# 拉取新代码后重新构建升级（后端启动时自动执行新迁移）
docker compose up -d --build

# 停止并移除容器（保留数据库命名卷）
docker compose down
```

**SSE 注意事项**：Nginx 对 `/api/chat/stream` 单独关闭了 `proxy_buffering` 并设 `proxy_read_timeout 300s`。如果你在最外层再套一层自己的反向代理（如宿主机 Nginx 或云负载均衡），也必须关闭该路径的响应缓冲并开启 HTTP/1.1 长连接，否则流式回复会出现“憋到最后一次性吐出”的现象。

## 7. 数据备份与回滚步骤

### 7.1 备份 SQLite 数据库

在服务器上执行（把容器内数据库复制到宿主机当前目录 `backup-$(date +%F).db`）：

```bash
docker compose cp backend:/app/data/studypal.db ./backup-$(date +%F).db
```

### 7.2 代码回滚（回退镜像版本）

```bash
# 先备份数据库（见 7.1），再切回上一个稳定提交
git checkout <上一个稳定commit>
docker compose up -d --build
```

如果新版本包含过数据库迁移、需要同步回退表结构（例如回退掉 `study_records` 迁移 `0003`），先备份 `.db` 再在临时维护窗口执行：

```bash
# 仅在需要回退 0003 时执行；只删除 study_records，不影响 users/会话表
docker compose exec backend alembic downgrade 0002
# 若回退用户认证之前的版本需评估（默认本变更只要求到 0002），谨慎执行 downgrade base
docker compose up -d --build
```

### 7.3 密钥轮换回滚 / 换 Key

若 API Key 失效或泄露：编辑服务器根目录 `.env` 修改 `MINIMAX_API_KEY` 为新值，执行 `docker compose up -d backend`（只重建后端容器，前端静态资源无需重构建）。
