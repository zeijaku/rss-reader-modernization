'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const source=['voice-input.js','voice-parser.js'].map(n=>fs.readFileSync(path.join(__dirname,'../public/js',n),'utf8')).join('\n');
function tests(load){
    let count=0;const check=(v,msg)=>{if(!v)throw Error(msg);count++;};
    const w={};load(w);const a=w.IGuguruVoiceParser;
    const cases=[
        ['今日の天気を教えて','weather.query',{period:'today',metric:'forecast'}],
        ['明日の予定は？','calendar.query',{period:'tomorrow'}],
        ['今日やるべきことは？','task.query',{period:'today'}],
        ['未読メールは何件？','mail.query',{}],
        ['新着記事はある？','feed.query',{}],
        ['メモを表示して','widget.show',{}],
        ['保存した記事は何件？','stock.query',{}],
        ['天候は？','weather.query',{period:'today',metric:'forecast'}],
        ['明日の気象情報について教えてもらえますか？','weather.query',{period:'tomorrow',metric:'forecast'}],
        ['今日の運行情報について教えてもらえますか？','traffic.query',{metric:'status',mode:'all',routeQuery:null}],
        ['今の防災情報について教えてもらえますか？','disaster.query',{}],
        ['あすの降水確率ってどうでしょうか？','weather.query',{period:'tomorrow',metric:'precipitation'}],
        ['ねえ、今日の天気を教えて','weather.query',{period:'today',metric:'forecast'}],
        ['今日の天候ってどうなってる？','weather.query',{period:'today',metric:'forecast'}],
        ['明日は寒そう？','weather.query',{period:'tomorrow',metric:'cold'}],
        ['今日は暑くなりそう？','weather.query',{period:'today',metric:'heat'}],
        ['今日って雨降りそう？','weather.query',{period:'today',metric:'rain'}],
        ['明日の最高気温は何度？','weather.query',{period:'tomorrow',metric:'temperature'}],
        ['明日は傘を持っていった方がいい？','weather.query',{period:'tomorrow',metric:'umbrella'}],
        ['何か災害が起きてる？','disaster.query',{}],
        ['今日 の 天気 を 教えてください。','weather.query',{period:'today',metric:'forecast'}],
        ['明日の天気は？','weather.query',{period:'tomorrow',metric:'forecast'}],
        ['あしたの気温を教えて','weather.query',{period:'tomorrow',metric:'temperature'}],
        ['現在の気温は','weather.query',{period:'now',metric:'temperature'}],
        ['ＷＥＡＴＨＥＲ','weather.query',{period:'today',metric:'forecast'}],
        ['明日は傘が必要？','weather.query',{period:'tomorrow',metric:'umbrella'}],
        ['今日傘いる？','weather.query',{period:'today',metric:'umbrella'}],
        ['明日は雨が降りますか','weather.query',{period:'tomorrow',metric:'rain'}],
        ['雨はいつから降る？','weather.query',{period:'today',metric:'rain'}],
        ['明日の降水確率を教えて','weather.query',{period:'tomorrow',metric:'precipitation'}],
        ['電車の運行状況は？','traffic.query',{metric:'status',mode:'rail',routeQuery:null}],
        ['バスの遅延情報を教えて','traffic.query',{metric:'delay',mode:'bus',routeQuery:null}],
        ['山陽本線の運行情報を確認して','traffic.query',{metric:'status',mode:'all',routeQuery:'山陽本線'}],
        ['くれせんの運休情報は','traffic.query',{metric:'suspension',mode:'all',routeQuery:'呉線'}],
        ['広電は遅れていますか','traffic.query',{metric:'delay',mode:'all',routeQuery:'広島電鉄'}],
        ['アストラムラインは運休していますか','traffic.query',{metric:'suspension',mode:'all',routeQuery:'アストラムライン'}],
        ['運行情報','traffic.query',{metric:'status',mode:'all',routeQuery:null}],
        ['災害情報を確認して','disaster.query',{}],
        ['現在の防災情報は','disaster.query',{}],
        ['天気を更新して','widget.refresh',{}],['Weather Widgetを更新','widget.refresh',{}],
        ['交通情報を再取得して','widget.refresh',{}],['トラフィックを表示して','widget.show',{}],
        ['防災情報を表示して','widget.show',{}],['ディザスターをリフレッシュして','widget.refresh',{}],
        ['タブ２を開いて','dashboard.switchTab',{tabIndex:1}],
        ['第 三 の タブに切り替えてください','dashboard.switchTab',{tabIndex:2}],
        ['1番目のタブに移動して','dashboard.switchTab',{tabIndex:0}],
        ['タブ四を表示して','dashboard.switchTab',{tabIndex:3}]
    ];
    for(const [raw,intent,params] of cases){
        const r=a.parse(raw);check(r.ok&&r.schema===1&&r.intent===intent,'intent '+raw);
        check(JSON.stringify(r.params)===JSON.stringify(params),'params '+raw);
        check(r.raw===raw&&a.describe(r).length>0,'raw/description '+raw);
    }
    // A change of wording must produce the same typed request as the canonical
    // question. Check the original transcript survives for router validation.
    for(const [canonical,variants] of [
        ['今日の天気は',['今日はどんな天気？','今日の天気どう？','今日の天気なんだけど、どうかな','ねえ、ちょっとお天気教えて']],
        ['明日の天気は',['明日のお天気は？','あした、晴れる？','天気って明日はどうなりそう？','明日のてんきを調べて']],
        ['今の気温',['今何度？','気温は今何度ですか']],
        ['今日の予定',['今日は何か予定ある？','きょうって予定入ってる？','今日はどんな予定がある？']],
        ['明日の予定',['明日、何か予定入ってる？','予定は明日何件ある？','あすのスケジュール、教えて']],
        ['山陽本線の遅延情報',['JR山陽本線は遅れてる？','ＪＲのさんようほんせんって遅れてる？','JRの山陽本線に遅れはありますか']],
        ['広電の運行状況',['ひろでん動いてる？','広電が動いてるか教えて','広電の電車は？','市電は今走ってますか','広電って通常通り？']],
        ['広島電鉄の遅延情報',['広電は遅れてる？','路面電車って遅延してるの？','広電、遅れてる？']],
        ['広電の運休情報',['広電って止まってる？','ヒロデンは運休してますか']],
        ['今日のタスク',['今日ってタスク何かある？','きょうのやること教えて']],
        ['未読メール',['ちょっと未読メール何件ある？','未読のメールって何件？']],
        ['新着記事',['新着記事は何件ある？','RSS新着ってどう？']],
        ['保存した記事',['ストックした記事は何件ありますか']],
        ['防災情報',['今の防災の情報どう？']]
    ]){
        const expected=a.parse(canonical);
        for(const raw of variants){
            const r=a.parse(raw);
            check(expected.ok&&r.ok&&r.raw===raw&&r.intent===expected.intent&&r.target===expected.target&&
                JSON.stringify(r.params)===JSON.stringify(expected.params),'spoken variant '+raw);
        }
    }
    for(const raw of ['ＪＲは遅れてる？','ジェイアールの遅延状況は？','今ジェーアールに遅れはある？','JR西日本は今ダイヤが乱れてる？']){
        const r=a.parse(raw);
        check(r.intent==='traffic.query'&&r.params.routeQuery==='jr西日本'&&r.params.metric==='delay'&&a.describe(r).includes('JR西日本'),'JR scope '+raw);
    }
    for(const [raw,metric] of [['JRと広電の運行情報を教えて','status'],['JRと広電の運行状況は？','status'],['JRと市電は遅れてる？','delay'],['JRと広電の運休情報どう？','suspension']]){
        const r=a.parse(raw),qs=r.params?.queries;
        check(r.schema===2&&qs.length===2&&qs[0].params.routeQuery==='jr西日本'&&qs[1].params.routeQuery==='広島電鉄'&&
            qs.every(q=>q.intent==='traffic.query'&&q.params.metric===metric),'shared service predicate '+raw);
    }
    const three=a.parse('ちょっと明日のお天気と予定とタスクをまとめて確認して');
    check(three.schema===2&&three.params.queries.length===3&&three.params.queries.every(q=>q.params.period==='tomorrow'),'shared date');
    for(const raw of ['ちょっと天気を更新して','えっとタブ2を開いて','あのねメモを表示して','予定を消して','明日JRは遅れてる？',
        'JR東日本の運行情報は？','JRと広電と予定と天気は？','JRとジェイアールは遅れてる？','JRと広電を更新して',
        '広電が遅れていたら教えて','明日の天気とJRの運行情報は？','JRと広電は遅れてない？','今日の天気、予定を削除して',
        '未読メールを送信して','天気とタブ2を開いてどう？','広電と運行情報は？そして更新して','JRと、予定を教えて',
        '天気は明後日どう？','明日今日は天気どう？','ちょっと、JRと広電と天気を教えて、予定を削除して']){
        const r=a.parse(raw);check(!r.ok&&!r.intent&&!r.params,'reject unsafe or ambiguous '+raw);
    }
    for(const raw of ['明日の朝って雨降りそう？','今週の予定は？','午後の予定は？','今晩の天気は？']){
        const r=a.parse(raw);check(!r.ok&&r.code==='unsupported-time'&&!r.params,'do not broaden time '+raw);
    }
    const personalMulti=a.parse('明日の予定と天気を教えて');
    check(personalMulti.ok&&personalMulti.schema===2&&personalMulti.params.queries[0].intent==='calendar.query'&&personalMulti.params.queries[0].params.period==='tomorrow'&&personalMulti.params.queries[1].params.period==='tomorrow','calendar weather inherited');
    const todayMulti=a.parse('今日の予定とタスクを教えて');
    check(todayMulti.ok&&todayMulti.params.queries[1].intent==='task.query'&&todayMulti.params.queries[1].params.period==='today','calendar task inherited');
    const mailMulti=a.parse('未読メールと新着記事を教えて');
    check(mailMulti.ok&&mailMulti.params.queries[0].intent==='mail.query'&&mailMulti.params.queries[1].intent==='feed.query','mail RSS');
    const multiCases=[
        ['今日の天気と運行情報を教えて',[['weather.query','today','forecast'],['traffic.query']]],
        ['天気と交通情報と災害情報を教えて',[['weather.query','today','forecast'],['traffic.query'],['disaster.query']]],
        ['明日の天気と傘の必要性を教えて',[['weather.query','tomorrow','forecast'],['weather.query','tomorrow','umbrella']]],
        ['今日の気温と明日の気温を教えて',[['weather.query','today','temperature'],['weather.query','tomorrow','temperature']]],
        ['天気と災害情報をまとめて教えて',[['weather.query','today','forecast'],['disaster.query']]],
        ['明日の天気と今日の運行情報を教えて',[['weather.query','tomorrow','forecast'],['traffic.query']]]
    ];
    for(const [raw,expected] of multiCases){
        const r=a.parse(raw);
        check(r.ok&&r.schema===2&&r.intent==='multi.query'&&r.target==='multiple','multi '+raw);
        check(JSON.stringify(r.params.queries.map(q=>q.intent==='weather.query'?[q.intent,q.params.period,q.params.metric]:[q.intent]))===JSON.stringify(expected),'multi params '+raw);
        check(a.describe(r).includes('／'),'multi description');
    }
    const rejected=[
        ['明日の未読メールを教えて','unsupported'],
        ['明日の予定と未読メールを教えて','unsupported'],
        ['予定とメモを表示して','unsupported'],
        ['予定を削除して','unsupported'],
        ['明日の天気と運行情報を教えて','unsupported'],
        ['天気とタブ2を開いて','unsupported'],
        ['天気と運行情報を更新して','unsupported'],
        ['天気と天気を教えて','unsupported'],
        ['天気と運行情報と防災情報と気温を教えて','unsupported'],
        ['天気を教えてと運行情報を教えて','unsupported'],
        ['天気と運行情報を教えないで','negated'],
        ['明日は寒そうだからタブ2を開いて','unsupported'],
        ['明日の運行情報について教えてもらえますか？','unsupported'],
        ['現在の降水確率について教えてもらえますか？','unsupported'],
        ['天候について教えてもらえますか？そして更新して','ambiguous'],

        ['明日は寒そう、タブ2を開いて','ambiguous'],
        ['明日の天気ってどうなってるかと予定を教えて','unsupported'],
        ['天気を更新しないで','negated'],['タブ2を開かないで','negated'],
        ['災害情報は不要','negated'],['天気ではなく交通情報','negated'],
        ['電車は遅れてないですか','negated'],
        ['天気を更新して、運行情報も更新して','ambiguous'],
        ['天気を更新して\nタブ2を開いて','ambiguous'],
        ['天気を更新して。そしてタブ2を開いて','ambiguous'],
        ['「天気を更新して」','ambiguous'],['天気\u200bを更新して','ambiguous'],
        ['タブ2または3を開いて','ambiguous'],
        ['天気を更新してタブ2を開いて','unsupported'],['タブ0を開いて','unsupported'],
        ['タブ5を開いて','unsupported'],['タブ12を開いて','unsupported'],
        ['タブ2','unsupported'],['タブ2の天気を教えて','unsupported'],
        ['今日と明日の天気を教えて','unsupported'],['明後日の天気を教えて','unsupported'],
        ['広島の天気を教えて','unsupported'],['現在の降水確率','unsupported'],
        ['現在の傘が必要','unsupported'],['架空線の運行情報','unsupported'],
        ['山陽本線を更新しろ','unsupported'],['全てのWidgetを更新して','unsupported'],
        ['天気を削除して','unsupported'],['メールを送って','unsupported'],
        ['3 d プリンターの記事を探して','unsupported'],
        ['天気を更新していいですか','unsupported'],['もし雨ならタブ2を開いて','unsupported'],
        ['<img src=x>','unsupported'],['alert(1)','unsupported'],
        ['constructor','unsupported'],['__proto__','unsupported'],['','empty-text'],
        ['あ'.repeat(601),'too-long']
    ];
    for(const [raw,code] of rejected){
        const r=a.parse(raw);check(!r.ok&&r.code===code&&!('intent'in r)&&!('params'in r),'reject '+raw+' '+r.code);
        check(a.describe(r).length>0,'reject message');
        if(raw!=='電車は遅れてないですか')check(!a.parseSkynet(raw).ok,'detector rejects '+raw);
    }
    for(const [text,target,period,metric,route] of [
        ['ねえ、JRって今、いつも通り動いてるの？','traffic',undefined,'status','jr西日本'],
        ['広電、止まってないですか？','traffic',undefined,'suspension','広島電鉄'],
        ['JRの呉線は何分ぐらい遅れているの？','traffic',undefined,'delayMinutes','呉線'],
        ['広電は何分遅れ？','traffic',undefined,'delayMinutes','広島電鉄'],
        ['広電バスって遅れていないでしょうか？','traffic',undefined,'delay','広電バス'],
        ['電車は遅れてないですか','traffic',undefined,'delay',null],
        ['明日は雨降らない？','weather','tomorrow','rain'],
        ['雨って明日何時から降りそう？','weather','tomorrow','rainTime'],
        ['今日は何時ごろから雨が降るの？','weather','today','rainTime'],
        ['降水確率は何パーセント？','weather','today','precipitation'],
        ['明日、傘持って行ったほうがいい？','weather','tomorrow','umbrella'],
        ['今日の最低気温って何度？','weather','today','low'],
        ['明日の最高気温は何度？','weather','tomorrow','high'],
        ['明日、何か予定入ってないですか？','calendar','tomorrow'],
        ['明日予定何件入ってるの？','calendar','tomorrow'],
        ['次の予定は何時から？','calendar','next','next'],
        ['今日の次のスケジュールはいつ？','calendar','today','next'],
        ['未完了タスクって何件残ってる？','task','all'],
        ['未読メールない？','mail'],['未読メール届いてない？','mail'],['新着記事ありませんか？','feed'],['ストックは何件あるのかな？','stock']
    ]){
        const r=a.parseSkynet(text);
        check(r.ok&&r.intent===target+'.query'&&r.params.period===period&&r.params.metric===metric&&r.params.routeQuery===route,'detector scope '+text);
        check(!a.describe(r).includes('undefined'),'reviewable '+text);
    }
    const delayed=a.parseSkynet('JRと広電は遅れてない？');
    check(delayed.schema===2&&delayed.params.queries.every(q=>q.params.metric==='delay'),'shared negative question');
    const temperatures=a.parseSkynet('明日の最高気温と最低気温は？');
    check(temperatures.schema===2&&temperatures.params.queries.map(q=>q.params.metric).join()==='high,low'&&temperatures.params.queries.every(q=>q.params.period==='tomorrow'),'shared period keeps both metrics');
    for(const raw of ['JRは動いてる？更新して','天気を更新しないですか','予定入ってないなら追加して','雨降らないで','JRが遅れていなければ教えて',
        '広電とJRの運行情報を更新して','JR止まってない？とタブ2に切り替えて','明日と今日の次の予定','明日の朝の次の予定','昨日の最低気温',
        '今日の未読メール','今日の新着記事は？','今の予定は？','今の最高気温は？','今の最低気温は？','動いてる？','覚えてる','明日JRは何分遅れてる？']){
        check(!a.parseSkynet(raw).ok,'no unsafe fallback '+raw);
    }
    const recover=(...texts)=>a.selectSkynetAlternative(a.parseSkynet(texts[0]),
        texts.map((text,i)=>({rank:i+1,text,confidence:i?0:0.916})));
    const tram=recover('広電 覚えてる','広電 動いてる');
    check(tram?.rank===2&&tram.parsed.params.routeQuery==='広島電鉄'&&tram.parsed.params.metric==='status','zero confidence does not hide a unique query');
    check(JSON.stringify(tram.parsed)===JSON.stringify(a.parseSkynet('広電 動いてる')),'recovery keeps the exact candidate for router verification');
    check(recover('JR 覚えてる','JR 泳いでる','JR 動いてる')?.rank===3,'unrecognised middle candidate');
    check(recover('広電 覚えてる','広電 動いてる','広電 走ってる')?.rank===2,'equivalent interpretations use the earlier candidate');
    check(recover('明日の天気を教えで','明日の天気を教えて')?.parsed.params.period==='tomorrow','explicit day and topic preserved');
    check(recover('予定が生えてる','予定が入ってる')?.parsed.intent==='calendar.query','shared grammar for other services');
    for(const texts of [
        ['広電 覚えてる'],['広電 覚えてる','広電 泳いでる'],['広電 覚えてる','広電 動いてる','広電 遅れてる'],
        ['広電 覚えてる','広電 動いてる','JR 動いてる'],['広電 覚えてる','広電バス 動いてる'],
        ['広電 覚えてる','広電 動いてる','広電とJRは動いてる'],['広電 覚えてる','広電 動いてる','天気を更新して'],
        ['広電 覚えてる','広電 動いてる','キャンセル'],['広電 覚えてる','広電 動いてる','広電 動いてない'],
        ['広電 覚えてる','広電 動いてる','広電 動いてる','広電 動いてる'],
        ['覚えてる','広電 動いてる'],['は動いてる','JRは動いてる'],['広電覚えてる','広電'],
        ['明日の天気を教えで','今日の天気を教えて'],['明日の天気を教えで','天気を教えて'],
        ['今日の天気を教えで','今日の天気を教えて','明日の天気を教えて'],
        ['天気を更新しないで','天気を確認して'],['電気を更新しないで','天気を更新しないで'],
        ['天気を更新して','天気を確認して'],['天気を更進して','天気を確認して'],['予定を削除して','予定を確認して'],
        ['広電 止めてる','広電 動いてる'],['広電 やめてる','広電 動いてる'],['広電 覚えてる？更新して','広電 動いてる'],
        ['広電 ﾔﾒてる','広電 動いてる'],['広電 ヤメてる','広電 動いてる'],['JR予定聞いてる','JR動いてる'],
        ['予定書いてる','予定入ってる'],['予定けしてる','予定入ってる'],['天気をくわえて','天気を教えて'],
        ['予定捨ててる','予定入ってる'],['予定送ってる','予定入ってる'],['予定変えてる','予定入ってる'],
        ['昨日の予定は？','今日の予定は？'],['JRは明日動いてる','JRは動いてる'],['今の予定は？','予定は？'],
        ['キャンセル','明日の天気は？'],['なんでもない','天気は？'],['広電 覚えてる','広電\n動いてる'],
        ['広電 覚えてる\n','広電 動いてる'],['広電 覚えてる','広電 動いてる\u2028'],
        ['広電 覚えてる','広電 動いてる','広電\u200b動いてる'],['広電 覚えてる','広電 動いてる','タブ2を開いて'],
        ['広電 覚えてる','広電 動いてる','メモを表示して'],['広電 覚えてる','広電 動いてる','広電を削除して'],
        ['広電 動いてる','広電 遅れてる'],['明日 予定入ってない','明日の天気は？'],['山陽本線は遅れてない','JR動いてる'],
        ['天気と予定を教えて','天気は？'],['','広電 動いてる'],['広電'+'あ'.repeat(600),'広電 動いてる']
    ])check(recover(...texts)===null,'preserve first or decline recovery: '+texts.join(' / '));
    const rows=[{rank:1,text:'広電 覚えてる'},{rank:2,text:'広電 動いてる'}];
    check(!a.selectSkynetAlternative(a.parseSkynet('JR 覚えてる'),rows),'stale first candidate rejected');
    check(!a.selectSkynetAlternative(a.parseSkynet(rows[0].text),[rows[0],{...rows[1],rank:3}]),'missing candidate cannot be skipped');
    const scoped=a.createContext({mono:()=>0});
    scoped.remember(a.parseSkynet('明日の最高気温は？'),()=>true,true);
    check(!scoped.describe()&&scoped.describe(true).includes('明日'),'context label follows the input mode');
    check(scoped.resolve('今日は？',true).parsed.params.metric==='high','retain exact measurement');
    check(!scoped.resolve('今日は？').parsed.ok,'ordinary question cannot borrow a detector condition');
    check(scoped.resolve('次の予定は？',true).parsed.params.period==='next','no date inherited for next appointment');
    check(scoped.resolve('今は？',true).parsed.code==='context-unsupported','no substitution of current temperature');
    for(const v of [null,1,{},undefined])check(!a.parse(v).ok,'invalid type');
    const r=a.parse('タブ２を開いて');r.params.tabIndex=99;check(a.parse('タブ２を開いて').params.tabIndex===1,'fresh result');
    let time=Date.parse('2026-12-11T12:00:00Z'),tick=0,valid=true;
    const ctx=a.createContext({wall:()=>time,mono:()=>tick});
    check(!ctx.resolve('じゃあ今日は？').parsed.ok,'no date-only without context');
    ctx.remember(a.parse('明日の天気は？'),()=>valid);
    for(const [raw,intent,period,metric] of [
        ['寒そう？','weather.query','tomorrow','cold'],
        ['傘は必要？','weather.query','tomorrow','umbrella'],
        ['予定は？','calendar.query','tomorrow',undefined],
        ['今日の予定は？','calendar.query','today',undefined],
        ['じゃあ今日は？','weather.query','today','forecast'],
        ['では、今日の気温は？','weather.query','today','temperature']
    ]){
        const r=ctx.resolve(raw);
        check(r.parsed.ok&&r.parsed.intent===intent&&r.parsed.params.period===period&&r.parsed.params.metric===metric,'context '+raw);
        check(r.isCurrent(),'context guard '+raw);
    }
    check(ctx.resolve('ちょっと予定って何件ある？').parsed.params.period==='tomorrow','intro preserves inheritance');
    check(ctx.resolve('ねえ、ちょっと今日のお天気は？').parsed.params.period==='today','explicit date after intro');
    check(ctx.resolve('予定は今日何件ある？').parsed.params.period==='today','explicit postposed date');
    check(ctx.resolve('JRは遅れてる？').expanded===null,'no inherited future traffic');
    for(const raw of ['じゃあタブ2を開いて','寒そう？そして更新して','傘は不要','じゃあ予定を削除して','明後日は？']){
        check(!ctx.resolve(raw).parsed.ok,'no unsafe followup '+raw);
    }
    check(ctx.resolve('天気を更新して').expanded===null,'no context on refresh');
    check(ctx.resolve('運行情報を教えて').expanded===null,'no date inheritance for current status');
    const pending=ctx.resolve('傘は必要？');
    tick=120000;check(!pending.isCurrent()&&!ctx.describe(),'monotonic expiry');
    tick=0;ctx.remember(a.parse('明日の予定は？'),()=>valid);
    check(ctx.resolve('じゃあ今日は？').parsed.intent==='calendar.query','target inheritance');
    const old=ctx.resolve('天気は？');valid=false;check(!old.isCurrent(),'context identity invalidation');valid=true;
    ctx.remember(a.parse('明日の予定と天気を教えて'),()=>valid);
    check(ctx.resolve('傘は必要？').parsed.params.period==='tomorrow','uniform multi date');
    check(!ctx.resolve('じゃあ今日は？').parsed.ok,'multi target ambiguous');
    ctx.remember(a.parse('今日の気温と明日の気温を教えて'),()=>valid);
    check(!ctx.describe(),'mixed dates not retained');
    ctx.remember(a.parse('明日の天気は？'),()=>valid);
    ctx.clear();check(!ctx.describe()&&ctx.resolve('予定は？').parsed.params.period==='today','manual clear restores default');
    ctx.remember(a.parse('現在の気温は？'),()=>valid);
    check(ctx.resolve('予定は？').expanded===null,'current weather not inherited by calendar');
    check(ctx.resolve('傘は必要？').parsed.code==='context-unsupported','unsupported inherited current period does not default to today');
    ctx.remember(a.parse('明日の天気は？'),()=>valid);
    time-=1;check(!ctx.describe(),'clock rollback');
    time=Date.parse('2026-12-11T23:59:59');tick=0;ctx.remember(a.parse('明日の天気は？'),()=>valid);
    time+=2000;tick+=2000;check(!ctx.describe(),'local day boundary');
    load(w);check(w.IGuguruVoiceParser===a,'singleton');
    return count;
}
const dictionaryBuilder=require('../tools/build_voice_dictionary.js');
const dictionary=JSON.parse(fs.readFileSync(path.join(__dirname,'../tools/voice-dictionary.json'),'utf8'));
const parserSource=fs.readFileSync(path.join(__dirname,'../public/js/voice-parser.js'),'utf8');
if(dictionaryBuilder.generate(parserSource,dictionary)!==parserSource)throw Error('dictionary generation out of sync');
const invalid=JSON.parse(JSON.stringify(dictionary));invalid.periods.now.push('明日');
let rejected=false;try{dictionaryBuilder.validate(invalid);}catch(ignore){rejected=true;}
if(!rejected)throw Error('ambiguous dictionary must be rejected');
// The canonical vocabulary can be extended without changing the classifier.
const extended=JSON.parse(JSON.stringify(dictionary));
extended.queryAliases.weather.push('空模様','天気[試験]');
extended.queryExpressions.push('教えてね');
extended.queryAliases.task.push('作業リスト');
extended.trafficMetrics.delay.push('遅延[試験]');
extended.readPrefixes.push('相談ですが');
const generated=dictionaryBuilder.generate(parserSource,extended);
const w={};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/js/voice-input.js'),'utf8')+'\n'+generated,{window:w});
const api=w.IGuguruVoiceParser;
for(const [raw,intent,target,period] of [
    ['相談ですが、明日の作業リストを教えてね','task.query','task','tomorrow'],
    ['ちょっと広電の遅延[試験]を教えてね','traffic.query','traffic',undefined],
    ['明日の空模様を教えてね','weather.query','weather','tomorrow'],
    ['今日の天気[試験]を教えてね','weather.query','weather','today'],
    ['運行情報を教えてね','traffic.query','traffic',undefined],
    ['防災情報を教えてね','disaster.query','disaster',undefined]
]){
    const result=api.parse(raw);
    if(!result.ok||result.intent!==intent||result.target!==target||result.params.period!==period)throw Error('shared vocabulary '+raw);
}
for(const raw of ['広電の遅延試を教えてね','天気試を教えてね','明日の空模様を教えてね。そして更新して','空模様を削除して','空模様を教えてねと予定を教えて']){
    if(api.parse(raw).ok)throw Error('literal/closed grammar '+raw);
}
const ambiguous=JSON.parse(JSON.stringify(dictionary));ambiguous.queryAliases.weather.push('気温');
rejected=false;try{dictionaryBuilder.validate(ambiguous);}catch(ignore){rejected=true;}
if(!rejected)throw Error('overlapping metric/target vocabulary must be rejected');
const count=tests(window=>vm.runInNewContext(source,{window}));
console.log('PASS: Voice command parser ('+count+' assertions)');
