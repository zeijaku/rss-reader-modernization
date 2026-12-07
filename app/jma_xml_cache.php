<?php

declare(strict_types=1);

require_once __DIR__.'/jma_xml.php';
require_once __DIR__.'/feed/feed_cache_lock.php';

/** Shared private source cache for both widgets. No request-derived keys, paths, or force bypass. */
final class JmaXmlCache
{
    private const MAX_DETAIL_FILES=512;
    private const MAX_DETAIL_BYTES=134217728;
    private const MAX_RETRY_KEYS=1024;
    public const MAX_DAILY_BYTES=4294967296; // 4 GiB UTC-day application budget; reserve before I/O.
    private string $dir;
    private Closure $clock;
    private Closure $fetch;

    public function __construct(?string $directory=null,?callable $clock=null,?callable $fetch=null)
    {
        $this->dir=rtrim($directory??dirname(__DIR__).'/var/cache/jma','/');
        $this->clock=Closure::fromCallable($clock??'time');
        $this->fetch=Closure::fromCallable($fetch??'jma_xml_fetch');
    }

    private function now(): int { return (int)($this->clock)(); }
    private function day(int $now): int { return intdiv($now,86400)*86400; }

    private function directory(): bool
    {
        if (!str_starts_with($this->dir,'/')||str_contains($this->dir,"\0")
            || preg_match('~(?:^|/)\.{1,2}(?:/|$)~',$this->dir)) { return false; }
        $public=dirname(__DIR__).'/public';
        if ($this->dir===$public||str_starts_with($this->dir,$public.'/')) { return false; }
        $part='';
        foreach (explode('/',ltrim($this->dir,'/')) as $name) {
            if ($name==='') { return false; }
            $part.='/'.$name;
            clearstatcache(true,$part);
            if (is_link($part)||(!is_dir($part)&&!@mkdir($part,0700)&&!is_dir($part))) { return false; }
        }
        return realpath($this->dir)===$this->dir&&@chmod($this->dir,0700)&&is_writable($this->dir);
    }

    private function openRead(string $path)
    {
        clearstatcache(true,$path);
        if (is_link($path)||!is_file($path)) { return null; }
        $h=@fopen($path,'rb');
        if ($h===false) { return null; }
        $s=fstat($h);
        if ($s===false||$s['nlink']!==1||($s['mode']&0170000)!==0100000||($s['mode']&0077)!==0) {
            fclose($h);return null;
        }
        return $h;
    }

    private function atomic(string $path,string $prefix,string $body=''): bool
    {
        if (is_link($path)) { return false; }
        $tmp=@tempnam($this->dir,'.jma-');
        if (!is_string($tmp)) { return false; }
        try {
            if (dirname($tmp)!==$this->dir||!@chmod($tmp,0600)) { return false; }
            $h=@fopen($tmp,'wb');
            if ($h===false) { return false; }
            try {
                foreach ([$prefix,$body] as $data) {
                    for ($offset=0,$len=strlen($data);$offset<$len;) {
                        $n=@fwrite($h,substr($data,$offset,65536));
                        if ($n===false||$n===0) { return false; }
                        $offset+=$n;
                    }
                }
                if (!fflush($h)) { return false; }
            } finally { fclose($h); }
            return !is_link($path)&&@rename($tmp,$path);
        } finally { if (is_file($tmp)) { @unlink($tmp); } }
    }

    private function lock(string $name='refresh.lock'): ?FeedCacheLock
    {
        $path=$this->dir.'/'.$name;
        clearstatcache(true,$path);
        if (is_link($path)||(file_exists($path)&&!is_file($path))) { return null; }
        $h=@fopen($path,'c+b');
        if ($h===false) { return null; }
        $s=fstat($h);
        if ($s===false||$s['nlink']!==1||($s['mode']&0170000)!==0100000
            ||!@chmod($path,0600)||!@flock($h,LOCK_EX|LOCK_NB)) { fclose($h);return null; }
        return new FeedCacheLock($h);
    }

