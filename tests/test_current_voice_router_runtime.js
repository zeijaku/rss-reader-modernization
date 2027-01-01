'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const source=['voice-input.js','voice-parser.js','voice-router.js'].map(n=>fs.readFileSync(path.join(__dirname,'../public/js',n),'utf8')).join('\n');
async function tests(load){
    let count=0;const check=(v,msg)=>{if(!v)throw Error(msg);count++;};
    let clock=0,wall=100000,mono=1000;const timers=new Map(),w={Date:{now:()=>wall},performance:{now:()=>mono},setTimeout(fn){timers.set(++clock,fn);return clock;},clearTimeout(id){timers.delete(id);}};
    load(w);const parser=w.IGuguruVoiceParser,api=w.IGuguruVoiceRouter;
    const card=(id,type,tab='0')=>({isConnected:true,dataset:{dashboardWidgetId:id,dashboardWidgetType:type,dashboardWidgetLocation:tab}});
    let cards=[card('17','weather'),card('18','traffic'),card('19','disaster')];
    const main={isConnected:true,dataset:{dashboardUserId:'2',dashboardCurrentTab:'0',dashboardTabCount:'4'},querySelectorAll:()=>cards};
    const doc={hidden:false,querySelectorAll:()=>[main]};
    const command=parser.parse('明日の天気を教えて');
    const create=(adapters={},owner='2')=>api.create({owner,document:doc,adapters});
    const no=create();
    check(no.inspect(command).code==='adapter-unavailable','no real adapter');
    check((await no.execute(command,{confirmed:true})).code==='adapter-unavailable','not executed');
    check((await no.execute(command)).code==='confirmation-required','explicit confirmation');
    let automaticCalls=0;
    const automaticRouter=create({
        'weather.query:weather':()=>{automaticCalls++;return {ok:true,text:'read',speechText:'read'};},
        'traffic.query:traffic':()=>{automaticCalls++;return {ok:true,text:'traffic'};},
        'widget.refresh:weather':()=>{automaticCalls++;return {ok:true,text:'refresh'};},
        'widget.show:weather':()=>{automaticCalls++;return {ok:true,text:'show'};},
        'dashboard.switchTab:dashboard':()=>{automaticCalls++;return {ok:true,text:'tab'};}
    });
    for(const raw of ['天気を更新して','天気を表示して','タブ2を開いて']){
        check((await automaticRouter.execute(parser.parse(raw),{confirmed:true,automatic:true})).code==='confirmation-required','router denies automatic '+raw);
    }
    check(automaticCalls===0,'no mutating adapter invoked automatically');
    const sky={skynet:true,confirmed:true,automatic:true};
    for(const raw of ['天気を更新して','天気を表示して','タブ2を開いて','メモを表示して']){
        const action=parser.parseSkynet(raw);
        check(automaticRouter.inspect(action,sky).code==='confirmation-required','detector preview is read only');
        check((await automaticRouter.execute(action,{...sky,automatic:false})).code==='confirmation-required','detector cannot grant manual '+raw);
    }
    const precise=parser.parseSkynet('明日の最高気温は？');
    check(automaticRouter.inspect(precise,sky).isCurrent()&&!automaticRouter.inspect(precise).ok,'reparse in original scope');
    check(!(await automaticRouter.execute({...precise,params:{...precise.params,metric:'low'}},sky)).ok,'reject forged metric');
    const compound=parser.parseSkynet('明日の最高気温と最低気温は？');
    check(automaticRouter.inspect(compound,sky).ok&&!automaticRouter.inspect(compound).ok,'compound scope');
    compound.params.queries[1].params.metric='high';
    check(!(await automaticRouter.execute(compound,sky)).ok&&automaticCalls===0,'reject forged subquery');
    const feedback=create({
        'weather.query:weather':(req,ctx)=>({ok:true,text:'Weather',speechText:ctx.skynet?'予報です。':'通常です。'}),
        'traffic.query:traffic':()=>({ok:false,reason:'route-missing',text:'PRIVATE',speechText:'PRIVATE'})
    });
    const partial=await feedback.execute(parser.parseSkynet('天気とJRの運行状況は？'),sky);
    check(partial.code==='partial'&&partial.speechCheck()&&partial.speechText.includes('予報です。')&&partial.speechText.includes('登録されていません')&&!partial.speechText.includes('PRIVATE'),'scoped compound failure');
    check((await feedback.execute(command,{confirmed:true})).speechText==='通常です。','same lease returns to ordinary route');
    check(!api.explainFailure(precise,'PRIVATE').includes('PRIVATE')&&api.explainFailure(precise,'widget-ambiguous').includes('複数'),'fixed failure vocabulary');
    check((await automaticRouter.execute(command,{confirmed:true,automatic:true})).ok&&automaticCalls===1,'automatic read accepted');
    check((await automaticRouter.execute(parser.parse('天気と運行情報を教えて'),{confirmed:true,automatic:true})).ok&&automaticCalls===3,'automatic compound read accepted');
    check((await automaticRouter.execute(parser.parse('天気を更新して'),{confirmed:true})).ok&&automaticCalls===4,'manual refresh retained');
    check(no.inspect(parser.parse('タブ2を開いて')).code==='adapter-unavailable','tab planned');
    check(no.inspect(parser.parse('天気を更新しないで')).code==='invalid-command','failed parse');
    for(const c of [{...command,schema:2},{...command,ok:false},{...command,intent:'widget.refresh'},{...command,target:'traffic'},{...command,raw:'天気を更新しないで'},{...command,normalized:'fake'},{...command,params:{...command.params,period:'now'}},{...command,params:{...command.params,widgetId:'17'}},{...command,params:null},{...command,extra:1},null]){
        check(no.inspect(c).code==='invalid-command','reject forged result');
    }
    check(create({},'3').inspect(command).code==='invalid-context','wrong owner');
    check(create({},'').inspect(command).code==='invalid-context','no owner');
    doc.hidden=true;check(no.inspect(command).code==='invalid-context','hidden');doc.hidden=false;
    main.dataset.dashboardCurrentTab='';check(no.inspect(command).code==='invalid-context','non dashboard');main.dataset.dashboardCurrentTab='0';
    cards.push(card('20','weather'));check(no.inspect(command).code==='widget-ambiguous','duplicate type');cards.pop();
    cards.push(card('17','traffic'));check(no.inspect(command).code==='invalid-context','duplicate id');cards.pop();
    cards.push(card('21','weather','1'));check(no.inspect(command).code==='invalid-context','wrong tab card');cards.pop();
    const first=cards.shift();check(no.inspect(command).code==='widget-missing','missing');cards.unshift(first);
    let calls=0,release,context;
    const router=create({'weather.query:weather':(req,ctx)=>{
        calls++;context=ctx;
        check(req.intent==='weather.query'&&req.target==='weather'&&req.params.period==='tomorrow','typed request');
        check(!('raw'in req)&&!('normalized'in req)&&Object.isFrozen(req.params),'no raw; immutable params');
        check(ctx.owner==='2'&&ctx.widgetId==='17'&&ctx.card===first&&ctx.isCurrent(),'bound context');
        return new Promise(done=>{release=done;});
    },'weather.query:traffic':()=>{throw Error('wrong target');}});
    const confirmation=router.inspect(command);
    check(confirmation.ok&&confirmation.isCurrent()&&calls===0,'inspect never runs');
    cards[0]=card('17','weather');check(!confirmation.isCurrent(),'confirmation bound to original card');cards[0]=first;
    const pending=router.execute(command,{confirmed:true});await Promise.resolve();
    check(calls===1&&router.state().state==='PROCESSING','started');
    check((await router.execute(command,{confirmed:true})).code==='busy'&&calls===1,'single flight');
    check(!router.cancel(999),'stale cancel rejected');
    release({ok:true,text:'予報のテスト',speechText:'予報'});const response=await pending;
    check(response.ok&&response.code==='success'&&response.speechText==='予報','response');
    check(router.state().state==='IDLE'&&!context.isCurrent(),'released');
    check(response.speechCheck(),'speech bound after router release');
    cards[0]=card('17','weather');check(!response.speechCheck(),'replacement invalidates speech');cards[0]=first;
    const second=router.execute(command,{confirmed:true});await Promise.resolve();
    check(router.cancel(router.state().requestId),'cancel');
    check((await second).code==='cancelled'&&router.state().state==='BLOCKED'&&!context.isCurrent(),'cancel retains lease');
    check((await router.execute(command,{confirmed:true})).code==='busy','no overlapping cancelled adapter');
    release({ok:true,text:'late'});await Promise.resolve();await Promise.resolve();await Promise.resolve();
    check(router.state().state==='IDLE','late settle releases');
    const third=router.execute(command,{confirmed:true});await Promise.resolve();
    [...timers.values()][0]();check((await third).code==='timeout'&&router.state().state==='BLOCKED','timeout lease');
    release({ok:true,text:'late'});await Promise.resolve();await Promise.resolve();await Promise.resolve();
    check(router.state().state==='IDLE','timeout settle releases');
    const fourth=router.execute(command,{confirmed:true});await Promise.resolve();cards[0]=card('17','weather');
    check(!context.isCurrent(),'replacement invalidates context');
    release({ok:true,text:'stale'});check((await fourth).code==='context-changed','discard stale response');cards[0]=first;
    const delayed=router.execute(command,{confirmed:true});await Promise.resolve();
    mono+=30000;check(!context.isCurrent(),'monotonic deadline even when timer throttled');
    release({ok:true,text:'late'});check((await delayed).code==='timeout'&&router.state().state==='IDLE','late result rejected without timer');
    const rollback=router.execute(command,{confirmed:true});await Promise.resolve();wall--;
    release({ok:true,text:'late'});check((await rollback).code==='timeout'&&router.state().state==='IDLE','clock rollback rejected');
    const run=handler=>create({'weather.query:weather':handler}).execute(command,{confirmed:true});
    check((await run(()=>({get ok(){throw Error('bad response');}}))).code==='adapter-failed','response getter exception settles');
    const speech=await run(()=>({ok:true,text:'x',speechText:'x',speechCheck(){throw Error('invalid');}}));
    check(!speech.speechCheck(),'speech guard exception fails closed');
    check((await run(()=>{throw Error('secret');})).code==='adapter-failed','exception');
    check((await run(()=>({ok:true,text:'',speechText:'x'}))).code==='invalid-response','empty response');
    check((await run(()=>({ok:true,text:'x',speechText:'a'.repeat(601)}))).code==='invalid-response','oversize speech');
    check((await run(()=>({ok:false,text:'利用不可',speechText:'読み上げ禁止'}))).speechText==='','failure speech suppressed');
    check((await run(()=>({ok:true,text:'<img src=x>'}))).text==='<img src=x>','text contract');
    const multi=parser.parse('今日の天気と運行情報と災害情報を教えて');
    const pair=parser.parse('今日の気温と明日の気温を教えて');
    let multiCalls=[],reads=0,valid=true;
    const adapters={
        'weather.query:weather':async(req,ctx)=>{
            multiCalls.push(req.target);
            check(Object.isFrozen(req)&&Object.isFrozen(req.params)&&ctx.card===first,'multi typed weather');
            const data=await ctx.readShared(()=>{reads++;return {value:18};});
            return {ok:true,text:req.params.period+' 気温 '+data.value,speechText:'気温18度',speechCheck:()=>valid};
        },
        'traffic.query:traffic':()=>{multiCalls.push('traffic');return {ok:true,text:'運行正常',speechText:'運行正常',speechValidForMs:5000};},
        'disaster.query:disaster':()=>{multiCalls.push('disaster');throw Error('secret');}
    };
    const combined=create(adapters);
    const pre=combined.inspect(multi);
    check(pre.ok&&pre.isCurrent()&&pre.contextCheck()&&multiCalls.length===0,'multi inspect no reads and bound context');
    check((await combined.execute(multi)).code==='confirmation-required','multi explicit submit');
    const forged=JSON.parse(JSON.stringify(multi));forged.params.queries[0].intent='widget.refresh';
    check(combined.inspect(forged).code==='invalid-command','multi reject forged operation');
    const forgedPeriod=JSON.parse(JSON.stringify(multi));forgedPeriod.params.queries[0].params.period='tomorrow';
    check((await combined.execute(forgedPeriod,{confirmed:true})).code==='invalid-command','multi reject forged params');
    const swapped=JSON.parse(JSON.stringify(multi));swapped.params.queries.reverse();
    check(combined.inspect(swapped).code==='invalid-command','multi reject reordered plan');
    check(create(adapters,'3').inspect(multi).code==='invalid-context','multi wrong owner');
    let mixed=await combined.execute(multi,{confirmed:true});
    check(mixed.ok&&mixed.code==='partial'&&mixed.text.includes('気温 18')&&mixed.text.includes('運行正常')&&mixed.text.includes('命令処理に失敗')&&!mixed.text.includes('secret'),'partial success with explicit failure');
    check(mixed.speechText.includes('一部の情報')&&mixed.speechValidForMs===5000&&mixed.speechCheck(),'partial guarded speech');
    valid=false;check(!mixed.speechCheck(),'multi invalidated snapshot');valid=true;
    reads=0;multiCalls=[];
    const temperatures=await combined.execute(pair,{confirmed:true});
    check(temperatures.ok&&temperatures.code==='success'&&reads===1&&multiCalls.length===2,'one shared read for same card');
    check(temperatures.text.includes('today')&&temperatures.text.includes('tomorrow'),'two dates');
    const missing=cards.splice(1,1)[0];
    check(combined.inspect(multi).ok&&combined.inspect(multi).text.includes('対象Widgetがありません'),'missing partial inspection');
    mixed=await combined.execute(multi,{confirmed:true});
    check(mixed.ok&&mixed.code==='partial'&&mixed.text.includes('対象Widgetがありません'),'missing partial result');
    cards.splice(1,0,missing);
    const held=combined.inspect(multi);
    cards[1]=card('18','traffic');check(!held.isCurrent()&&!held.contextCheck(),'multi preflight and dialogue card replaced');cards[1]=missing;
    let releaseMulti,releaseSecond,started=0;
    const blocking=create({
        'weather.query:weather':()=>{started++;return new Promise(r=>{releaseMulti=r;});},
        'traffic.query:traffic':()=>{started++;return new Promise(r=>{releaseSecond=r;});}
    });
    const two=parser.parse('天気と運行情報を教えて');
    const drain=async()=>{for(let i=0;i<16;i++)await Promise.resolve();};
    const pendingMulti=blocking.execute(two,{confirmed:true});await drain();
    check(started===2&&blocking.state().state==='PROCESSING','multi one active lease');
    check((await blocking.execute(command,{confirmed:true})).code==='busy','single cannot overlap multi');
    check(blocking.cancel()&&(await pendingMulti).code==='cancelled'&&blocking.state().state==='BLOCKED','multi cancellation');
    releaseMulti({ok:true,text:'late weather'});await drain();
    check(blocking.state().state==='BLOCKED','wait for all cancelled tasks');
    releaseSecond({ok:true,text:'late traffic'});await drain();
    check(blocking.state().state==='IDLE','all settled');
    const timed=blocking.execute(two,{confirmed:true});await drain();
    [...timers.values()][0]();check((await timed).code==='timeout'&&blocking.state().state==='BLOCKED','multi deadline');
    releaseMulti({ok:true,text:'late'});releaseSecond({ok:true,text:'late'});await drain();
    check(blocking.state().state==='IDLE','timeout release');
    const changed=blocking.execute(two,{confirmed:true});await drain();
    cards[1]=card('18','traffic');
    releaseMulti({ok:true,text:'stale weather'});releaseSecond({ok:true,text:'stale traffic'});
    check((await changed).code==='context-changed','multi reject changed card');cards[1]=missing;
    const bad=create({'weather.query:weather':()=>({ok:true,text:'bad',showWidget:true}),'traffic.query:traffic':()=>({ok:true,text:'safe'})});
    const badResult=await bad.execute(two,{confirmed:true});
    check(badResult.code==='partial'&&!badResult.revealTarget&&badResult.text.includes('処理結果を確認できません'),'multi rejects navigation response');
    const stale=create({'weather.query:weather':()=>({ok:true,text:'expired forecast',speechText:'expired',speechCheck:()=>false}),'traffic.query:traffic':()=>({ok:true,text:'valid traffic',speechText:'valid'})});
    const staleResult=await stale.execute(two,{confirmed:true});
    check(staleResult.code==='partial'&&!staleResult.text.includes('expired forecast')&&staleResult.text.includes('valid traffic'),'discard stale item before aggregate');
    const allFail=create({'weather.query:weather':()=>({ok:false,text:'unavailable weather'}),'traffic.query:traffic':()=>({ok:false,text:'unavailable traffic'})});
    const failedResult=await allFail.execute(two,{confirmed:true});
    check(!failedResult.ok&&!failedResult.speechText&&failedResult.text.includes('unavailable weather')&&failedResult.text.includes('unavailable traffic'),'all fail without success speech');
    const long=create({'weather.query:weather':()=>({ok:true,text:'長い予報',speechText:'あ'.repeat(590)}),'traffic.query:traffic':()=>({ok:true,text:'長い運行',speechText:'い'.repeat(590)})});
    const longResult=await long.execute(two,{confirmed:true});
    check(longResult.ok&&longResult.speechText.length<=600&&longResult.speechText.includes('詳細は画面'),'bounded speech without truncating safety sentences');
    load(w);check(w.IGuguruVoiceRouter===api,'singleton');
    return count;
}
tests(window=>vm.runInNewContext(source,{window})).then(count=>console.log('PASS: Voice command router ('+count+' assertions)')).catch(e=>{console.error(e);process.exitCode=1;});
