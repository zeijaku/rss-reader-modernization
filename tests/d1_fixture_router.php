<?php
declare(strict_types=1);

// Test-only router, executed by a loopback PHP development server. Never deployed.
$root = getenv('RSS_D1_FIXTURE_ROOT');
if (PHP_SAPI !== 'cli-server' || !is_string($root) || $root === '') {
    http_response_code(404);
    exit;
}
$measure = getenv('RSS_D7_MEASURE') === '1';
$legacy = getenv('RSS_D7_LEGACY') === '1';
$usageStart = $measure ? getrusage() : [];
require_once $root . '/app/bootstrap.php';
require_once $root . '/app/feed/feed_fetch_service.php';
require_once $root . '/app/feed/feed_error.php';

final class D1FixtureTransport implements FeedTransportInterface
{
    public function __construct(private readonly string $mode) {}
    public function fetch(FeedSource $source, array $validators = []): array
    {
        usleep(5000);
        if ($this->mode === 'upstream') {
            return ['ok'=>false, 'status'=>503, 'url'=>$source->url, 'body'=>'',
                'error_code'=>'http_status', 'error_message'=>'Synthetic failure'];
        }
        $body = $this->mode === 'parse' ? 'not a feed' :
            '<?xml version="1.0"?><rss version="2.0"><channel><title>Fixture</title>'
            . '<link>https://feed.example.test/</link><description>Fixture</description>'
            . '<item><title>Item</title><link>https://feed.example.test/article</link>'
            . '<description>Fixture</description></item></channel></rss>';
        return ['ok'=>true, 'status'=>200, 'url'=>$source->url, 'body'=>$body,
            'error_code'=>null, 'error_message'=>null];
    }
}
$path = parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH);
if ($path === '/ready') {
    echo 'ready';
    return;
}
if ($path !== '/fixture' || !preg_match('/\A[a-z0-9-]{1,80}\z/D', (string) ($_GET['key'] ?? ''))) {
    http_response_code(400);
    return;
}
$owner = (int) ($_GET['owner'] ?? 0);
$card = (int) ($_GET['card'] ?? 0);
if ($owner < 1 || $owner > 3 || $card < 1 || $card > 20) {
    http_response_code(400);
    return;
}
$mode = (string) ($_GET['mode'] ?? 'healthy');
if (!in_array($mode, ['healthy','upstream','parse'], true)) {
    http_response_code(400);
    return;
}
$prime = ($_GET['prime'] ?? '') === '1';
if (!$prime) {
    if ($legacy) {
        if (class_exists('AppCommunicationLog', false)) { throw new RuntimeException('Legacy fixture expects pre-D1 source'); }
        header('X-Request-ID: ' . bin2hex(random_bytes(12)));
    } else {
        AppCommunicationLog::start();
        AppCommunicationLog::action('feed.fetch');
    }
}
$source = FeedSource::fromValidatedValues($card, $owner,
    'https://feed.example.test/' . $_GET['key'] . '/' . $owner . '/' . $card . '.xml');
$service = new FeedFetchService(new D1FixtureTransport($mode), new FeedParser(),
    new FeedCache($root . '/var/cache/feed', 3600, 65536), true, 500);
$loaded = $service->load($source);
$ok = ($loaded['ok'] ?? false) === true;
$details = $ok ? null : feed_public_error_details(
    (string) ($loaded['error_type'] ?? 'fetch'),
    (string) ($loaded['fetch']['error_code'] ?? ''),
    (int) ($loaded['fetch']['status'] ?? 0));
$status = $ok ? 200 : $details['status'];
$body = ['ok'=>$ok, 'cache'=>$loaded['cache_status'] ?? 'unknown'];
if (!$ok) {
    $body['error'] = ['code'=>$details['code']];
}
http_response_code($status);
header('Content-Type: application/json');
if (!$prime && !$legacy) {
    AppCommunicationLog::response($status, $body);
}
if ($measure) {
    $usageEnd = getrusage();
    $micros = static fn(array $usage, string $kind): int =>
        (int) ($usage['ru_' . $kind . '.tv_sec'] ?? 0) * 1000000 + (int) ($usage['ru_' . $kind . '.tv_usec'] ?? 0);
    $body['fixture_metrics'] = [
        'cpu_us' => max(0, $micros($usageEnd,'utime') - $micros($usageStart,'utime'))
            + max(0, $micros($usageEnd,'stime') - $micros($usageStart,'stime')),
        'php_peak_bytes' => memory_get_peak_usage(true),
        'worker' => getmypid(),
    ];
}
echo json_encode($body, JSON_THROW_ON_ERROR);
