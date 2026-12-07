<?php

declare(strict_types=1);
$root=dirname(__DIR__);
require $root.'/app/common/common_conf.php';
require $root.'/app/disaster_source.php';
$dir=sys_get_temp_dir().'/jma-live-'.bin2hex(random_bytes(8));
$calls=0;$cache=new JmaXmlCache($dir,null,static function($url)use(&$calls){$calls++;$r=jma_xml_fetch($url);if($r['ok']){try{if(jma_xml_policy($url)['kind']==='feed')jma_parse_feed($r['body'],$url);else jma_detail_metadata($r['body'],$url);}catch(Throwable $e){echo 'PARSE_DIAGNOSTIC '.$e->getMessage().PHP_EOL;}}return $r;});
$seen=[];
try {
    foreach(jma_feed_names() as $name){
        $url=JMA_XML_BASE.'feed/'.$name;
        $r=$cache->get($url);
        if($r['state']!=='refreshed')throw new RuntimeException($name.' '.$r['state'].' '.$r['error_code']);
        $p=jma_parse_feed($r['body'],$url);
        printf("LIVE_FEED %s bytes=%d entries=%d source_updated_at=%s peak_bytes=%d\n",$name,strlen($r['body']),count($p['entries']),gmdate('c',$p['updated_at']),memory_get_peak_usage(true));
        foreach($p['entries'] as $e){$seen[$e['code']]??=$e['url'];}
        unset($r,$p);
    }
    foreach(['VPWS50','VPWW55','VPWW56','VPWW57','VPWW58','VPWW59','VPWW60','VPWW61','VXSE53','VFVO53','VXKO54','VTSE41','VPTW60'] as $code){
        if(!isset($seen[$code])){echo "NOT_OBSERVED $code\n";continue;}
        $r=$cache->get($seen[$code]);
        if($r['state']!=='refreshed')throw new RuntimeException($code.' '.$r['state'].' '.$r['error_code']);
        $meta=jma_detail_metadata($r['body'],$seen[$code]);
        printf("LIVE_DETAIL %s bytes=%d status=%s peak_bytes=%d\n",$code,strlen($r['body']),$meta['control_status'],memory_get_peak_usage(true));
        if($code==='VPWS50'){
            $snapshot=disaster_region_snapshot_from_report($r['body'],$seen[$code]);
            printf("LIVE_REGION_CATALOG entries=%d reported_at=%s\n",count($snapshot['regions']),$snapshot['reported_at']);
        }
        if($cache->get($seen[$code])['state']!=='hit')throw new RuntimeException('detail not reused');
        unset($r);
    }
    if(!isset($seen['VPWS50'],$seen['VXSE53']))throw new RuntimeException('required current entries unavailable');
    $n=$calls;foreach(jma_feed_names() as $name){if($cache->get(JMA_XML_BASE.'feed/'.$name)['state']!=='hit')throw new RuntimeException('cache reuse failed');}
    if($calls!==$n)throw new RuntimeException('duplicate requests');
    echo "LIVE_PASS calls=$calls cache_reuse_extra_calls=0 php_peak_bytes=".memory_get_peak_usage(true)."\n";
}finally{foreach(glob($dir.'/*')?:[] as $p)@unlink($p);@rmdir($dir);}
