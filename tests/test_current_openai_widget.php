<?php

declare(strict_types=1);

if (!extension_loaded('pdo_sqlite') || !extension_loaded('curl')) {
    echo "SKIP: GPT Widget test requires PHP pdo_sqlite and curl.\n";
    exit(0);
}

putenv('APP_OPENAI_USER_ID=7');
putenv('APP_OPENAI_MODEL=gpt-6-luna');
$fixtureKey = 'fixture-placeholder-openai-key';
putenv('OPENAI_API_KEY=' . $fixtureKey);
define('OPENAI_WIDGET_USAGE_ROOT', sys_get_temp_dir() . '/rss-openai-test-' . bin2hex(random_bytes(8)));
register_shutdown_function(static function (): void {
    foreach (glob(OPENAI_WIDGET_USAGE_ROOT . '/*') ?: [] as $file) {
        unlink($file);
    }
    if (is_dir(OPENAI_WIDGET_USAGE_ROOT)) {
        rmdir(OPENAI_WIDGET_USAGE_ROOT);
    }
});

require dirname(__DIR__) . '/app/bootstrap.php';
require dirname(__DIR__) . '/app/api.php';
require dirname(__DIR__) . '/app/api/openai_widget.php';
restore_exception_handler();

function openai_test_check(bool $condition, string $label): void
{
    if (!$condition) {
        throw new RuntimeException($label);
    }
    echo "PASS: {$label}\n";
}

