<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/app/mail/mail_target.php';
require_once dirname(__DIR__) . '/app/mail/mail_smtp_client.php';
function app_is_valid_utf8(string $value): bool { return preg_match('//u', $value) === 1; }
function app_is_public_ip(string $ip): bool { return in_array($ip, ['93.184.216.34', '93.184.216.35'], true); }
if (!mail_smtp_client_available()) { throw new RuntimeException('PHPMailer unavailable'); }

final class D6CMockMailer extends PHPMailer\PHPMailer\PHPMailer
{
    public int $sends = 0;
    public function __construct(private string $outcome) { parent::__construct(true); }
    public function smtpConnect($options = null) { return $this->outcome !== 'connect_fail'; }
    public function smtpClose() {}
    public function send() {
        $this->sends++;
        if ($this->outcome === 'exception') { throw new RuntimeException('fixture secret never returned'); }
        return $this->outcome === 'success';
    }
    public function getLastMessageID() { return '<fixture@example.test>'; }
    public function getSentMIMEMessage() { return "Subject: fixture\r\n\r\nHello"; }
}
function d6c_smtp_check(bool $ok, string $label): void {
    if (!$ok) { throw new RuntimeException($label); }
    echo "PASS: {$label}\n";
}
$account = ['host'=>'smtp.example.test','port'=>587,'encryption'=>'starttls'];
$resolver = static fn(): array => ['93.184.216.34','93.184.216.35'];
foreach (['false','exception','success','connect_fail'] as $scenario) {
    $created = [];
    $factory = static function (array $target, string $ip) use (&$created, $scenario): object {
        $mailer = new D6CMockMailer($scenario === 'connect_fail' && count($created) > 0 ? 'success' : $scenario);
        $created[] = $mailer;
        return $mailer;
    };
    $result = mail_smtp_client_send_plain_text($account, 'fixture@example.test', 'fixture-password', 'fixture@example.test', '',
        'recipient@example.test', 'fixture', 'Hello', $resolver, '<original@example.test>', [], $factory);
    $count = array_sum(array_map(static fn($mailer): int => $mailer->sends, $created));
    d6c_smtp_check($count === 1 && count($created) === ($scenario === 'connect_fail' ? 2 : 1),
        'D6-C SMTP calls send exactly once (' . $scenario . ')');
    $success = in_array($scenario, ['success','connect_fail'], true);
    d6c_smtp_check($success ? ($result['ok'] === true && $result['message_id'] === '<fixture@example.test>' && isset($result['mime_message']))
        : ($result === ['ok'=>false,'code'=>'smtp_send_failed']), 'D6-C SMTP delivery outcome is preserved without automatic resend');
    foreach ($created as $mailer) {
        d6c_smtp_check($mailer->Username === '' && $mailer->Password === '', 'D6-C SMTP password cleared after each attempt');
    }
}
