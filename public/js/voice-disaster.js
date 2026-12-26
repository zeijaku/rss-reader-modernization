(function installVoiceDisaster(window){
    'use strict';
    if(window.IGuguruVoiceDisaster)return;
    const categories=Object.freeze({earthquake:'地震',tsunami:'津波',weather:'気象警報・注意報',landslide:'土砂災害',flood:'河川氾濫',typhoon:'台風',volcano:'火山',other:'その他防災情報'});
    const groups=Object.freeze({earthquake:'seismic',tsunami:'seismic',weather:'weather',landslide:'weather',flood:'weather',typhoon:'extra',volcano:'extra',other:'extra'});
    const states=['reported','warning_reported','unconfirmed','lifted','cancelled','expired'];
    const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    const fail=text=>({ok:false,text});
    const unavailable=()=>fail('防災情報を確認できません。Disaster Widgetと気象庁・自治体等の公式情報を確認してください。安全を示すものではありません。');
    const stamp=n=>Number.isSafeInteger(n)&&n>0&&n<253402128000;
    const validText=(s,max)=>typeof s==='string'&&s.length>0&&Array.from(s).length<=max&&!/[\x00-\x1f\x7f<>]/u.test(s);
    const time=n=>new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(n*1000))+' JST';
    function remaining(snapshot,wall,mono){
        const v=snapshot?.data?.voice,s=snapshot?.started;
        if(!v||!s||!stamp(v.evaluated_at)||!stamp(v.valid_until)||v.valid_until<=v.evaluated_at||v.valid_until-v.evaluated_at>60||
            !Number.isFinite(wall)||!Number.isFinite(mono)||!Number.isFinite(s.wall)||!Number.isFinite(s.mono)||wall<s.wall||mono<s.mono||
            v.evaluated_at*1000>wall+120000)return 0;
        return Math.max(0,Math.min((v.valid_until-v.evaluated_at)*1000-Math.max(wall-s.wall,mono-s.mono)-1000,v.valid_until*1000-wall));
    }
    function format(snapshot,wall=Date.now(),mono=window.performance.now()){
        const d=snapshot?.data,v=d?.voice,left=remaining(snapshot,wall,mono);
        if(!v||v.schema!==1||v.type!=='disaster'||v.language!=='ja-JP'||v.locale!=='ja-JP'||v.timezone!=='Asia/Tokyo'||
            v.valid_until_kind!=='recheck_deadline'||v.complete!==false||v.automatic_delivery_allowed!==false||
            !['retrieved','partial'].includes(v.data_status)||!Array.isArray(v.categories)||!v.categories.length||
            v.categories.some(c=>!own(categories,c))||new Set(v.categories).size!==v.categories.length||
            !Array.isArray(d.categories)||JSON.stringify(d.categories)!==JSON.stringify(v.categories)||
            !Array.isArray(v.regions)||v.regions.length<1||v.regions.length>10||
            !v.regions.every(r=>r&&['office','primary','group','municipality'].includes(r.scope)&&typeof r.code==='string'&&(r.scope==='municipality'?/^\d{7}$/:/^\d{6}$/).test(r.code)&&typeof r.name==='string'&&(r.name===''||validText(r.name,100)))||
            !Array.isArray(v.items)||v.items.length>24||!Number.isSafeInteger(v.item_count)||v.item_count<v.items.length||
            v.items_truncated!==(v.item_count>v.items.length)||v.summary_truncated!==(v.item_count>4)||
            !Number.isSafeInteger(v.invalid_item_count)||v.invalid_item_count<0||typeof v.history_conflict!=='boolean')return unavailable();
        if(!left)return fail('防災情報の再確認期限を過ぎています。Disaster Widgetで再取得してください。現在の警報や安全は判断できません。');
        let partial=v.data_status!=='retrieved'||v.history_status!=='stored'||v.history_conflict||v.invalid_item_count>0||v.items_truncated;
        // Even partial groups can contain a valid source with an earlier
        // deadline. Reject a contradictory recheck window, not just its label.
        for(const g of Object.values(v.sources||{})){
            for(const [feed,s] of Object.entries(g?.sources||{})){
                if(s?.data_status!=='retrieved')continue;
                const ttl=feed.endsWith('_l.xml')?3600:60;
                if(!stamp(s.fetched_at)||s.fetched_at>v.evaluated_at||s.recheck_at!==s.fetched_at+ttl||s.recheck_at<v.valid_until)return unavailable();
            }
        }
        for(const c of v.categories){
            const g=v.sources?.[groups[c]];
            if(g?.data_status!=='retrieved'||g.limited!==false||g.complete!==false||!g.sources||!Object.keys(g.sources).length){partial=true;continue;}
            for(const [feed,s] of Object.entries(g.sources)){
                const ttl=feed.endsWith('_l.xml')?3600:60;
                if(s?.data_status!=='retrieved'||!stamp(s.fetched_at)||s.fetched_at>v.evaluated_at||s.recheck_at!==s.fetched_at+ttl||s.recheck_at<v.valid_until)partial=true;
            }
        }
        const revisions=new Set(),lines=[],speechLines=[];
        for(const r of v.items){
            if(!r||!v.categories.includes(r.category)||!states.includes(r.state)||!['発表','訂正','取消'].includes(r.info_type)||
                !['retrieved','partial','stale','unknown'].includes(r.data_status)||!['matched','related','unconfirmed'].includes(r.region_match)||
                typeof r.historical!=='boolean'||typeof r.expired!=='boolean'||r.automatic_delivery_allowed!==false||r.priority_kind!=='presentation_only'||
                !Number.isSafeInteger(r.priority)||r.priority<1||r.priority>4||!stamp(r.reported_at)||r.reported_at>v.evaluated_at+300||
                !validText(r.title,150)||!validText(r.revision_id,256)||revisions.has(r.revision_id)||
                !(r.official_valid_until===null||stamp(r.official_valid_until)))return unavailable();
            revisions.add(r.revision_id);
            const expired=r.expired||r.state==='expired'||(r.official_valid_until!==null&&r.official_valid_until<=v.evaluated_at);
            if(r.official_valid_until!==null&&r.official_valid_until>v.evaluated_at&&r.official_valid_until<v.valid_until)return unavailable();
            const history=r.historical||r.state==='unconfirmed';
            const uncertain=history||r.data_status!=='retrieved'||v.sources?.[groups[r.category]]?.data_status!=='retrieved';
            if(uncertain)partial=true;
            let line=categories[r.category]+'、'+time(r.reported_at)+'発表。';
            if(history)line+='以前の電文・現在の発表状況は未確認です。解除を意味しません。';
            else if(uncertain)line+='取得状態が不完全または古い情報です。';
            if(r.info_type==='取消'||r.state==='cancelled')line+='取消電文です。警報解除や安全を意味しません。';
            else if(r.state==='lifted')line+='対象の解除電文です。他の災害や安全を意味しません。';
            else if(expired)line+='電文の有効期限経過。警報解除とは別です。';
            else if(r.info_type==='訂正')line+='訂正電文です。';
            line+=({matched:'登録地域一致。',related:'登録地域関連の広域情報。',unconfirmed:'地域との関連は未確認。'})[r.region_match];
            line+='電文タイトル：'+r.title+'。';
            // Never infer official level from display priority or arbitrary prose.
            // Official title is quoted evidence; cancellation/expiry is not clearance.
            if(!history&&!expired&&r.info_type!=='取消'&&!['cancelled','lifted'].includes(r.state)&&r.official&&
                validText(r.official.max_intensity,128)&&r.category==='earthquake')line+='電文記載の最大震度：'+r.official.max_intensity+'。';
            // The server's bounded summary may contain the actual tsunami
            // areas, hypocenter, river classification, etc. Quote it as dated
            // evidence; never replay superseded descriptions on cancellation.
            if(!history&&!expired&&r.info_type!=='取消'&&!['cancelled','lifted'].includes(r.state)&&r.summary&&r.summary!==r.title){
                if(validText(r.summary,260)){
                    const detail='電文要約：'+r.summary+'。';
                    lines.push(line+detail);
                    speechLines.push(line+detail);
                    continue;
                }
                partial=true;
            }
            lines.push(line);speechLines.push(line);
        }
        const regionNames=v.regions.map(r=>r.name||r.scope+':'+r.code).join('、');
        const header=time(v.evaluated_at)+'時点の防災情報。登録地域：'+regionNames+'。対象：'+v.categories.map(c=>categories[c]).join('、')+'。';
        const coverage=(partial?'取得状態または履歴が一部未確認です。':'取得範囲の情報です。')+'全国・広域・地域未確認の電文を含む場合があります。'+v.item_count+'件の電文情報。';
        const safety='確認できた電文の有無は警報なしや安全を意味しません。避難判断は気象庁・自治体などの公式情報に従ってください。';
        let text=header+'\n'+coverage,shown=0;
        for(const line of lines){if(text.length+line.length+safety.length+70>4000)break;text+='\n'+line;shown++;}
        if(shown<v.item_count)text+='\nほか'+(v.item_count-shown)+'件。Disaster Widgetで詳細を確認してください。';
        if(v.invalid_item_count)text+='\n検証できず除外された電文：'+v.invalid_item_count+'件。';
        text+='\n'+safety;
        let speech=time(v.evaluated_at)+'時点の防災情報。'+(partial?'一部未確認です。':'取得範囲の情報です。')+v.item_count+'件の電文情報。',spoken=0;
        for(const line of speechLines.slice(0,4)){if(speech.length+line.length+safety.length+45>600)break;speech+=line;spoken++;}
        if(spoken<v.item_count)speech+='ほか'+(v.item_count-spoken)+'件は画面をご確認ください。';
        speech+=safety;
        return {ok:true,text,speechText:speech,speechValidForMs:Math.floor(Math.min(60000,left))};
    }
    async function query(req,ctx){
        const bridge=window.IGuguruDisasterRead;
        if(req.intent!=='disaster.query'||req.target!=='disaster'||!ctx.isCurrent()||!ctx.card||typeof bridge?.read!=='function')return unavailable();
        const snapshot=await (ctx.readShared?ctx.readShared(()=>bridge.read(ctx.card,ctx.standbySignal)):bridge.read(ctx.card,ctx.standbySignal));
        if(!ctx.isCurrent()||!snapshot||!bridge.isCurrent(ctx.card,snapshot,ctx.standbySignal))return unavailable();
        const result=format(snapshot);
        if(result.ok)result.speechCheck=()=>{
            if(!bridge.isCurrent(ctx.card,snapshot,ctx.standbySignal))return false;
            const next=format(snapshot);
            return next.ok&&next.speechText===result.speechText;
        };
        return result;
    }
    window.IGuguruVoiceDisaster=Object.freeze({format,query});
})(window);