    private function read(string $path,string $url,array $policy,int $now): ?array
    {
        $h=$this->openRead($path);
        if ($h===null) { return null; }
        try {
            $line=fgets($h,1025);
            if (!is_string($line)||!str_ends_with($line,"\n")) { return null; }
            $m=json_decode($line,true,8);
            if (!is_array($m)||($m['schema']??null)!==1||($m['url']??null)!==$url
                ||!is_int($m['fetched_at']??null)||$m['fetched_at']<1||$m['fetched_at']>$now
                ||$now-$m['fetched_at']>$policy['retain_seconds']
                ||!is_int($m['source_updated_at']??null)||$m['source_updated_at']<1
                ||$m['source_updated_at']>$m['fetched_at']+300
                ||!is_int($m['size']??null)||$m['size']<1||$m['size']>$policy['max_bytes']
                ||!is_string($m['sha256']??null)||preg_match('/\A[0-9a-f]{64}\z/D',$m['sha256'])!==1) { return null; }
            $s=fstat($h);
            if ($s===false||$s['size']!==strlen($line)+$m['size']) { return null; }
            $body=stream_get_contents($h,$m['size']+1);
            if (!is_string($body)||strlen($body)!==$m['size']||!hash_equals($m['sha256'],hash('sha256',$body))) { return null; }
            return ['body'=>$body,'fetched_at'=>$m['fetched_at'],'source_updated_at'=>$m['source_updated_at']];
        } finally { fclose($h); }
    }

    /** Fail closed for corrupt state; all refresh attempts reserve a retry slot before network I/O. */
    private function state(int $now): ?array
    {
        $path=$this->dir.'/retry.json';
        clearstatcache(true,$path);
        if (!file_exists($path)&&!is_link($path)) { return ['schema'=>1,'host_until'=>0,'keys'=>[],'day'=>$this->day($now),'bytes'=>0]; }
        $h=$this->openRead($path);
        if ($h===null) { return null; }
        try { $raw=stream_get_contents($h,196609); } finally { fclose($h); }
        if (!is_string($raw)||strlen($raw)>196608) { return null; }
        $s=json_decode($raw,true,8);
        if (!is_array($s)||($s['schema']??null)!==1||!is_int($s['host_until']??null)||$s['host_until']<0
            ||$s['host_until']>$now+86400||!is_array($s['keys']??null)||count($s['keys'])>self::MAX_RETRY_KEYS
            ||!is_int($s['day']??null)||$s['day']<0||$s['day']>$this->day($now)||$s['day']%86400!==0
            ||!is_int($s['bytes']??null)||$s['bytes']<0||$s['bytes']>self::MAX_DAILY_BYTES) { return null; }
        if ($s['day']!==$this->day($now)) { $s['day']=$this->day($now);$s['bytes']=0; }
        foreach ($s['keys'] as $key=>$v) {
            if (!is_string($key)||preg_match('/\A(?:feed-(?:regular|extra|eqvol)(?:_l)?|detail-[0-9a-f]{64})\z/D',$key)!==1
                ||!is_array($v)||!is_int($v['until']??null)||$v['until']<0||$v['until']>$now+86400
                ||!is_int($v['failures']??null)||$v['failures']<0||$v['failures']>4) { return null; }
            // Retain failure count for at most one day after the retry interval.
            if ($v['until']<$now-86400) { unset($s['keys'][$key]); }
        }
        return $s;
    }

    private function saveState(array $state): bool
    {
        return $this->atomic($this->dir.'/retry.json',json_encode($state,JSON_THROW_ON_ERROR));
    }

