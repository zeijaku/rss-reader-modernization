<?php
declare(strict_types=1);
$script=dirname(__DIR__).'/tools/traffic_rail_preflight.php';
foreach (['',' --authorized astram',' jr_west',' --authorized jr_west extra'] as $args) {
    $lines=[];$code=0;
    exec(escapeshellarg(PHP_BINARY).' '.escapeshellarg($script).$args.' 2>&1',$lines,$code);
    if ($code!==64 || !str_contains(implode("\n",$lines),'Usage:') || str_contains(implode("\n",$lines),'retrieved_at')) {
        throw new RuntimeException('FAIL: preflight must reject invalid invocation before network access.');
    }
}
echo "PASS: rail preflight rejects missing authorization, unknown provider and extra arguments\n";
