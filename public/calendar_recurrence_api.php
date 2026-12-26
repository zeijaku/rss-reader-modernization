<?php

declare(strict_types=1);

define('APP_RESPONSE_FORMAT', 'json');

require_once dirname(__DIR__) . '/app/bootstrap.php';
require_once dirname(__DIR__) . '/app/calendar_color.php';
require_once dirname(__DIR__) . '/app/calendar_time.php';
require_once dirname(__DIR__) . '/app/calendar_recurrence.php';
require_once dirname(__DIR__) . '/app/calendar_range.php';
require_once dirname(__DIR__) . '/app/calendar_upcoming.php';
require_once dirname(__DIR__) . '/app/calendar_search.php';

/** @param array<string,mixed> $body */
function calendar_recurrence_emit(int $status, array $body): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=UTF-8');
    if (app_session_is_authenticated()) {
        $token = app_csrf_current_token();
        if ($token !== null) {
            header('X-CSRF-Token: ' . $token);
        }
    }
    app_send_no_store_headers();
    echo json_encode(
        $body,
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT
    );
    exit;
}

/** @param array<string,mixed> $data */
function calendar_recurrence_success(array $data = [], int $status = 200): never
{
    calendar_recurrence_emit($status, ['ok' => true, 'data' => $data]);
}

function calendar_recurrence_error(string $code, string $message, int $status): never
{
    calendar_recurrence_emit($status, ['ok' => false, 'error' => ['code' => $code, 'message' => $message]]);
}

function calendar_recurrence_positive_int(mixed $value): ?int
{
    return app_validate_positive_int($value);
}

function calendar_recurrence_request_content_length(): ?int
{
    $raw = $_SERVER['CONTENT_LENGTH'] ?? null;
    if (!is_string($raw) && !is_int($raw)) {
        return null;
    }
    $raw = trim((string) $raw);
    if ($raw === '' || preg_match('/^[0-9]{1,20}$/', $raw) !== 1) {
        return null;
    }
    $length = (int) $raw;
    return $length >= 0 ? $length : null;
}

app_session_start();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    header('Allow: POST');
    calendar_recurrence_error('method_not_allowed', 'POST is required.', 405);
}

$userId = app_session_user_id();
if ($userId === null) {
    calendar_recurrence_error('unauthenticated', 'Authentication is required.', 401);
}

$csrfToken = isset($_POST['csrf_token']) && is_string($_POST['csrf_token']) ? $_POST['csrf_token'] : null;
if (!app_csrf_is_valid($csrfToken)) {
    calendar_recurrence_error('csrf_invalid', 'CSRF validation failed.', 403);
}

$contentLength = calendar_recurrence_request_content_length();
if ($contentLength !== null && $contentLength > APP_API_MAX_REQUEST_BYTES) {
    calendar_recurrence_error('request_too_large', 'Request body is too large.', 413);
}

$action = isset($_POST['action']) && is_string($_POST['action']) ? trim($_POST['action']) : '';
if (!in_array($action, [
    'calendar.range.list',
    'calendar.day_mark.save',
    'calendar.search',
    'calendar.recurrence.list',
    'calendar.upcoming.list',
    'calendar.recurrence.create',
    'calendar.recurrence.update',
    'calendar.occurrence.update',
    'calendar.occurrence.cancel',
    'calendar.occurrence.restore',
], true)) {
    calendar_recurrence_error('unknown_action', 'Unknown API action.', 400);
}

// The authenticated session is the only ownership source.
app_session_release();

