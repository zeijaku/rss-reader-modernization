'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const source = fs.readFileSync(path.join(__dirname, '../public/js/voice-engine.js'), 'utf8');
function runTests(load) {
    let count=0;
    function check(cond, message) { if(!cond) throw new Error(message); count++; }
    function fixture(opts={}) {
        const instances=[];
        class Mock {
            constructor(){instances.push(this);}
            start(){this.started=true;if(opts.startThrows)throw Error('start');}
            stop(){this.stops=(this.stops||0)+1;if(opts.stopThrows)throw Error('stop');}
            abort(){this.aborts=(this.aborts||0)+1;if(opts.abortThrows)throw Error('abort');}
            result(...rows){this.onresult({resultIndex:0,results:rows.map(([transcript,isFinal])=>Object.assign([{transcript}],{isFinal}))});}
        }
        const w={isSecureContext:!opts.insecure};
        if(!opts.unsupported)w[opts.standard?'SpeechRecognition':'webkitSpeechRecognition']=Mock;
        const d=opts.blocked?{permissionsPolicy:{allowsFeature:()=>false}}:{};
        const engine=load(w,d);
        const states=[], results=[], interim=[];
        const begin=(extra={})=>engine.start({onState:x=>states.push(x.state),onComplete:x=>results.push(x),onInterim:x=>interim.push(x),...extra});
        return {engine,w,d,instances,states,results,interim,begin};
    }
    for(const [opts,code] of [[{insecure:true},'insecure-context'],[{unsupported:true},'unsupported'],[{blocked:true},'policy-blocked']]){
        const f=fixture(opts);check(f.engine.capability().code===code,code+' capability');check(f.begin().code===code&&f.instances.length===0,code+' start blocked');
    }
    {
        const f=fixture({standard:true});check(f.engine.capability().available,'standard constructor');check(f.begin({mode:'other'}).code==='invalid-mode','invalid mode');
        check(f.begin().ok,'start accepted');const r=f.instances[0];check(r.lang==='ja-JP'&&!r.continuous&&r.interimResults&&r.maxAlternatives===1,'Japanese command options');
        check(f.engine.state().state==='STARTING'&&f.begin().code==='busy','start ownership');check(!f.engine.stop(),'stop while starting rejected');
        r.onstart();check(f.engine.state().state==='LISTENING','listening');
        r.result(['3 d プリンター',false]);check(f.interim[0].interim==='3 d プリンター','interim raw');
        r.result(['3 d プリンターの記事を探して',true]);check(f.results.length===0,'no early completion');
        check(f.engine.stop()&&r.stops===1&&f.engine.state().state==='STOPPING','stop commits only at end');
        check(!f.engine.stop()&&f.begin().code==='busy','no duplicate stop or start');r.onend();
        check(f.results[0].outcome==='success'&&f.results[0].transcript==='3 d プリンターの記事を探して','raw final text');
        check(f.states.join(',')==='STARTING,LISTENING,STOPPING,IDLE','state transitions');
        r.onend();check(f.results.length===1,'duplicate end ignored');
        check(f.begin({mode:'dictation'}).ok,'dictation starts');const n=f.instances[1];check(n.continuous,'dictation continuous');
        r.onstart();r.result(['old',true]);r.onerror({error:'network'});r.onend();check(f.engine.state().state==='STARTING'&&f.results.length===1,'old callbacks ignored');
        n.onstart();n.result(['一行目',true],['二行目',false]);n.result(['一行目',true],['二行目',true]);n.onend();check(f.results[1].transcript==='一行目 二行目','multi final segments');
    }
    {
        const f=fixture();f.begin();const r=f.instances[0];check(f.engine.abort()&&r.aborts===1,'cancel starting');r.onstart();r.result(['bad',true]);check(f.engine.state().state==='STOPPING'&&f.begin().code==='busy','cancel remains exclusive');r.onend();check(f.results[0].outcome==='cancelled'&&f.results[0].transcript==='','cancel discards');
        f.begin();const n=f.instances[1];n.onstart();n.result(['bad',true]);f.engine.stop();f.engine.abort();n.result(['bad2',true]);n.onend();check(f.results[1].outcome==='cancelled'&&f.results[1].transcript==='','cancel after stop discards');
        f.begin();const e=f.instances[2];e.onstart();e.result(['bad',true]);e.onerror({error:'not-allowed'});check(f.engine.state().state==='STOPPING'&&f.begin().code==='busy','error does not release early');e.onend();check(f.results[2].code==='not-allowed'&&f.results[2].transcript==='','error discards');
        f.begin();const z=f.instances[3];z.onstart();z.result(['partial',false]);z.onend();check(f.results[3].code==='no-speech','interim never committed');
    }
    {
        const f=fixture({startThrows:true});f.begin();check(f.results[0].code==='start-failed'&&f.engine.state().state==='IDLE','sync start error recovers');
        const g=fixture({stopThrows:true});g.begin();const r=g.instances[0];r.onstart();g.engine.stop();check(r.aborts===1&&g.engine.state().state==='STOPPING','stop failure aborts');r.onend();check(g.results[0].code==='stop-failed','stop failure discards');
        const h=fixture({abortThrows:true});h.begin();const a=h.instances[0];h.engine.abort();check(h.begin().code==='busy','abort throw fails closed');a.onend();check(h.results[0].outcome==='cancelled'&&h.engine.state().state==='IDLE','late end releases');
    }
    {
        const f=fixture();f.begin({onState:s=>{if(s.state==='STARTING')f.engine.abort();}});check(!f.instances[0].started&&f.results[0].outcome==='cancelled','cancel before native start');
        f.begin({onState:()=>{throw Error('consumer');},onInterim:()=>{throw Error('consumer');}});const r=f.instances[1];r.onstart();r.result(['正常',true]);r.onend();check(f.results[1].transcript==='正常'&&f.engine.state().state==='IDLE','consumer error isolation');
        check(load(f.w,f.d)===f.engine,'duplicate script load preserves singleton');
    }
    return count;
}
const count = runTests((window, document) => { vm.runInNewContext(source, {window, document}); return window.IGuguruVoiceEngine; });
console.log('PASS: Voice recognition engine (' + count + ' assertions)');
