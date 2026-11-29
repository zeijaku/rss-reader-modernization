<?php
declare(strict_types=1);

// Test-only router, executed by a loopback PHP development server. Never deployed.
$root = getenv('RSS_D1_FIXTURE_ROOT');
if (PHP_SAPI !== 'cli-server' || !is_string($root) || $root === '') {
    http_response_code(404);
    exit;
}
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
    AppCommunicationLog::start();
    AppCommunicationLog::action('feed.fetch');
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
if (!$prime) {
    AppCommunicationLog::feed($loaded);
    AppCommunicationLog::response($status, $body);
}
echo json_encode($body, JSON_THROW_ON_ERROR);
