<?php
declare(strict_types=1);

// Report source locations only; do not read runtime logs or print source text.
$root = dirname(__DIR__);
$files = 0;
$counts = ['error_log'=>0,'syslog'=>0,'trigger_error'=>0,'file_put_contents'=>0,'fwrite'=>0];
$raw = [];
$direct = [];
$otherWrites = [];
foreach (['app','public'] as $area) {
    $iterator = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($root . '/' . $area,
        FilesystemIterator::SKIP_DOTS));
    foreach ($iterator as $file) {
        $path = $file->getPathname();
        if (!$file->isFile() || $file->isLink() || $file->getExtension() !== 'php' || str_contains($path, '/vendor/')) {
            continue;
        }
        $relative = substr($path, strlen($root) + 1);
        $files++;
        $tokens = token_get_all(file_get_contents($path));
        $length = count($tokens);
        for ($i = 0; $i < $length; $i++) {
            $token = $tokens[$i];
            if (!is_array($token) || !in_array($token[0], [T_STRING,T_NAME_FULLY_QUALIFIED], true)) {
                continue;
            }
            $name = strtolower(ltrim($token[1], '\\'));
            if (!array_key_exists($name, $counts)) {
                continue;
            }
            $j = $i + 1;
            while ($j < $length && is_array($tokens[$j]) && in_array($tokens[$j][0], [T_WHITESPACE,T_COMMENT,T_DOC_COMMENT], true)) {
                $j++;
            }
            if (($tokens[$j] ?? null) !== '(') {
                continue;
            }
            $counts[$name]++;
            if (!in_array($name, ['error_log','syslog','trigger_error'], true)) {
                $otherWrites[$relative][$name] = ($otherWrites[$relative][$name] ?? 0) + 1;
                continue;
            }
            $depth = 1;
            $message = false;
            $server = false;
            for ($j++; $j < $length && $depth > 0; $j++) {
                $part = $tokens[$j];
                if ($part === '(') { $depth++; }
                elseif ($part === ')') { $depth--; }
                elseif (is_array($part)) {
                    if ($part[0] === T_STRING && strtolower($part[1]) === 'getmessage') { $message = true; }
                    if ($part[0] === T_VARIABLE && in_array($part[1], ['$_SERVER','$_POST','$_GET','$_COOKIE','$_REQUEST','$_FILES','$_SESSION'], true)) { $server = true; }
                }
            }
            if ($message || $server) {
                $raw[] = ['file'=>$relative,'line'=>$token[2],'sink'=>$name,'exception_message'=>$message,'superglobal'=>$server];
            }
            $direct[$relative] = ($direct[$relative] ?? 0) + 1;
        }
    }
}
ksort($direct);
ksort($otherWrites);
usort($raw, static fn(array $a,array $b): int => [$a['file'],$a['line']] <=> [$b['file'],$b['line']]);
echo 'D1_LOG_AUDIT ' . json_encode(['first_party_php_files'=>$files,'sink_counts'=>$counts,
    'explicit_error_sink_files'=>$direct,'other_write_files'=>$otherWrites,'direct_raw_candidates'=>$raw], JSON_THROW_ON_ERROR) . PHP_EOL;
// Reject direct raw messages/superglobals in first-party explicit diagnostic calls.
if ($raw !== []) {
    throw new RuntimeException('Raw exception or request superglobal in explicit log sink.');
}
// This inventory is lexical, not a proof that indirect variables or host logs are safe.
echo "PASS: D1 first-party source log inventory generated\n";
