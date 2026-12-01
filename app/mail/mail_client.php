<?php

declare(strict_types=1);

function mail_client_available(): bool
{
    return class_exists(DirectoryTree\ImapEngine\Mailbox::class)
        && class_exists(DirectoryTree\ImapEngine\Connection\ImapConnection::class)
        && class_exists(DirectoryTree\ImapEngine\Connection\Streams\ImapStream::class);
}

/** @return array<string,mixed> */
function mail_client_tls_context_options(string $host, array $options = []): array
{
    $ssl = isset($options['ssl']) && is_array($options['ssl']) ? $options['ssl'] : [];
    $ssl['verify_peer'] = true;
    $ssl['verify_peer_name'] = true;
    $ssl['allow_self_signed'] = false;
    $ssl['peer_name'] = $host;
    if (filter_var($host, FILTER_VALIDATE_IP) === false) {
        $ssl['SNI_enabled'] = true;
        $ssl['SNI_server_name'] = $host;
    }
    $options['ssl'] = $ssl;
    return $options;
}

function mail_client_socket_address(string $transport, string $ip, int $port): string
{
    if (!in_array($transport, ['ssl', 'tcp'], true)) {
        throw new RuntimeException('Unsupported IMAP socket transport.');
    }
    if (filter_var($ip, FILTER_VALIDATE_IP) === false || $port < 1 || $port > 65535) {
        throw new RuntimeException('Invalid validated IMAP endpoint.');
    }
    $host = str_contains($ip, ':') ? '[' . $ip . ']' : $ip;
    return $transport . '://' . $host . ':' . $port;
}

/** Retrieve a message by UID across supported ImapEngine versions. */
function mail_client_find_message_by_uid(
    DirectoryTree\ImapEngine\MessageQuery $query,
    int $uid
): ?DirectoryTree\ImapEngine\MessageInterface {
    if ($uid <= 0) {
        return null;
    }
    if (enum_exists(DirectoryTree\ImapEngine\Enums\ImapFetchIdentifier::class)) {
        return $query->find($uid, DirectoryTree\ImapEngine\Enums\ImapFetchIdentifier::Uid);
    }
    return $query->find($uid);
}

/**
 * Normalize IMAP UID SEARCH tokens into the newest numeric UIDs.
 *
 * ImapEngine versions have differed in how they sort numeric-looking UID
 * strings before applying a limit. Sort them explicitly so a digit-width
 * boundary (for example 99999 -> 100000) cannot hide new messages.
 *
 * @return list<int>
 */
function mail_client_latest_uid_values(iterable $tokens, int $limit): array
{
    if ($limit < 1) {
        return [];
    }

    $uids = [];
    foreach ($tokens as $token) {
        $value = $token;
        if (is_object($token)) {
            if (!property_exists($token, 'value')) {
                continue;
            }
            $value = $token->value;
        }
        if (!is_int($value) && !is_string($value)) {
            continue;
        }
        $text = (string) $value;
        if (preg_match('/^[1-9][0-9]{0,9}$/', $text) !== 1) {
            continue;
        }
        $uid = (int) $text;
        if ($uid < 1 || $uid > 4294967295) {
            continue;
        }
        $uids[$uid] = $uid;
    }

    $uids = array_values($uids);
    rsort($uids, SORT_NUMERIC);
    return array_slice($uids, 0, $limit);
}

final class AppMailImapLimitException extends RuntimeException {}

