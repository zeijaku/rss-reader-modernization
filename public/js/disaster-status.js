/* D3: seismic reports, not a real-time emergency notification system. */
(function($,window,document){
    'use strict';
    $(function(){
        var common=window.iGuguruInformationWidgetCommon;
        if(!common)return;
        var states=new Map(), interval=60000, cooldown=30000;
        function now(){return Date.now();}
        function time(v){
            if(!Number.isFinite(v)||v<=0)return '不明';
            try{return new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(v*1000))+' JST';}catch(e){return '不明';}
        }
        function line($p,value,cls){if(value!==null&&value!==undefined&&String(value)!=='')$('<div>').addClass(cls||'').text(String(value)).appendTo($p);}
        function sourceLink($p,url){
            if(typeof url==='string'&&/^https:\/\/www\.data\.jma\.go\.jp\/developer\/xml\/data\/[0-9]{14}_[0-9]+_[A-Z]{4}[0-9]{2}_[0-9]{6}\.xml$/.test(url)){
                $('<a>',{href:url,target:'_blank',rel:'noopener noreferrer'}).text('気象庁電文').appendTo($p);
            }
        }
        function areaLine($p,a,prior){
            var $a=$('<div>').addClass('border-top py-1 text-break').appendTo($p);
            var label=String(a.name||'地域不明')+'：'+String(a.official_name||'種別不明');
            var warning=['major_warning','warning','advisory'].includes(a.status);
            line($a,label,(warning?'fw-bold text-danger':'fw-semibold')+' small');
            if(prior)line($a,'以前の警報電文・現在の状態未確認（'+time(a.last_reported_at)+'）','small text-muted');
            if(a.height_description)line($a,'予想の高さ：'+a.height_description,'small');
            else if(Number.isFinite(a.height_m))line($a,'予想の高さ：'+a.height_m+'m','small');
            if(a.arrival_condition)line($a,'到達：'+a.arrival_condition,'small');
            else if(a.arrival_at)line($a,'到達予想：'+time(a.arrival_at),'small');
            if(a.region_context)line($a,'登録地域の所属府県に関連（沿岸の対象範囲は公式情報で確認）','small fw-semibold');
        }
        function render($card,d){
            var $body=$card.find('.disaster-seismic-status').empty();
            if(!d||!Array.isArray(d.reports)){line($body,'災害情報を取得できません。安全を示すものではありません。','information-widget-state');return;}
            if(d.data_status==='not_configured'){line($body,'地震・津波は表示対象外です。他の災害種別は開発中です。','information-widget-state');return;}
            line($body,'気象庁の最終確認電文（現在の発表状況は公式情報で確認）','small text-muted');
            if(d.data_status!=='retrieved')line($body,'一部取得失敗・古い情報を含む可能性があります。','small fw-semibold text-warning');
            if(d.limited)line($body,'取得件数に上限があり、すべての電文を確認した結果ではありません。','small text-muted');
            if(!d.reports.length)line($body,'確認できた地震・津波電文はありません。安全を示すものではありません。','information-widget-state');
            d.reports.forEach(function(r){
                var $item=$('<div>').addClass('border-top py-2 text-break').appendTo($body);
                var type=r.category==='earthquake'?'地震':r.category==='tsunami'?'津波警報・予報':'津波観測情報';
                line($item,type+'：'+String(r.title||r.code||'')+(r.info_type==='取消'?'（取消）':r.info_type==='訂正'?'（訂正）':''),'fw-semibold');
                line($item,'発表：'+time(r.reported_at)+(r.data_status==='stale'?'（取得情報が古い）':''),'small text-muted');
                if(r.info_type==='取消'){line($item,'電文の取消。警報解除や安全を意味しません。','small fw-semibold');line($item,r.body_text,'small');sourceLink($item,r.source_url);return;}
                if(r.category==='earthquake'){
                    var summary=[];
                    if(r.hypocenter)summary.push('震源：'+r.hypocenter);
                    if(Number.isFinite(r.magnitude))summary.push('M'+r.magnitude);
                    if(r.max_intensity)summary.push('最大'+r.max_intensity);
                    if(r.depth_text)summary.push('深さ：'+r.depth_text);
                    else if(Number.isFinite(r.depth_km))summary.push('深さ：'+r.depth_km+'km');
                    line($item,summary.join(' / '),'small');
                    if(r.occurred_at)line($item,'発生：'+time(r.occurred_at),'small');
                    (r.local_observations||[]).forEach(function(o){line($item,o.name+'：'+String(o.max_intensity||'震度不明'),'small fw-semibold');});
                    (r.regional_observations||[]).forEach(function(o){line($item,'所属震度区域 '+o.name+'：'+String(o.max_intensity||'震度不明')+'（市町村の震度とは異なる）','small');});
                    if(r.region_match==='unconfirmed')line($item,'全国情報・登録地域との関連未確認','small text-muted');
                    line($item,r.tsunami_comment,'small');
                }else{
                    var $details=$('<details>').appendTo($item);
                    var areas=Array.isArray(r.tsunami_areas)?r.tsunami_areas:[];
                    var prior=Array.isArray(r.prior_tsunami_areas)?r.prior_tsunami_areas:[];
                    $('<summary>').text('津波予報区 '+areas.length+'件 / 観測 '+(r.tsunami_observations||[]).length+'地点').appendTo($details);
                    if(r.category==='tsunami')$details.prop('open',true);
                    areas.slice().sort(function(a,b){return Number(!!b.region_context)-Number(!!a.region_context);}).forEach(function(a){areaLine($details,a,false);});
                    prior.forEach(function(a){areaLine($details,a,true);});
                    (r.tsunami_observations||[]).forEach(function(o){
                        var h=o.height_description||(Number.isFinite(o.height_m)?o.height_m+'m':'不明');
                        line($details,o.station_name+'：観測 '+h+(o.observed_at?' / '+time(o.observed_at):''),'small');
                    });
                    if(r.expires_at)line($item,'電文の有効期限：'+time(r.expires_at)+'（警報解除とは別）','small');
                    line($item,'全国の津波情報。登録地域外と判断して警報を除外しません。','small text-muted');
                }
                line($item,r.headline,'small');sourceLink($item,r.source_url);
            });
            line($body,'補助情報です。避難判断は気象庁・自治体等の公式情報に従ってください。','small text-muted');
        }
        function stop(el,s){s.epoch++;if(s.req&&typeof s.req.abort==='function')s.req.abort();s.req=null;$(el).find('.disaster-refresh-trigger').prop('disabled',false);}
        function load(el,s,manual){
            if(document.hidden||!el.isConnected||s.req||now()<s.next)return;
            var $card=$(el),id=String($card.attr('data-dashboard-widget-id')||'');
            if(!/^[1-9][0-9]*$/.test(id))return;
            var epoch=++s.epoch,core=window.IGuguruDashboardCore;
            s.next=now()+cooldown;
            $card.find('.disaster-refresh-trigger').prop('disabled',true);
            $card.attr('aria-busy','true');
            var $body=$card.find('.disaster-seismic-status');
            $body.find('.disaster-refresh-note').remove();
            line($body,'地震・津波情報を取得中…','small disaster-refresh-note');
            var payload={widget_id:id,force:manual?'1':'0'};
            var req=core&&typeof core.scheduleDashboardRead==='function'?core.scheduleDashboardRead('disaster.status',payload,60000,el,manual):common.apiRequest('disaster.status',payload,60000);
            s.req=req;
            req.done(function(response){
                if(epoch!==s.epoch||!el.isConnected)return;
                var d=common.responseData(response);
                if(!d||String(d.widget_id)!==id){render($card,null);return;}
                render($card,d);
            }).fail(function(xhr,status){
                if(epoch!==s.epoch||!el.isConnected||status==='abort')return;
                $body.find('.disaster-refresh-note').remove();
                line($body,'更新失敗：表示中の情報は最新ではありません。公式情報を確認してください。','small fw-semibold text-warning disaster-refresh-note');
            }).always(function(){
                if(epoch!==s.epoch)return;
                s.req=null;s.next=now()+cooldown;s.auto=now()+interval;
                $card.attr('aria-busy','false');
            });
        }
        function scan(){
            states.forEach(function(s,el){if(!el.isConnected){stop(el,s);states.delete(el);}});
            $('.disaster-card').each(function(){
                if(!states.has(this))states.set(this,{req:null,epoch:0,next:0,auto:0});
                var s=states.get(this);
                $(this).find('.disaster-refresh-trigger').prop('disabled',!!s.req||now()<s.next);
                if(!document.hidden&&now()>=s.auto)load(this,s,false);
            });
        }
        $(document).on('click.disasterStatus','.disaster-refresh-trigger',function(){var el=$(this).closest('.disaster-card')[0],s=states.get(el);if(s)load(el,s,true);});
        $(document).on('disaster:settings-changed.disasterStatus','.disaster-card',function(){
            var s=states.get(this);if(!s)return;
            stop(this,s);s.next=0;s.auto=0;
            $(this).find('.disaster-seismic-status').empty().text('設定変更後の情報は未取得です。');load(this,s,false);
        });
        $(document).on('visibilitychange.disasterStatus',function(){
            if(document.hidden){states.forEach(function(s,el){if(s.req){stop(el,s);s.auto=0;}});}
            else scan();
        });
        $(window).on('pagehide.disasterStatus',function(){states.forEach(function(s,el){if(s.req){stop(el,s);s.auto=0;}});});
        $(window).on('pageshow.disasterStatus',scan);
        scan();window.setInterval(scan,1000);
    });
}(jQuery,window,document));
