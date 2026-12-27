(function installVoiceTraffic(window){
    'use strict';
    if(window.IGuguruVoiceTraffic)return;
    const modes=Object.freeze({hiroden:'bus',hirobus:'bus',hirokotsu:'bus',jr_west:'rail',hiroden_tram:'rail',astram:'rail'});
    // Explicit service names refer only to registered routes of that provider.
    const providers=new Map([['jr西日本','jr_west'],['広島電鉄','hiroden_tram'],['広電バス','hiroden']]);
    const status=Object.freeze({suspended:'運転見合わせの情報があります',partial_cancellation:'一部運休の情報があります',reduced_service:'減便の情報があります',cancellation_reported:'個別便の運休報告があります',delayed:'遅延が報告されています',modified_service:'運行変更の情報があります',change_reported:'停車省略等の報告があります',notice:'お知らせがあります',no_abnormal_reports:'取得範囲内に異常報告はありません。平常運行の保証ではありません',unknown:'運行状態は確認できません'});
    const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    const fail=text=>({ok:false,text});
    const unavailable=()=>fail('運行情報を確認できません。Traffic Widgetまたは公式運行情報を確認してください。');
    const stamp=n=>Number.isSafeInteger(n)&&n>0&&n<253402128000;
    const key=r=>JSON.stringify([r.provider_id,r.agency_id,r.route_id]);
    const identity=r=>r&&[r.provider_id,r.agency_id,r.route_id].every(x=>typeof x==='string'&&x.length>0&&x.length<=96);
    const name=v=>typeof v==='string'&&v.length>0&&v.length<=200&&!/[\x00-\x1f\x7f<>]/.test(v)?v:null;
    const normalize=s=>String(s).normalize('NFKC').replace(/\s+/gu,'');
    const time=n=>new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(n*1000))+' JST';
    function elapsed(snapshot,wall,mono){
        const s=snapshot?.started;
        if(!s||!Number.isFinite(s.wall)||!Number.isFinite(s.mono)||wall<s.wall||mono<s.mono)return Infinity;
        return Math.max(wall-s.wall,mono-s.mono);
    }
    function remaining(row,evaluated,snapshot,wall,mono){
        if(!['fresh','partial'].includes(row.data_status)||!stamp(row.observed_at)||!stamp(row.valid_until)||
            row.observed_at>evaluated||row.valid_until<=evaluated)return 0;
        const rail=row.provider_id==='jr_west'||row.provider_id==='hiroden_tram';
        const pairs=rail?[['rail_status',900]]:[['trip_updates',90],['alerts',600]];
        let deadline=Infinity,observed=Infinity,fresh=0;
        for(const [kind,limit] of pairs){
            const s=row.sources?.[kind];
            if(s?.state!=='fresh')continue;
            if(!stamp(s.observed_at)||s.observed_at>evaluated||s.valid_until!==s.observed_at+limit+1||s.valid_until<=evaluated)return 0;
            deadline=Math.min(deadline,s.valid_until);observed=Math.min(observed,s.observed_at);fresh++;
        }
        if(!fresh||deadline!==row.valid_until||observed!==row.observed_at)return 0;
        if(row.status==='no_abnormal_reports'&&(row.data_status!=='fresh'||fresh!==pairs.length))return 0;
        // Conservative request-start elapsed time, plus absolute server deadline.
        return Math.max(0,Math.min((deadline-evaluated)*1000-elapsed(snapshot,wall,mono)-1000,deadline*1000-wall));
    }
    function format(snapshot,params,wall=Date.now(),mono=window.performance.now()){
        const d=snapshot?.data,v=d?.voice,cfg=snapshot?.cfg;
        if(!v||v.schema!==1||v.locale!=='ja-JP'||v.timezone!=='Asia/Tokyo'||!stamp(v.evaluated_at)||
            v.evaluated_at!==d.evaluated_at||v.evaluated_at*1000>wall+120000||!Array.isArray(v.routes)||
            !Array.isArray(cfg?.routes)||!Array.isArray(d.routes)||v.routes.length<1||v.routes.length>10||
            v.routes.length!==cfg.routes.length||v.routes.length!==d.routes.length||!Number.isFinite(elapsed(snapshot,wall,mono)))return unavailable();
        if(!v.routes.every((r,i)=>identity(r)&&identity(cfg.routes[i])&&identity(d.routes[i])&&key(r)===key(cfg.routes[i])&&key(r)===key(d.routes[i]))||
            new Set(v.routes.map(key)).size!==v.routes.length)return unavailable();
        const p=params||{};
        if(!['all','rail','bus'].includes(p.mode)||!['status','delay','suspension'].includes(p.metric)||!(p.routeQuery===null||name(p.routeQuery)))return unavailable();
        // Do not match a provider name by substring or infer a mode from feed text.
        let rows=v.routes.filter(r=>p.mode==='all'||modes[r.provider_id]===p.mode);
        if(p.routeQuery!==null){
            const q=normalize(p.routeQuery);
            const provider=providers.get(q);
            if(provider){
                rows=rows.filter(r=>r.provider_id===provider);
            }else{
                rows=rows.filter(r=>{
                    const label=normalize(r.route_name);
                    if(['山陽本線','呉線','可部線','芸備線'].includes(q)&&r.provider_id!=='jr_west')return false;
                    return label===q||(q==='山陽本線'&&r.route_id==='sanyo_hiroshima'&&label==='山陽本線(広島地区)');
                });
                if(rows.length>1)return fail('指定路線に一致する登録路線が複数あります。Traffic Widgetで対象を確認してください。');
            }
        }
        if(!rows.length)return fail('指定した路線・交通機関は現在のTraffic Widgetの登録対象にありません。');
        let usable=0,limit=60000;
        const lines=rows.map(r=>{
            const title=(name(r.provider_name)||'提供元不明')+' '+(name(r.route_name)||'路線名不明')+'。';
            const left=remaining(r,v.evaluated_at,snapshot,wall,mono);
            if(r.data_status==='not_provided')return {text:title+'自動運行情報の提供対象外です。公式情報をご確認ください。',fresh:false};
            if(!left||!own(status,r.status)||r.status==='unknown'){
                return {text:title+'運行状態は確認できません（未取得・期限切れ・情報不足等）。',fresh:false};
            }
            usable++;limit=Math.min(limit,left);
            let text=title+status[r.status]+'。';
            if(p.metric==='delay'||p.metric==='status'){
                if(Number.isSafeInteger(r.max_delay_minutes)&&r.max_delay_minutes>0&&r.max_delay_minutes<=35791395&&r.sources?.trip_updates?.state==='fresh')text+='最大報告遅延は'+r.max_delay_minutes+'分です。';
                else if(p.metric==='delay')text+='遅延時間は確認できません。';
            }
            if(p.metric==='suspension'&&!['suspended','partial_cancellation','cancellation_reported'].includes(r.status))
                text+='運休の有無を断定できません。';
            if(r.data_status==='partial')text+='一部の情報のみです。';
            if(r.refresh_failed_or_limited===true)text+='更新失敗または再取得制限があります。';
            return {text,fresh:true};
        });
        const prefix=time(v.evaluated_at)+' 判定時点の登録路線情報（'+rows.length+'路線）。';
        const suffix='最新の公式運行情報もご確認ください。';
        let text=prefix,displayed=0;
        for(const line of lines){
            if(text.length+line.text.length+suffix.length+60>4000)break;
            text+='\n'+line.text;displayed++;
        }
        if(displayed<lines.length)text+='\n残り'+(lines.length-displayed)+'路線はTraffic Widgetで詳細をご確認ください。';
        text+='\n'+suffix;
        if(!usable)return fail(text);
        // Bound spoken summaries without cutting a caveat in the middle.
        let speech=prefix,shown=0;
        for(const line of lines){
            if(speech.length+line.text.length+suffix.length+40>600)break;
            speech+=line.text;shown++;
        }
        if(shown<lines.length)speech+='残り'+(lines.length-shown)+'路線は画面をご確認ください。';
        speech+=suffix;
        return {ok:true,text,speechText:speech,speechValidForMs:Math.floor(limit)};
    }
    async function query(req,ctx){
        const bridge=window.IGuguruTrafficRead;
        if(req.intent!=='traffic.query'||req.target!=='traffic'||!ctx.isCurrent()||!ctx.card||typeof bridge?.read!=='function')return unavailable();
        const snapshot=await (ctx.readShared?ctx.readShared(()=>bridge.read(ctx.card,ctx.standbySignal)):bridge.read(ctx.card,ctx.standbySignal));
        if(!ctx.isCurrent()||!snapshot||!bridge.isCurrent(ctx.card,snapshot,ctx.standbySignal))return unavailable();
        const result=format(snapshot,req.params);
        if(result.ok){
            // Revalidate at the moment of speech; a newer snapshot or changed
            // configuration invalidates the old answer, without starting I/O.
            result.speechCheck=()=>{
                if(!bridge.isCurrent(ctx.card,snapshot,ctx.standbySignal))return false;
                const next=format(snapshot,req.params);
                return next.ok&&next.speechText===result.speechText;
            };
        }
        return result;
    }
    window.IGuguruVoiceTraffic=Object.freeze({format,query});
})(window);
