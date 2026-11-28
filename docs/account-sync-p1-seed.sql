-- =====================================================================
-- ChronLink（竹络｜ChronLink）P1 联调种子数据 —— 幂等，可重放
-- 契约：docs/account-sync-contract.md §13.4
--
-- 目标账号：qa_std（按 public_id 解析内部 uid，不在 SQL 里硬编码 uid）
--
-- 口径：
--  * settings 恒为单条 id=default；其余跨 ns 各一条示例，合计 5 条。
--  * P1 未开放 /push，种子由服务端直接落库；device_id 留空（设备登记属 P2）。
--  * doc 走唯一键 (uid, ns, ext_id) 的 ON DUPLICATE KEY UPDATE；
--    log 无唯一键，重放前先清该账号种子日志，再按现有 doc 补插。
--  * 阶段 2 迁至 D1 / SQLite 时原样重放，仅需把 upsert 方言改为
--    ON CONFLICT(...) DO UPDATE，字段、口径与时间语义不变。
--
-- 时间：库内 bigint 毫秒；@seed_ts = 2026-11-28T00:00:00.000Z。
-- =====================================================================

-- 与表排序规则对齐，避免用户变量与列比较时 1267 混用
SET collation_connection = 'utf8mb4_unicode_ci';

SET @qa_pid   := 'acct_vh9OMRB4tt51OPDGaQGFWU';
SET @qa_uid   := (SELECT uid FROM mk_user WHERE public_id = @qa_pid LIMIT 1);
SET @seed_ts  := 1795824000000;          -- 2026-11-28T00:00:00.000Z
SET @log_ttl  := 7776000000;            -- 变更日志保留 90 天（毫秒）
SET @inst_uid := 'a1c2f3489e7b4d2a9c16f0e5b8d7c901';
SET @srv_id   := '0a1b2c3d4e5f6071';

-- ---------------------------------------------------------------------
-- 1) settings / default
-- ---------------------------------------------------------------------
INSERT INTO mk_sync_doc (uid, ns, ext_id, rev, fields, updated_at, device_id, tombstone)
SELECT @qa_uid, 'settings', 'default', 1,
  '{"theme":"light","locale":"zh-CN","ui_font":"harmony_sans","home_layout":"grid"}',
  @seed_ts, '', 0
FROM DUAL WHERE @qa_uid IS NOT NULL
ON DUPLICATE KEY UPDATE
  rev=VALUES(rev), fields=VALUES(fields), updated_at=VALUES(updated_at),
  device_id=VALUES(device_id), tombstone=VALUES(tombstone);

-- ---------------------------------------------------------------------
-- 2) instance / <instance_uid>
-- ---------------------------------------------------------------------
INSERT INTO mk_sync_doc (uid, ns, ext_id, rev, fields, updated_at, device_id, tombstone)
SELECT @qa_uid, 'instance', @inst_uid, 1,
  '{"name":"示例生存档","icon":"builtin:survival","game_version":"1.21.1","loader":"fabric","loader_version":"0.16.5","groups":["生存"],"favorite":true,"created_at":"2026-11-28T00:00:00.000Z","last_played_at":"2026-11-28T00:00:00.000Z"}',
  @seed_ts, '', 0
FROM DUAL WHERE @qa_uid IS NOT NULL
ON DUPLICATE KEY UPDATE
  rev=VALUES(rev), fields=VALUES(fields), updated_at=VALUES(updated_at),
  device_id=VALUES(device_id), tombstone=VALUES(tombstone);

-- ---------------------------------------------------------------------
-- 3) instance_content / <instance_uid>（清单，不含文件本体）
-- ---------------------------------------------------------------------
INSERT INTO mk_sync_doc (uid, ns, ext_id, rev, fields, updated_at, device_id, tombstone)
SELECT @qa_uid, 'instance_content', @inst_uid, 1,
  '{"entries":[{"kind":"mod","source":"modrinth","project_id":"AANobbMI","version_id":"sodium-0.16.5","file_name":"sodium-0.5.11.jar","sha512":"00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000","size":1234567,"enabled":true}]}',
  @seed_ts, '', 0
FROM DUAL WHERE @qa_uid IS NOT NULL
ON DUPLICATE KEY UPDATE
  rev=VALUES(rev), fields=VALUES(fields), updated_at=VALUES(updated_at),
  device_id=VALUES(device_id), tombstone=VALUES(tombstone);

-- ---------------------------------------------------------------------
-- 4) server / <host:port sha256 前 16 位>
-- ---------------------------------------------------------------------
INSERT INTO mk_sync_doc (uid, ns, ext_id, rev, fields, updated_at, device_id, tombstone)
SELECT @qa_uid, 'server', @srv_id, 1,
  '{"schema_version":1,"name":"示例服务器","host":"play.example.local","port":25565}',
  @seed_ts, '', 0
FROM DUAL WHERE @qa_uid IS NOT NULL
ON DUPLICATE KEY UPDATE
  rev=VALUES(rev), fields=VALUES(fields), updated_at=VALUES(updated_at),
  device_id=VALUES(device_id), tombstone=VALUES(tombstone);

-- ---------------------------------------------------------------------
-- 5) hotbar / <instance_uid>
-- ---------------------------------------------------------------------
INSERT INTO mk_sync_doc (uid, ns, ext_id, rev, fields, updated_at, device_id, tombstone)
SELECT @qa_uid, 'hotbar', @inst_uid, 1,
  '{"schema_version":1,"items":[{"slot":1,"item":"minecraft:compass"},{"slot":2,"item":"minecraft:map"}]}',
  @seed_ts, '', 0
FROM DUAL WHERE @qa_uid IS NOT NULL
ON DUPLICATE KEY UPDATE
  rev=VALUES(rev), fields=VALUES(fields), updated_at=VALUES(updated_at),
  device_id=VALUES(device_id), tombstone=VALUES(tombstone);

-- ---------------------------------------------------------------------
-- 重建变更日志（幂等：先清该账号种子日志，再按现有 doc 补 upsert 记录）
-- 联调账号 qa_std 无历史日志，此删除不影响其他账号。
-- ---------------------------------------------------------------------
DELETE FROM mk_sync_log WHERE uid = @qa_uid;

INSERT INTO mk_sync_log (uid, doc_id, op, expires_at, created_at)
SELECT @qa_uid, d.id, 'upsert', @seed_ts + @log_ttl, @seed_ts
FROM mk_sync_doc d
WHERE d.uid = @qa_uid
  AND (
       (d.ns = 'settings'       AND d.ext_id = 'default')
    OR (d.ns = 'instance'      AND d.ext_id = @inst_uid)
    OR (d.ns = 'instance_content' AND d.ext_id = @inst_uid)
    OR (d.ns = 'server'        AND d.ext_id = @srv_id)
    OR (d.ns = 'hotbar'        AND d.ext_id = @inst_uid)
  );
