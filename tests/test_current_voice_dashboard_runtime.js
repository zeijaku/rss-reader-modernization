'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const source=['voice-input.js','voice-parser.js','voice-router.js','voice-dashboard.js','dashboard-tab-swipe.js'].map(n=>fs.readFileSync(path.join(__dirname,'../public/js',n),'utf8')).join('\n');
async function tests(load){
    let n=0;const check=(v,m)=>{if(!v)throw Error(m);n++;};
    const main={isConnected:true,dataset:{dashboardUserId:'2',dashboardCurrentTab:'0',dashboardTabCount:'4'},querySelectorAll:()=>[]};
    const modal={isConnected:true,classList:{contains:()=>true}};
    const gpt={getAttribute:()=>gptBlocked?'true':'false'};
    let blocker='',gptBlocked=false,gptPresent=false,mailValue='',mailAttachments=0,otherOverlay=false,confirmed=true,confirmCount=0,afterConfirm=null,drawer=false,drag=false,navigations=[];
    const doc={hidden:false,querySelectorAll(q){
        if(q==='#main-content')return [main];
        if(q.startsWith('.modal.show'))return otherOverlay?[modal,{}]:[modal];
        if(q.startsWith('#composeMailForm .composeMailTo'))return [{value:mailValue}];
        if(q==='.openai-widget')return gptPresent?[gpt]:[];
        return [];
    },querySelector(q){
        if(q==='#composeMailForm .composeMailAttachmentList')return {children:{length:mailAttachments}};
        if(blocker&&q.includes(blocker))return {};
        return null;
    }};
    const w={setTimeout:()=>1,clearTimeout(){},location:{assign:url=>navigations.push(url)},confirm(){confirmCount++;afterConfirm?.();return confirmed;}};
    const jq=()=>({length:0});
    load(w,doc,jq);const api=w.IGuguruVoiceDashboard,parser=w.IGuguruVoiceParser;
    w.IGuguruDashboardTabSwipe.initTabSwipe({isDrawerActive:()=>drawer,isWidgetDragging:()=>drag});
    const router=w.IGuguruVoiceRouter.create({owner:'2',document:doc,adapters:{'dashboard.switchTab:dashboard':api.switchTab}});
    const command=parser.parse('タブ2を開いて'),run=()=>router.execute(command,{confirmed:true});
    check(router.inspect(command).ok&&navigations.length===0,'preflight no navigation');
    check((await router.execute(command)).code==='confirmation-required','explicit execution');
    const same=await router.execute(parser.parse('タブ1を開いて'),{confirmed:true});
    check(same.ok&&!same.resolveTab&&confirmCount===0&&navigations.length===0,'same tab no reload');
    const r=await run();check(r.ok&&r.resolveTab().tabIndex===1&&navigations.length===0,'bound intent');
    for(const [field,value] of [['dashboardUserId','3'],['dashboardCurrentTab','2'],['dashboardTabCount','3']]){
        const original=main.dataset[field];main.dataset[field]=value;check(!r.resolveTab(),'invalidated '+field);main.dataset[field]=original;
    }
    const nav=()=>api.navigate(r.resolveTab,modal);
    confirmed=false;check(!nav().ok&&confirmCount===1&&navigations.length===0,'confirmation declined');confirmed=true;
    for(const [selector,label] of [['data-memo-inline-editing','memo'],['data-memo-inline-saving','memo save'],['data-memo-check-saving','memo checklist save'],['.memo-card[aria-busy','memo pending'],['compose-mail-submit','mail send'],['widget-sort-saving','sort'],['data-request-pending','mutation']]){
        blocker=selector;const before=confirmCount;check(!nav().ok&&confirmCount===before&&navigations.length===0,label+' blocks');
    }blocker='';
    mailValue='draft';check(!nav().ok&&navigations.length===0,'mail draft');mailValue='';
    mailAttachments=1;check(!nav().ok&&navigations.length===0,'mail attachments');mailAttachments=0;
    gptPresent=true;gptBlocked=true;check(!nav().ok&&navigations.length===0,'GPT inactive drafts/busy');gptBlocked=false;
    otherOverlay=true;check(!nav().ok&&navigations.length===0,'competing overlay');otherOverlay=false;
    doc.hidden=true;check(!nav().ok&&navigations.length===0,'hidden');doc.hidden=false;
    afterConfirm=()=>{main.dataset.dashboardUserId='3';};check(!nav().ok&&navigations.length===0,'owner change during confirmation');main.dataset.dashboardUserId='2';
    afterConfirm=()=>{mailValue='new draft';};check(!nav().ok&&navigations.length===0,'new draft during confirmation');mailValue='';afterConfirm=null;
    drawer=true;check(!nav().ok&&navigations.length===0,'drawer guard');drawer=false;
    drag=true;check(!nav().ok&&navigations.length===0,'drag guard');drag=false;
    check(nav().ok&&navigations.length===1&&navigations[0]==='./?tab=1','existing relative route');
    const evil=w.IGuguruVoiceRouter.create({owner:'2',document:doc,adapters:{'dashboard.switchTab:dashboard':()=>({ok:true,text:'x',switchTab:3})}});
    check((await evil.execute(command,{confirmed:true})).code==='invalid-response','reject altered destination');
    check(!w.IGuguruDashboardTabSwipe.navigateFromVoice({...r.resolveTab(),tabIndex:4}),'reject out of range');
    check(!w.IGuguruDashboardTabSwipe.navigateFromVoice({...r.resolveTab(),tabIndex:0}),'reject same tab');
    return n;
}
tests((window,document,jQuery)=>vm.runInNewContext(source,{window,document,jQuery})).then(n=>console.log('PASS: Voice Dashboard navigation ('+n+' assertions)')).catch(e=>{console.error(e);process.exitCode=1;});
