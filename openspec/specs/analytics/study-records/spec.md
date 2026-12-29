# analytics/study-records Specification

## Purpose

建立按用户隔离的学习分钟记录表与 FastAPI SQL 聚合接口，为学习日历、统计卡片、趋势图和成就计算提供真实的数据库聚合数据源。

## Requirements

### Requirement: 学习记录表迁移与幂等种子脚本
系统 SHALL 提供 Alembic `0003` 迁移新建 `study_records` 表（字段：`id`、`user_id` 关联 `users.id`、`study_date` 日期、`minutes` 整数分钟、`created_at`，含用户与日期索引），`down_revision` 指向 `0002` 且仅新增该表与索引、可 downgrade 回 `0002` 而不删除其他表。系统 SHALL 提供幂等种子脚本为 `study_records` 当前无任何记录的用户生成过去 35 天的确定性演示记录；对已有记录的用户再次执行种子脚本 MUST NOT 新增重复数据。

#### Scenario: 迁移升级与回滚不影响既有表
- **GIVEN** 已完成 `0002` 迁移且 `users` 表有账号数据的 SQLite 数据库
- **WHEN** 依次执行 `alembic upgrade head`、`alembic downgrade 0002`、`alembic upgrade head`
- **THEN** `study_records` 表先被创建、后被移除而 `users`/`conversations`/`messages` 表始终保留，最后重新创建成功

#### Scenario: 种子脚本重复执行幂等
- **GIVEN** 数据库中有用户 `u1`（无任何学习记录）和 `u2`（已有 3 条记录）
- **WHEN** 连续运行两次种子脚本
- **THEN** 第一次为 `u1` 写入若干条 35 天内的合法分钟记录、`u2` 仍为 3 条；第二次运行后 `u1` 与 `u2` 的记录数和总分钟数均不再变化

### Requirement: 学习打卡录入接口
系统 SHALL 提供 `POST /api/analytics/records`（Bearer Access Token 鉴权）接收 JSON `{ minutes: int, study_date?: string }`（`study_date` 格式 `YYYY-MM-DD`，缺省取服务器当天本地日期）：`minutes` 在 1–1440 之间且 `study_date` 不晚于今天时，返回 HTTP 201 及含 `id`、`study_date`、`minutes` 的记录 JSON，并把记录归属到当前登录用户。未携带有效 Access Token 返回 401；参数越界、日期格式错误或日期晚于今天返回 HTTP 422 且不写入记录。

#### Scenario: 正常录入当日学习分钟
- **GIVEN** 用户 `alice` 持有有效 Access Token
- **WHEN** 调用 `POST /api/analytics/records` 提交 `{"minutes": 45}`
- **THEN** 返回 HTTP 201，`study_date` 为当天日期、`minutes` 为 45，数据库新增一条 `user_id` 等于 `alice` 的记录

#### Scenario: 未来日期或非法分钟数拒绝（错误场景）
- **GIVEN** 用户 `alice` 持有有效 Access Token
- **WHEN** 分别提交 `study_date` 为明天且 `minutes` 为 30、以及 `minutes` 为 0 或 1500，或不携带 token 提交合法参数
- **THEN** 前两次返回 HTTP 422、最后一次返回 HTTP 401，数据库记录数均不增加

### Requirement: 学习汇总 SQL 聚合接口
系统 SHALL 提供 `GET /api/analytics/summary`（Bearer 鉴权）返回 HTTP 200 JSON `{ total_minutes, active_days, streak_days, today_minutes }`：`total_minutes` 为当前用户 `study_records` 的 `SUM(minutes)`（无记录为 0），`active_days` 为 `SUM(minutes) > 0` 的去重日期数，`today_minutes` 为今天聚合分钟；`streak_days` 按以下规则由数据库聚合日期计算：当日聚合分钟 > 0 为活跃日，若今天为活跃日则从今天往前连续计数，否则从昨天往前连续计数（最近一次活跃日早于昨天时返回 0）。

#### Scenario: 多用户聚合隔离与 SQL 汇总值正确
- **GIVEN** 用户 `alice` 今天有 40 分钟记录、昨天有 30 分钟、前天有 20 分钟（总计 90 分钟、3 个活跃日），另有用户 `bob` 有 500 分钟记录
- **WHEN** `alice` 携带自己的 Access Token 请求 `GET /api/analytics/summary`
- **THEN** 返回 200 且 `total_minutes=90`、`active_days=3`、`today_minutes=40`、`streak_days=3`，完全不含 `bob` 的数据

#### Scenario: 无记录新用户与断签边界（错误/边界场景）
- **GIVEN** 用户 `newbie` 无任何记录；用户 `idle` 最近一次记录在前天（30 分钟），昨天与今天均无记录
- **WHEN** 分别请求各自的 `GET /api/analytics/summary`
- **THEN** `newbie` 返回 200 且四项字段全为 0；`idle` 返回 `streak_days=0` 且 `total_minutes=30`，接口不报错

### Requirement: 学习日历聚合接口与缺省补零
系统 SHALL 提供 `GET /api/analytics/calendar`（Bearer 鉴权）接收可选查询参数 `weeks`（整数，默认 16，合法范围 4–26）：返回 HTTP 200 JSON `{ start_date, end_date, days: [...] }`，其中 `days` 覆盖从 `end_date` 往前连续 `weeks * 7` 天（`end_date` 为今天，`start_date` 与 `days[0].date` 对齐），每一项为 `{ date: "YYYY-MM-DD", minutes: int }`，未录入记录的日期 MUST 补齐 `minutes: 0`。`weeks` 超出范围返回 HTTP 422，未认证返回 401。

#### Scenario: 按周数返回连续日期并补零
- **GIVEN** 用户今天有 50 分钟记录、3 天前有 20 分钟记录，其余日期无记录
- **WHEN** 请求 `GET /api/analytics/calendar?weeks=4`
- **THEN** 返回 200，`days` 长度恰好 28，`days` 首尾日期差为 27 天且按升序连续无缺口，今天项 `minutes=50`，无记录日期项均为 0

#### Scenario: 非法 weeks 参数返回 422（错误场景）
- **GIVEN** 用户持有有效 Access Token
- **WHEN** 分别请求 `GET /api/analytics/calendar?weeks=1` 和 `GET /api/analytics/calendar?weeks=52`
- **THEN** 两次请求均返回 HTTP 422

### Requirement: 趋势聚合接口与前端柱点结构兼容
系统 SHALL 提供 `GET /api/analytics/trends`（Bearer 鉴权）返回 HTTP 200 JSON `{ weekly: [...], monthly: [...] }`：`weekly` 为最近 7 天（含今天）的逐日聚合分钟序列，每项 `{ label: string, minutes: int }` 长度恰好 7；`monthly` 为最近 4 个 7 天周期聚合的序列，每项结构相同且长度恰好 4；无记录周期分钟补 0。

#### Scenario: 趋势序列长度与聚合一致
- **GIVEN** 用户今天 30 分钟、昨天 20 分钟，7 天前 10 分钟，无其他记录
- **WHEN** 请求 `GET /api/analytics/trends`
- **THEN** `weekly` 长度为 7 且最后一点 `minutes=30`、倒数第二点 `minutes=20`、首个点 `minutes=10`，`monthly` 长度为 4 且数值均为非负整数
