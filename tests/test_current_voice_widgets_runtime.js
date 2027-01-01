'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const source=['voice-input.js','voice-parser.js','voice-router.js','voice-widgets.js'].map(n=>fs.readFileSync(path.join(__dirname,'../public/js',n),'utf8')).join('\n');
async function tests(load){
    let n=0;const check=(v,m)=>{if(!v)throw Error(m);n++;};
    const card={isConnected:true,dataset:{dashboardWidgetType:'weather',dashboardWidgetId:'17'},getClientRects:()=>[1]};
    const w={getComputedStyle:()=>({visibility:'visible'}),setTimeout:()=>1,clearTimeout(){}},doc={hidden:false};
    const main={isConnected:true,dataset:{dashboardUserId:'2',dashboardCurrentTab:'0',dashboardTabCount:'4'},querySelectorAll:()=>[card]};
    card.dataset.dashboardWidgetLocation='0';
    doc.querySelectorAll=()=>[main];
    load(w,doc);const api=w.IGuguruVoiceWidgets,ctx={card,widgetId:'17',isCurrent:()=>true},req={intent:'widget.refresh',target:'weather'};
    check(!(await api.refresh(req,ctx)).ok,'missing bridge');
    let calls=0;w.IGuguruWeatherRead={isCurrent:()=>true,refresh(c){calls++;check(c===card,'correct card');return {kind:'started',task:Promise.resolve({stale:false})};}};
    check((await api.refresh(req,ctx)).ok&&calls===1,'weather refresh');
    check(!(await api.refresh(req,{...ctx,isCurrent:()=>false})).ok&&calls===1,'stale context');
    check(!(await api.refresh({...req,target:'traffic'},ctx)).ok&&calls===1,'wrong type');
    for(const [kind,data,ok] of [['joined',{stale:false},true],['blocked',null,false],['unavailable',null,false],['started',{stale:true},false],['started',null,false]]){
        w.IGuguruWeatherRead.refresh=()=>({kind,task:Promise.resolve(data)});
        const result=await api.refresh(req,ctx);
        check(result.ok===ok,'weather '+kind);
        check(!result.speechText,'no operation narration');
    }
    w.IGuguruWeatherRead.refresh=()=>({kind:'started',task:Promise.resolve({stale:false})});
    w.IGuguruWeatherRead.isCurrent=()=>false;
    check(!(await api.refresh(req,ctx)).ok,'superseded Weather refresh');
    for(const [type,key] of [['traffic','IGuguruTrafficRead'],['disaster','IGuguruDisasterRead']]){
        card.dataset.dashboardWidgetType=type;
        const snapshot={data:{}};
        w[key]={refresh:()=>({kind:'started',task:Promise.resolve(snapshot)}),isCurrent:()=>true};
        check((await api.refresh({...req,target:type},ctx)).ok,'refresh '+type);
        w[key].isCurrent=()=>false;check(!(await api.refresh({...req,target:type},ctx)).ok,'superseded '+type);
    }
    card.dataset.dashboardWidgetType='weather';
    const show={intent:'widget.show',target:'weather'};
    check(api.show(show,ctx).showWidget===true,'show intent');
    check(!api.show(show,{...ctx,isCurrent:()=>false}).ok,'stale show');
    const parser=w.IGuguruVoiceParser,router=w.IGuguruVoiceRouter.create({owner:'2',document:doc,adapters:{'widget.show:weather':api.show,'widget.refresh:weather':()=>({ok:true,text:'x',showWidget:true})}});
    const command=parser.parse('天気を表示して');
    check(router.inspect(command).ok,'preflight');
    check((await router.execute(command)).code==='confirmation-required','explicit confirmation');
    const r=await router.execute(command,{confirmed:true});
    check(r.ok&&r.revealTarget()===card,'bound reveal target');
    main.dataset.dashboardUserId='3';check(r.revealTarget()===null,'owner changed');main.dataset.dashboardUserId='2';
    main.dataset.dashboardCurrentTab='1';check(r.revealTarget()===null,'tab changed');main.dataset.dashboardCurrentTab='0';
    card.isConnected=false;check(r.revealTarget()===null,'detached');card.isConnected=true;
    check((await router.execute(parser.parse('天気を更新して'),{confirmed:true})).code==='invalid-response','refresh cannot reveal');
    // Personal data adapters: fixtures use only the existing read interfaces.
    const day=new Date(),iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
    const today=iso(day);day.setDate(day.getDate()+1);const tomorrow=iso(day);
    let live=true,reads=[];
    const personal=(target,period)=>({intent:target+'.query',target,params:period?{period}:{}});
    const contextFor=type=>{
        card.dataset.dashboardWidgetType=type;
        return {...ctx,tabIndex:0,isCurrent:()=>live};
    };
    let snapValid=true;
    w.IGuguruVoiceCalendarRead={
        async read(c,start,end){check(c===card&&start===today&&end===tomorrow,'calendar bounded dates');return {data:{range_start:start,range_end:end,events:[{title:'PRIVATE_EVENT',occurrence_start_date:tomorrow,occurrence_end_date:tomorrow,all_day:false,start_time:'09:00'}]}};},
        isCurrent:()=>snapValid
    };
    const cal=await api.query(personal('calendar','tomorrow'),contextFor('calendar'));
    check(cal.ok&&cal.text.includes('09:00 PRIVATE_EVENT')&&!cal.speechText.includes('PRIVATE_EVENT'),'calendar display details, speech count only');
    snapValid=false;check(!cal.speechCheck(),'calendar freshness guard');snapValid=true;
    const empty=await api.query(personal('calendar','today'),contextFor('calendar'));
    check(empty.ok&&empty.text.includes('0件')&&empty.text.includes('外部Calendar'),'calendar empty qualified');
    card.getAttribute=key=>key==='aria-busy'?'false':null;
    card.dataset.mailFolder='INBOX';
    w.IGuguruDashboardCore={async apiRequestPromise(action,payload){
        reads.push({action,payload});
        if(action==='widget.list')return {ok:true,data:{widgets:[{widget_id:'17',widget_type:'task',tasks:[
            {title:'PRIVATE_TASK',completed:false,due_date:today},
            {title:'done',completed:true,due_date:today},
            {title:'future',completed:false,due_date:tomorrow},
            {title:'undated',completed:false,due_date:''}
        ]}]}};
        if(action==='mail.widget.fetch')return {ok:true,data:{folder:'INBOX',unread_count:7,fetched_at:new Date().toISOString(),messages:[{subject:'PRIVATE_MAIL'}]}};
        if(action==='stock.count')return {ok:true,data:{count:12}};
        throw Error('unreviewed request');
    }};
    const task=await api.query(personal('task','today'),contextFor('task'));
    check(task.ok&&task.text.includes('1件')&&task.text.includes('PRIVATE_TASK')&&!task.speechText.includes('PRIVATE_TASK')&&!task.text.includes('undated'),'today unfinished dated tasks only');
    const brief=async(target,period)=>api.query(personal(target,period),{...contextFor(target),skynet:true});
    check((await brief('task','today')).speechText==='今日までが期限の未完了のタスクは1件です。','task scope without titles');
    check((await api.query(personal('task','all'),contextFor('task'))).text.includes('3件'),'all unfinished tasks');
    const mail=await api.query(personal('mail'),contextFor('mail'));
    check(mail.ok&&mail.text.includes('7件')&&!mail.text.includes('PRIVATE_MAIL'),'mail count only');
    check((await brief('mail')).speechText==='現在のフォルダーの未読メールは7件です。','no subjects in concise speech');
    card.dataset.mailFolder='Other';check(!mail.speechCheck(),'mail folder change invalidates speech');
    check(!(await api.query(personal('mail'),contextFor('mail'))).ok,'mail mismatched folder rejected');
    card.dataset.feedState='ready';let newCount='3';card.querySelectorAll=()=>[{textContent:newCount}];
    const feed=await api.query(personal('feed'),contextFor('feed'));
    check(feed.ok&&feed.text.includes('3件')&&feed.text.includes('再取得なし'),'displayed RSS count');
    check((await brief('feed')).speechText==='表示中のRSSの新着は3件です。','displayed scope is explicit');
    newCount='4';check(!feed.speechCheck(),'RSS changed count invalidated');
    card.dataset.feedState='loading';check(!(await api.query(personal('feed'),contextFor('feed'))).ok,'RSS loading not zero');
    const stockCtx={card:null,widgetId:null,tabIndex:0,isCurrent:()=>live};
    const stock=await api.query(personal('stock'),stockCtx);
    check((await api.query(personal('stock'),{...stockCtx,skynet:true})).speechText==='保存した記事は12件です。','stock count only');
    check(stock.ok&&stock.text.includes('12件')&&Object.keys(reads.at(-1).payload).length===0,'stock count without owner selector');
    live=false;check(!(await api.query(personal('stock'),stockCtx)).ok,'stale stock context');live=true;
    const stockRouter=w.IGuguruVoiceRouter.create({owner:'2',document:doc,adapters:{'stock.query:stock':api.query,'task.query:task':api.query}});
    card.dataset.dashboardWidgetType='task';
    const combined=parser.parse('タスクと保存した記事を教えて');
    const pre=reads.length;check(stockRouter.inspect(combined).ok&&reads.length===pre,'no personal data requests on inspect');
    const response=await stockRouter.execute(combined,{confirmed:true});
    check(response.ok&&response.text.includes('PRIVATE_TASK')&&response.text.includes('12件')&&!response.speechText.includes('PRIVATE_TASK'),'stock and task compound');
    check(reads.slice(pre).every(v=>!('owner_id'in v.payload)&&!('user_id'in v.payload)),'no owner passed by client');
    card.dataset.dashboardWidgetType='memo';check(api.show({intent:'widget.show',target:'memo'},ctx).showWidget===true,'memo reveal only');
    card.dataset.dashboardWidgetType='weather';
    // Missing hidden event must release the modal/document/window listeners.
    const listeners=new Map();let deadline=null,cleared=false,shown=true;
    const target={classList:{contains:()=>shown},addEventListener(k,v){listeners.set('modal:'+k,v);},removeEventListener(k){listeners.delete('modal:'+k);}};
    w.addEventListener=(k,v)=>listeners.set('window:'+k,v);
    w.removeEventListener=k=>listeners.delete('window:'+k);
    doc.addEventListener=(k,v)=>listeners.set('doc:'+k,v);
    doc.removeEventListener=k=>listeners.delete('doc:'+k);
    w.setTimeout=(fn,ms)=>{check(ms===5000,'bounded reveal listener');deadline=fn;return 1;};
    w.clearTimeout=()=>{cleared=true;};
    w.bootstrap={Modal:{getInstance:()=>({hide(){shown=false;}})}};
    check(api.reveal(()=>card,target)&&listeners.size===3,'reveal installs lifecycle guards');
    deadline();check(cleared&&listeners.size===0,'missing hidden event cleans up');
    return n;
}
tests((window,document)=>vm.runInNewContext(source,{window,document})).then(n=>console.log('PASS: Voice Widget operations ('+n+' assertions)')).catch(e=>{console.error(e);process.exitCode=1;});
