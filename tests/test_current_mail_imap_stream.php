<?php
declare(strict_types=1);

// Exercise the actual pinned ImapEngine from the extracted Runtime package,
// not a stub. The only input streams are local memory/files/socket pairs.
$runtime = getenv('RSS_RUNTIME_TEST_ROOT');
if (!is_string($runtime) || $runtime === '') {
    $runtime = dirname(__DIR__);
}
require $runtime . '/vendor/autoload.php';
require $runtime . '/app/mail/mail_client.php';
function d6c_imap_check(bool $ok, string $label): void {
    if (!$ok) { throw new RuntimeException($label); }
    echo "PASS: {$label}\n";
}
function d6c_imap_fixture(string $data, int $total = 16, int $literal = 8): AppMailPinnedImapStream {
    $stream = new AppMailPinnedImapStream('imap.example.test', '93.184.216.34', $total, $literal);
    $fp = fopen('php://temp', 'w+b');
    fwrite($fp, $data);
    rewind($fp);
    $property = new ReflectionProperty(DirectoryTree\ImapEngine\Connection\Streams\ImapStream::class, 'stream');
    $property->setValue($stream, $fp);
    return $stream;
}
$stream = d6c_imap_fixture("OK\r\n12345678");
d6c_imap_check($stream->fgets() === "OK\r\n" && $stream->read(8) === '12345678', 'D6-C actual ImapEngine stream accepts a bounded line/literal');
try {
    $stream->read(5);
    throw new LogicException('Budget should reject');
} catch (AppMailImapLimitException) {
    d6c_imap_check(!$stream->opened(), 'D6-C cumulative receive cap closes stream before read');
}
$stream = d6c_imap_fixture('');
try {
    $stream->read(83886081);
    throw new LogicException('Large literal should reject');
} catch (AppMailImapLimitException) {
    d6c_imap_check(!$stream->opened(), 'D6-C server-declared oversized literal rejected before allocation');
}
$stream = d6c_imap_fixture('abc');
try {
    $stream->read(8);
    throw new LogicException('Truncated literal should reject');
} catch (DirectoryTree\ImapEngine\Exceptions\ImapStreamException) {
    d6c_imap_check(!$stream->opened(), 'D6-C short/empty read terminates without spinning');
}
$stream = d6c_imap_fixture('12345678', 8, 8);
try {
    $stream->fgets();
    throw new LogicException('Overlong line should reject');
} catch (AppMailImapLimitException) {
    d6c_imap_check(!$stream->opened(), 'D6-C oversized IMAP line closes stream');
}
$stream = d6c_imap_fixture('abcd');
$stream->limitLiteralBytes(2);
try {
    $stream->read(4);
    throw new LogicException('Reduced literal budget should reject');
} catch (AppMailImapLimitException) {
    d6c_imap_check(!$stream->opened(), 'D6-C endpoint-specific literal limit cannot be bypassed');
}
$stream = d6c_imap_fixture('');
try {
    $stream->setSocketSetCrypto(false, null);
    throw new LogicException('TLS downgrade should reject');
} catch (DirectoryTree\ImapEngine\Exceptions\ImapConnectionFailedException) {
    d6c_imap_check(!$stream->opened(), 'D6-C disabling TLS fails closed');
}
$pair = stream_socket_pair(STREAM_PF_UNIX, STREAM_SOCK_STREAM, STREAM_IPPROTO_IP);
if (!is_array($pair)) { throw new RuntimeException('Local socket pair fixture unavailable'); }
$stream = new AppMailPinnedImapStream('imap.example.test', '93.184.216.34');
$property = new ReflectionProperty(DirectoryTree\ImapEngine\Connection\Streams\ImapStream::class, 'stream');
$property->setValue($stream, $pair[0]);
stream_set_timeout($pair[0], 1);
fwrite($pair[1], "not a TLS server\r\n");
fclose($pair[1]);
try {
    @$stream->setSocketSetCrypto(true, STREAM_CRYPTO_METHOD_TLS_CLIENT);
    throw new LogicException('Failed upgrade should reject');
} catch (DirectoryTree\ImapEngine\Exceptions\ImapConnectionFailedException) {
    d6c_imap_check(!$stream->opened(), 'D6-C failed STARTTLS cannot continue to authentication');
}