$db = new PDO('sqlite::memory:', null, null, [PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
set_db_connection_for_testing($db);
$table = db_table_identifier('dashboard_widget');
$db->exec("CREATE TABLE {$table} (widget_id INTEGER PRIMARY KEY AUTOINCREMENT, widget_owner INTEGER, widget_location INTEGER,
    widget_type TEXT, widget_reference_id INTEGER, widget_sort_order INTEGER, widget_width INTEGER, widget_height INTEGER,
    widget_style TEXT, widget_config TEXT, widget_flag INTEGER, widget_created_at TEXT, widget_updated_at TEXT)");

$newRequestId = static fn(?int $stamp = null): string => ($stamp ?? time()) . '-' . bin2hex(random_bytes(16));
$dispatch = static fn(string $action, array $input = [], int $user = 7, ?callable $transport = null): array =>
    api_openai_widget_dispatch('widget.openai.' . $action, $user, $input + ['request_id' => $newRequestId()], $transport);
$rankedModels = ['gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-sol', 'gpt-6.1-terra', 'gpt-6-luna'];
openai_test_check(openai_widget_model_options() === $rankedModels && openai_widget_model() === 'gpt-6-luna',
    'Built-in model ordering does not depend on the server default');
putenv('APP_OPENAI_MODEL=gpt-custom-fixture');
openai_test_check(openai_widget_model_options() === [...$rankedModels, 'gpt-custom-fixture']
    && openai_widget_model() === 'gpt-custom-fixture',
    'A custom configured model stays usable and follows the ranked choices');
putenv('APP_OPENAI_MODEL=gpt-6-luna');
$article = ['title' => 'RSS記事', 'url' => 'https://example.test/article',
    'summary' => '記事の概要', 'question' => '要点を教えて', 'model_id' => 'gpt-6.2-sol'];
$articleTransport = static function (string $key, array $payload) use ($fixtureKey): array {
    openai_test_check($key === $fixtureKey && $payload['store'] === false && count($payload['input']) === 1
        && $payload['model'] === 'gpt-6.2-sol' && isset($payload['instructions']) && !isset($payload['tools'])
        && $payload['input'][0]['content'][0] === ['type' => 'input_text', 'text' => '要点を教えて']
        && json_decode($payload['input'][0]['content'][1]['text'], true)['summary'] === '記事の概要',
        'Article requests reuse the server client, pass the excerpt and use no conversation or web tools');
    return ['status' => 200, 'body' => '{"status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"回答"}]}],"usage":{"input_tokens":1000,"output_tokens":100}}'];
};
openai_test_check($dispatch('article', $article, 8)['status'] === 404
    && $dispatch('article', array_replace($article, ['model_id' => 'unlisted-model']))['status'] === 422
    && $dispatch('article', array_replace($article, ['url' => 'javascript:alert(1)']))['status'] === 422
    && $dispatch('article', array_replace($article, ['question' => ' ']))['status'] === 422,
    'Article questions require the opted-in account and valid article data');
openai_test_check($dispatch('article', $article, 7, $articleTransport)['body']['data']['answer'] === '回答'
    && $db->query("SELECT COUNT(*) FROM {$table}")->fetchColumn() === 0
    && openai_usage_state(7)['spent_usd'] > 0,
    'Article questions work without a Widget, do not create chat history, and count toward usage');
$created = $dispatch('create', ['widget_location' => '0']);
openai_test_check($created['status'] === 201, 'Authorized account can add GPT Widget without a schema migration');
$widget = ['widget_id' => $created['body']['data']['widget_id']];
$layout = $widget + ['widget_width' => '3', 'widget_height' => '2', 'widget_style' => 'warning'];
openai_test_check((int) $db->query("SELECT widget_height FROM {$table} LIMIT 1")->fetchColumn() === 1,
    'New GPT Widgets use standard height');
openai_test_check($dispatch('get', $widget, 8)['status'] === 404, 'Other account cannot access GPT Widget');
openai_test_check($dispatch('layout', $layout, 8)['status'] === 404, 'Other account cannot change GPT Widget appearance');
$budget = $widget + ['baseline' => '4.32'];
openai_test_check($dispatch('budget', $budget, 8)['status'] === 404, 'Other account cannot update the credit baseline');
$db->exec("UPDATE {$table} SET widget_owner = 8 WHERE widget_id = " . $widget['widget_id']);
openai_test_check($dispatch('get', $widget)['status'] === 404, 'Configured account cannot access a foreign widget ID');
openai_test_check($dispatch('layout', $layout)['status'] === 404, 'Appearance changes cannot target a foreign widget');
$db->exec("UPDATE {$table} SET widget_owner = 7 WHERE widget_id = " . $widget['widget_id']);
openai_test_check($dispatch('budget', array_replace($budget, ['baseline' => '-1']))['status'] === 422
    && $dispatch('budget', $budget)['body']['data']['usage']['remaining_usd'] === 4.32,
    'Credit baseline validates USD and starts the estimate at the entered balance');

$first = $dispatch('new', $widget)['body']['data']['selected'];
$second = $dispatch('new', $widget)['body']['data']['selected'];
$payload = $widget + ['thread_id' => $second, 'message_count' => '0', 'prompt' => '日本語でこんにちは',
    'model' => 'browser-injected-model', 'openai_api_key' => 'browser-injected-key'];
$called = 0;
$transport = static function (string $key, array $request) use ($fixtureKey, $dispatch, $widget, $payload, &$called): array {
    $called++;
    openai_test_check($key === $fixtureKey && $request['model'] === 'gpt-6-luna' && $request['store'] === false,
        'Server supplies the key and model and disables response storage');
    openai_test_check($request['input'] === [['role' => 'user', 'content' => $payload['prompt']]]
        && $request['max_output_tokens'] === 1000, 'Responses request uses only the selected conversation and a reply limit');
    openai_test_check($dispatch('send', $payload)['status'] === 409 && $dispatch('remove', $widget + ['thread_id' => $payload['thread_id']])['status'] === 409,
        'No duplicate send or deletion during the same in-flight provider request');
    return ['status' => 200, 'body' => json_encode(['status' => 'completed', 'output' => [
        ['type' => 'reasoning', 'summary' => []],
        ['type' => 'message', 'role' => 'assistant', 'content' => [['type' => 'output_text', 'text' => "こんにちは\n<script>literal</script>"]]],
    ], 'usage' => ['input_tokens' => 1000, 'output_tokens' => 100]], JSON_THROW_ON_ERROR)];
};
$sent = $dispatch('send', $payload, 7, $transport);
$saved = $dispatch('get', $widget)['body']['data'];
openai_test_check($sent['status'] === 200 && $saved['threads'][0]['id'] === $first && $saved['threads'][0]['messages'] === []
    && $saved['threads'][1]['messages'][1]['content'] === "こんにちは\n<script>literal</script>",
    'Reply and prompt survive reload in the selected conversation only');
openai_test_check(!str_contains(json_encode($saved, JSON_THROW_ON_ERROR), $fixtureKey) && !isset($saved['lease_token']),
    'Widget state exposes neither the API key nor the lease');
openai_test_check($saved['usage']['spent_usd'] === 0.00015 && abs($saved['usage']['remaining_usd'] - 4.31985) < 1e-9
    && $saved['usage'] === $sent['body']['data']['usage'], 'Measured token cost is stored and deducted from the baseline');
$usageResponse = '{"usage":{"input_tokens":1000,"output_tokens":100,"input_tokens_details":{"cached_tokens":100,"cache_write_tokens":100}}}';
openai_test_check(openai_usage_cost('gpt-6.2-sol', $usageResponse) === 2860000
    && openai_usage_cost('unknown-model', $usageResponse) === null,
    'Supported model costs use cache read, cache write and output rates');
openai_test_check(openai_usage_cost('gpt-6.2-sol', '{"service_tier":"priority",' . substr($usageResponse, 1)) === null,
    'Requests served on another tier do not use the standard estimate');
openai_test_check($dispatch('send', $payload, 7, $transport)['status'] === 409 && $called === 1,
    'Stale retries never call the provider again after a reply was saved');

// D3-R4: distinguish capability denial from resource ownership denial.
$deniedTransport = static function (): array {
    throw new RuntimeException('Rejected request must not reach provider');
};
$foreignId = (int) $db->query("SELECT MAX(widget_id) FROM {$table}")->fetchColumn() + 1;
$foreignState = openai_widget_encode_state(['schema' => 1, 'threads' => [
    ['id' => $second, 'title' => 'FOREIGN_PRIVATE', 'messages' => []],
]]);
$insert = $db->prepare("INSERT INTO {$table} (widget_id,widget_owner,widget_type,widget_flag,widget_config) VALUES (?,8,'openai_chat',0,?)");
$insert->execute([$foreignId, $foreignState]);
$beforeRows = $db->query("SELECT * FROM {$table} ORDER BY widget_id")->fetchAll();
$beforeUsage = file_get_contents(OPENAI_WIDGET_USAGE_ROOT . '/7.json');
$inputs = [
    'get' => [], 'new' => [], 'send' => ['thread_id' => $second, 'message_count' => '0', 'prompt' => 'fixture'],
    'remove' => ['thread_id' => $second], 'delete' => [], 'budget' => ['baseline' => '1.23'],
    'layout' => ['widget_width' => '3', 'widget_height' => '2', 'widget_style' => 'warning'],
    'model' => ['model_id' => 'gpt-6.2-sol'],
];
foreach ($inputs as $action => $fields) {
    $forged = ['owner_id' => '8', 'user_id' => '8'];
    $result = $dispatch($action, ['widget_id' => $foreignId] + $fields + $forged, 7, $deniedTransport);
    openai_test_check($result['status'] === 404 && !str_contains(json_encode($result, JSON_THROW_ON_ERROR), 'FOREIGN_PRIVATE'),
        'D3 configured account cannot access foreign widget: ' . $action);
    $result = $dispatch($action, $widget + $fields + ['owner_id' => '7', 'user_id' => '7'], 8, $deniedTransport);
    openai_test_check($result['status'] === 404, 'D3 ungranted account cannot invoke: ' . $action);
}
openai_test_check($dispatch('create', ['widget_location' => '0', 'owner_id' => '7'], 8, $deniedTransport)['status'] === 404
    && $dispatch('article', $article + ['owner_id' => '7'], 8, $deniedTransport)['status'] === 404,
    'D3 ungranted account cannot create widgets or ask about articles');
openai_test_check($db->query("SELECT * FROM {$table} ORDER BY widget_id")->fetchAll() === $beforeRows
    && file_get_contents(OPENAI_WIDGET_USAGE_ROOT . '/7.json') === $beforeUsage
    && !is_file(OPENAI_WIDGET_USAGE_ROOT . '/8.json'),
    'D3 rejected GPT operations leave both accounts and usage unchanged');
$db->exec("DELETE FROM {$table} WHERE widget_id = " . $foreignId);

$next = array_replace($payload, ['message_count' => '2', 'prompt' => '続き']);
$beforeSecret = $dispatch('get', $widget)['body']['data']['threads'];
openai_test_check($dispatch('send', array_replace($next, ['prompt' => $fixtureKey]), 7, $deniedTransport)['status'] === 422
    && $dispatch('get', $widget)['body']['data']['threads'] === $beforeSecret,
    'D6-B configured key in prompt rejected without persisting or calling provider');
openai_test_check($dispatch('article', array_replace($article, ['summary' => $fixtureKey]), 7, $deniedTransport)['status'] === 422,
    'D6-B configured key in untrusted article rejected before provider');
foreach (['file:///etc/passwd', 'https://user:password@example.test/', 'data:text/html,test', '//example.test'] as $badUrl) {
    openai_test_check($dispatch('article', array_replace($article, ['url' => $badUrl]), 7, $deniedTransport)['status'] === 422,
        'D6-B invalid article URL rejected before provider');
}
$failed = $dispatch('send', $next, 7, static function (string $key, array $request): array {
    openai_test_check(array_column($request['input'], 'role') === ['user', 'assistant', 'user'],
        'Follow-up sends prior turns with the new prompt');
    return ['status' => 429, 'body' => '{"error":{"message":"private upstream details"}}'];
});
openai_test_check($failed['status'] === 429 && !str_contains(json_encode($failed, JSON_THROW_ON_ERROR), 'private upstream details')
    && $dispatch('get', $widget)['body']['data']['threads'][1]['messages'] === $saved['threads'][1]['messages'],
    'Provider failure leaves stored history intact and hides upstream details');
$credit = $dispatch('send', $next, 7, static fn(): array =>
    ['status' => 429, 'body' => '{"error":{"code":"credit_balance_exhausted"}}']);
openai_test_check($credit['body']['error']['code'] === 'openai_credit_exhausted'
    && $failed['body']['error']['code'] === 'openai_rate_limit', 'Credit exhaustion and generic 429 have distinct notices');
openai_test_check($dispatch('send', array_replace($next, ['prompt' => str_repeat('あ', 1400)]))['status'] === 422,
    'Rejects oversized UTF-8 prompts before contacting OpenAI');
openai_test_check($dispatch('remove', $widget + ['thread_id' => $first])['status'] === 200,
    'Temporary lease is released after a failed request');

$pdf = openai_attachment_content('directory/report.pdf', "%PDF-1.7\n");
$text = openai_attachment_content('日本語.log', "ログ\n2行目");
$png = openai_attachment_content('pixel.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZL1sAAAAASUVORK5CYII=', true));
openai_test_check($pdf['name'] === 'report.pdf' && $pdf['part']['type'] === 'input_file'
    && $text['part']['type'] === 'input_text' && json_decode($text['part']['text'], true)['content'] === "ログ\n2行目"
    && $png['part']['type'] === 'input_image', 'PDF, UTF-8 text and PNG map to the expected Responses input types');
$parts = openai_widget_request_payload([
    ['role' => 'user', 'content' => '前の質問', 'attachment' => 'old.pdf'],
    ['role' => 'assistant', 'content' => '前の回答'],
    ['role' => 'user', 'content' => '何が書かれていますか？'],
], 'gpt-6-luna', $pdf)['input'];
openai_test_check($parts[0] === ['role' => 'user', 'content' => '前の質問']
    && $parts[2]['content'][0] === ['type' => 'input_text', 'text' => '何が書かれていますか？']
    && $parts[2]['content'][1]['type'] === 'input_text' && $parts[2]['content'][2] === $pdf['part'],
    'The attachment is sent with the current prompt and prior turns still use text only');
foreach (['image.png' => 'not an image', 'binary.log' => "\x00", 'archive.zip' => 'zip',
    'large.txt' => str_repeat('x', OPENAI_WIDGET_ATTACHMENT_MAX_BYTES + 1)] as $filename => $contents) {
    $rejected = false;
    try {
        openai_attachment_content($filename, $contents);
    } catch (InvalidArgumentException $exception) {
        $rejected = true;
    }
    openai_test_check($rejected, 'Rejects invalid attachment ' . $filename);
}
// Minimal synthetic PNG header with valid IHDR checksum, no pixel allocation.
foreach ([[12001, 1], [1, 12001], [7000, 7000]] as [$width, $height]) {
    $ihdr = 'IHDR' . pack('NNCCCCC', $width, $height, 8, 2, 0, 0, 0);
    $header = "\x89PNG\r\n\x1a\n" . pack('N', 13) . $ihdr . pack('N', crc32($ihdr));
    $info = getimagesizefromstring($header);
    openai_test_check(is_array($info) && $info[0] === $width && $info[1] === $height, 'Synthetic PNG describes intended image dimensions');
    $rejected = false;
    try {
        openai_attachment_content('oversize.png', $header);
    } catch (InvalidArgumentException) {
        $rejected = true;
    }
    openai_test_check($rejected, 'Rejects oversized image dimensions without decoding pixels');
}
$timeout = $dispatch('send', $next, 7, static fn(): array =>
    ['status' => 0, 'timeout' => true]);
openai_test_check($timeout['status'] === 504 && $timeout['body']['error']['usage']['unpriced'] === 1
    && $dispatch('get', $widget)['body']['data']['usage']['remaining_usd'] === null
    && $dispatch('budget', $budget)['body']['data']['usage']['remaining_usd'] === 4.32,
    'Unpriced requests suppress the estimate until the balance is reset');

$beforeLayout = $db->query("SELECT widget_config FROM {$table} LIMIT 1")->fetchColumn();
$layoutResponse = $dispatch('layout', $layout);
openai_test_check($layoutResponse['status'] === 200
    && $layoutResponse['body']['data']['widget_width_class'] === dashboard_widget_width_class(3)
    && $layoutResponse['body']['data']['widget_height'] === 2
    && $dispatch('layout', $layout)['status'] === 200
    && $dispatch('layout', array_replace($layout, ['widget_width' => '5']))['status'] === 422
    && $dispatch('layout', array_replace($layout, ['widget_style' => 'custom']))['status'] === 422,
    'Appearance uses shared size and color rules and tolerates unchanged saves');
$oldLayout = $widget + ['widget_width' => '3', 'widget_style' => 'warning'];
openai_test_check($dispatch('layout', $oldLayout)['status'] === 200
    && $dispatch('layout', array_replace($layout, ['widget_height' => '3']))['status'] === 422
    && $dispatch('layout', array_replace($layout, ['widget_height' => null]))['status'] === 422,
    'Invalid heights are rejected and legacy appearance requests retain saved height');
$normalRow = dashboard_widget_normalize_row($db->query("SELECT * FROM {$table} LIMIT 1")->fetch());
openai_test_check($normalRow['widget_width'] === 3 && $normalRow['widget_height'] === 2
    && $normalRow['widget_style'] === 'warning' && $normalRow['widget_config'] === $beforeLayout,
    'Saving appearance persists width, height and color without modifying transcript');
openai_test_check($normalRow['widget_config_data'] === [], 'Ordinary widget listing excludes private chat text');
$preference = $widget + ['model_id' => 'gpt-6.2-sol'];
$transcript = $dispatch('get', $widget)['body']['data']['threads'];
openai_test_check($dispatch('model', $preference, 8)['status'] === 404
    && $dispatch('model', $widget + ['model_id' => 'unlisted-model'])['status'] === 422
    && $dispatch('model', $preference)['status'] === 200 && $dispatch('model', $preference)['status'] === 200
    && $dispatch('get', $widget)['body']['data']['model'] === 'gpt-6.2-sol',
    'The owner can persist a listed model without changing the server default');
$unavailableModel = $dispatch('send', $next, 7, static function (string $key, array $request): array {
    openai_test_check($request['model'] === 'gpt-6.2-sol', 'Chat sends use the saved Widget model');
    return ['status' => 404, 'body' => '{}'];
});
openai_test_check($unavailableModel['body']['error']['code'] === 'openai_model_unavailable'
    && $dispatch('model', $widget + ['model_id' => ''])['body']['data']['model'] === 'gpt-6-luna'
    && $dispatch('get', $widget)['body']['data']['threads'] === $transcript,
    'Unavailable models keep the transcript intact and the Widget can return to the server default');
putenv('OPENAI_API_KEY=');
openai_test_check($dispatch('get', $widget)['body']['data']['can_send'] === false && $dispatch('send', $next)['status'] === 503,
    'History stays readable when the API key is absent');
openai_test_check($dispatch('delete', $widget)['status'] === 200 && $dispatch('get', $widget)['status'] === 404
    && $db->query("SELECT widget_config FROM {$table} LIMIT 1")->fetchColumn() === '{"schema":1,"threads":[]}',
    'Deleting a GPT Widget removes access and clears its transcript');
openai_test_check($dispatch('layout', $layout)['status'] === 404, 'Appearance changes cannot target a deleted widget');


// D6-A: shared monthly gate is separate from editable credit baseline.
$monthPath = OPENAI_WIDGET_USAGE_ROOT . '/monthly-' . gmdate('Y-m') . '.json';
$ledger = openai_monthly_read($monthPath);
openai_test_check($ledger !== null && $ledger['total']['spent'] > 0 && $ledger['total']['held'] > 0
    && $ledger['total'] === $ledger['owners'][7], 'Monthly ledger tracks actual and ambiguous charges independently of balance reset');
putenv('OPENAI_API_KEY=' . $fixtureKey);
putenv('APP_OPENAI_MONTHLY_LIMIT_USD=0');
openai_test_check($dispatch('article', $article, 7, $deniedTransport)['body']['error']['code'] === 'openai_monthly_limit',
    'Zero installation budget rejects before provider I/O');
putenv('APP_OPENAI_MONTHLY_LIMIT_USD=500.00');
putenv('APP_OPENAI_OWNER_MONTHLY_LIMIT_USD=0');
openai_test_check($dispatch('article', $article, 7, $deniedTransport)['body']['error']['code'] === 'openai_monthly_limit',
    'Owner budget also rejects before provider I/O');
putenv('APP_OPENAI_OWNER_MONTHLY_LIMIT_USD=bad');
openai_test_check($dispatch('article', $article, 7, $deniedTransport)['status'] === 503,
    'Invalid configured cap fails closed');
putenv('APP_OPENAI_OWNER_MONTHLY_LIMIT_USD');
$before = openai_monthly_read($monthPath);
$overlap = static function (string $key, array $request) use ($dispatch, $article, $deniedTransport, $articleTransport): array {
    openai_test_check($dispatch('article', $article, 7, $deniedTransport)['status'] === 409,
        'Overlapping article send cannot contact provider');
    return $articleTransport($key, $request);
};
openai_test_check($dispatch('article', $article, 7, $overlap)['status'] === 200,
    'Capped request settles successful usage');
$after = openai_monthly_read($monthPath);
openai_test_check($after['total']['spent'] - $before['total']['spent'] === 3000000
    && $after['total']['held'] === $before['total']['held'], 'Successful settlement releases its reservation and records actual cost');
$before = $after;
$dispatch('article', $article, 7, static fn(): array => ['status' => 502, 'body' => '{}']);
$after = openai_monthly_read($monthPath);
openai_test_check($after['total']['held'] > $before['total']['held']
    && $after['total']['spent'] === $before['total']['spent'], 'Ambiguous non-timeout server error retains its reservation');
$before = $after;
$dispatch('article', $article, 7, static fn(): array => ['status' => 429, 'body' => '{}']);
openai_test_check(openai_monthly_read($monthPath) === $before, 'Explicit provider rejection releases reservation');
putenv('APP_OPENAI_MODEL=unpriced-custom-model');
openai_test_check($dispatch('article', array_replace($article, ['model_id' => '']), 7, $deniedTransport)['body']['error']['code'] === 'openai_model_unpriced',
    'Unknown model cannot bypass an enabled monthly cap');
putenv('APP_OPENAI_MODEL=gpt-6-luna');
putenv('APP_OPENAI_MONTHLY_LIMIT_USD');
file_put_contents($monthPath, '{"corrupt":true}');
openai_test_check($dispatch('article', $article, 7, $deniedTransport)['status'] === 503,
    'Corrupt monthly ledger fails closed before external call');


// D6-A replay, UTC boundary, cross-process locking, rate calculations.
@unlink($monthPath); // isolate new cases after the intentionally corrupt ledger fixture.
$fixedArticle = $article + ['request_id' => $newRequestId()];
openai_test_check($dispatch('article', $fixedArticle, 7, $articleTransport)['status'] === 200
    && $dispatch('article', $fixedArticle, 7, $deniedTransport)['body']['error']['code'] === 'openai_duplicate_request',
    'Identical request ID cannot bill again even after a successful article');
$unknownArticle = $article + ['request_id' => $newRequestId()];
openai_test_check($dispatch('article', $unknownArticle, 7, static fn(): array => ['status' => 0, 'timeout' => true])['status'] === 504
    && $dispatch('article', $unknownArticle, 7, $deniedTransport)['body']['error']['code'] === 'openai_duplicate_request',
    'Ambiguous result consumes request ID and prevents replay');
foreach ([null, '', 'malformed', $newRequestId(time() - 172801), $newRequestId(time() + 301)] as $badId) {
    openai_test_check($dispatch('article', array_replace($article, ['request_id' => $badId]), 7, $deniedTransport)['status'] === 422,
        'Missing, invalid or expired request ID rejected before provider');
}
$boundary = gmmktime(0, 0, 0, 1, 1, 2030);
$pricedPayload = openai_widget_request_payload([['role' => 'user', 'content' => 'month fixture']], 'gpt-6-luna');
$mock = static fn(): array => ['status' => 200, 'body' => '{"usage":{"input_tokens":1000,"output_tokens":100}}'];
$crossId = $newRequestId($boundary - 1);
$old = openai_monthly_execute(7, $fixtureKey, $pricedPayload, $mock, $crossId, $boundary - 1);
$new = openai_monthly_execute(7, $fixtureKey, $pricedPayload, $mock, $newRequestId($boundary), $boundary);
openai_test_check(!isset($old['error'], $new['error'])
    && openai_monthly_read(openai_monthly_path(OPENAI_WIDGET_USAGE_ROOT, $boundary - 1))['total']['spent'] === 150000
    && openai_monthly_read(openai_monthly_path(OPENAI_WIDGET_USAGE_ROOT, $boundary))['total']['spent'] === 150000,
    'UTC month boundary has independent ledger totals');
openai_test_check(openai_monthly_execute(7, $fixtureKey, $pricedPayload, $deniedTransport, $crossId, $boundary)['error'] === 'duplicate',
    'Request ID survives a UTC month boundary');
openai_test_check(openai_monthly_summary(7, $boundary)['month'] === '2030-01'
    && openai_monthly_summary(7, $boundary)['spent_usd'] === 0.00015,
    'Monthly display reflects the selected UTC accounting month');
foreach ($rankedModels as $id) {
    $rates = openai_usage_rates()[$id];
    $long = json_encode(['usage' => ['input_tokens' => 272001, 'output_tokens' => 100]], JSON_THROW_ON_ERROR);
    openai_test_check(openai_usage_cost($id, $long) === 2 * 272001 * $rates[0] + 150 * $rates[3],
        'Long context pricing for ' . $id);
}
openai_test_check(openai_usage_cost('gpt-6-luna', '{"prompt_cache_options":{"ttl":"12h"},"usage":{"input_tokens":1000,"output_tokens":100,"input_tokens_details":{"cache_write_tokens":100}}}') === 165000
    && openai_usage_cost('gpt-6-luna', '{"service_tier":"priority","usage":{"input_tokens":1000,"output_tokens":100}}') === null,
    '12-hour writes and nonstandard tier handled without silent underpricing');
// Separate PHP process holds the exact production lock. No network or shell interpolation.
if (function_exists('proc_open')) {
    $proc = proc_open([PHP_BINARY, '-r', '$f=fopen($argv[1],"c");flock($f,LOCK_EX);echo "ready\n";fflush(STDOUT);fgets(STDIN);', OPENAI_WIDGET_USAGE_ROOT . '/monthly.lock'],
        [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
    if (!is_resource($proc)) {
        throw new RuntimeException('Cannot start lock fixture');
    }
    try {
        stream_set_timeout($pipes[1], 5);
        openai_test_check(fgets($pipes[1]) === "ready\n", 'Independent process owns shared provider lock');
        openai_test_check(openai_monthly_execute(7, $fixtureKey, $pricedPayload, $deniedTransport, $newRequestId())['error'] === 'busy',
            'Independent process lock rejects concurrent generation before provider');
    } finally {
        fclose($pipes[0]); fclose($pipes[1]); fclose($pipes[2]); proc_close($proc);
    }
} else {
    echo "SKIP: proc_open unavailable for multiprocess fixture\n";
}


// D6-A additional checks: actual exhaustion with nonzero cap and cross-endpoint replay.
$priced = openai_widget_request_payload([['role' => 'user', 'content' => str_repeat('a', 60000)]], 'gpt-6-luna');
$isolated = gmmktime(12, 0, 0, 2, 1, 2030);
putenv('APP_OPENAI_MONTHLY_LIMIT_USD=0.01');
$costFixture = static fn(): array => ['status' => 200, 'body' => '{"usage":{"input_tokens":60000,"output_tokens":1000}}'];
$firstResult = openai_monthly_execute(7, $fixtureKey, $priced, $costFixture, $newRequestId($isolated), $isolated);
openai_test_check(!isset($firstResult['error']) && openai_monthly_summary(7, $isolated)['remaining_usd'] === 0.0035,
    'Nonzero cap deducts measured cost');
$larger = openai_widget_request_payload([['role' => 'user', 'content' => str_repeat('a', 30000)]], 'gpt-6-luna');
openai_test_check(openai_monthly_execute(7, $fixtureKey, $larger, $deniedTransport, $newRequestId($isolated), $isolated)['error'] === 'limit',
    'Nonzero cap rejects when the next reservation exceeds the remaining amount');
putenv('APP_OPENAI_MONTHLY_LIMIT_USD');
$exceptionId = $newRequestId($isolated);
try {
    openai_monthly_execute(7, $fixtureKey, $priced, static function (): array { throw new RuntimeException('fixture'); }, $exceptionId, $isolated);
    throw new LogicException('expected fixture exception');
} catch (RuntimeException $expected) {
    openai_test_check($expected->getMessage() === 'fixture', 'Mock transport interrupted after reservation');
}
openai_test_check(openai_monthly_execute(7, $fixtureKey, $priced, $deniedTransport, $exceptionId, $isolated)['error'] === 'duplicate',
    'Interrupted provider call still consumes request ID');
