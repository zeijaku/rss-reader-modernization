<?php

declare(strict_types=1);

require_once dirname(__DIR__).'/disaster.php';

function api_disaster_dispatch(string $action,int $owner,array $input,?callable $seismic=null): array
{
    if ($owner<=0) { return api_error('unauthorized','Authentication required.',401); }
    try {
        if ($action==='disaster.regions') {
            $catalog=disaster_region_catalog();
            require_once dirname(__DIR__).'/disaster_region_tree.php';
            return api_success(['regions'=>array_values($catalog['regions']),'reported_at'=>$catalog['reported_at'],
                'scopes'=>disaster_region_scopes(),'categories'=>disaster_categories(),'hierarchy'=>disaster_region_tree($catalog['regions'])]);
        }
        if (!in_array($action,['widget.disaster.create','widget.disaster.get','widget.disaster.update','widget.disaster.delete','disaster.status'],true)) {
            return api_error('unknown_action','Unknown API action.',400);
        }
        $create=$action==='widget.disaster.create';
        $id=$create ? null : api_positive_int($input,'widget_id');
        if (!$create && $id===null) { return api_validation_error('Widget IDが不正です。'); }
        $row=$create ? null : information_widget_owned_record($owner,$id,'disaster');
        if (!$create && $row===null) { return api_error('not_found','Disaster Widgetが見つかりません。',404); }
        if ($action==='widget.disaster.delete') {
            return information_widget_delete_record($owner,$id,'disaster') ? api_success(['widget_id'=>$id]) : api_error('not_found','Disaster Widgetが見つかりません。',404);
        }
        if ($action==='disaster.status') {
            $cfg=disaster_widget_normalize_config(dashboard_widget_decode_config($row['widget_config']??null));
            if ($cfg===null) return api_error('disaster_config_invalid','Disaster Widgetの設定を確認してください。',409);
            if (dashboard_widget_validate_boolean($input['force']??false)===null) return api_validation_error('更新指定が不正です。');
            require_once dirname(__DIR__).'/disaster_weather.php';
            $snapshot=($seismic??'disaster_combined_snapshot')($cfg);
            return api_success(['widget_id'=>$id,'categories'=>$cfg['categories']]+$snapshot);
        }
        if ($action==='widget.disaster.get') {
            return api_success(['widget_id'=>$id,'config'=>disaster_widget_config_from_storage($row['widget_config']??null),
                'widget_width'=>(int)$row['widget_width'],'widget_height'=>(int)$row['widget_height'],'widget_style'=>$row['widget_style']]);
        }
        $style=app_normalize_content_style($input['widget_style']??null);
        $width=dashboard_widget_validate_width($input['widget_width']??null);
        $height=dashboard_widget_validate_height($input['widget_height']??null);
        $location=$create ? dashboard_widget_validate_location($input['widget_location']??null) : 0;
        $cfg=disaster_widget_normalize_config(dashboard_widget_decode_config($input['disaster_config']??null));
        $previous=$create ? [] : disaster_widget_config_from_storage($row['widget_config']??null)['regions'];
        if ($style===null || $width===null || $height===null || $location===null || $cfg===null
            || !disaster_widget_regions_valid($cfg['regions'],$previous)) { return api_validation_error('Disaster Widgetの設定を確認してください。'); }
        if ($create) {
            $id=disaster_widget_create($owner,$location,$style,$width,$cfg,$height);
            return api_success(['widget_id'=>$id,'config'=>$cfg,'labels'=>disaster_widget_region_labels($cfg['regions'])],201);
        }
        if (!disaster_widget_update($owner,$id,$style,$width,$cfg,$height)) { return api_error('not_found','Disaster Widgetが見つかりません。',404); }
        return api_success(['widget_id'=>$id,'config'=>$cfg,'labels'=>disaster_widget_region_labels($cfg['regions'])]);
    } catch (RuntimeException | InvalidArgumentException | JsonException) {
        return api_error('disaster_unavailable','Disaster Widgetの設定を処理できません。',503);
    }
}
