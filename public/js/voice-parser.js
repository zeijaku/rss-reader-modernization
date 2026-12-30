(function installVoiceParser(window){
    'use strict';
    if(window.IGuguruVoiceParser)return;
    const input=window.IGuguruVoiceInput;
    // Vocabulary is data. Escape every entry before building anchored rules.
    function deepFreeze(value){
        if(value&&typeof value==='object'){
            for(const child of Object.values(value))deepFreeze(child);
            Object.freeze(value);
        }
        return value;
    }
    const literal=s=>s.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&');
    const alternatives=words=>words.slice().sort((a,b)=>b.length-a.length).map(literal).join('|');
    // voice-dictionary:begin (generated; edit tools/voice-dictionary.json)
    const dictionary=deepFreeze({
      "schema": 1,
      "periods": {
        "today": [
          "今日",
          "本日",
          "きょう",
          "ほんじつ"
        ],
        "tomorrow": [
          "明日",
          "あした",
          "あす"
        ],
        "now": [
          "現在",
          "今",
          "いま",
          "今現在",
          "ただいま"
        ]
      },
      "fillers": [
        "ねえ",
        "すみません",
        "お願いします",
        "あの"
      ],
      "widgetAliases": {
        "weather": [
          "天気",
          "天気予報",
          "weather",
          "ウェザー"
        ],
        "traffic": [
          "運行情報",
          "交通情報",
          "運行状況",
          "traffic",
          "トラフィック"
        ],
        "disaster": [
          "災害情報",
          "防災情報",
          "disaster",
          "ディザスター"
        ]
      },
      "queryAliases": {
        "weather": [
          "天気",
          "天候",
          "天気予報",
          "気象情報",
          "weather",
          "ウェザー",
          "お天気",
          "お天気予報",
          "てんき",
          "おてんき"
        ],
        "traffic": [
          "交通情報",
          "運行情報",
          "運行状況",
          "電車の状況",
          "traffic",
          "トラフィック",
          "運行",
          "運行の状況",
          "運転状況"
        ],
        "disaster": [
          "災害情報",
          "防災情報",
          "災害の状況",
          "disaster",
          "ディザスター",
          "災害の情報",
          "防災の情報"
        ],
        "calendar": [
          "予定",
          "スケジュール",
          "calendar",
          "カレンダー",
          "よてい",
          "予定表"
        ],
        "task": [
          "タスク",
          "task",
          "未完了タスク",
          "やるべきこと",
          "やること",
          "やる事"
        ],
        "mail": [
          "未読メール",
          "メールの未読件数",
          "未読件数",
          "未読のメール",
          "未読のメール件数"
        ],
        "feed": [
          "新着記事",
          "新着rss",
          "rssの新着",
          "新着の記事",
          "rss新着",
          "rssの新着記事"
        ],
        "stock": [
          "保存した記事",
          "保存記事",
          "stock",
          "ストック",
          "ストックした記事"
        ]
      },
      "metricAliases": {
        "temperature": [
          "気温",
          "最高気温",
          "最低気温"
        ],
        "precipitation": [
          "降水確率",
          "雨の確率",
          "降水情報",
          "雨の予報",
          "雨の状況"
        ]
      },
      "queryParticles": [
        "を",
        "って",
        "は",
        "が",
        "について",
        "なんだけど",
        "なんですが"
      ],
      "queryExpressions": [
        "どうなっている",
        "どうなってる",
        "どうなっているの",
        "どうなってるの",
        "どうなっているかな",
        "どうなってるかな",
        "どうなっているんですか",
        "どうなってるんですか",
        "どうなっているんでしょうか",
        "どうなってるんでしょうか",
        "どうかな",
        "どうでしょうか",
        "知りたい",
        "知りたいです",
        "教えて",
        "教えてもらえる",
        "教えてくれる",
        "教えてほしい",
        "教えていただけますか",
        "教えてください",
        "教えてもらえますか",
        "教えてくれますか",
        "確認して",
        "確認してもらえる",
        "確認してくれる",
        "確認してほしい",
        "確認してください",
        "確認してもらえますか",
        "確認してくれますか",
        "どうなの",
        "どうですか",
        "どう",
        "どうだろう",
        "どうなんだろう",
        "どうなっていますか",
        "どうなってますか",
        "どうなってるか教えて",
        "どうなる",
        "どうなるの",
        "どうなりそう",
        "どうなりそうですか",
        "教えてよ",
        "教えてくれます",
        "教えてくださいな",
        "確認したい",
        "確認したいです",
        "調べて",
        "調べてください",
        "聞きたい",
        "知りたいんだけど",
        "お願い",
        "お願いします",
        "どうなりそうかな",
        "どうなってんの",
        "どうなってるんだろう",
        "どんな感じ",
        "どんな感じですか",
        "どうなってます",
        "どうなるか教えて",
        "確認できる",
        "確認できますか",
        "教えてほしいんだけど"
      ],
      "actions": {
        "refresh": [
          "更新して",
          "更新してください",
          "再取得して",
          "再取得してください",
          "リフレッシュして",
          "リフレッシュしてください",
          "更新"
        ],
        "show": [
          "表示して",
          "表示してください",
          "開いて",
          "開いてください",
          "見せて",
          "見せてください"
        ]
      },
      "routeAliases": {
        "山陽本線": "山陽本線",
        "さんようほんせん": "山陽本線",
        "呉線": "呉線",
        "くれせん": "呉線",
        "可部線": "可部線",
        "かべせん": "可部線",
        "芸備線": "芸備線",
        "げいびせん": "芸備線",
        "広島電鉄": "広島電鉄",
        "広電": "広島電鉄",
        "アストラムライン": "アストラムライン",
        "jr": "jr西日本",
        "jr西日本": "jr西日本",
        "ジェイアール": "jr西日本",
        "ジェーアール": "jr西日本",
        "じぇいあーる": "jr西日本",
        "ジェイアール西日本": "jr西日本",
        "ひろでん": "広島電鉄",
        "ヒロデン": "広島電鉄",
        "市電": "広島電鉄",
        "路面電車": "広島電鉄",
        "広電の電車": "広島電鉄",
        "広電電車": "広島電鉄",
        "広電の市電": "広島電鉄",
        "広電バス": "広電バス",
        "ひろでんバス": "広電バス",
        "広島電鉄バス": "広電バス",
        "広電のバス": "広電バス",
        "広島電鉄のバス": "広電バス",
        "広島電鉄の電車": "広島電鉄",
        "じぇーあーる": "jr西日本"
      },
      "labels": {
        "weather": "天気",
        "traffic": "交通・運行情報",
        "disaster": "災害・防災情報",
        "calendar": "予定",
        "task": "タスク",
        "mail": "未読メール",
        "feed": "rss新着",
        "memo": "メモ",
        "stock": "保存記事"
      },
      "readPrefixes": [
        "ちょっと",
        "えっと",
        "えーと",
        "ねぇ",
        "ねえねえ",
        "あのね",
        "あのさ",
        "もしもし"
      ],
      "trafficMetrics": {
        "delay": [
          "遅れ",
          "遅延",
          "遅延情報",
          "遅延状況",
          "遅れの情報",
          "ダイヤの乱れ"
        ],
        "suspension": [
          "運休",
          "運休情報",
          "運休状況",
          "運転見合わせ"
        ]
      }
    });
    // voice-dictionary:end
    const {widgetAliases,routeAliases,labels}=dictionary;
    const day='('+alternatives(Object.values(dictionary.periods).flat())+')';
    const period=value=>Object.keys(dictionary.periods).find(k=>dictionary.periods[k].includes(value))||'today';
    // Question vocabulary is compiled once. Only the existing, explicit
    // action grammar can produce a mutation or a navigation command.
    const fillerWithPause=new RegExp('^(?:'+alternatives(dictionary.fillers)+')[、,]','u');
    const leading=new RegExp('^(?:'+alternatives([...dictionary.fillers,...dictionary.readPrefixes])+')[、,]?','u');
    const datePrefix=new RegExp('^'+day+'(?:の|は|って|が)?[、,]?','u');
    const requestTail=new RegExp('(?:'+alternatives(dictionary.queryParticles)+')?[、,]?(?:まとめて)?(?:'+alternatives(dictionary.queryExpressions)+')$','u');
    const subjects=new Map();
    function register(target,words,metric=null){
        for(const word of words)subjects.set(word,{target,metric});
    }
    for(const [target,words] of Object.entries(dictionary.queryAliases))register(target,words);
    for(const [metric,words] of Object.entries(dictionary.metricAliases))register('weather',words,metric);
    for(const [metric,words] of Object.entries(dictionary.trafficMetrics))register('traffic',words,metric);
    const modes=new Map([['電車','rail'],['列車','rail'],['鉄道','rail'],['バス','bus']]);
    const names=new RegExp('^('+alternatives([...subjects.keys()])+')','u');
    const services=[...modes.keys(),...Object.keys(routeAliases)];
    const service=new RegExp('^('+alternatives(services)+')','u');
    const dateAfterTopic=new RegExp('^('+alternatives([...subjects.keys(),...services])+')(?:は|って)[、,]?'+day+'(?:の|は|って|が)?[、,]?','u');
    const spokenDate=new RegExp('^('+alternatives([...subjects.keys(),...services,'雨','傘'])+')(?:は|って|が)?[、,]?'+day+'(?:の|は|って|が)?[、,]?','u');
    const countTargets=['calendar','task','mail','feed','stock'];
    const weatherNouns=new Map([['傘の必要性','umbrella'],['寒さ','cold'],['暑さ','heat']]);
    function serviceName(body){
        const selected=service.exec(body)?.[1];
        if(!selected)return null;
        const rest=body.slice(selected.length);
        if(routeAliases[selected]==='jr西日本'){
            const line=rest.replace(/^の/u,'');
            const alias=service.exec(line)?.[1];
            if(['山陽本線','呉線','可部線','芸備線'].includes(routeAliases[alias]))
                return {selected:alias,rest:line.slice(alias.length)};
        }
        return {selected,rest};
    }
    function readBody(n){
        // Allow a short spoken introduction, never arbitrary ignored words.
        return n.replace(leading,'').replace(leading,'');
    }
    function readFrame(text,skynet=false){
        const first=datePrefix.exec(text);
        if(first)return {when:period(first[1]),body:text.slice(first[0].length)};
        const after=(skynet?spokenDate:dateAfterTopic).exec(text);
        if(after)return {when:period(after[2]),body:after[1]+text.slice(after[0].length)};
        return {when:null,body:text};
    }
    function match(text,pattern){return new RegExp('^(?:'+pattern+')$','u').exec(text);}
    function normalize(text){
        // Do not erase command separators, line breaks or invisible control marks.
        return text.normalize('NFKC').toLowerCase().replace(/[ \t\u3000]+/g,'').replace(/[。?!！]+$/u,'');
    }
    const parse=value=>parseInput(value,false);
    const parseSkynet=value=>parseInput(value,true);
    function parseInput(value,skynet){
        const prepared=input?.prepare(value);
        const raw=typeof value==='string'?value:'';
        const fail=(code,normalized='')=>({schema:1,ok:false,code,raw,normalized});
        if(!prepared?.ok)return fail(prepared?.code||'invalid-text');
        const n=normalize(prepared.text).replace(fillerWithPause,'');
        if(!n)return fail('empty-text',n);
        if(/[\r\n\u2028\u2029\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u.test(n))return fail('ambiguous',n);
        // Only the final polite question can contain the sequence "ないで".
        // Keep the negative verb intact and require an exact read predicate below.
        const guarded=skynet?n.replace(/ないで(?:すか|しょうか)$/u,'ない'):n;
        if(/(?:しないで|しなくて|しない|するな|ではなく|じゃなく|ではない|じゃない|不要|やめて|取り消|キャンセル|禁止|なければ|なかったら|ないで|なくて)/u.test(guarded))return fail('negated',n);
        if(/[。;；\/?！!「」『』"“”]/u.test(n)||/(?:そして|それから|その後|ついでに|もしくは|または|かつ|および|同時に|両方)/u.test(n))return fail('ambiguous',n);
        const action=classifyAction(n);
        if(action)return {schema:1,ok:true,raw,normalized:n,...action};
        const body=readBody(n);
        const tail=requestTail.exec(body);
        const core=tail?body.slice(0,tail.index):body;
        if(core.includes('と')){
            const question=!tail&&/(?:は|って)$/u.test(core);
            const queries=classifyMultiple(question?core.replace(/(?:は|って)$/u,''):core,!!tail||question,skynet);
            if(queries)return {schema:2,ok:true,raw,normalized:n,intent:'multi.query',target:'multiple',params:{queries}};
        }
        if(n.includes('まとめて'))return fail('ambiguous',n);
        const {body:topic,when}=readFrame(core,skynet);
        const result=readQuestion(topic,when,false,skynet);
        if(result)return {schema:1,ok:true,raw,normalized:n,...result};
        if(skynet&&when&&readQuestion(topic,null,false,true))return fail('unsupported-period',n);
        if(/[、,]/u.test(n))return fail('ambiguous',n);
        if(/^(?:週|来週|朝|午前|午後|昼|夕方|晩|夜)/u.test(topic))return fail('unsupported-time',n);
        return fail('unsupported',n);
    }
    // A rejected command can also be "unsupported". Limit recovery to a
    // short substitution after the same explicit subject and date. Never
    // infer a missing subject or combine fragments from different results.
    const otherTopic=new RegExp(alternatives([...subjects.keys(),...services]),'u');
    const otherDate=/(?:現在|昨日|今日|明日|明後日|きのう|きょう|あした|あす|あさって|[昨今来毎先翌][週月年]|[朝昼夕夜晩時分曜]|午前|午後)/u;
    const operationWords=/(?:更新|再取得|りふれっしゅ|表示|見せ|開い|開く|閉じ|たぶ|切替|切り替|移動|選択|実行|起動|終了|開始|停止)/u;
    const editWords=/(?:削除|消し|消す|けし|捨て|追加|登録|作成|変更|変え|編集|設定|保存|書い|送信|送っ|送る|おくっ)/u;
    const refusalWords=/(?:中断|中止|取り消|取消|とりけ|やめ|止め|きゃんせる|禁止|不要|無視|だめ|駄目|ない|無い|ません|なく|なけれ|するな|しな|何でも|なんでも)/u;
    function recoveryFrame(parsed){
        if(typeof parsed.normalized!=='string'||typeof parsed.raw!=='string'||/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(parsed.raw))return null;
        const {when,body}=readFrame(readBody(parsed.normalized),true);
        const route=serviceName(body);
        const topic=route?body.slice(0,body.length-route.rest.length):names.exec(body)?.[1]||/^(?:雨|傘)/u.exec(body)?.[0];
        if(!topic)return null;
        const rest=body.slice(topic.length);
        if(!/^[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}ー]+$/u.test(rest))return null;
        // Fold kana only for vetoes. No rewritten text goes to the parser or router.
        const guard=rest.replace(/[ァ-ヶ]/gu,c=>String.fromCharCode(c.charCodeAt(0)-0x60));
        if(guard.includes('と')||otherDate.test(guard)||operationWords.test(guard)||editWords.test(guard)||refusalWords.test(guard))return null;
        // An unrecognised imperative or another topic can hide a second command.
        if(!parsed.ok&&(otherTopic.test(rest)||/(?:て|しろ|せよ|ください|下さい|くれ|する|やれ|なさい)(?:よ|ね)?$/u.test(guard)))return null;
        return {topic,when,rest};
    }
    function closePredicate(a,b){
        let start=0,end=0;
        const shortest=Math.min(a.length,b.length);
        while(start<shortest&&a[start]===b[start])start++;
        while(start+end<shortest&&a.at(-1-end)===b.at(-1-end))end++;
        const same=start+end;
        return same>=2&&same<shortest&&Math.max(a.length,b.length)-same<=3;
    }
    function selectSkynetAlternative(first,rows){
        if(first?.ok!==false||first.code!=='unsupported'||!Array.isArray(rows)||rows.length<2||rows.length>3||
            rows[0]?.rank!==1||rows[0].text!==first.raw)return null;
        const origin=recoveryFrame(first);
        if(!origin)return null;
        let choice=null;
        for(let i=1;i<rows.length;i++){
            const row=rows[i];
            if(!row||row.rank!==i+1)return null;
            const parsed=parseSkynet(row.text);
            if(!parsed.ok&&parsed.code!=='unsupported')return null;
            const frame=recoveryFrame(parsed);
            if(!frame||frame.topic!==origin.topic||frame.when!==origin.when)return null;
            if(!parsed.ok)continue;
            if(parsed.schema!==1||!parsed.intent.endsWith('.query')||!closePredicate(origin.rest,frame.rest))return null;
            // Compare the entire interpretation, not confidence or just the service name.
            if(choice&&(choice.parsed.intent!==parsed.intent||choice.parsed.target!==parsed.target||
                JSON.stringify(choice.parsed.params)!==JSON.stringify(parsed.params)))return null;
            if(!choice)choice={rank:row.rank,parsed};
        }
        return choice;
    }
    // Share the same topic and period constraints with individual questions.
    // Coordinated reads accept noun phrases only, with one explicit request.
    function classifyMultiple(core,requested,skynet){
        const parts=core.split(/と(?!と)/u);
        if(parts.length<2||parts.length>3||parts.some(v=>!v))return null;
        const frames=parts.map(part=>readFrame(part,skynet));
        const routes=frames.map(frame=>serviceName(frame.body));
        // The last service may supply one shared predicate, as in
        // "JRと広電は遅れてる？". Other lists require an explicit request.
        const shared=routes.slice(0,-1).every(r=>r?.rest==='')&&!!routes.at(-1)?.rest;
        if(!requested&&!shared)return null;
        const queries=[];
        let inherited=null;
        for(const [i,frame] of frames.entries()){
            inherited=frame.when||inherited;
            const item=readQuestion(frame.body,inherited,!(shared&&i===frames.length-1),skynet);
            if(!item)return null;
            queries.push(item);
        }
        for(let i=queries.length-2;i>=0;i--){
            if(routes[i]?.rest===''&&queries[i+1].target==='traffic')
                queries[i].params.metric=queries[i+1].params.metric;
        }
        return new Set(queries.map(q=>JSON.stringify(q))).size===queries.length?queries:null;
    }
    function classifyAction(n){
        const success=(intent,target,params)=>({intent,target,params});
        // User-facing tab numbers 1–4 are converted to the internal 0–3.
        const m=match(n,'(?:タブ([1-4一二三四])|第?([1-4一二三四])(?:番目)?のタブ)(?:を(?:開いて|表示して|選択して)|に(?:移動して|切り替えて|切替えて))(?:ください)?');
        if(m){
            const digit=m[1]||m[2],tabIndex='一二三四'.includes(digit)?'一二三四'.indexOf(digit):Number(digit)-1;
            return success('dashboard.switchTab','dashboard',{tabIndex});
        }
        for(const [target,aliases] of Object.entries(widgetAliases)){
            const named='(?:'+alternatives(aliases)+')(?:widget|ウィジェット)?';
            if(match(n,named+'(?:を)?(?:'+alternatives(dictionary.actions.refresh)+')'))
                return success('widget.refresh',target,{});
            if(match(n,named+'(?:を)?(?:'+alternatives(dictionary.actions.show)+')'))
                return success('widget.show',target,{});
        }
        if(match(n,'(?:メモ|memo)(?:widget|ウィジェット)?(?:を)?(?:'+alternatives(dictionary.actions.show)+')'))
            return success('widget.show','memo',{});
        return null;
    }

    // Resolve only conditions that the corresponding read adapter supports.
    // Date words stay relative until the adapter applies its own time zone.
    function readQuestion(body,when,nounsOnly,skynet){
        const subject=names.exec(body)?.[1];
        const entry=subjects.get(subject);
        const rest=subject?body.slice(subject.length):body;
        const bare=!rest||(!nounsOnly&&/^(?:は|って|ですか|なの|かな)$/.test(rest));
        if(skynet){
            // Preserve the selected measurement even in a coordinated noun list.
            if(subject==='最高気温'||subject==='最低気温'){
                if(bare||(!nounsOnly&&/^(?:は|って|が)?(?:何度|どれくらい)(?:ですか|かな|なの|になる|になりそう)?$/u.test(rest)))
                    return weather(when,subject==='最高気温'?'high':'low');
                return null;
            }
            if(subject==='雨の予報'||subject==='雨の状況')return bare?weather(when,'rain'):null;
            if(entry?.target==='weather'&&entry.metric==='precipitation'&&!nounsOnly&&
                /^(?:は|って|が)?(?:何%|何パーセント|どれくらい|どのくらい)(?:ですか|かな|なの)?$/u.test(rest))
                return weather(when,'precipitation');
            if(body.startsWith('次の')){
                const next=body.slice(2),word=names.exec(next)?.[1];
                if(subjects.get(word)?.target!=='calendar')return null;
                const tail=next.slice(word.length);
                if(tail&&(nounsOnly||!/^(?:は|って|(?:は|って|が)?(?:何時(?:から)?|いつ)(?:ですか|かな|なの)?)$/u.test(tail)))return null;
                return {intent:'calendar.query',target:'calendar',params:{period:when==='now'||!when?'next':when,metric:'next'}};
            }
        }
        if(entry&&countTargets.includes(entry.target)&&bare)return personal(entry.target,when,skynet);
        if(entry?.target==='disaster'&&bare&&when!=='tomorrow')return {intent:'disaster.query',target:'disaster',params:{}};
        if(entry?.target==='weather'&&bare){
            if(nounsOnly&&(subject==='雨の予報'||subject==='雨の状況'))return weather(when,'rain');
            return weather(when,entry.metric||'forecast');
        }
        if(entry?.target==='traffic'&&bare)return traffic(when,null,entry.metric||'status');

        const route=serviceName(body);
        if(route){
            const {selected}=route;
            const predicate=route.rest.replace(skynet?/^(?:の方は|のほうは|の|は|って|が|に)?[、,]?/u:/^(?:の|は|って|が|に)?[、,]?/u,'');
            const detail=subjects.get(predicate);
            if(detail?.target==='traffic')return traffic(when,selected,detail.metric||'status');
            if(!predicate&&(!route.rest||(!nounsOnly&&/^(?:は|って)$/u.test(route.rest))))return traffic(when,selected,'status');
            if(!nounsOnly){
                const metric=trafficPredicate(predicate,skynet);
                if(metric)return traffic(when,selected,metric);
            }
        }
        if(weatherNouns.has(body))return weather(when,weatherNouns.get(body));
        if(nounsOnly)return null;

        const countBody=body.replace(/^(?:何か|なにか|なんか|どんな)/u,'');
        const countWord=names.exec(countBody)?.[1];
        const target=subjects.get(countWord)?.target;
        if(countTargets.includes(target)){
            const question=countBody.slice(countWord.length).replace(/^(?:は|って|が)?[、,]?(?:何か|なにか|なんか)?/u,'');
            if(/^(?:何件|何個|いくつ)?(?:ある(?:の|かな|んですか)?|ありますか|入って(?:る|いる|ますか|いますか))$/u.test(question)||
               /^(?:何件|何個|いくつ)(?:ですか|かな)?$/u.test(question))return personal(target,when,skynet);
            if(skynet&&/^(?:何件|何個|いくつ)?(?:ある|あります|ない|ありません|(?:入って|残って|届いて)(?:い?る|い?ます|い?ない|い?ません))(?:の|か|かな|のかな|なの|ですか|でしょうか|んですか|んでしょうか)?$/u.test(question))
                return personal(target,when,true);
        }
        if(when!=='tomorrow'&&/^(?:何か)?災害(?:は|が)?起きて(?:る|いる|いますか|るの)$/u.test(body))
            return {intent:'disaster.query',target:'disaster',params:{}};
        if(skynet){
            if(/^雨(?:は|が|って)?(?:いつ|何時)(?:ごろ|頃|くらい)?(?:から)?(?:降り始める|降る|降ります|降りそう)?(?:の|かな|か|ですか|でしょうか|んですか)?$/u.test(body)||
               /^(?:いつ|何時)(?:ごろ|頃)?(?:から)?雨(?:は|が)?(?:降り始める|降る|降ります|降りそう)(?:の|かな|か|ですか|でしょうか)?$/u.test(body))
                return weather(when,'rainTime');
            if(/^雨(?:は|が|って)?(?:降らない|降りません|降りそうにない|降る|降りそう)(?:の|か|かな|のかな|ですか|でしょうか|んですか|んでしょうか)?$/u.test(body))
                return weather(when,'rain');
            if(/^傘(?:は|が|って|を)?(?:要る|要らない|いらない|いりません|必要ない|持って(?:いっ|行っ)た(?:ほう|方)が(?:いい|良い)|持って(?:いく|行く)べき)(?:の|か|かな|ですか|でしょうか|んですか)?$/u.test(body))
                return weather(when,'umbrella');
        }
        return weatherPredicate(body,when,entry,rest);
    }
    function weatherPredicate(body,when,entry,rest){
        if(entry?.target==='weather'&&entry.metric==='temperature'&&/^(?:は|って)?(?:何度|どれくらい)(?:ですか|かな|なの|になる)?$/u.test(rest))
            return weather(when,'temperature');
        if(/^何度(?:ですか|かな|なの)?$/u.test(body))return weather(when||'now','temperature');
        if(/^(?:どんな|どのような)/u.test(body)){
            const word=body.replace(/^(?:どんな|どのような)/u,'').replace(/(?:ですか|かな|になりそう|になるの)$/u,'');
            if(dictionary.queryAliases.weather.includes(word))return weather(when,'forecast');
        }
        if(/^(?:晴れ(?:る|そう|ますか)?|曇り|くもり|曇る|雪)(?:かな|か|の|ですか|そうですか)?$/u.test(body))return weather(when,'forecast');
        if(/^(寒|暑)(?:そう(?:ですか|かな|なの)?|くなりそう(?:ですか|かな)?|い(?:ですか|かな|の)?|くなる(?:の|かな|んですか)?)$/u.test(body))
            return weather(when,body.startsWith('寒')?'cold':'heat');
        if(/^雨(?:(?:は|が|って)?(?:降る(?:の|かな|か|んですか|ですか)?|降りますか|降りそう(?:ですか|かな|なの|か)?)|はいつ降る(?:の|か|ですか)?|はいつから(?:降る|降りますか)?|かな|ですか)?$/u.test(body))
            return weather(when,'rain');
        if(/^傘(?:(?:は|が|って)?(?:必要(?:そう|でしょうか)?|いる|いりますか)|(?:を)?(?:持っていくべき|持っていった方がいい|持って行った方がいい))(?:ですか|かな|か|の)?$/u.test(body))
            return weather(when,'umbrella');
        return null;
    }
    function weather(when,metric){
        if(when==='now'&&!['forecast','temperature','cold','heat'].includes(metric))return null;
        return {intent:'weather.query',target:'weather',params:{period:when||'today',metric}};
    }
    function personal(target,when,skynet){
        // These sources cannot answer historical counts or an event in progress.
        if(skynet&&((when==='today'&&['mail','feed','stock'].includes(target))||(when==='now'&&target==='calendar')))return null;
        if(target==='calendar')return {intent:'calendar.query',target,params:{period:when==='tomorrow'?'tomorrow':'today'}};
        if(target==='task')return {intent:'task.query',target,params:{period:when==='tomorrow'?'tomorrow':when==='today'?'today':'all'}};
        if(when==='tomorrow')return null;
        return {intent:target+'.query',target,params:{}};
    }
    function traffic(when,selected,metric){
        if(when==='tomorrow')return null;
        const routeQuery=selected&&!modes.has(selected)?routeAliases[selected]:null;
        return {intent:'traffic.query',target:'traffic',params:{metric,mode:modes.get(selected)||'all',routeQuery}};
    }
    function trafficPredicate(text,skynet){
        if(skynet){
            const state=text.replace(/(?:んでしょうか|んですか|でしょうか|ですか|のかな|かな|の|か)$/u,'');
            const delay=/^(?:遅れて|遅延して|遅れ(?:は|が)?出て|ダイヤ(?:は|が)?乱れて|遅れたりして)(?:い?る|い?ます|い?ない|い?ません)$/u;
            if(delay.test(state))return 'delay';
            if(/^(?:何分|どのくらい|どれくらい)(?:くらい|ぐらい|ほど)?(?:遅れ|遅延|(?:遅れて|遅延して)(?:い?る|い?ます))$/u.test(state)||
               /^(?:遅れ|遅延)(?:は|が)?(?:何分|どのくらい|どれくらい)(?:くらい|ぐらい)?$/u.test(state))return 'delayMinutes';
            if(/^(?:運休して|止まって|運転を見合わせて|止まったりして)(?:い?る|い?ます|い?ない|い?ません)$/u.test(state))return 'suspension';
            if(/^(?:(?:(?:通常|平常|いつも)(?:通り|どおり)(?:に)?|ちゃんと|正常に|問題なく)?(?:動いて|走って|運行して|運転して)(?:い?る|い?ます|い?ない|い?ません)|大丈夫(?:そう)?)$/u.test(state))return 'status';
            const issue=subjects.get(state.replace(/(?:は|が)?(?:ない|ありません|出てい?ない)$/u,''));
            if(issue?.target==='traffic'&&issue.metric)return issue.metric;
        }
        const noun=subjects.get(text.replace(/(?:は|って|ですか|(?:は|が)?(?:ある|ありますか))$/u,''));
        if(noun?.target==='traffic')return noun.metric||'status';
        const verb=text.replace(/(?:かな|の|んですか|んでしょうか)$/u,'').replace(/るか$/u,'る');
        if(/^(?:遅れて|遅延して|ダイヤ(?:は|が)?乱れて)(?:る|いる|ますか|いますか)$/u.test(verb))return 'delay';
        if(/^(?:運休して|止まって|運転を見合わせて)(?:る|いる|ますか|いますか)$/u.test(verb))return 'suspension';
        if(/^(?:(?:動いて|走って|運行して|運転して)(?:る|いる|ますか|いますか)|(?:通常|平常)(?:通り|どおり|運転|運行)(?:ですか)?|大丈夫(?:ですか)?)$/u.test(verb))return 'status';
        return null;
    }
    function describe(result){
        if(!result?.ok)return ({
            ambiguous:'曖昧な入力は解析できません。複数の照会は「天気と運行情報を教えて」の形式で入力してください。',
            negated:'否定・取り消しを含む命令は受け付けません。',
            unsupported:'対応していない命令です。天気・運行情報・災害情報・予定・タスク・未読メール・RSS新着・Widget・タブの命令を入力してください。',
            'unsupported-time':'指定の時間帯には対応していません。今日・明日など、日単位で質問してください。',
            'unsupported-period':'その情報は指定の日時で確認できません。',
            'context-unsupported':'引き継いだ日時では照会できません。今日・明日など日時を指定してください。',
            'empty-text':'命令を入力してください。','too-long':'命令は600文字以内です。','invalid-text':'入力内容を確認してください。'
        })[result?.code]||'命令を解析できません。';
        const p=result.params;
        if(result.intent==='multi.query')return p.queries.map(q=>describe({...q,ok:true})).join('／');
        if(result.intent==='dashboard.switchTab')return 'タブ '+(p.tabIndex+1)+' に切り替え';
        if(result.intent==='widget.refresh'||result.intent==='widget.show')return labels[result.target]+' Widgetを'+(result.intent==='widget.refresh'?'更新':'表示');
        if(result.intent==='weather.query')return ({today:'今日',tomorrow:'明日',now:'現在'})[p.period]+'の'+({forecast:'天気',temperature:'気温',high:'最高気温',low:'最低気温',precipitation:'降水情報',rain:'雨の予報',rainTime:'雨の降り始め',umbrella:'傘の必要性',cold:'寒さの目安',heat:'暑さの目安'})[p.metric]+'を確認';
        if(result.intent==='traffic.query')return (p.routeQuery==='jr西日本'?'JR西日本':p.routeQuery||(p.mode==='rail'?'鉄道':p.mode==='bus'?'バス':'登録路線'))+'の'+({status:'運行状況',delay:'遅延情報',delayMinutes:'遅延時間',suspension:'運休情報'})[p.metric]+'を確認';
        if(result.intent==='disaster.query')return '登録地域の災害・防災情報を確認';
        if(result.intent==='calendar.query'&&p.metric==='next')return ({next:'明日まで',today:'今日',tomorrow:'明日'})[p.period]+'の次の時刻指定の予定を確認';
        if(result.intent==='calendar.query')return (p.period==='tomorrow'?'明日':'今日')+'の予定を確認';
        if(result.intent==='task.query')return ({all:'未完了',today:'今日までが期限の未完了',tomorrow:'明日が期限の未完了'})[p.period]+'タスクを確認';
        if(result.intent==='mail.query')return '現在のMailフォルダーの未読件数を確認';
        if(result.intent==='feed.query')return '表示中のRSS新着件数を確認';
        if(result.intent==='stock.query')return '保存記事の件数を確認';
        return '命令を解析できません。';
    }
    // Only semantic conditions from a fully successful read are retained.
    // No transcript, answer, titles, mail contents, or identifiers are stored.
    const datedTargets=['weather.query','calendar.query','task.query'];
    const dateWords={today:'今日',tomorrow:'明日',now:'現在'};
    const weatherWords={forecast:'天気',temperature:'気温',high:'最高気温',low:'最低気温',precipitation:'降水確率',rain:'雨が降る',rainTime:'雨は何時から',umbrella:'傘は必要',cold:'寒そう',heat:'暑そう'};
    function contextFrom(command,parse){
        if(!command?.ok)return null;
        const verified=parse(command.raw);
        if(!verified.ok||JSON.stringify(verified)!==JSON.stringify(command))return null;
        const items=verified.schema===2?verified.params.queries:[verified];
        if(!items.every(q=>datedTargets.includes(q.intent)&&q.params.metric!=='next'&&Object.prototype.hasOwnProperty.call(dateWords,q.params.period)))return null;
        const periods=new Set(items.map(q=>q.params.period));
        if(periods.size!==1)return null;
        const item=items.length===1?items[0]:null;
        return Object.freeze({period:items[0].params.period,intent:item?.intent??null,metric:item?.intent==='weather.query'?item.params.metric:null});
    }
    function followUp(value,previous,parse){
        const direct=parse(value);
        const ordinary={parsed:direct,expanded:null};
        const prepared=input?.prepare(value);
        if(!prepared?.ok||!previous)return ordinary;
        if(!Object.prototype.hasOwnProperty.call(dateWords,previous.period))return ordinary;
        const n=normalize(prepared.text);
        // The conversational prefix is allowed only for read queries.
        const body=n.replace(/^(?:じゃあ|では|それなら)[、,]?/u,'');
        const parsed=parse(body);
        const dateMatch=match(body,'('+alternatives(Object.values(dictionary.periods).flat())+')(?:は|の|って)?');
        let expanded=null;
        if(dateMatch){
            const target=previous.intent;
            if(!datedTargets.includes(target)||(period(dateMatch[1])==='now'&&target!=='weather.query'))return ordinary;
            const noun=target==='weather.query'?weatherWords[previous.metric]:target==='calendar.query'?'予定':'タスク';
            if(typeof noun!=='string')return ordinary;
            expanded=dateWords[period(dateMatch[1])]+'の'+noun;
        }else if(parsed.ok&&parsed.schema===1&&datedTargets.includes(parsed.intent)){
            if(parsed.params.metric==='next')return ordinary;
            const explicit=readFrame(readBody(body),parse===parseSkynet).when;
            if(explicit){
                if(body===n)return ordinary;
                expanded=body;
            }else if(previous.period==='now'&&parsed.intent!=='weather.query'){
                return ordinary;
            }else{
                expanded=dateWords[previous.period]+'の'+readBody(body);
            }
        }else return ordinary;
        const resolved=parse(expanded);
        if(!resolved.ok||resolved.schema!==1||!datedTargets.includes(resolved.intent)||
            (resolved.params.period==='now'&&resolved.intent!=='weather.query')){
            // Do not silently run the standalone default when the inherited
            // condition is unsupported (e.g. current rain probability).
            return {parsed:{schema:1,ok:false,code:'context-unsupported',raw:value,normalized:n},expanded:null};
        }
        return {parsed:resolved,expanded};
    }
    function createContext({wall=()=>Date.now(),mono=()=>window.performance.now(),ttl=120000}={}){
        let saved=null;
        function clear(){saved=null;}
        function current(){
            if(!saved)return null;
            const w=wall()-saved.wall,m=mono()-saved.mono;
            try{
                if(!Number.isFinite(w)||!Number.isFinite(m)||w<0||m<0||w>=ttl||m>=ttl||
                    new Date(wall()).toDateString()!==saved.day||saved.check()!==true){clear();return null;}
            }catch(ignore){clear();return null;}
            return saved;
        }
        function remember(command,check,skynet=false){
            clear();
            const value=contextFrom(command,skynet?parseSkynet:parse);
            if(!value||typeof check!=='function')return;
            saved={value,check,skynet,wall:wall(),mono:mono(),day:new Date(wall()).toDateString()};
            current();
        }
        function resolve(raw,skynet=false){
            const snapshot=current(),r=followUp(raw,snapshot?.skynet===skynet?snapshot.value:null,skynet?parseSkynet:parse);
            return {...r,isCurrent:()=>!r.expanded||(snapshot!==null&&current()===snapshot)};
        }
        function describeContext(skynet=false){
            const snapshot=current(),v=snapshot?.skynet===skynet?snapshot.value:null;
            return v?dateWords[v.period]+'の条件を引き継ぎ中（次の照会）':'';
        }
        return Object.freeze({clear,remember,resolve,describe:describeContext});
    }
    window.IGuguruVoiceParser=Object.freeze({parse,parseSkynet,selectSkynetAlternative,describe,createContext});
})(window);
