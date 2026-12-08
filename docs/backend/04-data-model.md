# 04 · 在线房间、回放与平台存储

## 单机自托管的实际数据

Go 使用 `database/sql` 和 `modernc.org/sqlite`，首次启动从项目 `drizzle/*.sql` 应用现有迁移；已执行的文件记入 `ink_schema_migrations`。磁盘库启用外键与 WAL，单个打开的数据库连接串行执行存储请求。TS 规则桥通过带令牌的本机接口提交参数化查询或一组事务语句，复用原房间与回放存储逻辑。

| 表 | 主键 | 内容与边界 |
| --- | --- | --- |
| rooms | code | rev 为乐观并发版本，payload 是完整房间与进行中的局面，expires 是到期时刻。活动写入续期 24 小时 |
| match_history | room, start | 已归档的对局记忆。面向席位构建上下文时仍需过滤各行可见范围 |
| chat_requests | room, member, request | 客户端消息的持久去重凭据。同房再开用局次区分请求 |
| replay_frames | room, match, rev | info、public_frame 和 full_frame 分开存储。在局读取公共帧，完整帧需本局已结束 |
| ink_rule_games、ink_rule_steps、ink_rule_members、ink_rule_archive | id、(trace, seq)、(trace, uid)、archive | 新开 Go 牌局私有的规则日志、逐步动作与随机字、可导出的参与者、终局战绩关联。规则步骤与房间版本在同一写事务提交。[独立重演](06-security-anticheat.md#已完成牌局的规则重演) |
| ink_dirty_rooms | code | 在 rooms 的写事务中记录有变更的房号，Go 成功提交后通知订阅；供构建最新视图使用 |

规则写入以 `WHERE code=? AND rev=? AND expires>?` 检查当前行。相应的历史片段、回放和聊天回执也受同一版本条件约束，在同一批事务内与房间提交。重启时，快照和已存帧可重新加载；连接序号、内存订阅与当时正在发送的网络请求需要重建。房间清理会外键级联至其附属表，已结束对局的独立归档与战绩继续存在。数据库文件和备份包含完整手牌与房间秘密，不能作为玩家可下载的回放文件。

## 当前 Go 平台表

`platform_accounts`、`platform_sessions` 与一次性验证码表分别保存账号、设备和验证状态。`platform_tickets`、`platform_matches`、`platform_match_players` 连接排队者和实际房号。赛事以 event、round、board 标识每次对阵，准备与报名各有独立约束。

`platform_archive` 使用房间实例标识与局次组合，在重用房号时仍能区分旧局。`platform_results` 按账号记录参赛结果，`platform_shares` 可单独撤销。90 天前的完整帧可以在本地事务中移入带 SHA-256 校验的 gzip 数据，原分享链接和播放器格式继续有效。公开帧、完整帧与含凭据的房间数据应分别授权。

## 跨机部署的数据库设计

引入账号、战绩与赛季时在 Go 侧建立 PostgreSQL 事务边界，先以唯一对局编号写入终局事实、参与者、段位变更与待发送通知，后台消费可重复执行。验证时分别核对行数、逐局结果、公开/完整回放和段位账本。迁移活跃房间前需额外解决写所有权、模型租约、TTL 和回滚；同房禁止双主写入。Redis 适合共享短期票据、在线状态、可重建榜单和失效通知。

以下 ER、SQL 与 Redis 目录是后续公开平台的数据设计。PostgreSQL DDL 使用 PG 方言，不属于当前 SQLite 启动迁移。末尾的保留期与容量是规划参数，上线后根据实测写入速度和磁盘预算调整。

## 1. 平台 ER 关系总览

```mermaid
erDiagram
  users ||--o{ sessions : owns
  users ||--o{ ratings : has
  users ||--o{ rating_history : tracks
  users ||--o{ match_players : plays
  matches ||--|{ match_players : contains
  matches ||--|| replays : stores
  seasons ||--o{ ratings : scopes
  users ||--o{ user_hero_stats : accumulates
  users ||--o{ user_achievements : earns
  users ||--o{ friendships : connects
  guilds ||--o{ guild_members : has
  users ||--o{ guild_members : joins
  tournaments ||--o{ tournament_entries : lists
  users ||--o{ reports : submits
  users ||--o{ sanctions : receives
```

---

## 2. 规划中的 PostgreSQL 核心表 DDL

需启用扩展：`CREATE EXTENSION IF NOT EXISTS citext;`

### 2.1 账号与会话（纯邮箱体系）

```sql
CREATE TABLE users (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email           CITEXT NOT NULL UNIQUE,
  email_verified  BOOLEAN NOT NULL DEFAULT TRUE,
  password_hash   TEXT NOT NULL,                          -- Argon2id
  handle          CITEXT NOT NULL UNIQUE,                 -- 2~12 字符，全局唯一
  handle_changed_at TIMESTAMPTZ,
  avatar_hero     TEXT NOT NULL DEFAULT '刘备',
  title_id        TEXT,
  frame_id        TEXT,
  bio             TEXT NOT NULL DEFAULT '',
  featured_heroes TEXT[] NOT NULL DEFAULT '{}',           -- 最多 3 名
  level           INTEGER NOT NULL DEFAULT 1,
  xp              INTEGER NOT NULL DEFAULT 0,
  reputation      SMALLINT NOT NULL DEFAULT 100,          -- 0~100
  privacy         JSONB NOT NULL DEFAULT '{"dm":"friends","stats":"public","spectate":"friends"}',
  settings        JSONB NOT NULL DEFAULT '{}',            -- 音频/演出速度/减弱动效云同步
  role            TEXT NOT NULL DEFAULT 'player',         -- 'player' | 'mod' | 'admin'
  totp_secret_enc TEXT,                                   -- 仅管理员启用 2FA
  deleted_at      TIMESTAMPTZ,                            -- 7 天注销冷静期
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id              UUID PRIMARY KEY,
  family_id       UUID NOT NULL,                          -- refresh 轮换链标识；重放即废除整条链
  user_id         BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_hash    BYTEA NOT NULL UNIQUE,                  -- SHA-256(refresh_token)
  device_label    TEXT NOT NULL DEFAULT '',
  ip              INET NOT NULL,
  last_used_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at      TIMESTAMPTZ NOT NULL,
  revoked_at      TIMESTAMPTZ
);
CREATE INDEX idx_sessions_user ON sessions(user_id) WHERE revoked_at IS NULL;
CREATE INDEX idx_sessions_family ON sessions(family_id);
```

### 2.2 赛季与段位

```sql
CREATE TABLE seasons (
  id              SMALLINT PRIMARY KEY,
  name            TEXT NOT NULL,                          -- 例：S1 · 赤壁烽烟
  starts_at       TIMESTAMPTZ NOT NULL,
  ends_at         TIMESTAMPTZ NOT NULL,
  banlist         JSONB NOT NULL DEFAULT '{}',            -- 按模式禁将表 { "identity5": [...], "duel1v1": [...] }
  status          TEXT NOT NULL DEFAULT 'active'          -- 'upcoming' | 'active' | 'ended'
);

-- queue 取值：'identity5' | 'identity8' | 'kingdoms' | 'duel1v1' | 'team2v2' | 'team3v3'
CREATE TABLE ratings (
  season_id       SMALLINT NOT NULL REFERENCES seasons(id),
  user_id         BIGINT NOT NULL REFERENCES users(id),
  queue           TEXT NOT NULL,
  mu              DOUBLE PRECISION NOT NULL DEFAULT 25.0,
  sigma           DOUBLE PRECISION NOT NULL DEFAULT 8.333333,
  conservative    DOUBLE PRECISION GENERATED ALWAYS AS (mu - 3.0 * sigma) STORED,
  tier            SMALLINT NOT NULL DEFAULT 0,            -- 0=未定级, 1..25=士卒III..大都督
  peak_tier       SMALLINT NOT NULL DEFAULT 0,
  stars           SMALLINT NOT NULL DEFAULT 0,
  games           INTEGER NOT NULL DEFAULT 0,
  wins            INTEGER NOT NULL DEFAULT 0,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (season_id, user_id, queue)
);
CREATE INDEX idx_ratings_lb ON ratings(season_id, queue, conservative DESC) WHERE games >= 5;

CREATE TABLE rating_history (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id        BIGINT NOT NULL,
  season_id       SMALLINT NOT NULL,
  user_id         BIGINT NOT NULL,
  queue           TEXT NOT NULL,
  mu_before       DOUBLE PRECISION NOT NULL,
  mu_after        DOUBLE PRECISION NOT NULL,
  sigma_after     DOUBLE PRECISION NOT NULL,
  tier_before     SMALLINT NOT NULL,
  tier_after      SMALLINT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_rating_hist_user ON rating_history(user_id, queue, created_at DESC);
```

### 2.3 对局、战绩与回放

```sql
CREATE TABLE matches (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_code       TEXT NOT NULL,
  kind            TEXT NOT NULL,                          -- 'ranked' | 'casual' | 'custom' | 'tournament'
  mode            TEXT NOT NULL,                          -- 'identity'|'military8'|'kingdoms'|'standard'|'duel1v1'|'team2v2'|'team3v3'
  size            SMALLINT NOT NULL,
  ruleset         TEXT NOT NULL,
  draft_mode      TEXT NOT NULL,
  engine_version  TEXT NOT NULL,
  season_id       SMALLINT REFERENCES seasons(id),
  tournament_id   BIGINT,
  turns           SMALLINT NOT NULL,
  rounds          SMALLINT NOT NULL,
  winner_camp     TEXT NOT NULL,                          -- 例：'主公与忠臣' / '反贼' / '暖色' / '和局'
  mvp_seat        SMALLINT,
  started_at      TIMESTAMPTZ NOT NULL,
  ended_at        TIMESTAMPTZ NOT NULL,
  summary         JSONB NOT NULL DEFAULT '{}'             -- 存放精简版 MatchStats.pairs 等
);
CREATE INDEX idx_matches_ended ON matches(ended_at DESC);

CREATE TABLE match_players (
  match_id        BIGINT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  seat            SMALLINT NOT NULL,
  user_id         BIGINT REFERENCES users(id),            -- 机器人或 LLM 席为 NULL
  bot_kind        TEXT,                                   -- NULL | 'onnx' | 'heuristic' | 'llm'
  display_name    TEXT NOT NULL,
  hero            TEXT NOT NULL,                          -- 国战存 "主将/副将"；1v1 存首发将，完整队列放 extra
  role            TEXT NOT NULL,                          -- 主公/忠臣/反贼/内奸/魏/蜀/吴/群/野心家/暖色/冷色
  result          TEXT NOT NULL,                          -- 'win' | 'loss' | 'draw'
  damage_dealt    SMALLINT NOT NULL DEFAULT 0,
  damage_taken    SMALLINT NOT NULL DEFAULT 0,
  kills           SMALLINT NOT NULL DEFAULT 0,
  healed          SMALLINT NOT NULL DEFAULT 0,
  allied_damage   SMALLINT NOT NULL DEFAULT 0,            -- 异常友伤检测用
  afk_timeouts    SMALLINT NOT NULL DEFAULT 0,
  hosted_turns    SMALLINT NOT NULL DEFAULT 0,
  left_early      BOOLEAN NOT NULL DEFAULT FALSE,
  extra           JSONB NOT NULL DEFAULT '{}',            -- 1v1 队列、控制次数等
  ended_at        TIMESTAMPTZ NOT NULL,                   -- 冗余以便索引排序
  PRIMARY KEY (match_id, seat)
);
CREATE INDEX idx_mp_user_recent ON match_players(user_id, ended_at DESC) WHERE user_id IS NOT NULL;

CREATE TABLE replays (
  match_id        BIGINT PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
  engine_version  TEXT NOT NULL,
  seed            BYTEA NOT NULL,                         -- 32 字节 ChaCha20 种子，终局后才写入
  init_spec       JSONB NOT NULL,                         -- 建局参数（座次名/玩法/将包/banlist）
  actions_zstd    BYTEA NOT NULL,                         -- zstd 压缩的操作日志，通常 3~5 KB
  byte_size       INTEGER NOT NULL,
  archived_url    TEXT,                                   -- 90 天后迁移至对象存储，清空 actions_zstd
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE favorite_replays (
  user_id         BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_id        BIGINT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  note            TEXT NOT NULL DEFAULT '',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, match_id)
);
```

### 2.4 统计与成长

```sql
CREATE TABLE user_hero_stats (
  user_id         BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hero            TEXT NOT NULL,
  mode            TEXT NOT NULL,
  games           INTEGER NOT NULL DEFAULT 0,
  wins            INTEGER NOT NULL DEFAULT 0,
  mastery         INTEGER NOT NULL DEFAULT 0,             -- 场次 + 2*胜场
  by_role         JSONB NOT NULL DEFAULT '{}',
  PRIMARY KEY (user_id, hero, mode)
);

CREATE TABLE hero_stats_hourly (
  bucket          TIMESTAMPTZ NOT NULL,                   -- 截断到小时
  mode            TEXT NOT NULL,
  size            SMALLINT NOT NULL,
  hero            TEXT NOT NULL,
  role            TEXT NOT NULL,
  picks           INTEGER NOT NULL DEFAULT 0,
  wins            INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, mode, size, hero, role)
);

CREATE TABLE user_achievements (
  user_id         BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code            TEXT NOT NULL,
  match_id        BIGINT,
  unlocked_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, code)
);

CREATE TABLE puzzle_submissions (
  puzzle_id       TEXT NOT NULL,
  user_id         BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  turns_used      SMALLINT NOT NULL,
  hp_lost         SMALLINT NOT NULL,
  actions_zstd    BYTEA NOT NULL,
  submitted_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (puzzle_id, user_id)
);
CREATE INDEX idx_puzzle_lb ON puzzle_submissions(puzzle_id, turns_used ASC, hp_lost ASC, submitted_at ASC);
```

### 2.5 社交、军团、赛事、治理

```sql
-- 好友：强制 user_a < user_b 存储一条无向关系，备注放各自字段
CREATE TABLE friendships (
  user_a          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note_by_a       TEXT NOT NULL DEFAULT '',
  note_by_b       TEXT NOT NULL DEFAULT '',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_a, user_b),
  CHECK (user_a < user_b)
);

CREATE TABLE friend_requests (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  from_uid        BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_uid          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message         TEXT NOT NULL DEFAULT '',
  status          TEXT NOT NULL DEFAULT 'pending',        -- 'pending'|'accepted'|'rejected'
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE blocks (
  blocker_uid     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_uid     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_uid, blocked_uid)
);

CREATE TABLE private_messages (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conv_key        TEXT NOT NULL,                          -- "{minUid}:{maxUid}"
  from_uid        BIGINT NOT NULL REFERENCES users(id),
  to_uid          BIGINT NOT NULL REFERENCES users(id),
  body            TEXT NOT NULL,
  read_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_dm_conv ON private_messages(conv_key, id DESC);

CREATE TABLE guilds (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name            CITEXT NOT NULL UNIQUE,
  tag             TEXT NOT NULL UNIQUE,                   -- 2~4 字军团徽记
  owner_uid       BIGINT NOT NULL REFERENCES users(id),
  notice          TEXT NOT NULL DEFAULT '',
  weekly_score    INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE guild_members (
  guild_id        BIGINT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
  user_id         BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, -- 一人限加一个军团
  role            TEXT NOT NULL DEFAULT 'member',         -- 'owner'|'officer'|'member'
  joined_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE tournaments (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name            TEXT NOT NULL,
  creator_uid     BIGINT NOT NULL REFERENCES users(id),
  mode            TEXT NOT NULL,
  format          TEXT NOT NULL,                          -- 'swiss' | 'single_elim' | 'round_robin'
  rules           JSONB NOT NULL,
  state           TEXT NOT NULL DEFAULT 'registering',    -- registering|checkin|running|finished|cancelled
  starts_at       TIMESTAMPTZ NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE tournament_entries (
  tournament_id   BIGINT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  user_id         BIGINT NOT NULL REFERENCES users(id),
  checked_in      BOOLEAN NOT NULL DEFAULT FALSE,
  score           DOUBLE PRECISION NOT NULL DEFAULT 0,
  tiebreak        DOUBLE PRECISION NOT NULL DEFAULT 0,
  PRIMARY KEY (tournament_id, user_id)
);

CREATE TABLE reports (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reporter_uid    BIGINT NOT NULL REFERENCES users(id),
  target_uid      BIGINT NOT NULL REFERENCES users(id),
  match_id        BIGINT REFERENCES matches(id),
  seq             INTEGER,                                -- 精确定位到操作序号
  category        TEXT NOT NULL,                          -- 'afk'|'grief'|'collusion'|'abuse'|'cheat'|'name'
  detail          TEXT NOT NULL DEFAULT '',
  auto_score      SMALLINT NOT NULL DEFAULT 0,            -- 自动检测置信分
  status          TEXT NOT NULL DEFAULT 'open',           -- 'open'|'resolved'|'dismissed'
  resolver_uid    BIGINT REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sanctions (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id         BIGINT NOT NULL REFERENCES users(id),
  type            TEXT NOT NULL,                          -- 'mute'|'ranked_ban'|'queue_ban'|'account_ban'
  reason          TEXT NOT NULL,
  starts_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at         TIMESTAMPTZ,                            -- NULL 表示永久
  issued_by       BIGINT REFERENCES users(id),
  appeal_state    TEXT NOT NULL DEFAULT 'none'            -- 'none'|'pending'|'approved'|'rejected'
);
CREATE INDEX idx_sanctions_active ON sanctions(user_id, type) WHERE ends_at IS NULL OR ends_at > now();

CREATE TABLE audit_logs (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_uid       BIGINT NOT NULL,
  action          TEXT NOT NULL,
  target          TEXT NOT NULL,
  payload         JSONB NOT NULL DEFAULT '{}',
  ip              INET NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE mails (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id         BIGINT REFERENCES users(id) ON DELETE CASCADE, -- NULL=全服邮件模板
  title           TEXT NOT NULL,
  body            TEXT NOT NULL,
  reward          JSONB,                                  -- 仅外观/称号解锁
  read_at         TIMESTAMPTZ,
  expires_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

---

## 3. 多实例平台的 Redis 键目录

| Key 模式 | 类型 | TTL | 用途 |
| --- | --- | --- | --- |
| `email:code:{purpose}:{sha256(email)}` | Hash | 10 min | 邮箱验证码哈希、已尝试次数（≤5） |
| `email:cd:{email}` / `email:day:{email}` | String | 60s / 24h | 发码冷却与每日限次 |
| `sess:{sid}` | String (JSON) | 15 min | 活跃会话摘要缓存（userId、role、sanctions） |
| `presence:{uid}` | Hash | 90s | `gwId`、`status`、`roomCode`、`invisible`（心跳续期） |
| `room:{code}:owner` | String | 10s | 房间所有者租约（规划每 3 秒续期；提交还需校验所有者代次） |
| `room:{code}:meta` | Hash | 24h | 房间元数据、计时截止、种子（终局清除） |
| `room:{code}:snap` | String (zstd) | 24h | 最新回合快照 |
| `room:{code}:j` | Stream | 24h | 当前对局操作日志 |
| `rooms:active` | Set | — | 当前存活房间集合（用于崩溃巡检） |
| `rooms:custom` | ZSET | — | 公开自定义房索引（score=创建时间） |
| `shard:{id}:load` | Hash | 6s | 规则分片心跳、房间数、处理延迟、draining 标记 |
| `mm:q:{queue}` | ZSET | — | 匹配队列，member=ticketId，score=有效 MMR |
| `mm:ts:{queue}` | ZSET | — | 同队列按入队时间戳排序 |
| `mm:ticket:{ticketId}` | Hash | 30m | 玩家/队伍信息、IP 哈希、设备指纹、排斥集 |
| `mm:cd:{uid}` | String | 动态 | 拒绝确认或逃跑冷却 |
| `mm:wait:{queue}` | List (cap 50) | — | 最近 50 次成桌等待秒数，用于计算大厅预计等待时间 |
| `lb:{season}:{queue}` | ZSET | — | 排位段位榜 |
| `lb:mastery:{hero}` | ZSET | — | 单武将熟练度榜 |
| `lb:guild:week` | ZSET | 8d | 军团周榜 |
| `rl:{scope}:{key}` | String | 窗口期 | 令牌桶/滑动窗口限流 |
| `stream:core:events` | Stream | MAXLEN ~100k | 终局事件 `match.ended`、举报事件（Consumer Group） |

---

## 4. 数据保留、归档与分区策略

| 表 / 数据 | 保留策略 | 扩容点 |
| --- | --- | --- |
| `replays.actions_zstd` | 在 PG 保留 90 天；后台定时任务转存至对象存储并写入 `archived_url`、清空 `actions_zstd`（收藏的回放保留元数据不删） | 单日 5 万局 × 4KB ≈ 200MB/天 → 90 天约 18GB |
| `matches` / `match_players` | 永久保留 | 当 `match_players` 突破 1,000 万行（约 1 个月满载 1 万 CCU）时，按 `ended_at` 切为按月声明式分区 |
| `private_messages` | 保留 180 天，按月清理 | — |
| `rating_history` | 保留最近 4 个赛季 | — |
| `audit_logs` | 永久保留，只追加不修改 | — |
| `hero_stats_hourly` | 保留 1 年，更早汇总为按赛季快照 | — |
