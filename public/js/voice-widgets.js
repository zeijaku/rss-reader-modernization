(function installVoiceWidgets(window,document){
    'use strict';
    if(window.IGuguruVoiceWidgets)return;
    const labels=Object.freeze({weather:'Weather',traffic:'Traffic',disaster:'Disaster',memo:'Memo'});
    const bridges=Object.freeze({weather:'IGuguruWeatherRead',traffic:'IGuguruTrafficRead',disaster:'IGuguruDisasterRead'});
    const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    const fail=text=>({ok:false,text});
    function valid(req,ctx,intent){
        return req?.intent===intent&&own(labels,req.target)&&ctx?.isCurrent()&&ctx.card?.isConnected&&
            ctx.card.dataset.dashboardWidgetType===req.target&&ctx.card.dataset.dashboardWidgetId===ctx.widgetId;
    }
    async function refresh(req,ctx){
        if(!valid(req,ctx,'widget.refresh'))return fail('更新対象を確認できません。');
        const name=labels[req.target],bridge=window[bridges[req.target]];
        if(typeof bridge?.refresh!=='function')return fail(name+' Widgetの更新処理を利用できません。');
        const operation=bridge.refresh(ctx.card);
        if(operation?.kind==='blocked')return fail(name+' Widgetは更新間隔制限中です。時間をおいて再実行してください。');
        if(!['started','joined'].includes(operation?.kind)||!operation.task||typeof operation.task.then!=='function')
            return fail(name+' Widgetの更新を開始できません。');
        const data=await operation.task;
        if(!ctx.isCurrent())return fail('更新対象が変更されました。');
        if(!data||typeof bridge.isCurrent!=='function'||!bridge.isCurrent(ctx.card,data))return fail(name+' Widgetの情報取得を確認できませんでした。Widgetの表示をご確認ください。');
        if(req.target==='weather'&&data.stale!==false)return fail('Weather Widgetの取得処理は終了しましたが、最新の予報を確認できません。Widgetをご確認ください。');
        const text=name+' Widgetの'+(operation.kind==='joined'?'進行中の取得処理':'更新処理')+'が完了しました。取得結果はキャッシュや一部未確認の情報を含む場合があります。Widgetで詳細をご確認ください。';
        return {ok:true,text};
    }
    const readTargets=['calendar','task','mail','feed','stock'];
    const count=v=>Number.isSafeInteger(v)&&v>=0;
    const dayPattern=/^\d{4}-\d{2}-\d{2}$/;
    function dates(){
        const d=new Date();
        const iso=v=>[v.getFullYear(),String(v.getMonth()+1).padStart(2,'0'),String(v.getDate()).padStart(2,'0')].join('-');
        const today=iso(d);d.setDate(d.getDate()+1);
        return {today,tomorrow:iso(d)};
    }
    function title(v){return typeof v==='string'&&v.trim()?v.replace(/[\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2060-\u206f]/g,' ').trim().slice(0,120):null;}
    function ok(text,speechText,check){
        return {ok:true,text,speechText,speechValidForMs:15000,speechCheck:check};
    }
    const tentativeCount=n=>n?'うち'+n+'件は仮予定です。':'';
    // Only use the already filtered calendar range. Do not read an event
    // title aloud or treat an all-day / ongoing event as the next start.
    function nextAppointment(events,period,day,check){
        const now=new Date().getTime();
        let earliest=Infinity,when='',number=0,tentative=0;
        for(const event of events){
            const date=event?.occurrence_start_date||event?.start_date;
            if(typeof date!=='string'||!dayPattern.test(date))return fail('予定の日付を確認できません。');
            if(date<day.today||date>day.tomorrow||(period!=='next'&&date!==day[period])||
                event.all_day===true||String(event.all_day)==='1')continue;
            const time=event.start_time;
            if(![false,0,'0'].includes(event.all_day)||typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time))
                return {ok:false,text:'開始時刻が不明な予定があります。',reason:'time-missing'};
            const start=new Date(date+'T'+time).getTime();
            if(!Number.isFinite(start))return fail('予定の開始時刻を確認できません。');
            if(start<=now||start>earliest)continue;
            if(start<earliest){
                earliest=start;number=tentative=0;
                when=(date===day.today?'今日':'明日')+'の'+Number(time.slice(0,2))+'時'+(time.slice(3,5)==='00'?'':Number(time.slice(3,5))+'分');
            }
            number++;
            if(event.status==='tentative')tentative++;
        }
        const range=({today:'今日',tomorrow:'明日',next:'明日まで'})[period];
        const speech=number?'次の時刻指定の予定は'+when+'です。'+(number>1?'同じ時刻に'+number+'件あります。'+tentativeCount(tentative):tentative?'仮予定です。':'')
            :range+'の範囲で、これから始まる時刻指定の予定は見つかりません。';
        return ok(speech+'\n表示対象の予定を確認しました。終日・開始済みの予定は含みません。',speech,()=>check()&&new Date().getTime()<earliest);
    }
    function readValid(req,ctx){
        return readTargets.includes(req?.target)&&req.intent===req.target+'.query'&&ctx?.isCurrent()&&
            (req.target==='stock'?ctx.card===null&&ctx.widgetId===null:ctx.card?.isConnected&&ctx.card.dataset.dashboardWidgetType===req.target&&ctx.card.dataset.dashboardWidgetId===ctx.widgetId);
    }
    async function query(req,ctx){
        if(!readValid(req,ctx))return fail('照会対象を確認できません。');
        const unavailable=()=>fail('情報を確認できませんでした。対象Widgetをご確認ください。');
        const target=req.target,card=ctx.card,day=dates(),period=req.params?.period;
        const core=window.IGuguruDashboardCore;
        const shared=fn=>ctx.readShared?ctx.readShared(fn):fn();
        const validDate=()=>dates().today===day.today;
        try{
            if(target==='calendar'){
                const next=ctx.skynet&&req.params.metric==='next';
                if(!['today','tomorrow'].includes(period)&&!(next&&period==='next'))return unavailable();
                const bridge=window.IGuguruVoiceCalendarRead;
                if(typeof bridge?.read!=='function')return unavailable();
                const snapshot=await shared(()=>bridge.read(card,day.today,day.tomorrow,ctx.standbySignal));
                if(!readValid(req,ctx)||!validDate()||!snapshot||!bridge.isCurrent(card,snapshot,ctx.standbySignal))return unavailable();
                const date=day[period],data=snapshot.data;
                if(data.range_start!==day.today||data.range_end!==day.tomorrow||!Array.isArray(data.events)||data.events.length>10000)return unavailable();
                const current=()=>validDate()&&bridge.isCurrent(card,snapshot,ctx.standbySignal);
                if(next)return nextAppointment(data.events,period,day,current);
                const rows=[];
                let tentative=0;
                for(const e of data.events){
                    const a=e?.occurrence_start_date||e?.start_date,b=e?.occurrence_end_date||e?.end_date;
                    if(typeof a!=='string'||typeof b!=='string'||!dayPattern.test(a)||!dayPattern.test(b)||a>b)return unavailable();
                    if(a>date||b<date)continue;
                    if(e.status==='tentative')tentative++;
                    const name=title(e.title);if(!name)return unavailable();
                    const time=e.all_day===true||String(e.all_day)==='1'?'終日':a<date?'継続中':typeof e.start_time==='string'&&/^\d{2}:\d{2}(?::\d{2})?$/.test(e.start_time)?e.start_time.slice(0,5):'時刻未確認';
                    rows.push(time+' '+name);
                }
                const head=date+' の取得できた予定（Calendar表示対象）は'+rows.length+'件です。';
                const speech=ctx.skynet?(period==='today'?'今日':'明日')+'のカレンダーで確認できた予定は'+rows.length+'件です。'+tentativeCount(tentative)
                    :head+'外部Calendarの取得状況と詳細は画面をご確認ください。';
                return ok(head+(rows.length?'\n'+rows.slice(0,10).join('\n'):'')+(rows.length>10?'\n残りはCalendarをご確認ください。':'')+'\n外部Calendarの取得状況はWidgetをご確認ください。',speech,current);
            }
            if(target==='task'){
                if(!['all','today','tomorrow'].includes(period)||typeof core?.apiRequestPromise!=='function')return unavailable();
                const response=await shared(()=>core.apiRequestPromise('widget.list',{widget_location:String(ctx.tabIndex)},5000));
                if(!readValid(req,ctx)||!validDate()||response?.ok!==true||!Array.isArray(response.data?.widgets))return unavailable();
                const matches=response.data.widgets.filter(v=>String(v?.widget_id)===ctx.widgetId&&v.widget_type==='task');
                if(matches.length!==1||!Array.isArray(matches[0].tasks)||matches[0].tasks.length>10000)return unavailable();
                const rows=[];
                for(const t of matches[0].tasks){
                    if(!t||![true,false,0,1,'0','1'].includes(t.completed))return unavailable();
                    if(t.completed===true||String(t.completed)==='1')continue;
                    const due=t.due_date??'';
                    if(typeof due!=='string'||(due!==''&&!dayPattern.test(due)))return unavailable();
                    if(period==='today'&&(!due||due>day.today)||period==='tomorrow'&&due!==day.tomorrow)continue;
                    const name=title(t.title);if(!name)return unavailable();
                    rows.push((due||'期限なし')+' '+name);
                }
                const head=({all:'未完了',today:day.today+'までが期限の未完了',tomorrow:day.tomorrow+'が期限の未完了'})[period]+'タスクは'+rows.length+'件です（取得時点）。';
                const speech=ctx.skynet?({all:'',today:'今日までが期限の',tomorrow:'明日が期限の'})[period]+'未完了のタスクは'+rows.length+'件です。':head+'詳細は画面をご確認ください。';
                return ok(head+(rows.length?'\n'+rows.slice(0,10).join('\n'):'')+(rows.length>10?'\n残りはTaskをご確認ください。':''),speech,()=>validDate());
            }
            if(target==='mail'){
                if(typeof core?.apiRequestPromise!=='function')return unavailable();
                const folder=card.dataset.mailFolder;
                if(typeof folder!=='string'||!folder||card.getAttribute('aria-busy')==='true')return unavailable();
                const response=await shared(()=>core.apiRequestPromise('mail.widget.fetch',{widget_id:ctx.widgetId},20000));
                const data=response?.data;
                if(!readValid(req,ctx)||response?.ok!==true||!data||!count(data.unread_count)||data.folder!==folder||card.dataset.mailFolder!==folder)return unavailable();
                const stamp=Date.parse(data.fetched_at);
                if(!Number.isFinite(stamp)||Date.now()-stamp< -5000||Date.now()-stamp>60000)return unavailable();
                const head='現在のMailフォルダーの未読メールは'+data.unread_count+'件です（取得時点）。';
                return ok(head,ctx.skynet?'現在のフォルダーの未読メールは'+data.unread_count+'件です。':head,()=>card.dataset.mailFolder===folder&&card.getAttribute('aria-busy')!=='true'&&Date.now()-stamp>=-5000&&Date.now()-stamp<=60000);
            }
            if(target==='stock'){
                if(typeof core?.apiRequestPromise!=='function')return unavailable();
                const response=await shared(()=>core.apiRequestPromise('stock.count',{},5000));
                if(!readValid(req,ctx)||response?.ok!==true||!count(response.data?.count))return unavailable();
                const head='保存した記事は'+response.data.count+'件です（取得時点）。';
                return ok(head,ctx.skynet?'保存した記事は'+response.data.count+'件です。':head,()=>true);
            }
            if(target==='feed'){
                const snapshot=()=>{
                    if(!['ready','empty'].includes(card.dataset.feedState)||card.getAttribute('aria-busy')!=='false')return null;
                    const nodes=card.querySelectorAll('.feed-new-count');
                    if(nodes.length>1)return null;
                    const raw=nodes.length?nodes[0].textContent.trim():'0';
                    return /^\d{1,9}$/.test(raw)?Number(raw):null;
                };
                const n=snapshot();if(n===null)return unavailable();
                const head='表示中のRSSの新着は'+n+'件です（表示時点の件数・再取得なし）。';
                return ok(head,ctx.skynet?'表示中のRSSの新着は'+n+'件です。':head,()=>snapshot()===n);
            }
        }catch(ignore){return unavailable();}
        return unavailable();
    }
    function show(req,ctx){
        if(!valid(req,ctx,'widget.show')||!ctx.card.getClientRects().length||window.getComputedStyle(ctx.card).visibility!=='visible')
            return fail('表示対象を確認できません。');
        return {ok:true,text:labels[req.target]+' Widgetを表示します。',showWidget:true};
    }
    function reveal(resolveTarget,modal){
        const instance=window.bootstrap?.Modal?.getInstance(modal);
        if(typeof resolveTarget!=='function'||!instance||!modal.classList.contains('show')||!resolveTarget())return false;
        let cancelled=false,timeout=null;
        const cancel=()=>{cancelled=true;cleanup();};
        const visibility=()=>{if(document.hidden)cancel();};
        const cleanup=()=>{
            if(timeout!==null){window.clearTimeout(timeout);timeout=null;}
            modal.removeEventListener('hidden.bs.modal',hidden);
            window.removeEventListener('pagehide',cancel);
            document.removeEventListener('visibilitychange',visibility);
        };
        const hidden=()=>{
            cleanup();
            // Bootstrap restores the invoking button synchronously on hidden.
            // Focus the actual card afterwards, with no arbitrary selectors.
            Promise.resolve().then(()=>{
                if(cancelled||document.hidden||modal.classList.contains('show')||document.querySelector('.modal.show,.offcanvas.show,.offcanvas.showing,[aria-modal="true"]'))return;
                const card=resolveTarget();
                if(!card?.isConnected||!card.getClientRects().length||window.getComputedStyle(card).visibility!=='visible')return;
                const had=card.hasAttribute('tabindex');
                if(!had)card.setAttribute('tabindex','-1');
                card.classList.add('voice-widget-target');
                const clear=()=>{
                    card.classList.remove('voice-widget-target');
                    if(!had&&card.getAttribute('tabindex')==='-1')card.removeAttribute('tabindex');
                };
                card.addEventListener('blur',clear,{once:true});
                card.focus({preventScroll:true});
                if(document.activeElement!==card){clear();card.removeEventListener('blur',clear);return;}
                card.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});
            });
        };
        modal.addEventListener('hidden.bs.modal',hidden,{once:true});
        window.addEventListener('pagehide',cancel,{once:true});
        document.addEventListener('visibilitychange',visibility);
        // If Bootstrap never delivers hidden (e.g. interrupted transition),
        // do not retain the card/owner closure and listeners indefinitely.
        timeout=window.setTimeout(cancel,5000);
        try{instance.hide();}catch(ignore){cancel();return false;}
        if(modal.classList.contains('show')){cancel();return false;}
        return true;
    }
    window.IGuguruVoiceWidgets=Object.freeze({refresh,show,reveal,query});
})(window,document);
