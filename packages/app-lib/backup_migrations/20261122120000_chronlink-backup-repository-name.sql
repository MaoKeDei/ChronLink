-- Rename the backup repository marker now that builds are branded ChronLink.
UPDATE repository_meta
SET schema_name = 'chronlink-instance-backups'
WHERE schema_name = 'axolotl-instance-backups';
