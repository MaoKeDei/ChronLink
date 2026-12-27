-- The original column default pointed at `wss://center.node.1tmc.top`, which no longer
-- resolves. Every install that never touched the setting is stuck on that dead relay, so
-- rewrite exactly that value and leave anything else (custom, multi-node, or empty) alone.
-- The first migration's column default cannot be edited because sqlx checksums it, so the
-- same statement also covers a freshly created database.
UPDATE settings
SET terracotta_public_nodes = '["https://etnode.zkitefly.eu.org/node1"]'
WHERE json_array_length(json(terracotta_public_nodes)) = 1
  AND json_extract(json(terracotta_public_nodes), '$[0]') =
      'wss://center.node.1tmc.top';