    /** Called under the host lock; bounded storage for immutable detail files. */
    private function makeRoom(string $current,int $bytes,int $now): bool
    {
        $files=glob($this->dir.'/detail-*.cache',GLOB_NOSORT);
        if (!is_array($files)) { return false; }
        $keep=[];$total=0;
        foreach ($files as $path) {
            if ($path===$current) { continue; }
            clearstatcache(true,$path);
            if (is_link($path)||!is_file($path)||preg_match('/\Adetail-[0-9a-f]{64}\.cache\z/D',basename($path))!==1) { return false; }
            $mtime=filemtime($path);$size=filesize($path);
            if ($mtime===false||$size===false) { return false; }
            if ($mtime<$now-604800) { if (!@unlink($path)) { return false; }continue; }
            $keep[$path]=[$mtime,$size];$total+=$size;
        }
        uasort($keep,static fn($a,$b)=>$a[0]<=>$b[0]);
        foreach ($keep as $path=>$v) {
            if (count($keep)<self::MAX_DETAIL_FILES&&$total+$bytes<=self::MAX_DETAIL_BYTES) { break; }
            if (!@unlink($path)) { return false; }
            $total-=$v[1];unset($keep[$path]);
        }
        return count($keep)<self::MAX_DETAIL_FILES&&$total+$bytes<=self::MAX_DETAIL_BYTES;
    }

    private function result(string $state,?array $entry=null,int $retry=0,string $error=''): array
    {
        return ['state'=>$state,'body'=>$entry['body']??null,'fetched_at'=>$entry['fetched_at']??null,
            'source_updated_at'=>$entry['source_updated_at']??null,'retry_at'=>$retry,'error_code'=>$error];
    }

    /** Publish a derived region catalog only from a fetched, validated normal aggregate.
     * The common private directory, nonblocking lock and atomic writer are reused.
     */
    public function publishRegionCatalog(array $snapshot): bool
    {
        require_once __DIR__.'/disaster.php';
        $valid=disaster_validate_catalog($snapshot);
        $stamp=jma_timestamp($valid['reported_at']);
        $url=$snapshot['source_url']??null;
        if($stamp===null||$stamp>$this->now()+300||!is_string($url)
            ||(jma_xml_policy($url)['kind']??null)!=='detail'||preg_match('/_VPWS50_[0-9]{6}\.xml$/D',$url)!==1)return false;
        if(!$this->directory())return false;
        $lock=$this->lock();if($lock===null)return false;
        try{
            $old=disaster_runtime_catalog_read($this->dir);
            if($old!==null&&strtotime($old['reported_at'])>=$stamp)return true;
            $raw=json_encode($snapshot,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);
            return strlen($raw)<=524288&&$this->atomic($this->dir.'/region-catalog.json',$raw);
        }finally{$lock->release();}
    }