try {
    if ($action === 'calendar.range.list') {
        $widgetId = calendar_recurrence_positive_int($_POST['widget_id'] ?? null);
        $range = calendar_range_validate($_POST['calendar_range_start'] ?? null, $_POST['calendar_range_end'] ?? null);
        if ($widgetId === null || $range === null) {
            calendar_recurrence_error('validation_error', 'Calendar range request is invalid.', 422);
        }
        try {
            calendar_recurrence_success(calendar_range_data(
                $userId,
                $widgetId,
                $range['start'],
                $range['end']
            ));
        } catch (OutOfBoundsException) {
            calendar_recurrence_error('not_found', 'Calendar Widget was not found.', 404);
        }
    }

    if ($action === 'calendar.day_mark.save') {
        calendar_recurrence_success(['mark' => calendar_day_mark_save(
            $userId,
            $_POST['mark_date'] ?? null,
            $_POST['mark_label'] ?? null,
            $_POST['mark_note'] ?? ''
        )]);
    }

    if ($action === 'calendar.search') {
        calendar_recurrence_success(calendar_search($userId, $_POST));
    }

    if ($action === 'calendar.upcoming.list') {
        $today = substr((string) app_now(), 0, 10);
        calendar_recurrence_success([
            'today' => $today,
            'days' => CALENDAR_UPCOMING_DAYS,
            'events' => calendar_event_upcoming_list($userId, $today),
        ]);
    }

    if ($action === 'calendar.recurrence.list') {
        $year = calendar_validate_year($_POST['calendar_year'] ?? null);
        $month = calendar_validate_month($_POST['calendar_month'] ?? null);
        if ($year === null || $month === null) {
            calendar_recurrence_error('validation_error', 'Calendar recurrence month is invalid.', 422);
        }
        calendar_recurrence_success([
            'year' => $year,
            'month' => $month,
            'events' => calendar_event_recurrence_month_list($userId, $year, $month),
        ]);
    }

    if ($action === 'calendar.occurrence.cancel' || $action === 'calendar.occurrence.restore') {
        $eventId = calendar_recurrence_positive_int($_POST['event_id'] ?? null);
        $originalStart = isset($_POST['original_occurrence_start_date'])
            && is_string($_POST['original_occurrence_start_date'])
            ? $_POST['original_occurrence_start_date']
            : '';
        $revision = isset($_POST['occurrence_revision']) && is_string($_POST['occurrence_revision'])
            ? $_POST['occurrence_revision']
            : '';
        if ($eventId === null) {
            calendar_recurrence_error('validation_error', 'Calendar occurrence target is invalid.', 422);
        }
        $occurrence = $action === 'calendar.occurrence.cancel'
            ? calendar_event_occurrence_cancel($userId, $eventId, $originalStart, $revision)
            : calendar_event_occurrence_restore($userId, $eventId, $originalStart, $revision);
        calendar_recurrence_success(['occurrence' => $occurrence]);
    }

    $title = calendar_validate_event_title($_POST['calendar_event_title'] ?? null);
    $note = calendar_validate_event_note($_POST['calendar_event_note'] ?? '');
    $range = calendar_validate_event_range(
        $_POST['calendar_event_start_date'] ?? null,
        $_POST['calendar_event_end_date'] ?? null
    );
    $color = calendar_event_color_validate($_POST['calendar_event_color'] ?? null);
    if ($title === null || $note === null || $range === null || $color === null) {
        calendar_recurrence_error('validation_error', 'Calendar event settings are invalid.', 422);
    }

    $timeSettings = calendar_event_time_settings(
        $_POST['calendar_event_all_day'] ?? '1',
        $_POST['calendar_event_start_time'] ?? '',
        $_POST['calendar_event_end_time'] ?? '',
        $_POST['calendar_event_url'] ?? '',
        $range[0],
        $range[1],
        $_POST['calendar_event_deadline_highlight'] ?? null,
        $_POST['calendar_event_location'] ?? ''
    );
    if ($timeSettings === null) {
        calendar_recurrence_error('validation_error', 'Calendar event time, URL or location is invalid.', 422);
    }
    if (array_key_exists('calendar_event_status', $_POST)) {
        $timeSettings['status'] = calendar_status_validate($_POST['calendar_event_status']);
        if ($timeSettings['status'] === null) {
            calendar_recurrence_error('validation_error', '予定の状態が不正です。', 422);
        }
    }

    if ($action === 'calendar.occurrence.update') {
        $eventId = calendar_recurrence_positive_int($_POST['event_id'] ?? null);
        $originalStart = isset($_POST['original_occurrence_start_date'])
            && is_string($_POST['original_occurrence_start_date'])
            ? $_POST['original_occurrence_start_date']
            : '';
        $revision = isset($_POST['occurrence_revision']) && is_string($_POST['occurrence_revision'])
            ? $_POST['occurrence_revision']
            : '';
        if ($eventId === null) {
            calendar_recurrence_error('validation_error', 'Calendar occurrence target is invalid.', 422);
        }
        calendar_recurrence_success(['occurrence' => calendar_event_occurrence_update(
            $userId,
            $eventId,
            $originalStart,
            $title,
            $range[0],
            $range[1],
            $note,
            $color,
            $timeSettings,
            $revision
        )]);
    }

    $repeatSettings = calendar_event_recurrence_settings(
        $_POST['calendar_event_repeat_type'] ?? 'none',
        $_POST['calendar_event_repeat_until'] ?? '',
        $range[0],
        $range[1]
    );
    if ($repeatSettings === null) {
        calendar_recurrence_error('validation_error', 'Calendar recurrence settings are invalid.', 422);
    }
    $reminder = calendar_event_reminder_validate($_POST['calendar_event_reminder'] ?? 'none');
    if ($reminder === null) {
        calendar_recurrence_error('validation_error', 'Calendar reminder setting is invalid.', 422);
    }
    if ($action === 'calendar.recurrence.create') {
        $eventId = calendar_event_recurrence_time_color_create(
            $userId,
            $title,
            $range[0],
            $range[1],
            $note,
            $color,
            $timeSettings,
            $repeatSettings,
            $reminder,
            $_POST['calendar_source_id'] ?? null
        );
        calendar_recurrence_success([
            'event_id' => $eventId,
            'status' => $timeSettings['status'] ?? 'confirmed',
            'color' => $color,
            'all_day' => $timeSettings['all_day'],
            'start_time' => $timeSettings['start_time'] === null ? null : substr($timeSettings['start_time'], 0, 5),
            'end_time' => $timeSettings['end_time'] === null ? null : substr($timeSettings['end_time'], 0, 5),
            'url' => $timeSettings['url'],
            'location' => $timeSettings['location'],
            'repeat_type' => $repeatSettings['repeat_type'],
            'repeat_until' => $repeatSettings['repeat_until'],
            'deadline_highlight' => $timeSettings['deadline_highlight'] ?? false,
            'reminder' => $reminder,
        ], 201);
    }

    $eventId = calendar_recurrence_positive_int($_POST['event_id'] ?? null);
    if ($eventId === null) {
        calendar_recurrence_error('validation_error', 'event_id must be a positive integer.', 422);
    }
    if (!calendar_event_recurrence_time_color_update(
        $userId,
        $eventId,
        $title,
        $range[0],
        $range[1],
        $note,
        $color,
        $timeSettings,
        $repeatSettings,
        $reminder,
        $_POST['calendar_source_id'] ?? null
    )) {
        calendar_recurrence_error('not_found', 'Calendar event was not found.', 404);
    }
    calendar_recurrence_success([
        'event_id' => $eventId,
        'color' => $color,
        'all_day' => $timeSettings['all_day'],
        'start_time' => $timeSettings['start_time'] === null ? null : substr($timeSettings['start_time'], 0, 5),
        'end_time' => $timeSettings['end_time'] === null ? null : substr($timeSettings['end_time'], 0, 5),
        'url' => $timeSettings['url'],
        'repeat_type' => $repeatSettings['repeat_type'],
        'repeat_until' => $repeatSettings['repeat_until'],
        'deadline_highlight' => $timeSettings['deadline_highlight'] ?? false,
        'reminder' => $reminder,
    ]);
} catch (CalendarOccurrenceConflictException $exception) {
    calendar_recurrence_error('calendar_occurrence_conflict', $exception->getMessage(), 409);
} catch (OutOfBoundsException $exception) {
    calendar_recurrence_error('not_found', $exception->getMessage(), 404);
} catch (LengthException|InvalidArgumentException $exception) {
    calendar_recurrence_error('validation_error', $exception->getMessage(), 422);
} catch (PDOException $exception) {
    error_log('Calendar recurrence API failed: ' . $exception::class);
    if ($action === 'calendar.range.list') {
        calendar_recurrence_error('calendar_range_unavailable', 'Calendar data could not be loaded.', 503);
    }
    if ($action === 'calendar.search') {
        calendar_recurrence_error('calendar_search_unavailable', 'カレンダーを検索できませんでした。', 503);
    }
    if ($action === 'calendar.day_mark.save') {
        calendar_recurrence_error('calendar_day_mark_unavailable', '日付マークを保存できませんでした。', 503);
    }
    if (str_starts_with($action, 'calendar.occurrence.')) {
        calendar_recurrence_error('calendar_exception_unavailable', 'Calendar occurrence data could not be saved.', 503);
    }
    calendar_recurrence_error('calendar_recurrence_unavailable', 'Calendar recurrence migration is required.', 503);
} catch (Throwable $exception) {
    error_log('Calendar recurrence API failed: ' . $exception::class);
    calendar_recurrence_error('internal_error', 'Calendar recurrence operation failed.', 500);
}
