(function installVoiceWeather(window){
    'use strict';
    if(window.IGuguruVoiceWeather)return;
    const failure=(text,reason)=>({ok:false,text,...(reason?{reason}:{})});
    const unavailable=()=>failure('天気情報を取得できませんでした。Weather Widgetを確認してください。');
    const dateAt=(ms,zone)=>{
        try{
            const p=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(ms));
            return ['year','month','day'].map(k=>p.find(v=>v.type===k).value).join('-');
        }catch(ignore){return null;}
    };
    function nextDay(date){
        return new Date(Date.parse(date+'T00:00:00Z')+86400000).toISOString().slice(0,10);
    }
    function localTime(v){return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(v)&&Number.isFinite(Date.parse(v+'Z'))&&new Date(Date.parse(v+'Z')).toISOString().slice(0,16)===v;}
    const numeric=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
    const label=v=>typeof v==='string'&&v.length>0&&v.length<=100&&!/[\x00-\x1f\x7f<>]/.test(v)?v:null;
    const conditions=['快晴','晴れ','晴','曇り','くもり','霧','雨','雪','にわか雨','にわか雪','雷雨','晴れ時々曇り','一部曇り'];
    const condition=v=>conditions.includes(v)?v:null;
    const temp=v=>numeric(v,-150,100)?v+'℃':'不明';
    function clock(iso){
        return Number(iso.slice(11,13))+'時'+(iso.endsWith(':00')?'':Number(iso.slice(14,16))+'分');
    }
    function format(forecast,params,now=Date.now(),skynet=false){
        const v=forecast?.voice,c=forecast?.forecast_context;
        if(!v||v.schema!==1||v.type!=='weather'||v.language!=='ja-JP'||typeof v.timezone!=='string'||v.timezone!==forecast.timezone)return unavailable();
        const date=dateAt(now,v.timezone);
        const updated=typeof forecast.updated_at==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(forecast.updated_at)?Date.parse(forecast.updated_at):NaN;
        // Server cache TTL is configurable (5 min–6 h); a new owner-scoped
        // read must mark stale fallback. Also reject implausible receipt age.
        if(!date||forecast.stale!==false||v.stale!==false||v.date_status!=='same_day'||v.reference_date!==date||
            c?.date_status!=='same_day'||c.local_date!==date||c.reference_date!==date||
            !Number.isFinite(updated)||now-updated>21600000||updated-now>120000)
            return failure('最新の予報を確認できません。古い情報や日付が一致しない情報からは回答しません。Weather Widgetを更新してください。','stale');
        if(!label(v.location_name))return unavailable();
        const p=params||{},period=p.period,metric=p.metric;
        if(!['today','tomorrow','now'].includes(period)||!['forecast','temperature','precipitation','rain','umbrella','cold','heat'].includes(metric)&&
            !(skynet&&['high','low','rainTime'].includes(metric)))return unavailable();
        const current=v.current,asOf=current?.as_of;
        const observed=localTime(asOf)&&asOf.slice(0,10)===date;
        const dayDate=period==='tomorrow'?nextDay(date):date;
        let text=v.location_name+' '+dayDate+'（現地日付）。';
        const place=({today:'今日',tomorrow:'明日',now:'現在'})[period]+'の'+v.location_name;
        let brief='';
        const stamp=observed?'観測・予報基準時刻 '+asOf.replace('T',' ')+'（現地時刻）。':'予報基準時刻不明。';
        if(period==='now'){
            if(!observed||!['forecast','temperature','cold','heat'].includes(metric)||!numeric(current.temperature_c,-150,100))return unavailable();
            text+=stamp+(metric==='forecast'?'天気は'+(condition(current.condition)||'不明')+'、':'')+'気温は'+temp(current.temperature_c)+'です。';
            brief=place+'は、'+clock(asOf)+'時点で'+(metric==='forecast'?(condition(current.condition)||'天気は不明')+'、':'')+'気温は'+temp(current.temperature_c)+'です。';
            if(metric==='cold')brief+=current.temperature_c<10?'寒さの目安の10度を下回っています。':'寒さの目安の10度以上です。';
            if(metric==='heat')brief+=current.temperature_c>=30?'暑さの目安の30度以上です。':'暑さの目安の30度未満です。';
            if(metric==='cold')text+=current.temperature_c<10?'気温10℃未満のため寒さの目安に該当します。':'気温10℃未満の目安には該当しません。';
            if(metric==='heat')text+=current.temperature_c>=30?'気温30℃以上のため暑さの目安に該当します。':'気温30℃以上の目安には該当しません。';
        }else{
            const d=v[period];
            if(!d||d.date!==dayDate)return failure('指定日の予報を確認できません。Weather Widgetの設定・取得状況を確認してください。');
            const probability=numeric(d.precipitation_probability_percent,0,100)?d.precipitation_probability_percent+'%':'不明';
            if(metric==='high'||metric==='low'){
                const high=metric==='high',label=high?'最高気温':'最低気温';
                const value=temp(high?d.temperature_max_c:d.temperature_min_c);
                if(value==='不明'||(temp(d.temperature_max_c)!=='不明'&&temp(d.temperature_min_c)!=='不明'&&d.temperature_min_c>d.temperature_max_c))return unavailable();
                text+=label+' '+value+'。';
                brief=place+'の'+label+'は'+value+'の予報です。';
            }else if(['forecast','temperature','cold','heat'].includes(metric)){
                const high=temp(d.temperature_max_c),low=temp(d.temperature_min_c);
                if(high==='不明'||low==='不明'||d.temperature_min_c>d.temperature_max_c)return unavailable();
                text+=(metric==='forecast'?'予報は'+(condition(d.condition)||'不明')+'。':'')+'最高気温 '+high+'、最低気温 '+low+'。';
                if(metric==='forecast')text+='降水確率 '+probability+'。';
                if(metric==='forecast'||metric==='temperature'){
                    brief=place+'は、'+(metric==='forecast'?(condition(d.condition)?d.condition+'の予報で、':'天気は不明です。'):'')+'最高気温 '+high+'、最低気温 '+low+'です。';
                    if(metric==='forecast'&&probability!=='不明')brief+='降水確率は'+probability+'です。';
                }
                if(metric==='cold')text+=d.temperature_min_c<10?'最低気温10℃未満の時間帯が見込まれます。寒さ対策を検討してください。':'最低気温10℃未満の目安には該当しません。';
                if(metric==='heat')text+=d.temperature_max_c>=30?'最高気温30℃以上の暑さが見込まれます。':'最高気温30℃以上の目安には該当しません。';
                if(['cold','heat'].includes(metric))text+='気温に基づく目安で、体感温度ではありません。';
                if(metric==='cold')brief=place+'の最低気温は'+low+'です。'+(d.temperature_min_c<10?'10度を下回るため、寒さ対策を検討してください。':'寒さの目安の10度以上です。');
                if(metric==='heat')brief=place+'の最高気温は'+high+'です。'+(d.temperature_max_c>=30?'暑さの目安の30度以上です。':'暑さの目安の30度未満です。');
            }else if(metric==='precipitation'){
                if(probability==='不明')return failure('指定日の降水確率は取得できていません。');
                text+='降水確率 '+probability+'。';
                brief=place+'の降水確率は'+probability+'です。';
            }else{
                const r=d.rain;
                if(!observed||!r||r.as_of!==asOf||typeof r.coverage_complete!=='boolean')return failure('降雨予報の基準時刻を確認できません。傘の要否は判断できません。','rain-incomplete');
                const statuses={rain_expected:'雨の予測があります',mixed_expected:'雨と雪の予測があります',snow_expected:'雪の予測があります',precipitation_expected:'種類不明の降水予測があります',possible:'降水の可能性があります',low:'降水の可能性は低いです',unknown:'降雨予測は不明です'};
                const advice={strongly_recommended:'傘の携帯を強くおすすめします',recommended:'傘の携帯をおすすめします',consider:'傘の携帯を検討してください',not_needed:'予報上、傘は原則不要です',unknown:'傘の必要性は不明です'};
                const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
                if(!own(statuses,r.status)||!own(advice,r.umbrella_advice)||r.status==='unknown'||(r.status==='low'&&!r.coverage_complete))
                    return failure('降雨予報が不足しています。傘の要否や雨の時間帯は判断できません。','rain-incomplete');
                text+=stamp+statuses[r.status]+'。';
                brief=place+'では、'+statuses[r.status]+'。';
                if((metric==='rain'||metric==='rainTime')&&['rain_expected','mixed_expected'].includes(r.status)){
                    const from=r.start_from,until=r.start_until;
                    if(localTime(from)&&localTime(until)&&from.slice(0,10)===dayDate&&until<=nextDay(dayDate)+'T00:00'&&from<until){
                        text+='取得時点の降雨開始予測は '+from.replace('T',' ')+' から '+until.replace('T',' ')+' 頃です。';
                        brief+='降り始めは'+clock(from)+'から'+(until.slice(0,10)===dayDate?'':'翌日')+clock(until)+'の間の予報です。';
                    }else{ text+='降雨開始時刻は不明です。';brief+='降り始めの時刻は不明です。'; }
                }else if(metric==='rainTime'){text+='降雨開始時刻は不明です。';brief+='降り始めの時刻は不明です。';}
                if(!r.coverage_complete){text+='降雨予報の一部が不足しています。';brief+='一部の時間帯の予報がありません。';}
                if(metric==='umbrella'){
                    const a=r.umbrella_advice;
                    if(a==='unknown'||(a==='not_needed'&&(!r.coverage_complete||r.status!=='low')))
                        return failure('十分な降雨予報を確認できず、傘の要否を判断できません。','rain-incomplete');
                    text+=advice[a]+'。';
                    brief+=advice[a]+'。';
                }
            }
        }
        if(!text.includes('基準時刻'))text+=stamp;
        text+='取得時点の情報です。';
        return {ok:true,text,speechText:(skynet&&brief?brief:text).replace(/℃/g,'度').replace(/%/g,'パーセント')};
    }
    async function query(request,ctx){
        const bridge=window.IGuguruWeatherRead;
        if(request.intent!=='weather.query'||request.target!=='weather'||!ctx.isCurrent()||!ctx.card||typeof bridge?.read!=='function')return unavailable();
        const forecast=await (ctx.readShared?ctx.readShared(()=>bridge.read(ctx.card)):bridge.read(ctx.card));
        if(!ctx.isCurrent()||!bridge.isCurrent?.(ctx.card,forecast,ctx.standbySignal))return unavailable();
        const render=()=>format(forecast,request.params,Date.now(),ctx.skynet);
        const result=render();
        if(result.ok)result.speechCheck=()=>{
            if(!bridge.isCurrent(ctx.card,forecast,ctx.standbySignal))return false;
            const next=render();
            return next.ok&&next.speechText===result.speechText;
        };
        return result;
    }
    window.IGuguruVoiceWeather=Object.freeze({query,format});
})(window);
