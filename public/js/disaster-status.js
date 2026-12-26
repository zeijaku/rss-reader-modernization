/* D6: unified disaster evidence, priority and history; not an emergency notification system. */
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
        function renderWeather($body,w){
            if(!w||w.data_status==='not_configured')return;
            var $block=$('<div>').addClass('border-bottom pb-2 mb-2').appendTo($body);
            line($block,'気象警報・土砂災害・指定河川洪水予報','fw-semibold');
            if(w.aggregate_at)line($block,'全国集約通報：'+time(w.aggregate_at),'small text-muted');
            if(w.data_status!=='retrieved')line($block,'一部未確認・取得失敗。以前の発表が継続している可能性があります。','small fw-semibold text-warning');
            if(w.limited)line($block,'取得件数・時間の上限あり。全電文の確認ではありません。','small text-muted');
            (w.regions||[]).forEach(function(r){
                var $r=$('<div>').addClass('border-top py-1 text-break').appendTo($block);
                line($r,(r.region.name||r.region.code)+'（'+r.region.code+'）','fw-semibold small');
                if(r.data_status!=='retrieved')line($r,'発表状況未確認','small text-warning');
                if(!(r.warnings||[]).length)line($r,r.data_status==='retrieved'&&w.data_status==='retrieved'?'確認した電文に表示対象の警報・注意報なし（安全を示すものではありません）':'表示対象の発表状況は未確認','small');
                (r.warnings||[]).forEach(function(a){
                    var $a=$('<div>').addClass('ps-2 py-1').appendTo($r);
                    line($a,a.official_name+'：'+a.official_status+(a.status==='unknown'?'（状態未確認）':''),(a.status==='active'?'fw-bold text-danger':'')+' small');
                    if(a.full_status)line($a,'対象範囲：'+a.full_status,'small');
                    line($a,'発表：'+time(a.reported_at),'small text-muted');
                    sourceLink($a,a.source_url);
                });
            });
            (w.flood_reports||[]).forEach(function(r){
                var $r=$('<div>').addClass('border-top py-1 text-break').appendTo($block);
                line($r,'指定河川洪水予報：'+(r.title||'河川情報')+(r.info_type==='取消'?'（取消）':r.info_type==='訂正'?'（訂正）':''),'fw-semibold small');
                line($r,'発表：'+time(r.reported_at),'small text-muted');
                if(r.region_match==='official_municipality')line($r,'登録地域との公式コード一致','small');
                else if(r.region_match==='office_context')line($r,'登録地域の所属府県に関連（浸水範囲は公式情報を確認）','small');
                else line($r,'全国情報・登録地域との関連未確認','small text-muted');
                if(r.info_type==='取消')line($r,'電文の取消。警報解除や安全を意味しません。','small fw-semibold');
                else (r.areas||[]).forEach(function(a){line($r,a.name+'：'+a.official_name,(a.status==='reported'?'fw-bold text-danger':'')+' small');});
                line($r,r.headline,'small');sourceLink($r,r.source_url);
            });
            if((w.categories||[]).includes('flood')&&(w.flood_reports||[]).length===0)line($block,'指定河川洪水予報は確認できた電文のみ表示します。','small text-muted');
        }
        function extraMeasure(v){
            if(!v)return '';
            return v.description||(Number.isFinite(v.value)?v.value+' '+v.unit:v.condition||'');
        }
        function renderExtra($body,x){
            if(!x||x.data_status==='not_configured')return;
            var labels={typhoon:'台風',volcano:'火山',other:'その他防災情報'};
            var $block=$('<div>').addClass('border-bottom pb-2 mb-2').appendTo($body);
            line($block,'台風・火山・その他防災情報','fw-semibold');
            if(x.data_status!=='retrieved')line($block,'一部未確認・取得失敗。取得できた電文のみ表示します。','small fw-semibold text-warning');
            if(x.limited)line($block,'取得件数・時間の上限あり。全電文の確認ではありません。','small text-muted');
            (x.categories||[]).forEach(function(cat){
                if(!Object.prototype.hasOwnProperty.call(labels,cat))return;
                var $cat=$('<div>').addClass('border-top py-1 text-break').appendTo($block);
                line($cat,labels[cat],'fw-semibold small');
                var reports=(x.reports||[]).filter(function(r){return r.category===cat;});
                if(!reports.length)line($cat,'確認できた電文なし。発表なし・安全を意味しません。','small text-muted');
                reports.forEach(function(r){
                    var $r=$('<div>').addClass('border-top py-1 text-break').appendTo($cat);
                    line($r,(r.title||r.official_title||'公式電文')+(r.info_type==='取消'?'（取消）':r.info_type==='訂正'?'（訂正）':''),'small fw-semibold');
                    line($r,'発表：'+time(r.reported_at)+(r.data_status==='stale'?'（取得情報が古い）':''),'small text-muted');
                    if(r.validity==='expired')line($r,'電文の有効期限経過（警報解除とは別）','small text-warning');
                    if(r.valid_until)line($r,'有効期限：'+time(r.valid_until),'small text-muted');
                    if(r.info_type==='取消'){
                        line($r,'電文の取消。警報解除や安全を意味しません。','small fw-semibold');line($r,r.headline,'small');sourceLink($r,r.source_url);return;
                    }
                    if(r.region_match==='official_municipality')line($r,'登録地域との公式コード一致','small fw-semibold');
                    else if(r.region_match==='official_area_context')line($r,'登録地域に関連する公式地域区分（対象範囲は公式情報を確認）','small');
                    else line($r,'全国情報・登録地域との関連未確認','small text-muted');
                    if(cat==='typhoon'){
                        var points=Array.isArray(r.typhoon_points)?r.typhoon_points:[];
                        var $points=$('<details>').appendTo($r);
                        $('<summary>').text('実況・推定・予報 '+points.length+'時点').appendTo($points);
                        $points.prop('open',true);
                        points.forEach(function(p){
                            var $p=$('<div>').addClass('border-top py-1').appendTo($points);
                            line($p,p.official_type+'：'+time(p.at),'small fw-semibold');
                            line($p,[p.number?'台風番号 '+p.number:'',p.name_kana||p.name,p.class,p.size,p.intensity].filter(Boolean).join(' / '),'small');
                            line($p,p.remark,'small');
                            line($p,p.location||p.position_description||(Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)?'中心座標：'+p.latitude+'°, '+p.longitude+'°':''),'small');
                            if(p.location&&p.position_description)line($p,p.position_description,'small');
                            if(p.direction||extraMeasure(p.speed))line($p,'進行：'+[p.direction,extraMeasure(p.speed)].filter(Boolean).join(' / '),'small');
                            [['中心気圧',p.pressure],['最大風速',p.max_wind],['最大瞬間風速',p.max_gust],['予報円半径',p.forecast_radius]].forEach(function(v){var t=extraMeasure(v[1]);if(t)line($p,v[0]+'：'+t,'small');});
                        });
                        line($r,'予報円は中心位置の予想範囲です。登録地域への接近・上陸を独自判定しません。','small text-muted');
                    }else if(cat==='volcano'){
                        (r.volcanoes||[]).forEach(function(v){
                            line($r,v.name+'：'+(v.official_name||'種別不明')+(v.condition?' / '+v.condition:''),(Number.isFinite(v.alert_level)&&v.alert_level>=3?'fw-bold text-danger':'fw-semibold')+' small');
                            if(v.previous_name)line($r,'前回：'+v.previous_name,'small text-muted');
                        });
                    }else if(r.advisory_name){
                        line($r,'公式分類：'+r.advisory_name,'small fw-semibold');
                    }
                    (r.local_areas||[]).forEach(function(a){line($r,a.name+'：'+[a.official_name,a.condition].filter(Boolean).join(' / '),'small');});
                    line($r,r.headline,'small');
                    if(r.body_text){
                        var $details=$('<details>').appendTo($r);$('<summary>').text('公式本文・解説').appendTo($details);
                        $('<div>').addClass('small text-break').css('white-space','pre-wrap').text(r.body_text).appendTo($details);
                    }
                    sourceLink($r,r.source_url);
                });
            });
            line($block,'補助情報です。最新の発表・避難判断は公式情報を確認してください。','small text-muted');
            var $links=$('<div>').addClass('small').appendTo($block);
            var links={typhoon:['台風情報','https://www.jma.go.jp/bosai/map.html#contents=typhoon'],volcano:['火山情報','https://www.data.jma.go.jp/vois/data/report/volinfo/volinfo.php'],other:['南海トラフ地震関連情報','https://www.data.jma.go.jp/eew/data/nteq/index.html']};
            (x.categories||[]).forEach(function(cat){if(Object.prototype.hasOwnProperty.call(links,cat))$('<a>',{href:links[cat][1],target:'_blank',rel:'noopener noreferrer'}).addClass('me-2').text(links[cat][0]).appendTo($links);});
        }
        function renderLegacy($card,d){
            var $body=$card.find('.disaster-seismic-status').empty();
            if(!d||!Array.isArray(d.reports)){line($body,'災害情報を取得できません。安全を示すものではありません。','information-widget-state');return;}
            renderWeather($body,d.weather);
            renderExtra($body,d.extra);
            if(d.data_status==='not_configured'){line($body,'地震・津波は表示対象外です。補助情報のため、最新の発表は公式情報で確認してください。','information-widget-state');return;}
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
        var categoryNames={earthquake:'地震',tsunami:'津波',weather:'気象警報・注意報',landslide:'土砂災害',flood:'河川氾濫',typhoon:'台風',volcano:'火山',other:'その他防災情報'};
        var stateNames={reported:'発表情報',warning_reported:'警報等の発表電文',unconfirmed:'現状未確認',lifted:'解除電文',cancelled:'取消電文',expired:'有効期限経過'};
        function historyState(r){return ['lifted','cancelled','expired'].includes(r.state);}
        function sortItems(a,b){return (b.priority||0)-(a.priority||0)||(b.region_rank||0)-(a.region_rank||0)||(b.reported_at||0)-(a.reported_at||0)||String(a.revision).localeCompare(String(b.revision));}
        function validRows(rows){return (Array.isArray(rows)?rows:[]).filter(function(r){return r&&Object.prototype.hasOwnProperty.call(categoryNames,r.category)&&typeof r.revision==='string'&&Object.prototype.hasOwnProperty.call(stateNames,r.state);});}
        function renderReportDetails($target,d,r){
            var ref=r.ref||{},one,weather=d.weather||{},extra=d.extra||{};
            if(ref.kind==='seismic'&&(one=(d.reports||[])[ref.index])){
                var $wrapper=$('<div>'),$status=$('<div>').addClass('disaster-seismic-status').appendTo($wrapper);
                renderLegacy($wrapper,{reports:[one],data_status:one.data_status||'retrieved'});
                $target.append($status.children());
            }else if(ref.kind==='weather'){
                var region=(weather.regions||[])[ref.region];one=region&&(region.warnings||[])[ref.index];
                if(one)renderWeather($target,{data_status:weather.data_status,aggregate_at:weather.aggregate_at,regions:[Object.assign({},region,{warnings:[one]})],flood_reports:[],categories:[r.category]});
            }else if(ref.kind==='flood'&&(one=(weather.flood_reports||[])[ref.index])){
                renderWeather($target,{data_status:weather.data_status,regions:[],flood_reports:[one],categories:['flood']});
            }else if(ref.kind==='extra'&&(one=(extra.reports||[])[ref.index])){
                renderExtra($target,{data_status:extra.data_status,categories:[r.category],reports:[one]});
            }else line($target,'過去に取得した要約です。電文の全文は公式情報を確認してください。','small text-muted');
        }
        function displayEntry($list,d,r,openKeys){
            var $row=$('<article>').addClass('disaster-entry border rounded p-2 mb-2').attr({'data-disaster-revision':r.revision,'data-disaster-category':r.category,'data-disaster-priority':String(r.priority||1)}).appendTo($list);
            var tone=r.state==='unconfirmed'||r.stale?'unknown':historyState(r)?'history':r.priority>=4?'high':r.priority===3?'warning':r.priority===2?'attention':'info';
            var $labels=$('<div>').addClass('disaster-entry-labels').appendTo($row);
            $('<span>').addClass('disaster-pill disaster-tone-'+tone).text(stateNames[r.state]).appendTo($labels);
            if(r.priority>=3&&!historyState(r))$('<span>').addClass('disaster-pill disaster-tone-'+(r.priority>=4?'high':'warning')).text(r.priority>=4?'優先度：最優先':'優先度：高').appendTo($labels);
            $('<span>').addClass('small').text(categoryNames[r.category]).appendTo($labels);
            if(r.region_rank===2)$('<span>').addClass('disaster-pill disaster-tone-local').text('登録地域一致').appendTo($labels);
            else if(r.region_rank===1)$('<span>').addClass('disaster-pill disaster-tone-local').text('地域関連').appendTo($labels);
            else $('<span>').addClass('small text-muted').text('地域未確認').appendTo($labels);
            line($row,r.title,'fw-semibold text-break');
            if(r.summary&&r.summary!==r.title)line($row,r.summary,'small text-break');
            if(Array.isArray(r.region_labels)&&r.region_labels.length){var labels=r.region_labels.filter(function(a){return !String(r.summary||'').includes(a);});if(labels.length)line($row,labels.join(' / '),'small text-break');}
            line($row,'発表：'+time(r.reported_at)+(r.stale?'（取得状態未確認・古い情報を含む）':''),'small text-muted');
            if(r.state==='unconfirmed')line($row,'以前の警報・現在の発表状況は未確認です。解除を意味しません。','small fw-semibold');
            if(r.state==='cancelled')line($row,'電文の取消。警報解除や安全を意味しません。','small fw-semibold');
            if(r.state==='expired')line($row,'電文の有効期限経過。警報解除とは別です。','small fw-semibold');
            var $details=$('<details>').addClass('disaster-entry-details').appendTo($row);
            $('<summary>').text('詳細・公式電文').appendTo($details);
            var $detailBody=$('<div>').addClass('disaster-detail-body').appendTo($details);
            function populate(){if($details.data('rendered'))return;$details.data('rendered',true);renderReportDetails($detailBody,d,r);sourceLink($detailBody,r.source_url);}
            $details.on('toggle',function(){if(this.open)populate();});
            if(openKeys.has(r.revision)){$details.prop('open',true);populate();}
        }
        function render($card,d){
            if(!d||!d.presentation||d.presentation.schema!==1){renderLegacy($card,d);return;}
            var s=states.get($card[0]);if(!s)return;
            var p=d.presentation,h=p.history||{},superseded=new Set(h.superseded||[]),items=validRows(p.items).filter(function(r){return !superseded.has(r.revision);}),prior=validRows(h.unconfirmed),history=validRows(h.records);
            s.display=s.display||{category:'all',region:'all',tab:'current'};
            var view=s.display,$body=$card.find('.disaster-seismic-status');
            var openKeys=new Set($body.find('.disaster-entry-details[open]').map(function(){return $(this).closest('.disaster-entry').attr('data-disaster-revision');}).get());
            var openedCategories=new Set($body.find('.disaster-category[open]').map(function(){return $(this).attr('data-category');}).get());
            var healthOpen=$body.find('.disaster-source-health').prop('open')===true;
            var controlsOpen=$body.find('.disaster-controls').prop('open')===true;
            var focus=document.activeElement,focusKey=$body.has(focus).length?$(focus).attr('data-disaster-control'):null;
            $body.empty().attr('aria-live','off');
            var categories=(Array.isArray(d.categories)?d.categories:Object.keys(categoryNames)).filter(function(c){return Object.prototype.hasOwnProperty.call(categoryNames,c);});
            if(!categories.includes(view.category))view.category='all';
            var $status=$('<div>').addClass('disaster-health small').attr({'role':'status','aria-live':'polite'}).appendTo($body);
            var health=p.health||{},groups={seismic:'地震・津波',weather:'気象・河川',extra:'台風・火山・その他'};
            var categoryGroup={earthquake:'seismic',tsunami:'seismic',weather:'weather',landslide:'weather',flood:'weather',typhoon:'extra',volcano:'extra',other:'extra'};
            function incompleteCategory(c){var g=health[categoryGroup[c]];return s.failed||!g||g.status!=='retrieved'||g.limited===true;}
            var incomplete=categories.some(incompleteCategory);
            var $statusLine=$('<div>').addClass('monitor-meta').appendTo($status);
            line($statusLine,'確認：'+time(d.evaluated_at),'text-muted small');
            if(incomplete)line($statusLine,'一部未確認','monitor-chip monitor-unknown');
            line($status,'取得した電文の状況（安全を示すものではありません）','small text-muted');
            if(s.failed)line($status,'更新失敗：表示中の情報は最新ではありません。公式情報を確認してください。','fw-semibold');
            
            if(h.storage_status!=='stored')line($status,'履歴保存：'+(h.storage_status==='busy'?'他の更新処理中':h.storage_status==='rebuilt'?'破損した履歴を再生成':'利用不可')+'。過去情報が欠ける可能性があります。','fw-semibold');
            if(h.truncated)line($status,'履歴の保存上限に達しています。','text-muted');
            if(h.conflict)line($status,'同じ発表順序で異なる電文が確認されました。最新の状態は公式情報で確認してください。','fw-semibold');
            var $health=$('<details>').addClass('disaster-source-health monitor-source').prop('open',healthOpen).appendTo($status);
            if(incomplete)line($health,'一部未確認・取得失敗・取得上限あり。公式情報を確認してください。','small');
            $('<summary>').text('情報源の取得状況').prependTo($health);
            Object.keys(groups).forEach(function(k){
                var g=health[k];if(!g)return;
                line($health,groups[k]+'：'+(g.status==='retrieved'&&!g.limited?'取得済み':'一部未確認'),'fw-semibold');
                Object.keys(g.sources||{}).forEach(function(name){
                    var f=g.sources[name];line($health,name+'：'+(f.data_status==='retrieved'?'取得済み':f.data_status==='stale'?'前回データ':'未取得')+' / '+time(f.fetched_at),'small text-break');
                });
            });
            var $controls=$('<details>').addClass('disaster-controls monitor-source').prop('open',controlsOpen||view.category!=='all'||view.region!=='all').appendTo($body);
            $('<summary>').text('表示の絞り込み').appendTo($controls);
            var $filters=$('<div>').addClass('disaster-filters').appendTo($controls);
            function select(label,key,opts,value){
                var $s=$('<select>').addClass('form-select form-select-sm').attr({'aria-label':label,'data-disaster-control':key}).appendTo($filters);
                opts.forEach(function(o){$('<option>').val(o[0]).text(o[1]).appendTo($s);});$s.val(value);
                $s.on('change',function(){view[key]=String(this.value);render($card,d);});
            }
            select('災害種別','category',[['all','全カテゴリ']].concat(categories.map(function(c){return [c,categoryNames[c]];})),view.category);
            select('地域絞り込み','region',[['all','全国・登録地域優先'],['related','登録地域関連＋重要情報']],view.region);
            var $tabs=$('<div>').addClass('disaster-view-buttons').appendTo($body);
            [['current','最新・現状未確認'],['history','取得履歴']].forEach(function(t){
                $('<button>',{type:'button'}).addClass('btn btn-sm '+(view.tab===t[0]?'btn-primary':'btn-outline-secondary')).attr({'aria-pressed':String(view.tab===t[0]),'data-disaster-control':'tab-'+t[0]}).text(t[1]).on('click',function(){view.tab=t[0];render($card,d);}).appendTo($tabs);
            });
            var all=[],seen=new Set();
            if(view.tab==='current'){
                items.filter(function(r){return !historyState(r);}).concat(prior).forEach(function(r){if(!seen.has(r.revision)){seen.add(r.revision);all.push(r);}});
                all.sort(sortItems);
            }else{
                var present=new Set(items.filter(function(r){return !historyState(r);}).map(function(r){return r.revision;}));
                items.filter(historyState).concat(history.filter(function(r){return !present.has(r.revision);})).forEach(function(r){if(!seen.has(r.revision)){seen.add(r.revision);all.push(r);}});
                all.sort(function(a,b){return b.reported_at-a.reported_at||String(a.revision).localeCompare(String(b.revision));});
                line($body,'取得時に保存した履歴：最大'+(p.retention_days||30)+'日・'+(p.history_limit||120)+'件。未取得期間や削除済み記録は含みません。','small text-muted');
            }
            var visible=all.filter(function(r){
                if(view.category!=='all'&&r.category!==view.category)return false;
                // Never silently hide a potentially important report merely because region matching was unavailable.
                return view.region==='all'||r.region_rank>0||r.priority>=2||r.state==='unconfirmed'||r.state==='cancelled'||r.state==='lifted';
            });
            line($controls,visible.length+'件表示 / '+all.length+'件'+(visible.length<all.length?'（絞り込み中）':''),'small text-muted');
            var hiddenImportant=all.some(function(r){return r.priority>=3&&!visible.includes(r);});
            if(hiddenImportant)line($body,'選択外カテゴリにも重要な電文があります。全カテゴリに戻して確認してください。','small fw-semibold');
            if(view.region==='related')line($controls,'地域未確認でも注意・警報等の重要情報は残します。','small text-muted');
            var $list=$('<div>').addClass('disaster-entry-list').appendTo($body);
            if(!visible.length)line($list,'確認できた表示対象の電文はありません。安全を示すものではありません。','information-widget-state');
            if(view.tab==='history'){
                visible.forEach(function(r){displayEntry($list,d,r,openKeys);});
            }else{
                // A category summary is a count of acquired evidence, not a safety or
                // alert-level determination. Keep urgent stale evidence prominent.
                function labelRank(r){return r.priority>=4?4:r.priority===3?3:r.priority===2?2:1;}
                function tone(rank){return rank>=4?'high':rank===3?'warning':rank===2?'attention':rank===1?'info':'unknown';}
                function icon(rank){return rank>=3?'!':rank===2?'▲':rank===1?'i':'?';}
                var urgent=all.filter(function(r){return r.priority>=3;}),attention=all.filter(function(r){return r.priority===2;});
                var count=urgent.length||attention.length,rank=urgent.length?Math.max.apply(null,urgent.map(labelRank)):attention.length?2:all.length?1:0;
                var text=urgent.length?'重要な電文 '+urgent.length+'件':attention.length?'注意・関連情報 '+attention.length+'件':all.length?'発表情報 '+all.length+'件':incomplete?'発表状況未確認':'確認できた電文なし';
                var $overview=$('<div>').addClass('monitor-overview monitor-'+tone(rank)).prependTo($list);
                $('<span>').addClass('monitor-icon').attr('aria-hidden','true').text(icon(rank)).appendTo($overview);
                $('<span>').addClass('fw-semibold').text(text).appendTo($overview);
                if((urgent.length||attention.length)&&all.some(function(r){return r.stale||r.state==='unconfirmed';}))line($overview,'以前の電文・状態未確認を含む','small');
                var cats=categories.filter(function(c){return view.category==='all'||view.category===c;}).map(function(c,i){
                    var rows=visible.filter(function(r){return r.category===c;});
                    return {category:c,rows:rows,first:rows[0],order:i};
                }).sort(function(a,b){return (b.first?b.first.priority:0)-(a.first?a.first.priority:0)||(b.first?b.first.region_rank:0)-(a.first?a.first.region_rank:0)||a.order-b.order;});
                cats.forEach(function(c){
                    var rows=c.rows,highest=c.first?labelRank(c.first):0,unknown=incompleteCategory(c.category)||rows.some(function(r){return r.stale||r.state==='unconfirmed';});
                    var warnings=rows.filter(function(r){return r.state==='warning_reported'||r.state==='unconfirmed';});
                    var label=rows.length?(warnings.length?'警報・注意等 '+warnings.length+'件':'発表 '+rows.length+'件'):(unknown?'未確認':'該当電文なし');
                    if(warnings.length&&rows.length>warnings.length)label+=' / 他'+(rows.length-warnings.length);
                    var $cat=$('<details>').addClass('disaster-category monitor-row').attr('data-category',c.category).prop('open',openedCategories.has(c.category)||view.category===c.category).appendTo($list);
                    var $head=$('<summary>').addClass('monitor-heading').attr('data-disaster-control','category-'+c.category).appendTo($cat);
                    $('<span>').addClass('monitor-icon monitor-'+tone(highest)).attr('aria-hidden','true').text(icon(highest)).appendTo($head);
                    $('<span>').addClass('monitor-name').text(categoryNames[c.category]).appendTo($head);
                    $('<span>').addClass('monitor-chip monitor-'+tone(highest)).text(label).appendTo($head);
                    if(unknown&&rows.length)$('<span>').addClass('monitor-chip monitor-unknown').text('未確認含む').appendTo($head);
                    var $detail=$('<div>').addClass('monitor-detail').appendTo($cat);
                    if(!rows.length)line($detail,unknown?'発表状況は未確認です。安全を示すものではありません。':'確認範囲内に該当電文なし。安全を示すものではありません。','small text-muted');
                    rows.forEach(function(r){displayEntry($detail,d,r,openKeys);});
                });
            }
            if(view.tab==='current'&&d.weather&&Array.isArray(d.weather.regions)&&d.weather.regions.length){
                var $regions=$('<details>').addClass('disaster-region-summary').appendTo($body);
                $('<summary>').text('登録地域の気象情報確認状況').appendTo($regions);
                d.weather.regions.forEach(function(r){line($regions,(r.region.name||r.region.code)+'：'+(r.data_status==='retrieved'&&d.weather.data_status==='retrieved'?'取得済み':'未確認')+' / 電文 '+(r.warnings||[]).length+'件','small text-break');});
            }
            line($body,'避難判断は気象庁・自治体等の公式情報を確認してください。','small text-muted');
            if(focusKey)$body.find('[data-disaster-control]').filter(function(){return $(this).attr('data-disaster-control')===focusKey;}).first().trigger('focus');
        }
        var voiceSuspended=false;
        function settleVoice(s,value){
            if(s.voiceSettle)s.voiceSettle(value);
            s.voiceSettle=null;s.voiceTask=null;
        }
        function stop(el,s){
            s.epoch++;var req=s.req;s.req=null;s.voiceSnapshot=null;settleVoice(s,null);
            if(req&&typeof req.abort==='function')req.abort();
            $(el).attr('aria-busy','false').find('.disaster-refresh-trigger').prop('disabled',false);
        }
        function load(el,s,manual){
            if(voiceSuspended||document.hidden||!el.isConnected||s.req||now()<s.next)return;
            var $card=$(el),id=String($card.attr('data-dashboard-widget-id')||'');
            if(!/^[1-9][0-9]*$/.test(id))return;
            var epoch=++s.epoch,core=window.IGuguruDashboardCore,started={wall:now(),mono:window.performance.now()};
            s.voiceSnapshot=null;s.voiceTask=new Promise(function(resolve){s.voiceSettle=resolve;});
            s.next=now()+cooldown;
            $card.find('.disaster-refresh-trigger').prop('disabled',true);
            $card.attr('aria-busy','true');
            var $body=$card.find('.disaster-seismic-status');
            $body.find('.disaster-refresh-note').remove();
            line($body,'防災情報を取得中…','small disaster-refresh-note');
            var payload={widget_id:id,force:manual?'1':'0'};
            var req=core&&typeof core.scheduleDashboardRead==='function'?core.scheduleDashboardRead('disaster.status',payload,60000,el,manual):common.apiRequest('disaster.status',payload,60000);
            s.req=req;
            req.done(function(response){
                if(epoch!==s.epoch||!el.isConnected)return;
                var d=common.responseData(response);
                if(!d||String(d.widget_id)!==id){s.failed=true;if(s.snapshot)render($card,s.snapshot);else render($card,null);return;}
                s.failed=false;s.snapshot=d;
                if(!document.hidden&&!voiceSuspended)s.voiceSnapshot={data:d,started:started,epoch:epoch};
                render($card,d);
            }).fail(function(xhr,status){
                if(epoch!==s.epoch||!el.isConnected||status==='abort')return;
                s.failed=true;
                if(s.snapshot&&s.snapshot.presentation){render($card,s.snapshot);return;}
                $body.find('.disaster-refresh-note').remove();
                line($body,'更新失敗：表示中の情報は最新ではありません。公式情報を確認してください。','small fw-semibold text-warning disaster-refresh-note');
            }).always(function(){
                if(epoch!==s.epoch)return;
                s.req=null;s.next=now()+cooldown;s.auto=now()+interval;
                settleVoice(s,!s.failed&&el.isConnected&&!document.hidden&&!voiceSuspended?s.voiceSnapshot:null);
                $card.attr('aria-busy','false');
            });
        }
        function voiceCurrent(el,snapshot,signal){
            var s=states.get(el);
            return !!(!voiceSuspended&&(!document.hidden||window.IGuguruVoiceStandby?.allows?.(signal))&&el?.isConnected&&s&&!s.req&&!s.failed&&snapshot&&
                s.voiceSnapshot===snapshot&&snapshot.epoch===s.epoch&&String(snapshot.data.widget_id)===String($(el).attr('data-dashboard-widget-id')));
        }
        window.IGuguruDisasterRead=Object.freeze({
            isCurrent:voiceCurrent,
            read:function(el,signal){
                var s=states.get(el);
                if(!s||voiceSuspended||!el.isConnected)return Promise.resolve(null);
                if(document.hidden&&!window.IGuguruVoiceStandby?.allows?.(signal))return Promise.resolve(null);
                if(s.req)return s.voiceTask||Promise.resolve(null);
                if(voiceCurrent(el,s.voiceSnapshot,signal)){
                    var v=s.voiceSnapshot.data.voice,started=s.voiceSnapshot.started;
                    var elapsed=Math.max(now()-started.wall,window.performance.now()-started.mono);
                    // Reuse only within the projection recheck window; never
                    // bypass ordinary cooldown for an expired projection.
                    if(v&&Number.isSafeInteger(v.valid_until)&&Number.isSafeInteger(v.evaluated_at)&&
                        now()>=started.wall&&window.performance.now()>=started.mono&&
                        now()<v.valid_until*1000&&elapsed<(v.valid_until-v.evaluated_at)*1000-1000)return Promise.resolve(s.voiceSnapshot);
                }
                if(document.hidden||now()<s.next)return Promise.resolve(null);
                load(el,s,false);
                return s.voiceTask||Promise.resolve(s.voiceSnapshot||null);
            },
            refresh:function(el){
                var s=states.get(el);
                if(!s||voiceSuspended||document.hidden||!el.isConnected)return {kind:'unavailable'};
                if(s.req)return {kind:'joined',task:s.voiceTask};
                if(now()<s.next)return {kind:'blocked'};
                load(el,s,true);
                return s.voiceTask?{kind:'started',task:s.voiceTask}:{kind:'unavailable'};
            }
        });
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
            stop(this,s);s.next=0;s.auto=0;s.display=null;s.snapshot=null;s.failed=false;
            $(this).find('.disaster-seismic-status').empty().text('設定変更後の情報は未取得です。');load(this,s,false);
        });
        $(document).on('visibilitychange.disasterStatus',function(){
            if(document.hidden){states.forEach(function(s,el){if(s.req){stop(el,s);s.auto=0;}});}
            else scan();
        });
        $(window).on('pagehide.disasterStatus',function(){voiceSuspended=true;states.forEach(function(s,el){if(s.req){stop(el,s);s.auto=0;}else s.voiceSnapshot=null;});});
        $(window).on('pageshow.disasterStatus',function(){voiceSuspended=false;scan();});
        scan();window.setInterval(scan,1000);
    });
}(jQuery,window,document));
