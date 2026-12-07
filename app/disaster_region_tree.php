<?php
declare(strict_types=1);

/** UI-only grouping. Exact scoped keys from the official code table and website.
 * Unknown/new runtime catalog keys stay selectable under a separate group.
 * Never substitute a presentation grouping for a JMA registration code. */
function disaster_region_tree(array $catalog): array
{
    $fallback=['schema'=>1,'prefectures'=>[],'city_groups'=>[],'unmapped'=>array_keys($catalog),'data_status'=>'unavailable'];
    try{
        $raw=file_get_contents(__DIR__.'/data/disaster_jma_prefectures.json',false,null,0,262145);
        if(!is_string($raw)||strlen($raw)>262144)return $fallback;
        $data=json_decode($raw,true,8,JSON_THROW_ON_ERROR);
        if(($data['schema']??null)!==1||!is_array($data['prefectures']??null)||count($data['prefectures'])!==47||!is_array($data['city_groups']??null))return $fallback;
        $seen=[];$prefs=[];$cities=[];
        foreach($data['prefectures'] as $i=>$p){
            if(($p['id']??null)!==sprintf('%02d',$i+1)||!is_string($p['name']??null)||app_validate_text($p['name'],20,false)===null||!is_array($p['keys']??null))return $fallback;
            $keys=[];
            foreach($p['keys'] as $k){
                if(!is_string($k)||isset($seen[$k])||preg_match('/\A(office|primary|group|municipality):([0-9]{6,7})\z/D',$k,$m)!==1||!disaster_valid_region_code($m[1],$m[2]))return $fallback;
                $seen[$k]=true;
                if(!isset($catalog[$k]))continue;
                $keys[]=$k;
                $city=$data['city_groups'][$k]??null;
                // Names are presentation-only and must still match the live catalog.
                if($m[1]==='municipality'&&is_string($city)&&app_validate_text($city,30,false)!==null&&str_starts_with($catalog[$k]['name'],$city)&&$catalog[$k]['name']!==$city)$cities[$k]=$city;
            }
            $prefs[]=['id'=>$p['id'],'name'=>$p['name'],'keys'=>$keys];
        }
        $unmapped=array_values(array_diff(array_keys($catalog),array_keys($seen)));
        return ['schema'=>1,'prefectures'=>$prefs,'city_groups'=>$cities,'unmapped'=>$unmapped,'data_status'=>$unmapped===[]?'retrieved':'partial'];
    }catch(JsonException|TypeError|RuntimeException){return $fallback;}
}
