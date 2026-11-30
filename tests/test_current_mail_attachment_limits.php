<?php

declare(strict_types=1);

require_once dirname(__DIR__) . '/app/mail/mail_received_attachment.php';

$failed = 0;
$check = static function (bool $ok, string $message) use (&$failed): void {
    echo ($ok ? 'PASS' : 'FAIL') . ': ' . $message . PHP_EOL;
    if (!$ok) { $failed++; }
};
foreach (['', null, '7bit', '8bit', ' BINARY '] as $encoding) {
    $max = MAIL_RECEIVED_ATTACHMENT_MAX_DOWNLOAD_BYTES;
    $check(mail_received_attachment_transfer_fits($max, $encoding), 'Identity transfer accepts exact decoded-size boundary');
    $check(!mail_received_attachment_transfer_fits($max + 1, $encoding), 'Identity transfer rejects one byte over boundary');
}
foreach (['base64', ' BASE64 ', 'quoted-printable', 'quotedprintable'] as $encoding) {
    $max = MAIL_RECEIVED_ATTACHMENT_MAX_TRANSFER_BYTES;
    $check(mail_received_attachment_transfer_fits($max, $encoding), 'Encoded transfer accepts exact transfer boundary');
    $check(!mail_received_attachment_transfer_fits($max + 1, $encoding), 'Encoded transfer rejects one byte over boundary');
}
$check(!mail_received_attachment_transfer_fits(-1, 'base64'), 'Negative transfer size rejected');
$check(mail_received_attachment_decode("YQ==\r\n", 'base64') === 'a', 'Existing base64 decoding retained');
$check(mail_received_attachment_decode('a=3Db', 'quoted-printable') === 'a=b', 'Existing quoted printable decoding retained');
$check(mail_received_attachment_decode('text', 'binary') === 'text', 'Existing identity decoding retained');
$check(mail_received_attachment_decode('text', 'unknown') === null, 'Unknown encoding remains rejected');
exit($failed === 0 ? 0 : 1);
