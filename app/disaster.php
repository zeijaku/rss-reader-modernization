<?php

declare(strict_types=1);

/** V1.60 D1: settings only. Region identity is scoped, never inferred from name/prefix. */
const DISASTER_MAX_REGIONS = 10;

function disaster_region_scopes(): array
{
    return ['office'=>'府県予報区等','primary'=>'一次細分区域等','group'=>'市町村等をまとめた地域等','municipality'=>'市町村等'];
}

function disaster_categories(): array
{
    return ['earthquake'=>'地震','tsunami'=>'津波','weather'=>'気象警報・注意報','landslide'=>'土砂災害',
        'flood'=>'河川氾濫','typhoon'=>'台風','volcano'=>'火山','other'=>'その他防災情報'];
}

function disaster_widget_defaults(): array
{
    return ['schema'=>1,'title'=>'Disaster','regions'=>[],'categories'=>array_keys(disaster_categories())];
}

/** Strict catalog validation shared by packaged and runtime snapshots. */
function disaster_validate_catalog(array $data): array
{
    if (($data['schema']??null)!==1||!is_array($data['regions']??null)||count($data['regions'])<2000||count($data['regions'])>5000
        ||!is_string($data['reported_at']??null)||preg_match('/\A[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:Z|[+-][0-9]{2}:[0-9]{2})\z/D',$data['reported_at'])!==1) {
        throw new RuntimeException('Region catalog invalid.');
    }
    $rows=[];$scopes=[];
    foreach ($data['regions'] as $row) {
        if (!is_array($row)||count($row)!==3||!is_string($row[0]??null)||!is_string($row[1]??null)
            ||!disaster_valid_region_code($row[0],$row[1])||!is_string($row[2]??null)||app_validate_text($row[2],100,false)===null) {
            throw new RuntimeException('Region catalog invalid.');
        }
        $key=$row[0].':'.$row[1];
        if(isset($rows[$key]))throw new RuntimeException('Duplicate region catalog entry.');
        $scopes[$row[0]]=true;
        $rows[$key]=['scope'=>$row[0],'code'=>$row[1],'name'=>$row[2]];
    }
    if(count($scopes)!==4)throw new RuntimeException('Region catalog scopes incomplete.');
    return ['reported_at'=>$data['reported_at'],'regions'=>$rows];
}

/** Only the fixed private cache location is read by the settings API. */
function disaster_runtime_catalog_read(string $dir): ?array
{
    $path=$dir.'/region-catalog.json';
    if(realpath($dir)!==$dir||is_link($path)||!is_file($path))return null;
    $h=@fopen($path,'rb');if($h===false)return null;
    try{
        $s=fstat($h);
        if($s===false||$s['nlink']!==1||($s['mode']&0170000)!==0100000||($s['mode']&0077)!==0||$s['size']>524288)return null;
        $raw=stream_get_contents($h,524289);
        if(!is_string($raw)||strlen($raw)>524288)return null;
        $data=json_decode($raw,true,8,JSON_THROW_ON_ERROR);
        if(!is_array($data))return null;
        $valid=disaster_validate_catalog($data);
        $time=strtotime($valid['reported_at']);
        if($time===false||$time>time()+300)return null;
        return $valid;
    }catch(RuntimeException|JsonException){return null;}
    finally{fclose($h);}
}

/** Catalog is a packaged baseline plus a validated, newer runtime snapshot. */
function disaster_region_catalog(): array
{
    static $catalog = null;
    if ($catalog !== null) { return $catalog; }
    $raw = file_get_contents(__DIR__.'/data/disaster_jma_regions.json', false, null, 0, 524289);
    if (!is_string($raw) || strlen($raw)>524288) { throw new RuntimeException('Region catalog unavailable.'); }
    $packaged=disaster_validate_catalog(json_decode($raw,true,8,JSON_THROW_ON_ERROR));
    $runtime=disaster_runtime_catalog_read(dirname(__DIR__).'/var/cache/jma');
    if($runtime!==null&&strtotime($runtime['reported_at'])>strtotime($packaged['reported_at']))return $catalog=$runtime;
    return $catalog=$packaged;
}

