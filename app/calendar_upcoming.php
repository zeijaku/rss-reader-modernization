<?php

declare(strict_types=1);

const CALENDAR_UPCOMING_DAYS = 14;
const CALENDAR_UPCOMING_LIMIT = 8;

/** @return list<array<string,mixed>> */
function calendar_event_upcoming_list(int $ownerId, string $today): array
{
    $windowStart = calendar_recurrence_date($today);
    if ($ownerId <= 0 || !$windowStart) {
        throw new InvalidArgumentException('Calendar upcoming range is invalid.');
    }
    $windowEnd = $windowStart->modify('+' . (CALENDAR_UPCOMING_DAYS - 1) . ' days');
    $windowStartValue = $windowStart->format('Y-m-d');
    $windowEndValue = $windowEnd->format('Y-m-d');
    $events = array_values(array_filter(calendar_range_event_list($ownerId, $windowStartValue, $windowEndValue),
        static fn(array $event): bool => empty($event['is_cancelled'])));

    usort($events, static function (array $left, array $right) use ($windowStartValue): int {
        $leftDate = max($windowStartValue, (string) ($left['occurrence_start_date'] ?? ''));
        $rightDate = max($windowStartValue, (string) ($right['occurrence_start_date'] ?? ''));
        $leftTime = ($left['all_day'] ?? true) === true ? '' : (string) ($left['start_time'] ?? '');
        $rightTime = ($right['all_day'] ?? true) === true ? '' : (string) ($right['start_time'] ?? '');
        if ((string) ($left['occurrence_start_date'] ?? '') < $windowStartValue) {
            $leftTime = '';
        }
        if ((string) ($right['occurrence_start_date'] ?? '') < $windowStartValue) {
            $rightTime = '';
        }
        return [$leftDate, $leftTime, (int) ($left['event_id'] ?? 0)]
            <=> [$rightDate, $rightTime, (int) ($right['event_id'] ?? 0)];
    });

    $events = array_slice($events, 0, CALENDAR_UPCOMING_LIMIT);
    // Edits from the upcoming list must keep the event's original calendar.
    return $events !== [] && function_exists('calendar_source_attach_to_events')
        ? calendar_source_attach_to_events($ownerId, $events)['events'] : $events;
}
