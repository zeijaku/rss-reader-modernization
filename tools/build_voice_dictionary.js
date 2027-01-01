'use strict';
// Generate a synchronous, offline dictionary in the existing parser asset.
// JSON values are literal vocabulary, never executable regular expressions.
const fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..');
const source=path.join(root,'tools','voice-dictionary.json');
const target=path.join(root,'public','js','voice-parser.js');
function validate(d){
    const keys=(v,expected)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===expected.slice().sort().join('|');
    const word=v=>typeof v==='string'&&v.length>0&&v.length<=100&&!/[\x00-\x20\x7f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/u.test(v)&&v===v.normalize('NFKC').toLowerCase();
    const words=v=>Array.isArray(v)&&v.length>0&&v.length<=128&&v.every(word)&&new Set(v).size===v.length;
    const targets=['weather','traffic','disaster'];
    if(!keys(d,['schema','periods','fillers','widgetAliases','queryAliases','metricAliases','queryParticles','queryExpressions','actions','routeAliases','labels','readPrefixes','trafficMetrics'])||d.schema!==1)
        throw Error('invalid dictionary schema');
    for(const [name,expected] of [['periods',['today','tomorrow','now']],['widgetAliases',targets],['queryAliases',[...targets,'calendar','task','mail','feed','stock']],['metricAliases',['temperature','precipitation']],['trafficMetrics',['delay','suspension']],['actions',['refresh','show']]]){
        if(!keys(d[name],expected)||!Object.values(d[name]).every(words))throw Error('invalid '+name);
        const all=Object.values(d[name]).flat();
        if(new Set(all).size!==all.length)throw Error('ambiguous '+name);
    }
    const queryVocabulary=[...Object.values(d.queryAliases).flat(),...Object.values(d.metricAliases).flat(),...Object.values(d.trafficMetrics).flat(),...Object.keys(d.routeAliases||{})];
    if(new Set(queryVocabulary).size!==queryVocabulary.length)throw Error('ambiguous query vocabulary');
    for(const name of ['fillers','readPrefixes','queryParticles','queryExpressions'])if(!words(d[name]))throw Error('invalid '+name);
    if(!keys(d.labels,[...targets,'calendar','task','mail','feed','stock','memo'])||!Object.values(d.labels).every(word))throw Error('invalid labels');
    if(!d.routeAliases||typeof d.routeAliases!=='object'||Array.isArray(d.routeAliases)||Object.keys(d.routeAliases).length<1||Object.keys(d.routeAliases).length>128||!Object.entries(d.routeAliases).every(([k,v])=>word(k)&&word(v)&&!['__proto__','constructor','prototype'].includes(k)))throw Error('invalid route aliases');
    return d;
}
function render(d){
    validate(d);
    return '    // voice-dictionary:begin (generated; edit tools/voice-dictionary.json)\n    const dictionary=deepFreeze('+JSON.stringify(d,null,2).split('\n').map((l,i)=>i?'    '+l:l).join('\n')+');\n    // voice-dictionary:end';
}
function generate(parser,d){
    const marker=/^    \/\/ voice-dictionary:begin[^\n]*\n[\s\S]*?^    \/\/ voice-dictionary:end$/gm;
    if(Array.from(parser.matchAll(marker)).length!==1)throw Error('dictionary marker missing or duplicated');
    return parser.replace(marker,()=>render(d));
}
function main(){
    const d=JSON.parse(fs.readFileSync(source,'utf8')),before=fs.readFileSync(target,'utf8'),after=generate(before,d);
    if(process.argv.length===3&&process.argv[2]==='--check'){
        if(before!==after)throw Error('voice dictionary is out of sync; run node tools/build_voice_dictionary.js');
        console.log('PASS: voice dictionary source and runtime agree');
    }else if(process.argv.length===2){fs.writeFileSync(target,after,'utf8');}
    else throw Error('usage: node tools/build_voice_dictionary.js [--check]');
}
if(require.main===module)main();
module.exports={validate,render,generate};
