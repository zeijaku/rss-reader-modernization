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
$lines=[];$code=0;
exec(escapeshellarg(PHP_BINARY).' '.escapeshellarg($script).' --check 2>&1',$lines,$code);
$r=json_decode(implode("\n",$lines),true,32,JSON_THROW_ON_ERROR);
if (!in_array($code,[0,2],true) || ($r['mode']??null)!=='offline' || ($r['network_checked']??null)!==false
    || ($r['cache_write_checked']??null)!==false || !is_array($r['checks']??null)
    || !array_key_exists('dom',$r['checks']) || array_key_exists('retrieved_at',$r)
    || $code!==(in_array(false,$r['checks'],true)?2:0)
    || str_contains(implode("\n",$lines),dirname(__DIR__))) {
    throw new RuntimeException('FAIL: offline preflight must be bounded, read-only and network-free.');
}
echo "PASS: offline environment report without network, writes or private paths\n";
