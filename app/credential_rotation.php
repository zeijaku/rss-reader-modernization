<?php
declare(strict_types=1);

/** Fixed allowlist; no caller-supplied SQL identifiers. */
function credential_rotation_targets(): array
{
    return [
        'mail' => ['mail_account','mail_account_id','mail_account_owner','mail_account_secret','mail_crypto_key_id','mail_crypto_decrypt','mail_crypto_encrypt'],
        'smtp' => ['mail_account','mail_account_id','mail_account_owner','mail_account_smtp_secret','mail_crypto_key_id','mail_crypto_decrypt_smtp','mail_crypto_encrypt_smtp'],
        'remote' => ['remote_connection','remote_connection_id','remote_connection_owner','remote_connection_secret','remote_crypto_key_id','remote_crypto_decrypt','remote_crypto_encrypt'],
        'ics' => ['calendar_ics_subscription','ics_id','ics_owner','ics_url','calendar_ics_crypto_key_id','calendar_ics_crypto_read','calendar_ics_crypto_encrypt'],
        'totp' => ['auth_totp','auth_totp_user_id','auth_totp_user_id','auth_totp_secret','auth_totp_crypto_key_id','auth_totp_decrypt_secret','auth_totp_encrypt_secret'],
    ];
}

function credential_rotation_plain(string $target, callable $fn, int $owner, int $id, mixed $value): mixed
{
    return $target === 'totp' ? $fn($owner, $value) : $fn($owner, $id, $value);
}

function credential_rotation_wipe(mixed &$value): void
{
    if (is_string($value)) {
        sodium_memzero($value);
    } elseif (is_array($value)) {
        foreach ($value as &$part) {
            credential_rotation_wipe($part);
        }
        unset($part);
        $value = [];
    }
}

/** Dry run authenticates all envelopes, including current-key rows. No plaintext returned. */
function credential_rotation_run(PDO $pdo, string $target, bool $apply, int $batch = 50): array
{
    $targets = credential_rotation_targets();
    if (!isset($targets[$target]) || $batch < 1 || $batch > 200 || $pdo->inTransaction()) {
        throw new InvalidArgumentException('invalid_rotation_options');
    }
    [$table, $id, $owner, $column, $activeFn, $decrypt, $encrypt] = $targets[$target];
    $table = db_table_identifier($table);
    $active = $activeFn();
    if ($target === 'ics' && calendar_ics_crypto_mode()==='legacy') { throw new RuntimeException('ICS migration mode required.'); }
    $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    if (!in_array($driver, ['mysql','sqlite'], true)) {
        throw new RuntimeException('unsupported_driver');
    }
    $compare = $driver === 'mysql' ? "BINARY $column = BINARY :previous" : "$column COLLATE BINARY = :previous";
    $counts = ['scanned'=>0,'current'=>0,'pending'=>0,'updated'=>0,'empty'=>0,'conflict'=>0,'invalid'=>0];
    $last = 0;
    // Snapshot upper bound; rerun from zero to verify concurrent inserts/changes.
    $max = (int) $pdo->query("SELECT MAX($id) FROM $table")->fetchColumn();
    while ($last < $max) {
        $stmt = $pdo->prepare("SELECT $id AS row_id, $owner AS row_owner, $column AS envelope FROM $table WHERE $id > :last AND $id <= :max ORDER BY $id LIMIT $batch");
        $stmt->execute([':last'=>$last, ':max'=>$max]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        $stmt->closeCursor();
        if (!$rows) { break; }
        if ($apply) { $pdo->beginTransaction(); }
        try {
            foreach ($rows as $row) {
                $last = (int) $row['row_id'];
                $counts['scanned']++;
                $previous = $row['envelope'];
                if ($previous === null && $target === 'smtp') {
                    $counts['empty']++;
                    continue;
                }
                $plain = null;
                $roundtrip = null;
                try {
                    if (!is_string($previous)) { throw new RuntimeException('invalid_envelope'); }
                    $plain = credential_rotation_plain($target, $decrypt, (int)$row['row_owner'], $last, $previous);
                    if (str_starts_with($previous,'v1.') && (explode('.', $previous)[1] ?? '') === $active) {
                        $counts['current']++;
                        continue;
                    }
                    $counts['pending']++;
                    if (!$apply) { continue; }
                    $new = credential_rotation_plain($target, $encrypt, (int)$row['row_owner'], $last, $plain);
                    $roundtrip = credential_rotation_plain($target, $decrypt, (int)$row['row_owner'], $last, $new);
                    if ($roundtrip !== $plain) { throw new RuntimeException('roundtrip_failed'); }
                } catch (Throwable $e) {
                    $counts['invalid']++;
                    if ($apply) { throw new RuntimeException('rotation_batch_rejected'); }
                    continue;
                } finally {
                    credential_rotation_wipe($plain);
                    credential_rotation_wipe($roundtrip);
                }
                $update = $pdo->prepare("UPDATE $table SET $column = :next WHERE $id = :id AND $owner = :owner AND $compare");
                $update->execute([':next'=>$new,':id'=>$last,':owner'=>(int)$row['row_owner'],':previous'=>$previous]);
                $counts[$update->rowCount() === 1 ? 'updated' : 'conflict']++;
            }
            if ($apply) { $pdo->commit(); }
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) { $pdo->rollBack(); }
            throw new RuntimeException('rotation_batch_failed');
        }
    }
    return $counts;
}