if (class_exists(DirectoryTree\ImapEngine\Connection\Streams\ImapStream::class)) {
    final class AppMailPinnedImapStream extends DirectoryTree\ImapEngine\Connection\Streams\ImapStream
    {
        // Bound reads before ImapEngine allocates a server-declared literal.
        private int $remainingBytes;
        private const MAX_LINE_BYTES = 1048576;

        public function __construct(
            private string $expectedHost,
            private string $pinnedIp,
            private int $connectionByteLimit = 16777216,
            private int $literalByteLimit = 8388608
        ) {
            if ($connectionByteLimit < 1 || $connectionByteLimit > 100663296
                || $literalByteLimit < 1 || $literalByteLimit > min($connectionByteLimit, 83886080)) {
                throw new InvalidArgumentException('Invalid IMAP read budget.');
            }
            $this->remainingBytes = $connectionByteLimit;
        }

        public function limitLiteralBytes(int $limit): void
        {
            if ($limit < 1 || $limit > $this->literalByteLimit) {
                throw new InvalidArgumentException('Invalid IMAP literal budget.');
            }
            $this->literalByteLimit = $limit;
        }

        private function readLimitExceeded(): never
        {
            $this->close();
            throw new AppMailImapLimitException('IMAP response exceeds the read budget.');
        }

        public function read(int $length): string|false
        {
            if ($length < 0 || $length > $this->literalByteLimit || $length > $this->remainingBytes) {
                $this->readLimitExceeded();
            }
            if (!$this->opened()) {
                return false;
            }
            $data = '';
            while (strlen($data) < $length) {
                $chunk = @fread($this->stream, min(65536, $length - strlen($data)));
                // Unlike the dependency's loop, never spin on an empty timed-out read.
                if ($chunk === false || $chunk === '') {
                    $this->close();
                    throw new DirectoryTree\ImapEngine\Exceptions\ImapStreamException('Incomplete IMAP response.');
                }
                $this->remainingBytes -= strlen($chunk);
                $data .= $chunk;
            }
            return $data;
        }

        public function fgets(): string|false
        {
            if (!$this->opened()) {
                return false;
            }
            if ($this->remainingBytes === 0) {
                $this->readLimitExceeded();
            }
            $limit = min(self::MAX_LINE_BYTES, $this->remainingBytes);
            $line = @fgets($this->stream, $limit + 1);
            if ($line === false || $line === '') {
                $this->close();
                return false;
            }
            $this->remainingBytes -= strlen($line);
            if (!str_ends_with($line, "\n")) {
                if (strlen($line) >= $limit) {
                    $this->readLimitExceeded();
                }
                $this->close();
                throw new DirectoryTree\ImapEngine\Exceptions\ImapStreamException('Incomplete IMAP line.');
            }
            return $line;
        }

        // The pinned dependency's STARTTLS caller does not check its return
        // value. Fail closed here: authentication must never follow a failed
        // or incomplete TLS upgrade, even on a blocking socket.
        public function setSocketSetCrypto(bool $enabled, ?int $method): bool|int
        {
            try {
                if ($enabled && @parent::setSocketSetCrypto(true, $method) === true) {
                    return true;
                }
            } catch (Throwable) {
                // Do not propagate socket/certificate error details.
            }
            $this->close();
            throw new DirectoryTree\ImapEngine\Exceptions\ImapConnectionFailedException('IMAP TLS upgrade failed.');
        }

        public function open(string $transport, string $host, int $port, int $timeout, array $options = []): bool
        {
            if (!hash_equals($this->expectedHost, $host)) {
                throw new DirectoryTree\ImapEngine\Exceptions\ImapConnectionFailedException('IMAP hostname validation failed.');
            }

            $this->remainingBytes = $this->connectionByteLimit;
            $address = mail_client_socket_address($transport, $this->pinnedIp, $port);
            $context = stream_context_create(mail_client_tls_context_options($this->expectedHost, $options));
            $this->stream = @stream_socket_client(
                $address,
                $errno,
                $errstr,
                $timeout,
                STREAM_CLIENT_CONNECT,
                $context
            );
            if (!$this->stream) {
                throw new DirectoryTree\ImapEngine\Exceptions\ImapConnectionFailedException('Unable to connect to validated IMAP endpoint.', $errno);
            }

            // ImapEngine's timeout is used for connect(). Apply the same bounded
            // value to subsequent stream reads so a dead server cannot block the
            // request indefinitely.
            @stream_set_timeout($this->stream, $timeout);
            return true;
        }
    }
}

/**
 * Test credentials against INBOX using EXAMINE (read-only).
 *
 * @param array{host:mixed,port:mixed,encryption:mixed,username:mixed} $account
 * @param callable(string):list<string>|null $resolver
 * @return array{ok:bool,code:string}
 */
function mail_client_test_credentials(array $account, string $password, ?callable $resolver = null): array
{
    if (!mail_client_available() || !class_exists('AppMailPinnedImapStream')) {
        return ['ok' => false, 'code' => 'dependency_unavailable'];
    }
    if ($password === '' || strlen($password) > 8192 || str_contains($password, "\0")) {
        return ['ok' => false, 'code' => 'credential_unavailable'];
    }

    $target = mail_validate_target(
        $account['host'] ?? null,
        $account['port'] ?? null,
        $account['encryption'] ?? null,
        $resolver
    );
    if (!$target['ok']) {
        return ['ok' => false, 'code' => $target['error_code']];
    }
    $username = mail_account_validate_username($account['username'] ?? null);
    $authentication = ($account['authentication'] ?? 'plain') === 'oauth' ? 'oauth' : 'plain';

    foreach (array_slice($target['ips'], 0, 3) as $ip) {
        $mailbox = null;
        try {
            $mailbox = new DirectoryTree\ImapEngine\Mailbox([
                'host' => $target['host'],
                'port' => $target['port'],
                'timeout' => (int) APP_MAIL_IMAP_TIMEOUT_SECONDS,
                'debug' => false,
                'username' => $username,
                'password' => $password,
                'encryption' => $target['encryption'],
                'validate_cert' => true,
                'authentication' => $authentication,
            ]);
            $stream = new AppMailPinnedImapStream($target['host'], $ip);
            $connection = new DirectoryTree\ImapEngine\Connection\ImapConnection($stream, null);
            $mailbox->connect($connection);
            $mailbox->connection()->examine('INBOX');
            $mailbox->disconnect();
            return ['ok' => true, 'code' => 'connected'];
        } catch (Throwable $exception) {
            if ($mailbox instanceof DirectoryTree\ImapEngine\Mailbox) {
                $mailbox->disconnect();
            }
            if (is_a($exception, DirectoryTree\ImapEngine\Exceptions\ImapCommandException::class)) {
                return ['ok' => false, 'code' => 'imap_rejected'];
            }
            // Try another address from the same validated DNS answer before
            // reporting a generic connection failure.
        }
    }

    return ['ok' => false, 'code' => 'connection_failed'];
}
