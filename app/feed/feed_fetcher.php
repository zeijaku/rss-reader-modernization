<?php

declare(strict_types=1);

require_once __DIR__ . '/feed_source.php';
require_once __DIR__ . '/feed_transport_interface.php';

/** SB-09の安全なHTTP取得をFeedSourceから呼び出す。 */
final class FeedFetcher implements FeedTransportInterface
{
    /** @return array<string,mixed> */
    public function fetch(FeedSource $source, array $validators = []): array
    {
        $started = class_exists('AppCommunicationLog', false) && AppCommunicationLog::active() ? hrtime(true) : null;
        $result = app_safe_http_fetch(
            $source->url,
            null,
            null,
            $validators,
            ['user_agent' => (string) APP_FEED_USER_AGENT]
        );
        if ($started !== null) {
            try {
                AppCommunicationLog::transport((int) round((hrtime(true) - $started) / 1000000), (int) ($result['status'] ?? 0));
            } catch (Throwable) {
                // Keep the transport result unchanged if observation fails.
            }
        }
        if (function_exists('feed_health_observe_transport')) {
            feed_health_observe_transport($source, $result);
        }
        return $result;
    }
}
