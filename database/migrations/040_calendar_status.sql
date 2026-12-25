-- Local calendar status. Existing events stay confirmed and overrides inherit.
-- Change ig_ to the configured DB_TABLE_PREFIX. Safe to run repeatedly.
SET @table_prefix = 'ig_';
SET @prefix_ok = IF(@table_prefix REGEXP '^[A-Za-z_][A-Za-z0-9_]{0,31}$', 1, 0);

SET @target_table = CONCAT(@table_prefix, 'calendar_event');
SET @quoted_table = CONCAT('`', REPLACE(@target_table, '`', '``'), '`');
SET @column_exists = IF(@prefix_ok = 1,
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_NAME = @target_table AND COLUMN_NAME = 'calendar_event_status'), 1);
SET @sql = IF(@column_exists = 0,
  CONCAT('ALTER TABLE ', @quoted_table, ' ADD COLUMN `calendar_event_status` VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT ''confirmed'', ADD COLUMN `calendar_event_status_before_cancel` VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL, ADD COLUMN `calendar_event_resumed_at` DATETIME NULL DEFAULT NULL'), 'SELECT 1');
PREPARE calendar_status_stmt FROM @sql;
EXECUTE calendar_status_stmt;
DEALLOCATE PREPARE calendar_status_stmt;

SET @target_table = CONCAT(@table_prefix, 'calendar_event_exception');
SET @quoted_table = CONCAT('`', REPLACE(@target_table, '`', '``'), '`');
SET @column_exists = IF(@prefix_ok = 1,
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_NAME = @target_table AND COLUMN_NAME = 'calendar_event_exception_status'), 1);
SET @sql = IF(@column_exists = 0,
  CONCAT('ALTER TABLE ', @quoted_table, ' ADD COLUMN `calendar_event_exception_status` VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL, ADD COLUMN `calendar_event_exception_status_before_cancel` VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL, ADD COLUMN `calendar_event_exception_resumed_at` DATETIME NULL DEFAULT NULL'), 'SELECT 1');
PREPARE calendar_status_stmt FROM @sql;
EXECUTE calendar_status_stmt;
DEALLOCATE PREPARE calendar_status_stmt;

SELECT @table_prefix AS configured_table_prefix, CASE WHEN @prefix_ok = 1 THEN 'OK' ELSE 'INVALID TABLE PREFIX - no changes applied' END AS prefix_check;
