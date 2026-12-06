<?php
declare(strict_types=1);

// One-shot private CLI check, never a public HTTP endpoint or a cron job.
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
ini_set('display_errors','0');
ini_set('log_errors','0');
$offline = $argc === 2 && $argv[1] === '--check';
if (!$offline && ($argc !== 3 || $argv[1] !== '--authorized' || !in_array($argv[2],['jr_west','hiroden_tram'],true))) {
    fwrite(STDERR,"Usage: php tools/traffic_rail_preflight.php --check | --authorized jr_west|hiroden_tram\n");
    fwrite(STDERR,"Run only after the selected operator permits this request; no recurring polling.\n");
    exit(64);
}
try {
    require_once dirname(__DIR__).'/app/common/common_conf.php';
    require_once dirname(__DIR__).'/app/traffic_fetch.php';
    require_once dirname(__DIR__).'/app/traffic_rail_classification.php';
    if ($offline) {
        // No outbound access, filesystem writes, credentials, or absolute
        // paths. Check the same symlink-free cache path expected at runtime.
        $dir=dirname(__DIR__).'/var/cache/traffic';
        $part='';$pathOk=str_starts_with($dir,'/');$parentWritable=false;
        foreach (explode('/',ltrim($dir,'/')) as $name) {
            if ($name==='' || is_link($part.'/'.$name)) { $pathOk=false; break; }
            $part.='/'.$name;
            if (file_exists($part) && !is_dir($part)) { $pathOk=false; break; }
            if (!is_dir($part)) {
                $parentWritable=is_writable(dirname($part));
                break;
            }
            $parentWritable=is_writable($part);
        }
        $checks=[
            'php_8_1_or_later'=>PHP_VERSION_ID>=80100,
            'curl'=>function_exists('curl_init'),
            'dom'=>class_exists(DOMDocument::class) && class_exists(DOMXPath::class),
            'libxml'=>function_exists('libxml_use_internal_errors'),
            'json'=>function_exists('json_decode'),
            'mbstring'=>function_exists('mb_check_encoding'),
            'dns_functions'=>function_exists('dns_get_record') && function_exists('gethostbynamel'),
            'file_lock'=>function_exists('flock'),
            'cache_path_no_symlink'=>$pathOk,
            'cache_parent_or_directory_writable'=>$pathOk && $parentWritable,
        ];
        echo json_encode(['mode'=>'offline','php_version'=>PHP_VERSION,'sapi'=>PHP_SAPI,'checks'=>$checks,
            'publication_enabled'=>['jr_west'=>traffic_rail_publication_enabled('jr_west'),
                'hiroden_tram'=>traffic_rail_publication_enabled('hiroden_tram')],
            'network_checked'=>false,'cache_write_checked'=>false],
            JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR).PHP_EOL;
        exit(in_array(false,$checks,true)?2:0);
    }
    $provider=$argv[2];
    $responses=[];
    foreach ($provider==='jr_west'?['rail_master','rail_status']:['rail_status'] as $feed) {
        $r=traffic_fetch_rail_candidate($provider,$feed,'app_resolve_host_ips','app_curl_single_hop');
        $responses[$feed]=$r;
        echo json_encode(['provider'=>$provider,'feed'=>$feed,'ok'=>$r['ok'],'http'=>$r['status'],
            'bytes'=>strlen($r['body']),'error_code'=>$r['error_code'],'last_modified'=>$r['last_modified'],
            'retrieved_at'=>gmdate('c')],JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR).PHP_EOL;
        if (!$r['ok']) { exit(2); }
    }
    $result=$provider==='jr_west'
        ? traffic_rail_jr_report_classification($responses['rail_master']['body'],$responses['rail_status']['body'])
        : traffic_rail_hiroden_report_classification($responses['rail_status']['body']);
    // Output fixed route IDs and normalized report states only. No raw source,
    // external notice text, URL, credentials or cache file is printed/written.
    echo json_encode(['provider'=>$provider,'publication_enabled'=>traffic_rail_publication_enabled($provider),
        'classification'=>$result,'current_service_verified'=>false],JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR).PHP_EOL;
} catch (Throwable) {
    fwrite(STDERR,"Rail preflight failed (configuration or classification error).\n");
    exit(2);
}