function disaster_valid_region_code(string $scope, string $code): bool
{
    return isset(disaster_region_scopes()[$scope]) && preg_match($scope==='municipality' ? '/\A[0-9]{7}\z/D' : '/\A[0-9]{6}\z/D',$code)===1;
}

function disaster_widget_normalize_config(array $config): ?array
{
    if (($config['schema']??null)!==1 || array_diff(array_keys($config),['schema','title','regions','categories'])!==[]) { return null; }
    $title=app_validate_text($config['title']??null,32,false);
    $regions=$config['regions']??null; $categories=$config['categories']??null;
    if ($title===null || !is_array($regions) || !array_is_list($regions) || count($regions)<1 || count($regions)>DISASTER_MAX_REGIONS
        || !is_array($categories) || !array_is_list($categories) || count($categories)<1 || count($categories)>count(disaster_categories())) { return null; }
    $out=[]; $seen=[];
    foreach ($regions as $r) {
        if (!is_array($r) || count($r)!==2 || !is_string($r['scope']??null) || !is_string($r['code']??null)
            || !disaster_valid_region_code($r['scope'],$r['code'])) { return null; }
        $key=$r['scope'].':'.$r['code'];
        if (isset($seen[$key])) { return null; }
        $seen[$key]=true; $out[]=['scope'=>$r['scope'],'code'=>$r['code']];
    }
    $known=disaster_categories(); $selected=[];
    foreach ($categories as $c) {
        if (!is_string($c) || !isset($known[$c]) || isset($selected[$c])) { return null; }
        $selected[$c]=true;
    }
    return ['schema'=>1,'title'=>$title,'regions'=>$out,'categories'=>array_values(array_intersect(array_keys($known),$categories))];
}

function disaster_widget_config_from_storage(mixed $raw): array
{
    return disaster_widget_normalize_config(dashboard_widget_decode_config($raw)) ?? disaster_widget_defaults();
}

/** Preserve retired codes on storage reads; reject newly submitted unknown codes. */
function disaster_widget_regions_valid(array $regions, array $previous = []): bool
{
    $catalog=disaster_region_catalog()['regions'];
    $old=[];
    foreach ($previous as $r) { $old[$r['scope'].':'.$r['code']]=true; }
    foreach ($regions as $r) {
        $key=$r['scope'].':'.$r['code'];
        if (!isset($catalog[$key]) && !isset($old[$key])) { return false; }
    }
    return $regions!==[];
}

function disaster_widget_region_labels(array $regions): array
{
    $catalog=disaster_region_catalog()['regions'];
    return array_map(static function(array $r) use ($catalog): string {
        $key=$r['scope'].':'.$r['code'];
        return isset($catalog[$key]) ? $catalog[$key]['name'].($r['scope']==='primary'?'（一次細分区域）':($r['scope']==='group'?'（広域）':'')) : '地域コード '.$r['code'].'（一覧未掲載）';
    },$regions);
}

function disaster_widget_create(int $owner,int $location,string $style,int $width,array $config,int $height=1): int
{
    $cfg=disaster_widget_normalize_config($config);
    if ($cfg===null || !disaster_widget_regions_valid($cfg['regions'])) { throw new InvalidArgumentException('Disaster settings invalid.'); }
    return information_widget_create_record($owner,$location,'disaster',$style,$width,$height,$cfg);
}

function disaster_widget_update(int $owner,int $id,string $style,int $width,array $config,int $height=1): bool
{
    $row=information_widget_owned_record($owner,$id,'disaster');
    if ($row===null) { return false; }
    $cfg=disaster_widget_normalize_config($config);
    $previous=disaster_widget_config_from_storage($row['widget_config']??null);
    if ($cfg===null || !disaster_widget_regions_valid($cfg['regions'],$previous['regions'])) { throw new InvalidArgumentException('Disaster settings invalid.'); }
    return information_widget_update_record($owner,$id,'disaster',$style,$width,$height,$cfg);
}
