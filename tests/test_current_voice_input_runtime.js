'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const source=fs.readFileSync(path.join(__dirname,'../public/js/voice-input.js'),'utf8');
function tests(load){
    let count=0;const check=(v,msg)=>{if(!v)throw Error(msg);count++;};
    const w={};load(w);const a=w.IGuguruVoiceInput;
    check(a.prepare('  今日の天気  ').text==='今日の天気','trim edges');
    check(a.prepare('３Ｄ  プリンター').text==='３Ｄ  プリンター','preserve raw');
    check(a.prepare('<img src=x>').text==='<img src=x>','plain text, no transform');
    check(a.prepare('明日\n天気').text==='明日\n天気','preserve newline');
    for(const v of [null,{},1,undefined])check(!a.prepare(v).ok,'invalid type');
    for(const v of ['', ' \t\n','　'])check(a.prepare(v).code==='empty-text','empty');
    check(a.prepare('あ'.repeat(600)).ok,'maximum');check(a.prepare('あ'.repeat(601)).code==='too-long','over limit');
    check(a.prepare('あ\0い').code==='invalid-text','control character');
    const event={key:'V',altKey:true,shiftKey:true,ctrlKey:false,metaKey:false};
    const doc={hidden:false,activeElement:null,querySelector:()=>null};
    check(a.shortcut(event,doc),'valid shortcut');
    for(const opts of [{defaultPrevented:true},{repeat:true},{isComposing:true},{keyCode:229},{altKey:false},{shiftKey:false},{ctrlKey:true},{metaKey:true},{key:'x'}])check(!a.shortcut({...event,...opts},doc),'reject '+Object.keys(opts)[0]);
    check(!a.shortcut(event,{...doc,hidden:true}),'hidden');
    check(!a.shortcut({...event,target:{isContentEditable:true}},doc),'editable target');
    check(!a.shortcut(event,{...doc,activeElement:{closest:()=>({})}}),'active input');
    check(!a.shortcut(event,{...doc,querySelector:()=>({})}),'other overlay');
    check(a.shortcut({...event,key:'v'},doc),'lowercase');
    load(w);check(w.IGuguruVoiceInput===a,'duplicate install');
    return count;
}
const count=tests(window=>vm.runInNewContext(source,{window}));
console.log('PASS: Voice input and shortcut ('+count+' assertions)');
