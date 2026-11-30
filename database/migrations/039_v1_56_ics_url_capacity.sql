-- Expand storage for authenticated URL envelopes; no data rewrite.
SET NAMES utf8mb4;
SET @table_prefix = 'ig_';
SET @t_ics = CONCAT('`', @table_prefix, 'calendar_ics_subscription`');
SET @sql = CONCAT('ALTER TABLE ', @t_ics, ' MODIFY COLUMN `ics_url` TEXT NOT NULL');
PREPARE v156_stmt FROM @sql;
EXECUTE v156_stmt;
DEALLOCATE PREPARE v156_stmt;
