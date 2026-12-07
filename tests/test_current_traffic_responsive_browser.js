'use strict';
// Exercise actual shipped Theme/CSS, the existing runtime styles, Bootstrap modal
// and Traffic renderer. Transport is fixture-only; full HTTP integration is D18.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES ? process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES + '/playwright' : 'playwright');
const root = path.resolve(__dirname,'..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const asset = file => path.join(root,'public',file);
const utility = read('public/js/utility-widgets.js');
const visualMarker = '/* V1.15-E: Information Widget smartphone / theme / height visual finalization. */';
const settingsMarker = '/* V1.58.0-D13: Traffic settings; status rendering is a separate step. */';
const commonEnd = utility.indexOf('}(jQuery, window, document));') + '}(jQuery, window, document));'.length;
assert.ok(commonEnd > 40 && utility.includes(visualMarker) && utility.includes(settingsMarker));
const common = utility.slice(0,commonEnd);
const feature = utility.slice(utility.indexOf(visualMarker));
const modals = read('app/view/dashboard_modals.php');
const modal = modals.split('<!-- Traffic Widget settings (shared create/edit) -->')[1].split('<!-- Weather Widget -->')[0];
const css = read('public/css/utility-widgets.css');
const cssMarker = '/* Traffic responsive layout:';
assert.equal(css.split(cssMarker).length,2);
const baseCss = css.slice(0,css.indexOf(cssMarker));
const patchCss = css.slice(css.indexOf(cssMarker));
const actualCard = read('app/view/dashboard_widgets.php');
assert.ok(actualCard.includes('class="information-widget-body traffic-card-body" tabindex="0" role="region"'));
const routes = Array.from({length:10},(_,i)=>({
    provider_id:'hiroden',agency_id:'001',route_id:String(i+1),
    provider_name:'広島電鉄バス',agency_name:'広島電鉄',
    label:'路線'+(i+1)+' '+ '長い日本語路線名称'.repeat(8)+' '+ 'A'.repeat(96),
    official_url:'https://www.hiroden.co.jp/traffic/info/'
}));
const now = 1796374102;
const fresh = {state:'fresh',observed_at:now,parse_complete:true};
const snapshot = {evaluated_at:now,providers:[{provider_id:'hiroden',sources:{trip_updates:fresh,alerts:fresh},cache:{}}],routes:routes.map((r,i)=>({
    ...r,status:['suspended','delayed','notice','no_abnormal_reports','unknown'][i%5],
    data_status:i%5===3?'fresh':'partial',max_delay_seconds:i%5===1?2520:null,
    notices:[{classification:'other_notice',scope:'route',impact_active:null,header:{text:'交通機関からのお知らせ'},description:{text:'長い通知本文です。'.repeat(60)+'Z'.repeat(500)}}]
}))};
// Synthetic mixed rail/bus status. No real provider responses or permissions implied.
const mixedRoutes = [
    ...routes.slice(0,4),
    ...[['sanyo_hiroshima','山陽本線（広島地区）'],['kure','呉線'],['kabe','可部線'],['geibi','芸備線']].map(([route_id,label])=>({provider_id:'jr_west',agency_id:'jr_west',route_id,label,provider_name:'JR西日本',provider_kind:'link_only',official_url:'https://trafficinfo.westjr.co.jp/'})),
    ...[['city','市内線'],['miyajima','宮島線']].map(([route_id,label])=>({provider_id:'hiroden_tram',agency_id:'hiroden_tram',route_id,label,provider_name:'広島電鉄 電車',provider_kind:'link_only',official_url:'https://www.hiroden.co.jp/traffic/info/'}))
];
const mixedSnapshot = {
    evaluated_at:now,
    providers:[...snapshot.providers,
        {provider_id:'jr_west',sources:{rail_status:fresh},cache:{rail_master:{state:'hit',cached_at:now-60},rail_status:{state:'hit',cached_at:now}}},
        {provider_id:'hiroden_tram',sources:{rail_status:{state:'fetch_failed',observed_at:null}},cache:{rail_status:{state:'backoff',cached_at:now-1000}}}
    ],
    routes:[...snapshot.routes.slice(0,4),
        ...mixedRoutes.slice(4).map((r,i)=>({...r,
            status:['delayed','suspended','no_abnormal_reports','unknown','unknown','unknown'][i],
            data_status:['partial','partial','fresh','no_data','error','error'][i],notices:[]}))
    ]
};
// Publication-only fixtures preserve current status unknown, unlike the
// synthetic verified-observation cases above. Reverse rail order to exercise
// a real changed selection/read instead of repainting stale data.
const publicationRoutes=[...mixedRoutes.slice(0,4),...mixedRoutes.slice(4).reverse()];
const publicationSnapshot={
    evaluated_at:now,
    providers:[...snapshot.providers,
        {provider_id:'jr_west',sources:{rail_status:{state:'missing_timestamp',observed_at:null}},cache:{rail_master:{state:'hit',cached_at:now-60},rail_status:{state:'hit',cached_at:now}}},
        {provider_id:'hiroden_tram',sources:{rail_status:{state:'missing_timestamp',observed_at:null}},cache:{rail_status:{state:'refreshed',cached_at:now}}}],
    routes:[...snapshot.routes.slice(0,4),...publicationRoutes.slice(4).map(r=>({...r,status:'unknown',data_status:'error',notices:[],
        rail_report:{status:r.provider_id==='hiroden_tram'?'delayed':r.route_id==='sanyo_hiroshima'?'cancellation_reported':r.route_id==='kure'?'delayed':r.route_id==='kabe'?'suspended':'not_listed',
            retrieved_at:now,bulletin_updated_at:r.provider_id==='hiroden_tram'?now-172800:null,current_verified:false,
            scope:r.route_id==='miyajima'?'section':r.route_id==='city'?'full_system':null}
    }))]
};
const themes = ['bootstrap','bootstrap-yeti','bootstrap-minty','bootstrap-flatly','bootstrap-journal','bootstrap-sketchy','bootstrap-solar','bootstrap-slate'];
const viewports = [{width:320,height:568},{width:390,height:844},{width:820,height:900},{width:1280,height:800},{width:667,height:375}];
function card(id,kind='traffic') {
    const traffic = kind==='traffic';
    return '<section class="col-12 col-md-6 col-lg-3 dashboard-widget information-widget-card '+kind+'-card" data-dashboard-widget-id="'+id+'" data-widget-width="1" data-widget-height="1"><div class="information-widget-inner"><div class="text-bg-info information-widget-header"><button type="button" class="btn btn-link widget-drag-handle" aria-label="移動">≡</button><small class="information-widget-title widget-title-text">長い見出しのタイトル交通運行情報</small><button type="button" class="btn btn-link information-widget-action '+(traffic?'traffic-widget-edit-trigger':'')+'" '+(traffic?'data-traffic-edit-id="'+id+'" data-bs-toggle="modal" data-bs-target="#registerTrafficWidget"':'')+'>E</button><button type="button" class="btn btn-link information-widget-action '+(traffic?'traffic-refresh-trigger':'')+'">R</button></div><div class="information-widget-body '+(traffic?'traffic-card-body':'weather-card-body')+'" tabindex="0" role="region" aria-live="polite">'+(traffic?'':'既存Widget')+'</div></div></section>';
}
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.GAME_TEST_CHROME||chromium.executablePath(),headless:true,args:['--no-sandbox']});
    let layouts=0, modalChecks=0, mixedChecks=0, publicationChecks=0;
    try {
        for(const theme of themes) {
            const page=await browser.newPage({viewport:viewports[0],reducedMotion:'reduce'});
            const errors=[];page.on('pageerror',e=>errors.push(e.message));
            // No live network, including Bootswatch web fonts.
            await page.route('**/*',route=>route.abort());
            await page.setContent('<!doctype html><html lang="ja"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main id="main-content" class="igcontainer container-fluid" data-dashboard-current-tab="0" data-dashboard-theme="'+theme+'"><div class="row content-grid feed-grid dashboard-grid">'+card(1)+card(2)+card(3,'weather')+'</div></main>'+modal+'</body></html>');
            await page.addStyleTag({content:read('public/css/'+theme+'-5.3.8.min.css').replace(/@import[^;]+;/g,'')});
            await page.addStyleTag({path:asset('css/dashboard.css')});
            await page.addStyleTag({content:baseCss});
            await page.addStyleTag({path:asset('css/dashboard-card-wheel.css')});
            await page.addScriptTag({path:asset('js/jquery-3.7.1.min.js')});
            await page.addScriptTag({path:asset('js/bootstrap.bundle-5.3.8.min.js')});
            await page.addScriptTag({content:common});
            // The common installer is idempotent. Complete it before the
            // visual finalizer so their cascade order matches the dashboard.
            await page.evaluate(()=>window.iGuguruInformationWidgetCommon.installStyles());
            await page.evaluate(({routes,snapshot})=>{
                const display = compact=>({compact,show_updated_at:true,show_official_links:true});
                const config = compact=>({routes,display:display(compact)});
                $('.traffic-card').each(function(i){$(this).attr('data-traffic-config',JSON.stringify(config(i===1)));});
                const reply=data=>$.Deferred().resolve({ok:true,data}).promise({abort(){}});
                window.trafficReads=0;
                window.IGuguruDashboardCore={scheduleDashboardRead:(_action,payload)=>{trafficReads++;return reply({...window.railMixedSnapshot || snapshot,widget_id:Number(payload.widget_id)});}};
                window.iGuguruInformationWidgetCommon.apiRequest=(action,payload)=>{
                    if(action==='widget.traffic.get') return reply({widget_id:1,config:{schema:1,title:'交通情報',...config(false)},widget_width:1,widget_height:1,widget_style:'info'});
                    if(action==='traffic.providers') return reply({providers:[{provider_id:'hiroden',name:'広島電鉄バス',kind:'gtfs',official_url:'https://www.hiroden.co.jp/traffic/info/'},{provider_id:'jr_west',name:'JR西日本',kind:'link_only',official_url:'https://trafficinfo.westjr.co.jp/'},{provider_id:'hiroden_tram',name:'広島電鉄 電車',kind:'link_only'},{provider_id:'astram',name:'アストラムライン',kind:'link_only'}]});
                    if(action==='traffic.routes') {const rows=payload.provider_id==='hiroden'?routes:[{provider_id:payload.provider_id,agency_id:payload.provider_id,route_id:'main',label:'公式リンク対象'}];return reply({routes:rows,page:1,total:rows.length,has_more:false});}
                    if(action==='widget.traffic.update') return reply({widget_id:Number(payload.widget_id),config:JSON.parse(payload.traffic_config)});
                    throw Error('Unexpected fixture action '+action);
                };
            },{routes,snapshot});
            await page.addScriptTag({content:feature});
            await page.waitForFunction(()=>document.querySelectorAll('.traffic-route').length===20 &&
                ['v115d-information-widget-styles','v115e-information-widget-visual-styles'].every(id=>{
                    const style=document.getElementById(id);
                    return style && style.sheet && style.sheet.cssRules.length>0;
                }));
            const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
            // Compare stable styles, not the intermediate state of ready handlers.
            const sibling=()=>page.evaluate(()=>{
                const el=document.querySelector('.weather-card .information-widget-body'), s=getComputedStyle(el);
                return [s.color,s.padding,s.overflowY,s.maxHeight,s.fontSize];
            });
            await settle();
            const before=await sibling();
            await settle();
            assert.deepEqual(await sibling(),before,theme+' sibling baseline stable');
            const patch=await page.addStyleTag({content:patchCss});
            // Test each selector in the actual CSSOM, including media rules,
            // against the existing sibling and all its descendants.
            const matched=await patch.evaluate(style=>{
                const weather=document.querySelector('.weather-card');
                const nodes=[weather,...weather.querySelectorAll('*')];
                const hits=[];
                function walk(rules){
                    for(const rule of rules){
                        if(rule.selectorText && nodes.some(el=>el.matches(rule.selectorText))){hits.push(rule.selectorText);}
                        if(rule.cssRules){walk(rule.cssRules);}
                    }
                }
                walk(style.sheet.cssRules);return hits;
            });
            assert.deepEqual(matched,[],theme+' Traffic CSS selectors must not match sibling');
            await settle();
            assert.deepEqual(await sibling(),before,theme+' sibling styles unchanged');
            console.log('PASS: Traffic responsive '+theme+' stable shared CSS and sibling isolation');
            for(const viewport of viewports) {
                await page.setViewportSize(viewport);
                for(const width of [1,2,3,4]) for(const height of [1,2]) {
                    // Commit the settings as actual HTML attributes before measuring
                    // the next rendered frame; never change the expected dimensions.
                    await page.evaluate(async ({width,height})=>{
                        document.querySelectorAll('.traffic-card').forEach(c=>{
                            c.setAttribute('data-widget-width',String(width));
                            c.setAttribute('data-widget-height',String(height));
                        });
                        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
                    },{width,height});
                    const result=await page.evaluate(({width,height})=>{
                        const grid=document.querySelector('.dashboard-grid');
                        const cards=[...grid.querySelectorAll('.traffic-card')];
                        const columns=getComputedStyle(grid).gridTemplateColumns.split(' ').length;
                        const gap=parseFloat(getComputedStyle(grid).columnGap);
                        const expected=(grid.clientWidth-(columns-1)*gap)/columns*Math.min(width,columns)+gap*(Math.min(width,columns)-1);
                        function lum(rgb){const a=rgb.match(/[\d.]+/g).slice(0,3).map(Number).map(n=>{const x=n/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;});return .2126*a[0]+.7152*a[1]+.0722*a[2];}
                        return cards.map((card,i)=>{
                            const inner=card.querySelector('.information-widget-inner'), body=card.querySelector('.traffic-card-body'), header=card.querySelector('.information-widget-header');
                            const br=body.getBoundingClientRect(), hr=header.getBoundingClientRect(), ir=inner.getBoundingClientRect();
                            const buttons=[...header.querySelectorAll('button:not(.widget-drag-handle)')].map(e=>e.getBoundingClientRect());
                            const badges=[...body.querySelectorAll('.badge')];
                            const contrast=Math.min(...badges.map(b=>{const s=getComputedStyle(b);const a=lum(s.color),c=lum(s.backgroundColor);return (Math.max(a,c)+.05)/(Math.min(a,c)+.05);}));
                            const wrap=[...body.querySelectorAll('.traffic-route,.traffic-notice-text,.traffic-route summary')].filter(e=>e.getClientRects().length&&e.clientWidth>0).every(e=>e.scrollWidth<=e.clientWidth+2);
                            const needsScroll=body.scrollHeight>body.clientHeight+2;body.scrollTop=body.scrollHeight;const reached=needsScroll?Math.abs(body.scrollHeight-body.clientHeight-body.scrollTop)<=2&&body.scrollTop>0:body.scrollTop<=2;body.scrollTop=0;
                            const target=innerWidth<768?Math.min(height===1?320:648,innerHeight*.75):(height===1?320:648);
                            return {mode:i===0?'normal':'compact',count:body.querySelectorAll('.traffic-route').length,
                                grid:Math.abs(card.getBoundingClientRect().width-expected)<3,
                                height:Math.abs(ir.height-target)<3,measuredHeight:ir.height,targetHeight:target,
                                computedHeight:getComputedStyle(inner).height,computedMaxHeight:getComputedStyle(inner).maxHeight,
                                heightSetting:card.dataset.widgetHeight,viewportHeight:innerHeight,
                                doubleHeightSelector:inner.matches('#main-content .dashboard-grid > .traffic-card[data-widget-height="2"] > .information-widget-inner'),
                                cardHeight:card.getBoundingClientRect().height,inlineHeight:inner.style.height,
                                header:hr.height>=43 && buttons.every(r=>r.height>=43 && r.width>=(innerWidth<576?43:35) && r.left>=hr.left-1 && r.right<=hr.right+1),
                                bounded:br.height>0 && body.scrollWidth<=body.clientWidth+2 && reached && wrap,needsScroll,reached,wrap,bodyWidth:body.clientWidth,bodyScrollWidth:body.scrollWidth,
                                contrast,details:[...body.querySelectorAll('.traffic-route,.traffic-source-health')].every(d=>!d.open)&&[...body.querySelectorAll('.traffic-route .monitor-detail details')].every(d=>d.open===(i===0)),
                                focus:body.tabIndex===0};
                        });
                    },{width,height});
                    for(const v of result){
                        const label=theme+'/'+viewport.width+'x'+viewport.height+'/'+width+'x'+height+'/'+v.mode;
                        assert.ok(v.count===10&&v.grid&&v.height&&v.doubleHeightSelector===(height===2)&&v.header&&v.bounded&&v.contrast>=4.5&&v.details&&v.focus,label+' '+JSON.stringify(v));
                        layouts++;
                    }
                }
                // An expanded long notice must still be reachable with vertical
                // scrolling; a collapsed list that fits need not scroll.
                const firstRoute=page.locator('.traffic-card').first().locator('.traffic-route[data-route-index="0"]');
                await firstRoute.locator(':scope > summary').click();
                assert.equal(await firstRoute.evaluate(e=>e.open),true);
                const expanded=await firstRoute.evaluate(e=>{
                    const body=e.closest('.traffic-card-body');body.scrollTop=body.scrollHeight;
                    const reached=body.scrollHeight>body.clientHeight&&Math.abs(body.scrollHeight-body.clientHeight-body.scrollTop)<=2;
                    const noOverflow=body.scrollWidth<=body.clientWidth+2;body.scrollTop=0;
                    return {reached,noOverflow};
                });
                assert.ok(expanded.reached&&expanded.noOverflow,theme+'/'+viewport.width+' expanded '+JSON.stringify(expanded));
                await firstRoute.locator(':scope > summary').click();
                await page.locator('.traffic-widget-edit-trigger').first().click();
                await page.waitForFunction(()=>document.querySelectorAll('#trafficSelectedRoutes .list-group-item').length===10 && document.querySelector('#registerTrafficWidget').classList.contains('show'));
                const geometry=await page.evaluate(()=>{
                    const m=document.querySelector('#registerTrafficWidget'), d=m.querySelector('.modal-content'), b=m.querySelector('.modal-body'), f=m.querySelector('.modal-footer');
                    const fr=f.getBoundingClientRect(), dr=d.getBoundingClientRect();
                    const buttons=[...f.querySelectorAll('button')].filter(e=>!e.hidden);
                    const ok=dr.left>=-1&&dr.right<=innerWidth+1&&fr.bottom<=innerHeight+1&&fr.top>=0&&buttons.every(e=>{const r=e.getBoundingClientRect();return r.height>=43&&r.left>=dr.left-1&&r.right<=dr.right+1;});
                    b.scrollTop=b.scrollHeight; const reached=b.scrollTop>0&&Math.abs(b.scrollHeight-b.clientHeight-b.scrollTop)<=2;
                    const list=document.querySelector('#trafficRouteOptions'), items=[...list.querySelectorAll('button')];
                    const candidateWrap=items.every((e,i)=>e.clientHeight>=42&&e.scrollHeight<=e.clientHeight+2&&e.scrollWidth<=e.clientWidth+2&&(i===0||items[i-1].getBoundingClientRect().bottom<=e.getBoundingClientRect().top+1));
                    return {ok,reached,noOverflow:b.scrollWidth<=b.clientWidth+2,options:items.length,selected:document.querySelectorAll('#trafficSelectedRoutes button').length,candidateWrap,candidateScroll:list.scrollHeight>list.clientHeight};
                });
                assert.ok(geometry.ok&&geometry.reached&&geometry.noOverflow&&geometry.options===10&&geometry.selected===10&&geometry.candidateWrap&&geometry.candidateScroll,theme+'/'+viewport.width+' modal '+JSON.stringify(geometry));
                await page.locator('#trafficSelectedRoutes button').last().click();
                assert.equal(await page.locator('#trafficSelectedRoutes button').count(),9);
                await page.locator('#trafficRouteOptions button[aria-pressed="false"]').first().click();
                assert.equal(await page.locator('#trafficSelectedRoutes button').count(),10);
                await page.locator('#registerTrafficWidget .modal-footer [data-bs-dismiss="modal"]').click();
                await page.waitForFunction(()=>!document.querySelector('#registerTrafficWidget').classList.contains('show')&&getComputedStyle(document.querySelector('#registerTrafficWidget')).display==='none');
                modalChecks++;
            }
            // Real Bootstrap modal submit: edit one card without navigation, sibling changes or another status fetch.
            await page.locator('.traffic-widget-edit-trigger').first().click();
            await page.waitForFunction(()=>$('#trafficProvider option').length===5 && $('#trafficSelectedRoutes button').length===10);
            assert.equal(await page.locator('#trafficProvider option').filter({hasText:'自動取得未対応'}).count(),3);
            await page.locator('#trafficProvider').selectOption('jr_west');
            assert.ok((await page.locator('#trafficCatalogState').textContent()).includes('公式リンクのみ利用可能'));
            await page.locator('#trafficProvider').selectOption('hiroden');
            const beforeEdit=await page.evaluate(()=>({reads:trafficReads,sibling:$('.traffic-card').eq(1).attr('data-traffic-config'),weather:$('.weather-card').text()}));
            await page.locator('#trafficTitle').fill('更新済み');
            await page.locator('#trafficWidth').selectOption('2');
            await page.locator('#trafficHeight').selectOption('1');
            await page.locator('#trafficStyle').selectOption('success');
            // Sketchy renders the checkbox through its associated label; exercise that real user action.
            await page.locator('label[for="trafficCompact"]').click();
            assert.equal(await page.locator('#trafficCompact').isChecked(),true);
            await page.locator('#registerTrafficWidget button[type=submit]').click();
            await page.waitForFunction(()=>!$('#registerTrafficWidget').hasClass('show') && $('.traffic-card').first().find('.information-widget-title').text()==='更新済み');
            assert.ok(await page.evaluate(b=>trafficReads===b.reads && $('.traffic-card').eq(1).attr('data-traffic-config')===b.sibling && $('.weather-card').text()===b.weather && $('.traffic-card').first().attr('data-widget-width')==='2' && $('.traffic-card').first().attr('data-widget-height')==='1' && $('.traffic-card').first().hasClass('traffic-compact') && $('.traffic-card').first().find('.information-widget-header').hasClass('text-bg-success'),beforeEdit));
            // Reuse the real card settings event and renderer; preserve all earlier
            // bus-only layout/modal cases. Switch both cards to mixed selections.
            await page.evaluate(({mixedRoutes,mixedSnapshot})=>{
                window.railMixedSnapshot=mixedSnapshot;
                $('.traffic-card').each(function(i){
                    $(this).trigger('traffic:settings-changed',[{
                        routes:mixedRoutes,display:{compact:i===1,show_updated_at:true,show_official_links:true}
                    }]);
                });
            },{mixedRoutes,mixedSnapshot});
            await page.waitForFunction(()=>$('.traffic-card').first().find('.traffic-route[data-route-index="4"]').text().includes('遅延'));
            for (const viewport of viewports) {
                await page.setViewportSize(viewport);
                await settle();
                const mixed = await page.evaluate(()=>{
                    const cards=[...document.querySelectorAll('.traffic-card')];
                    return cards.map(card=>{
                        const body=card.querySelector('.traffic-card-body'), rows=[...body.querySelectorAll('.traffic-route')].sort((a,b)=>Number(a.dataset.routeIndex)-Number(b.dataset.routeIndex));
                        return {count:rows.length,badges:rows.map(r=>r.querySelector('.badge')?.textContent),
                            links:rows.map(r=>r.querySelector('a')?.getAttribute('href')),
                            noOverflow:body.scrollWidth<=body.clientWidth+2 && rows.every(r=>r.scrollWidth<=r.clientWidth+2),
                            retrieval:body.textContent.includes('運行情報 取得：'),
                            retry:body.textContent.includes('再取得制限中'),
                            warning:rows[6]?.textContent.includes('平常運行の保証ではありません'),
                            escaped:!body.querySelector('script, img, svg')};
                    });
                });
                for (const result of mixed) {
                    assert.ok(result.count===10 && result.noOverflow && result.retrieval && result.retry && result.warning && result.escaped
                        && result.badges.slice(4).join(',')==='遅延,運転見合わせ,異常報告なし,判定不明,判定不明,判定不明'
                        && result.links.slice(4,8).every(link=>link==='https://trafficinfo.westjr.co.jp/')
                        && result.links.slice(8).every(link=>link==='https://www.hiroden.co.jp/traffic/info/'),
                        theme+'/'+viewport.width+' mixed '+JSON.stringify(result));
                    mixedChecks++;
                }
            }
            await page.evaluate(({publicationRoutes,publicationSnapshot})=>{
                window.railMixedSnapshot=publicationSnapshot;
                $('.traffic-card').each(function(i){
                    $(this).trigger('traffic:settings-changed',[{
                        routes:publicationRoutes,display:{compact:i===1,show_updated_at:true,show_official_links:true}
                    }]);
                });
            },{publicationRoutes,publicationSnapshot});
            await page.waitForFunction(()=>$('.traffic-card').first().find('.traffic-route[data-route-index="4"]').text().includes('公式掲載：遅延報告'));
            for (const viewport of viewports) {
                await page.setViewportSize(viewport);
                await settle();
                const publications=await page.evaluate(()=>{
                    return [...document.querySelectorAll('.traffic-card')].map(card=>{
                        const body=card.querySelector('.traffic-card-body'), rows=[...body.querySelectorAll('.traffic-route')].sort((a,b)=>Number(a.dataset.routeIndex)-Number(b.dataset.routeIndex));
                        const texts=rows.slice(4).map(r=>r.textContent);
                        return {count:rows.length,badges:rows.slice(4).map(r=>r.querySelector('.badge')?.textContent),
                            overview:body.querySelector('.monitor-overview').textContent,
                            elapsedColors:rows.slice(4,6).map(r=>{const badge=r.querySelector('.badge');return [getComputedStyle(badge).backgroundColor,getComputedStyle(badge).color];}),
                            texts,links:rows.slice(4).map(r=>r.querySelector('a')?.getAttribute('href')),
                            noOverflow:body.scrollWidth<=body.clientWidth+2 && rows.every(r=>r.scrollWidth<=r.clientWidth+2),
                            retrieval:body.textContent.includes('運行情報 取得：'),
                            escaped:!body.querySelector('script,img,svg')};
                    });
                });
                for(const r of publications){
                    assert.ok(r.count===10 && r.badges.join(',')==='情報経過,情報経過,異常報告なし,運転見合わせ,遅延報告,運休報告' && r.noOverflow && r.retrieval && r.escaped
                        && r.overview==='取得報告：運休・見合わせ等 3路線 / 遅延・変更等 2路線 / 情報経過 2路線 / お知らせ 1路線 / 異常報告なし 2路線'
                        && r.elapsedColors.every(c=>c[0]==='rgb(226, 227, 229)'&&c[1]==='rgb(52, 58, 64)')
                        && r.texts[0].includes('公式掲載：遅延報告') && r.texts[0].includes('掲載更新：')
                        && r.texts[0].includes('一部区間に関する掲載') && r.texts[0].includes('掲載から24時間以上経過')
                        && r.texts[1].includes('掲載更新：') && r.texts[1].includes('掲載から24時間以上経過')
                        && !r.texts[1].includes('一部区間に関する掲載') && r.texts[2].includes('対象路線の報告記載なし')
                        && r.texts[2].includes('平常運行の保証ではありません')
                        && r.texts[3].includes('公式掲載：運転見合わせ') && r.texts[4].includes('公式掲載：遅延報告')
                        && r.texts[5].includes('公式掲載：運休報告')
                        && r.links.slice(0,2).every(l=>l==='https://www.hiroden.co.jp/traffic/info/')
                        && r.links.slice(2).every(l=>l==='https://trafficinfo.westjr.co.jp/'),
                        theme+'/'+viewport.width+' publication '+JSON.stringify(r));
                    publicationChecks++;
                }
            }
            assert.deepEqual(await sibling(),before,theme+' mixed cards preserve Weather styles');
            assert.deepEqual(errors,[],theme+' browser errors');
            console.log('PASS: Traffic responsive '+theme+' all viewport/span/display combinations and modal operations');
            await page.close();
        }
        console.log('PASS: Traffic responsive actual CSS '+layouts+' card layouts, '+modalChecks+' modal cases, '+mixedChecks+' mixed rail/bus layouts, '+publicationChecks+' publication layouts, '+themes.length+' themes');
    } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
