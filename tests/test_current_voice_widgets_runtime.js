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
