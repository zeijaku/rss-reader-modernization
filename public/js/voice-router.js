(function installVoiceRouter(window){
    'use strict';
    if(window.IGuguruVoiceRouter)return;
    const parser=window.IGuguruVoiceParser;
    const targets=['weather','traffic','disaster','calendar','task','mail','feed','memo'];
    const routes=Object.freeze({
        'weather.query':['weather'],'traffic.query':['traffic'],'disaster.query':['disaster'],
        'calendar.query':['calendar'],'task.query':['task'],'mail.query':['mail'],'feed.query':['feed'],'stock.query':['stock'],
        'widget.refresh':['weather','traffic','disaster'],'widget.show':['weather','traffic','disaster','memo'],'dashboard.switchTab':['dashboard']
    });
    const messages=Object.freeze({
        ready:'処理先を確認しました。','invalid-command':'命令の解析結果を確認できません。',
        'confirmation-required':'命令の明示的な実行確認が必要です。',
        'invalid-context':'現在のDashboardまたは利用者を確認できません。',
        'widget-missing':'現在のタブに対象Widgetがありません。',
        'widget-ambiguous':'対象Widgetが複数あります。対象を特定してください。',
        'tab-unavailable':'指定したタブを利用できません。',
        'adapter-unavailable':'処理先はまだ接続されていません。命令は未実行です。',
        busy:'別の命令を処理中です。','context-changed':'処理対象が変更されました。',
        cancelled:'命令処理を中断しました。',timeout:'命令処理がタイムアウトしました。',
        'adapter-failed':'命令処理に失敗しました。','invalid-response':'処理結果を確認できません。'
    });
    const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    function reply(ok,code,text,speechText=''){
        return {schema:1,ok,code,text:text||messages[code]||messages['adapter-failed'],speechText};
    }
    function shape(o,keys){
        return !!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>own(o,k));
    }
    function sameFields(a,b){
        return shape(a,Object.keys(b))&&Object.keys(b).every(k=>a[k]===b[k]);
    }
    const readIntents=['weather.query','traffic.query','disaster.query','calendar.query','task.query','mail.query','feed.query','stock.query'];
    // Only fixed phrases may be spoken on failure. Never echo an adapter's
    // text, exception, transcript, card title or a response from the server.
    const reasons=Object.freeze({
        'route-missing':'指定した路線は登録されていません。',
        'route-ambiguous':'同じ名前の登録路線が複数あります。',
        'not-provided':'この路線の自動運行情報は提供されていません。公式情報をご確認ください。',
        'traffic-fetch':'運行情報を取得できませんでした。公式情報をご確認ください。',
        'traffic-parse':'公式ページから運行情報を読み取れませんでした。',
        'traffic-backoff':'運行情報の取得に失敗し、再取得を制限しています。',
        'traffic-expired':'運行情報の有効期限が切れています。最新の公式情報をご確認ください。',
        'traffic-aged':'公式掲載から24時間以上経過しているため、現在の状況は確認できません。',
        'traffic-unknown':'公式掲載から対象路線の運行状況を判断できませんでした。',
        'traffic-mixed':'取得できなかった路線と、情報が期限切れの路線があります。公式情報をご確認ください。',
        'rain-incomplete':'降水の予報が足りず、判断できません。',
        'time-missing':'開始時刻を確認できない予定があるため、次の予定を特定できません。'
    });
    function trafficFailure(results){
        const codes=new Set(results.map(r=>r.reason));
        if(codes.size===1)return results[0].reason||'stale';
        if(codes.has('traffic-expired')&&(codes.has('traffic-fetch')||codes.has('traffic-backoff')))return 'traffic-mixed';
        return 'stale';
    }
    function explainFailure(command,code){
        const label=({weather:'天気',traffic:'運行情報',disaster:'防災情報',calendar:'予定',task:'タスク',mail:'未読メール',feed:'新着記事',stock:'保存記事',multiple:'ご指定の情報'})[command?.target]||'情報';
        if(own(reasons,code))return reasons[code];
        if(code==='widget-missing')return 'このタブには'+label+'のウィジェットがありません。';
        if(code==='widget-ambiguous')return label+'のウィジェットが複数あり、対象を特定できません。';
        if(code==='timeout')return label+'の確認に時間がかかりすぎました。';
        if(code==='stale')return '最新の'+label+'を確認できませんでした。';
        return label+'を取得できませんでした。';
    }
    function adapterReply(value,skynet){
        const result=reply(value.ok,value.ok?'success':'adapter-failed',value.text,value.ok?(value.speechText||''):'');
        if(skynet&&!value.ok&&typeof value.reason==='string'&&(value.reason==='stale'||own(reasons,value.reason)))result.reason=value.reason;
        return result;
    }
    function validateMultiple(command,parse){
        if(!shape(command,['schema','ok','raw','normalized','intent','target','params'])||
            command.schema!==2||command.ok!==true||command.intent!=='multi.query'||command.target!=='multiple'||
            typeof command.raw!=='string'||command.raw.length>600||!parser||
            !shape(command.params,['queries'])||!Array.isArray(command.params.queries)||
            command.params.queries.length<2||command.params.queries.length>3)return null;
        const verified=parse(command.raw);
        if(!verified.ok||verified.schema!==2||verified.intent!==command.intent||verified.target!==command.target||
            verified.normalized!==command.normalized||verified.params.queries.length!==command.params.queries.length)return null;
        for(let i=0;i<verified.params.queries.length;i++){
            const expected=verified.params.queries[i],given=command.params.queries[i];
            if(!shape(given,['intent','target','params'])||!readIntents.includes(expected.intent)||
                !routes[expected.intent].includes(expected.target)||given.intent!==expected.intent||given.target!==expected.target||
                !sameFields(given.params,expected.params))return null;
        }
        return verified;
    }
    function validate(command,skynet){
        const parse=skynet?parser?.parseSkynet:parser?.parse;
        if(!parse)return null;
        if(command?.schema===2)return validateMultiple(command,parse);
        if(!shape(command,['schema','ok','raw','normalized','intent','target','params'])||
            command.schema!==1||command.ok!==true||typeof command.raw!=='string'||command.raw.length>600||
            !own(routes,command.intent)||!routes[command.intent].includes(command.target)||!parser)return null;
        // Reparse raw text instead of trusting caller-supplied intent or params.
        const verified=parse(command.raw);
        if(!verified.ok||verified.intent!==command.intent||verified.target!==command.target||
            verified.normalized!==command.normalized||!sameFields(command.params,verified.params))return null;
        return verified;
    }
    function positiveId(v){return typeof v==='string'&&/^[1-9]\d{0,19}$/.test(v);}
    function readContext(document,standbySignal){
        if(standbySignal?!window.IGuguruVoiceStandby?.allows?.(standbySignal):document.hidden)return null;
        const mains=Array.from(document.querySelectorAll('#main-content'));
        if(mains.length!==1)return null;
        const main=mains[0],d=main.dataset;
        if(!main.isConnected||!positiveId(d.dashboardUserId)||!/^[0-3]$/.test(d.dashboardCurrentTab||'')||d.dashboardTabCount!=='4')return null;
        const tabIndex=Number(d.dashboardCurrentTab),widgets=[];
        for(const card of main.querySelectorAll('[data-dashboard-widget-id][data-dashboard-widget-type]')){
            const w=card.dataset;
            if(!targets.includes(w.dashboardWidgetType))continue;
            // A malformed card cannot be silently skipped in an otherwise ambiguous set.
            if(!card.isConnected||!positiveId(w.dashboardWidgetId)||w.dashboardWidgetLocation!==String(tabIndex))return null;
            widgets.push({id:w.dashboardWidgetId,type:w.dashboardWidgetType,card});
        }
        if(new Set(widgets.map(w=>w.id)).size!==widgets.length)return null;
        return {main,owner:d.dashboardUserId,tabIndex,tabCount:4,widgets};
    }
    function create({owner,document,adapters={},standbySignal}={}){
        const handlers=Object.create(null);
        for(const [intent,types] of Object.entries(routes)){
            for(const target of types){
                const key=intent+':'+target;
                if(own(adapters,key)&&typeof adapters[key]==='function')handlers[key]=adapters[key];
            }
        }
        let active=null,sequence=0;
        function resolve(command,skynet=false){
            const verified=validate(command,skynet);
            if(!verified)return {code:'invalid-command'};
            // Multi-query validation already limits every entry to a read.
            if((standbySignal||skynet)&&verified.schema!==2&&!readIntents.includes(verified.intent))return {code:'confirmation-required'};
            const ctx=readContext(document,standbySignal);
            if(!ctx||!positiveId(owner)||ctx.owner!==owner)return {code:'invalid-context'};
            ctx.skynet=skynet;
            if(verified.schema===2){
                const entries=verified.params.queries.map(q=>resolveEntry(q,ctx));
                return {verified,ctx,entries};
            }
            return resolveEntry(verified,ctx);
        }
        function resolveEntry(verified,ctx){
            let widget=null;
            if(verified.target==='dashboard'){
                if(verified.params.tabIndex<0||verified.params.tabIndex>=ctx.tabCount)return {code:'tab-unavailable'};
            }else if(verified.target!=='stock'){
                const matches=ctx.widgets.filter(w=>w.type===verified.target);
                if(matches.length===0)return {verified,ctx,code:'widget-missing'};
                if(matches.length!==1)return {verified,ctx,code:'widget-ambiguous'};
                widget=matches[0];
            }
            const key=verified.intent+':'+verified.target;
            return {verified,ctx,widget,handler:handlers[key]||null};
        }
        function samePlan(plan){
            const next=resolve(plan.verified,plan.ctx.skynet);
            if(next.code||next.ctx.main!==plan.ctx.main||next.ctx.owner!==plan.ctx.owner||next.ctx.tabIndex!==plan.ctx.tabIndex)return false;
            const sameEntry=(a,b)=>a.code===b.code&&a.widget?.card===b.widget?.card&&a.widget?.id===b.widget?.id&&a.handler===b.handler;
            return plan.entries?!!next.entries&&plan.entries.length===next.entries.length&&plan.entries.every((entry,i)=>sameEntry(entry,next.entries[i])):sameEntry(plan,next);
        }
        // A dialogue binding retains only owner/tab and target card identities,
        // not the command, transcript or adapter result. Capture before execute;
        // no context is learned from an unresolved or partially bound plan.
        function contextBinding(ctx,entries){
            const {main,owner:boundOwner,tabIndex}=ctx;
            const cards=entries.filter(e=>e.widget).map(e=>({type:e.widget.type,id:e.widget.id,card:e.widget.card}));
            return ()=>{
                const next=readContext(document,standbySignal);
                return !!next&&next.main===main&&next.owner===boundOwner&&next.tabIndex===tabIndex&&cards.every(expected=>{
                    const matches=next.widgets.filter(w=>w.type===expected.type);
                    return matches.length===1&&matches[0].id===expected.id&&matches[0].card===expected.card;
                });
            };
        }
        function inspect(command,{skynet=false}={}){
            const plan=resolve(command,skynet===true);
            if(plan.code)return reply(false,plan.code);
            if(plan.entries){
                const ready=plan.entries.some(e=>!e.code&&e.handler);
                const result=reply(ready,ready?'ready':'adapter-unavailable',
                    plan.entries.map(e=>parser.describe({...e.verified,ok:true})+'：'+(messages[e.code||(!e.handler?'adapter-unavailable':'ready')])).join('\n'));
                if(ready)result.isCurrent=()=>samePlan(plan);
                if(plan.entries.every(e=>!e.code&&e.handler))result.contextCheck=contextBinding(plan.ctx,plan.entries);
                return result;
            }
            const result=reply(!!plan.handler,plan.handler?'ready':'adapter-unavailable');
            if(plan.handler){result.isCurrent=()=>samePlan(plan);result.contextCheck=contextBinding(plan.ctx,[plan]);}
            return result;
        }
        function state(){return {state:active?(active.ended?'BLOCKED':'PROCESSING'):'IDLE',requestId:active?.id??null};}
        const wall=()=> (window.Date||Date).now();
        const mono=()=>typeof window.performance?.now==='function'?window.performance.now():wall();
        function expired(s){
            const w=wall()-s.wall,m=mono()-s.mono;
            return !Number.isFinite(w)||!Number.isFinite(m)||w<0||m<0||w>=30000||m>=30000;
        }
        function current(s){
            return active===s&&!s.ended&&!expired(s)&&samePlan(s.plan);
        }
        function finish(s,outcome,settled){
            if(active!==s)return;
            if(!s.ended){
                s.ended=true;
                window.clearTimeout(s.timer);
                s.done(outcome);
            }
            // A cancelled/timed-out adapter may still be running. Retain the
            // lease until it settles; never abort an existing shared Widget read.
            if(settled)active=null;
        }
        function cancel(requestId){
            const s=active;
            if(!s||s.ended||(requestId!==undefined&&requestId!==s.id))return false;
            finish(s,reply(false,'cancelled'),false);return true;
        }
        function executeMultiple(plan){
            if(!plan.entries.some(e=>!e.code&&e.handler))return Promise.resolve(reply(false,'adapter-unavailable'));
            return new Promise(done=>{
                const s={id:++sequence,plan,done,ended:false,timer:null,wall:wall(),mono:mono()};
                active=s;
                s.timer=window.setTimeout(()=>finish(s,reply(false,'timeout'),false),30000);
                const reads=new Map();
                const safeCheck=fn=>{try{return !fn||fn()===true;}catch(ignore){return false;}};
                async function readEntry(entry){
                    if(entry.code||!entry.handler)return reply(false,entry.code||'adapter-unavailable');
                    if(!current(s))return reply(false,'context-changed');
                    const context=Object.freeze({requestId:s.id,owner,...(standbySignal?{standbySignal}:{}),tabIndex:plan.ctx.tabIndex,skynet:plan.ctx.skynet,
                        widgetId:entry.widget?.id??null,card:entry.widget?.card??null,isCurrent:()=>current(s),
                        readShared(read){
                            if(!current(s)||typeof read!=='function')return Promise.resolve(null);
                            const key=entry.widget?.card??entry.verified.target;
                            if(!reads.has(key))reads.set(key,Promise.resolve().then(()=>current(s)?read():null));
                            return reads.get(key);
                        }});
                    const request=Object.freeze({intent:entry.verified.intent,target:entry.verified.target,params:Object.freeze({...entry.verified.params})});
                    try{
                        const value=await entry.handler(request,context);
                        if(!value||typeof value.ok!=='boolean'||typeof value.text!=='string'||!value.text.trim()||value.text.length>4000||
                            value.showWidget!==undefined||value.switchTab!==undefined||
                            (value.speechText!==undefined&&(typeof value.speechText!=='string'||value.speechText.length>600))||
                            (value.speechValidForMs!==undefined&&(!Number.isFinite(value.speechValidForMs)||value.speechValidForMs<0||value.speechValidForMs>60000))||
                            (value.speechCheck!==undefined&&typeof value.speechCheck!=='function'))return reply(false,'invalid-response');
                        const result=adapterReply(value,plan.ctx.skynet);
                        if(value.ok){result.check=value.speechCheck;result.ttl=value.speechValidForMs??60000;result.wall=wall();result.mono=mono();}
                        return result;
                    }catch(ignore){return reply(false,'adapter-failed');}
                }
                const remaining=r=>Math.min(r.ttl-(wall()-r.wall),r.ttl-(mono()-r.mono));
                const fresh=r=>wall()>=r.wall&&mono()>=r.mono&&remaining(r)>0&&safeCheck(r.check);
                // All tasks share one lease/deadline. Keep it until every task settles,
                // including cancelled/timeout work that is still using a shared read.
                Promise.resolve().then(()=>Promise.all(plan.entries.map(readEntry))).then(values=>{
                    if(expired(s)){finish(s,reply(false,'timeout'),true);return;}
                    if(!current(s)){finish(s,reply(false,'context-changed'),true);return;}
                    const results=values.map(r=>r.ok&&!fresh(r)?reply(false,'context-changed','取得した情報の有効性を確認できませんでした。'):r);
                    const good=results.filter(r=>r.ok),partial=good.length!==results.length;
                    const titles=plan.entries.map(e=>parser.describe({...e.verified,ok:true}));
                    const text=(partial?'一部または全ての照会を完了できませんでした。\n\n':'')+
                        results.map((r,i)=>titles[i]+'\n'+r.text).join('\n\n');
                    const response=reply(good.length>0,good.length===0?'adapter-failed':partial?'partial':'success',text);
                    if(good.length){
                        let speech=partial&&!plan.ctx.skynet?'一部の情報は取得できませんでした。':'';
                        const omitted='詳細は画面をご確認ください。';
                        for(let i=0;i<results.length;i++){
                            const r=results[i],part=plan.ctx.skynet
                                ?(r.ok?(r.speechText||omitted):titles[i]+'。'+explainFailure(plan.entries[i].verified,r.reason||r.code))
                                :titles[i]+'。'+(r.ok?(r.speechText||omitted):'取得できませんでした。');
                            if(speech.length+part.length+omitted.length>600){speech+=omitted;break;}
                            speech+=part;
                        }
                        response.speechText=speech;
                        response.speechValidForMs=Math.max(0,Math.floor(Math.min(...good.map(remaining))));
                        response.speechCheck=()=>samePlan(plan)&&good.every(fresh);
                    }else if(plan.ctx.skynet&&plan.entries.every(e=>e.verified.target==='traffic')){
                        response.reason=trafficFailure(results);
                    }
                    finish(s,response,true);
                }).catch(()=>finish(s,reply(false,expired(s)?'timeout':'adapter-failed'),true));
            });
        }
        function execute(command,options={}){
            if(options.confirmed!==true)return Promise.resolve(reply(false,'confirmation-required'));
            if(active)return Promise.resolve(reply(false,'busy'));
            const plan=resolve(command,options.skynet===true);
            if(plan.code)return Promise.resolve(reply(false,plan.code));
            if(options.automatic===true&&!(plan.entries?plan.entries.every(e=>readIntents.includes(e.verified.intent)):readIntents.includes(plan.verified.intent)))return Promise.resolve(reply(false,'confirmation-required'));
            if(plan.entries)return executeMultiple(plan);
            if(!plan.handler)return Promise.resolve(reply(false,'adapter-unavailable'));
            return new Promise(done=>{
                const s={id:++sequence,plan,done,ended:false,timer:null,wall:wall(),mono:mono()};
                active=s;
                s.timer=window.setTimeout(()=>finish(s,reply(false,'timeout'),false),30000);
                const context=Object.freeze({requestId:s.id,owner,...(standbySignal?{standbySignal}:{}),tabIndex:plan.ctx.tabIndex,skynet:plan.ctx.skynet,
                    widgetId:plan.widget?.id??null,card:plan.widget?.card??null,
                    isCurrent:()=>current(s)});
                const request=Object.freeze({intent:plan.verified.intent,target:plan.verified.target,params:Object.freeze({...plan.verified.params})});
                Promise.resolve().then(()=>{
                    if(!current(s))return reply(false,'context-changed');
                    return plan.handler(request,context);
                }).then(value=>{
                    if(expired(s)){finish(s,reply(false,'timeout'),true);return;}
                    if(!current(s)){finish(s,reply(false,'context-changed'),true);return;}
                    if(!value||typeof value.ok!=='boolean'||typeof value.text!=='string'||!value.text.trim()||value.text.length>4000||
                        (value.speechText!==undefined&&(typeof value.speechText!=='string'||value.speechText.length>600))){
                        finish(s,reply(false,'invalid-response'),true);return;
                    }
                    if(value.speechValidForMs!==undefined&&(!Number.isFinite(value.speechValidForMs)||value.speechValidForMs<0||value.speechValidForMs>60000)||
                        value.speechCheck!==undefined&&typeof value.speechCheck!=='function'){
                        finish(s,reply(false,'invalid-response'),true);return;
                    }
                    if(value.showWidget!==undefined&&(value.showWidget!==true||!value.ok||plan.verified.intent!=='widget.show'||!plan.widget)){
                        finish(s,reply(false,'invalid-response'),true);return;
                    }
                    if(value.switchTab!==undefined&&(!value.ok||plan.verified.intent!=='dashboard.switchTab'||plan.widget||
                        !Number.isInteger(value.switchTab)||value.switchTab!==plan.verified.params.tabIndex||value.switchTab===plan.ctx.tabIndex||value.showWidget!==undefined)){
                        finish(s,reply(false,'invalid-response'),true);return;
                    }
                    const response=adapterReply(value,plan.ctx.skynet);
                    if(value.switchTab!==undefined){
                        response.resolveTab=()=>{
                            const next=resolve(plan.verified);
                            return !next.code&&next.ctx.main===plan.ctx.main&&next.ctx.owner===plan.ctx.owner&&
                                next.ctx.tabIndex===plan.ctx.tabIndex&&next.verified.params.tabIndex===value.switchTab?
                                Object.freeze({main:plan.ctx.main,owner:plan.ctx.owner,fromTab:plan.ctx.tabIndex,tabIndex:value.switchTab}):null;
                        };
                    }
                    if(value.showWidget===true){
                        // Resolve again after modal hide, with the original
                        // owner/tab/card identity. No late lookup by type alone.
                        response.revealTarget=()=>{
                            const next=resolve(plan.verified);
                            return !next.code&&next.ctx.main===plan.ctx.main&&next.ctx.owner===plan.ctx.owner&&
                                next.ctx.tabIndex===plan.ctx.tabIndex&&next.widget?.card===plan.widget.card&&
                                next.widget?.id===plan.widget.id?plan.widget.card:null;
                        };
                    }
                    if(value.ok&&value.speechValidForMs!==undefined)response.speechValidForMs=value.speechValidForMs;
                    if(value.ok&&response.speechText){
                        const check=value.speechCheck;
                        response.speechCheck=()=>{
                            try{return samePlan(plan)&&(!check||check()===true);}
                            catch(ignore){return false;}
                        };
                    }
                    finish(s,response,true);
                }).catch(()=>finish(s,reply(false,expired(s)?'timeout':'adapter-failed'),true));
            });
        }
        return Object.freeze({inspect,execute,cancel,state});
    }
    window.IGuguruVoiceRouter=Object.freeze({create,explainFailure,trafficFailure});
})(window);