    /** Private, bounded acquired-evidence history. No network I/O or owner identifiers.
     * Use a separate lock so history writes cannot delay a JMA refresh. */
    public function mergeDisasterHistory(array $cfg,array $items): array
    {
        require_once __DIR__.'/disaster_display.php';
        $now=$this->now();$empty=disaster_history_merge([],$items,$now);
        if(!$this->directory())return $empty+['storage_status'=>'unavailable'];
        $key=disaster_history_key($cfg);$path=$this->dir.'/history-'.$key.'.json';
        $read=function()use($path,$key,$now): array {
            clearstatcache(true,$path);
            if(!file_exists($path)&&!is_link($path))return ['records'=>[],'status'=>'new'];
            $h=$this->openRead($path);if($h===null)return ['records'=>[],'status'=>'corrupt'];
            try{$raw=stream_get_contents($h,524289);}finally{fclose($h);}
            if(!is_string($raw)||strlen($raw)>524288)return ['records'=>[],'status'=>'corrupt'];
            try{
                $s=json_decode($raw,true,16,JSON_THROW_ON_ERROR);
                if(!is_array($s)||($s['schema']??null)!==1||($s['key']??null)!==$key
                    ||!is_array($s['records']??null)||!array_is_list($s['records'])||count($s['records'])>DISASTER_HISTORY_LIMIT
                    ||!is_string($s['sha256']??null)||!hash_equals($s['sha256'],hash('sha256',json_encode($s['records'],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE))))throw new RuntimeException('History invalid.');
                foreach($s['records'] as $r)if(!is_array($r)||!disaster_history_record_valid($r,$now))throw new RuntimeException('History record invalid.');
                return ['records'=>$s['records'],'status'=>'stored'];
            }catch(RuntimeException|JsonException|TypeError){return ['records'=>[],'status'=>'corrupt'];}
        };
        $lock=$this->lock('history.lock');
        if($lock===null){$r=$read();return disaster_history_merge($r['records'],$items,$now)+['storage_status'=>'busy'];}
        try{
            $r=$read();$merged=disaster_history_merge($r['records'],$items,$now);
            // At most 64 selections, each <=512 KiB, at most 30 days after last use.
            $files=glob($this->dir.'/history-*.json',GLOB_NOSORT);
            if(!is_array($files))return $merged+['storage_status'=>'unavailable'];
            $keep=[];
            foreach($files as $f){
                if($f===$path)continue;
                clearstatcache(true,$f);
                if(is_link($f)||!is_file($f)||preg_match('/\Ahistory-[a-f0-9]{64}\.json\z/D',basename($f))!==1)return $merged+['storage_status'=>'unavailable'];
                $mtime=filemtime($f);if($mtime===false)return $merged+['storage_status'=>'unavailable'];
                if($mtime<$now-DISASTER_HISTORY_TTL){if(!@unlink($f))return $merged+['storage_status'=>'unavailable'];continue;}
                $keep[$f]=$mtime;
            }
            asort($keep,SORT_NUMERIC);
            while(count($keep)>=64){$f=array_key_first($keep);if(!@unlink($f))return $merged+['storage_status'=>'unavailable'];unset($keep[$f]);}
            $records=$merged['records'];
            do{
                $raw=json_encode(['schema'=>1,'key'=>$key,'records'=>$records,
                    'sha256'=>hash('sha256',json_encode($records,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE))],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);
                if(strlen($raw)<=524288)break;
                array_pop($records);$merged['truncated']=true;
            }while($records!==[]);
            if(strlen($raw)>524288||!$this->atomic($path,$raw))return $merged+['storage_status'=>'unavailable'];
            $merged['records']=$records;
            return $merged+['storage_status'=>$r['status']==='corrupt'?'rebuilt':'stored'];
        }finally{$lock->release();}
    }

