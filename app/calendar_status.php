<?php

declare(strict_types=1);

function calendar_status_validate(mixed $value): ?string
{
    return in_array($value, ['confirmed', 'tentative', 'cancelled'], true) ? $value : null;
}

/** The public state never replaces the logical delete flag or the stored reminder. */
function calendar_status_fields(array $row): array
{
    $status = calendar_status_validate($row['calendar_event_status'] ?? 'confirmed') ?? 'confirmed';
    return [
        'status' => $status,
        'source_status' => $status,
        'status_before_cancel' => $row['calendar_event_status_before_cancel'] ?? null,
        'is_cancelled' => $status === 'cancelled',
        'reminder_after' => $row['calendar_event_resumed_at'] ?? null,
    ];
}

/** A series cancellation temporarily masks individual choices without rewriting them. */
function calendar_status_override_fields(array $source, array $row): array
{
    $parent = $source['source_status'] ?? 'confirmed';
    $own = calendar_status_validate($row['calendar_event_exception_status'] ?? null);
    $status = $parent === 'cancelled' ? 'cancelled' : ($own ?? $parent);
    return [
        'status' => $status,
        'source_status' => $parent,
        'status_before_cancel' => $parent === 'cancelled'
            ? ($source['status_before_cancel'] ?? null) : ($row['calendar_event_exception_status_before_cancel'] ?? null),
        'is_cancelled' => $status === 'cancelled',
        'reminder_after' => max($source['reminder_after'] ?? null, $row['calendar_event_exception_resumed_at'] ?? null),
    ];
}

/** Called within the event transaction. Omitted status means preserve the stored state. */
function calendar_status_save(PDO $pdo, int $owner, int $id, string $status): void
{
    if (calendar_status_validate($status) === null) {
        throw new InvalidArgumentException('Calendar status is invalid.');
    }
    $row = calendar_lock_owned_event($pdo, $owner, $id);
    if ($row === null) {
        throw new OutOfBoundsException('Calendar event was not found.');
    }
    $old = $row['calendar_event_status'] ?? 'confirmed';
    if ($old === $status) {
        return;
    }
    $stmt = $pdo->prepare('UPDATE ' . db_table_identifier('calendar_event')
        . ' SET calendar_event_status = ?, calendar_event_status_before_cancel = ?, calendar_event_resumed_at = ?'
        . ' WHERE calendar_event_owner = ? AND calendar_event_id = ? AND calendar_event_flag = 0');
    $stmt->execute([$status, $status === 'cancelled' ? $old : null,
        $old === 'cancelled' ? app_now() : ($row['calendar_event_resumed_at'] ?? null), $owner, $id]);
}

/** Keep moved occurrence details in the override, even while it is cancelled. */
function calendar_status_save_override(PDO $pdo, int $owner, int $id, string $date, ?string $status,
    ?array $old, string $parentStatus): void
{
    if ($status !== null && calendar_status_validate($status) === null) {
        throw new InvalidArgumentException('Calendar occurrence status is invalid.');
    }
    $active = $old !== null && (int) $old['calendar_event_exception_flag'] === 0;
    $previous = $active ? ($old['calendar_event_exception_status'] ?? $parentStatus) : $parentStatus;
    if ($active && $old['calendar_event_exception_kind'] === 'cancelled') {
        $previous = 'cancelled';
    }
    $before = $status === 'cancelled' ? ($previous === 'cancelled'
        ? ($old['calendar_event_exception_status_before_cancel'] ?? null) : $previous) : null;
    $resume = $previous === 'cancelled' && $status !== 'cancelled'
        ? app_now() : ($old['calendar_event_exception_resumed_at'] ?? null);
    $stmt = $pdo->prepare('UPDATE ' . db_table_identifier('calendar_event_exception')
        . ' SET calendar_event_exception_status = ?, calendar_event_exception_status_before_cancel = ?,'
        . ' calendar_event_exception_resumed_at = ? WHERE calendar_event_exception_owner = ?'
        . ' AND calendar_event_exception_event_id = ? AND calendar_event_exception_original_start_date = ?');
    $stmt->execute([$status, $before, $resume, $owner, $id, $date]);
}