    /** Only fixed URLs or detail links obtained from validated Atom feeds should reach this method. */
    public function get(string $url): array
    {
        $policy=jma_xml_policy($url);
        if ($policy===null) { return $this->result('unsupported',null,0,'invalid_target'); }
        if (!$this->directory()) { return $this->result('cache_error'); }
        $key=$policy['kind'].'-'.$policy['key'];$path=$this->dir.'/'.$key.'.cache';
        $now=$this->now();
        $entry=$this->read($path,$url,$policy,$now);
        $s=$this->state($now);
        if ($s===null) { return $this->result('cache_error',$entry); }
        if ($entry!==null&&$now-$entry['fetched_at']<$policy['refresh_seconds']) { return $this->result('hit',$entry); }
        $retry=max($s['host_until'],$s['keys'][$key]['until']??0);
        if ($retry>$now) { return $this->result('backoff',$entry,$retry); }
        $lock=$this->lock();
        if ($lock===null) { return $this->result('busy',$entry); }
        try {
            unset($entry);$now=$this->now();
            $entry=$this->read($path,$url,$policy,$now);$s=$this->state($now);
            if ($s===null) { return $this->result('cache_error',$entry); }
            if ($entry!==null&&$now-$entry['fetched_at']<$policy['refresh_seconds']) { return $this->result('hit',$entry); }
            $retry=max($s['host_until'],$s['keys'][$key]['until']??0);
            if ($retry>$now) { return $this->result('backoff',$entry,$retry); }
            // A process crash retains the pessimistic reservation; a cache hit is free.
            if ($s['bytes']>self::MAX_DAILY_BYTES-$policy['max_bytes']) {
                return $this->result('budget_exhausted',$entry,$s['day']+86400,'daily_byte_limit');
            }
            $previous=$entry['source_updated_at']??null;unset($entry);
            if (!isset($s['keys'][$key])&&count($s['keys'])>=self::MAX_RETRY_KEYS) {
                // Drop only expired retry records; never bypass an active retry reservation.
                foreach ($s['keys'] as $k=>$v) { if ($v['until']<=$now) { unset($s['keys'][$k]);break; } }
                if (count($s['keys'])>=self::MAX_RETRY_KEYS) { return $this->result('cache_error'); }
            }
            $failures=min(4,($s['keys'][$key]['failures']??0)+1);
            $delay=[60,300,900,3600][$failures-1];
            $s['keys'][$key]=['until'=>$now+$delay,'failures'=>$failures];
            $s['bytes']+=$policy['max_bytes'];
            if (!$this->saveState($s)) { return $this->result('cache_error',$this->read($path,$url,$policy,$now)); }
            $response=[];$error='invalid_xml';
            try {
                $response=($this->fetch)($url);$now=$this->now();
                if (($response['ok']??false)!==true||($response['status']??null)!==200||!is_string($response['body']??null)) {
                    $error=is_string($response['error_code']??null)?$response['error_code']:'transport_error';
                    throw new RuntimeException('JMA fetch failed.');
                }
                $body=$response['body'];
                if ($policy['kind']==='feed') { $parsed=jma_parse_feed($body,$url);$stamp=$parsed['updated_at'];unset($parsed); }
                else { $stamp=jma_detail_metadata($body,$url)['updated_at']; }
                if ($stamp<1||$stamp>$now+300||($previous!==null&&$stamp<$previous)) { throw new RuntimeException('JMA timestamp invalid.'); }
                $meta=['schema'=>1,'url'=>$url,'fetched_at'=>$now,'source_updated_at'=>$stamp,'size'=>strlen($body),'sha256'=>hash('sha256',$body)];
                $prefix=json_encode($meta,JSON_THROW_ON_ERROR)."\n";
                $error='cache_write_failed';
                if (($policy['kind']==='detail'&&!$this->makeRoom($path,strlen($prefix)+strlen($body),$now))||!$this->atomic($path,$prefix,$body)) {
                    throw new RuntimeException('JMA cache write failed.');
                }
                unset($s['keys'][$key]);
                $s['bytes']-=$policy['max_bytes']-strlen($body);
                $new=['body'=>$body,'fetched_at'=>$now,'source_updated_at'=>$stamp];
                if (!$this->saveState($s)) { return $this->result('cache_error',$new,0,$error); }
                return $this->result('refreshed',$new);
            } catch (Throwable) {
                $now=$this->now();
                $status=$response['status']??0;
                if (in_array($status,[429,503],true)) {
                    $delay=max($delay,feed_retry_after_seconds($response['retry_after']??null,$now,86400)??0);
                    $s['host_until']=max($s['host_until'],$now+$delay);
                }
                $retry=$now+$delay;$s['keys'][$key]=['until'=>$retry,'failures'=>$failures];
                unset($body,$response);
                $saved=$this->saveState($s);
                return $this->result($saved?'refresh_failed':'cache_error',$this->read($path,$url,$policy,$now),$retry,$error);
            }
        } finally { $lock->release(); }
    }
}

/** Earthquake's existing public result contract remains unchanged; stale raw data is not a successful fetch. */
function jma_earthquake_cached_fetch(string $url,int $maxBytes,?JmaXmlCache $cache=null): array
{
    $cache??=new JmaXmlCache();
    $r=$cache->get($url);
    $ok=in_array($r['state'],['hit','refreshed'],true)&&is_string($r['body'])&&strlen($r['body'])<=$maxBytes;
    return ['ok'=>$ok,'url'=>$url,'status'=>$ok?200:0,'body'=>$ok?$r['body']:'',
        'error_code'=>$ok?'':($r['error_code']?:$r['state'])];
}
