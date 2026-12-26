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
          "きょう"
        ],
        "tomorrow": [
          "明日",
          "あした",
          "あす"
        ],
        "now": [
          "現在",
          "今",
          "いま"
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
          "ウェザー"
        ],
        "traffic": [
          "交通情報",
          "運行情報",
          "運行状況",
          "電車の状況",
          "traffic",
          "トラフィック"
        ],
        "disaster": [
          "災害情報",
          "防災情報",
          "災害の状況",
          "disaster",
          "ディザスター"
        ],
        "calendar": [
          "予定",
          "スケジュール",
          "calendar",
          "カレンダー"
        ],
        "task": [
          "タスク",
          "task",
          "未完了タスク",
          "やるべきこと"
        ],
        "mail": [
          "未読メール",
          "メールの未読件数",
          "未読件数"
        ],
        "feed": [
          "新着記事",
          "新着rss",
          "rssの新着"
        ],
        "stock": [
          "保存した記事",
          "保存記事",
          "stock",
          "ストック"
        ]
      },
      "metricAliases": {
        "temperature": [
          "気温",
          "最高気温",
          "最低気温"
        ],
        "precipitation": [
          "降水確率"
        ]
      },
      "queryParticles": [
        "を",
        "って",
        "は",
        "が",
        "について"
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
        "どうですか"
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
        "アストラムライン": "アストラムライン"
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
      }
    });
    // voice-dictionary:end
    const {widgetAliases,routeAliases,labels}=dictionary;
    const day='('+alternatives(Object.values(dictionary.periods).flat())+')';
    const period=value=>Object.keys(dictionary.periods).find(k=>dictionary.periods[k].includes(value))||'today';
    const join='(?:の|は|って|が)?';
    const ending='(?:(?:'+alternatives(dictionary.queryParticles)+')?(?:'+alternatives(dictionary.queryExpressions)+'))';
    const queryEnd='(?:を(?:教えて(?:ください)?|確認して(?:ください)?|知りたい)|は(?:どう|どうですか|どうなっていますか)?|について教えて(?:ください)?|ですか)?';
    function match(text,pattern){return new RegExp('^(?:'+pattern+')$','u').exec(text);}
    function normalize(text){
        // Do not erase command separators, line breaks or invisible control marks.
        return text.normalize('NFKC').toLowerCase().replace(/[ \t\u3000]+/g,'').replace(/[。?!！]+$/u,'');
    }
    function parse(value){
        const prepared=input?.prepare(value);
        const raw=typeof value==='string'?value:'';
        const fail=(code,normalized='')=>({schema:1,ok:false,code,raw,normalized});
        if(!prepared?.ok)return fail(prepared?.code||'invalid-text');
        const n=normalize(prepared.text).replace(new RegExp('^(?:'+alternatives(dictionary.fillers)+')[、,]','u'),'');
        if(!n)return fail('empty-text',n);
        if(/[\r\n\u2028\u2029\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u.test(n))return fail('ambiguous',n);
        if(/(?:しないで|しなくて|しない|するな|ではなく|じゃなく|ではない|じゃない|不要|やめて|取り消|キャンセル|禁止|なければ|なかったら|ないで|なくて)/u.test(n))return fail('negated',n);
        if(/[、,。;；\/?！!「」『』"“”]/u.test(n)||/(?:そして|それから|その後|ついでに|もしくは|または|かつ|および|同時に|両方)/u.test(n))return fail('ambiguous',n);
        const queries=classifyMultiple(n);
        if(queries)return {schema:2,ok:true,raw,normalized:n,intent:'multi.query',target:'multiple',params:{queries}};
        if(n.includes('まとめて'))return fail('ambiguous',n);
        const result=classify(n);
        return result.intent?{schema:1,ok:true,raw,normalized:n,...result}:fail(result.code,n);
    }
    // Read-only coordinated noun phrases, with a single explicit query suffix.
    // Do not split arbitrary sentences into independently executable actions.
    function classifyMultiple(n){
        if(!n.includes('と'))return null;
        const suffix=new RegExp('(?:'+alternatives(dictionary.queryParticles)+')?(?:まとめて)?(?:'+alternatives(dictionary.queryExpressions)+')$','u');
        const tail=suffix.exec(n);
        if(!tail)return null;
        const parts=n.slice(0,tail.index).split('と');
        if(parts.length<2||parts.length>3||parts.some(v=>!v))return null;
        const datePrefix=new RegExp('^'+day+'(?:の|は|って|が)?','u');
        const routeNames=alternatives(Object.keys(routeAliases));
        const trafficNoun='(?:(?:電車|鉄道|列車|バス|'+routeNames+')(?:の|は)?)?(?:運行情報|運行状況|交通情報|遅延情報|遅延状況|運休情報|運休状況)';
        const weatherNouns=[...dictionary.queryAliases.weather,...Object.values(dictionary.metricAliases).flat(),'雨の予報','雨の状況','降水情報','傘の必要性','寒さ','暑さ'];
        const queries=[];
        let inherited=null;
        for(const part of parts){
            const date=datePrefix.exec(part);
            const noun=date?part.slice(date[0].length):part;
            const explicit=date?period(date[1]):null;
            if(explicit)inherited=explicit;
            const when=explicit||inherited||'today';
            const prefix={today:'今日の',tomorrow:'明日の',now:'現在の'}[when];
            let item;
            if(weatherNouns.includes(noun)){
                const canonical={傘の必要性:'傘は必要',寒さ:'寒い',暑さ:'暑い'}[noun]||noun;
                item=classify(prefix+canonical);
                if(noun==='雨の予報'||noun==='雨の状況')item=classify(prefix+'雨が降る');
            }else if(dictionary.queryAliases.traffic.includes(noun)||match(noun,trafficNoun)){
                if(when==='tomorrow')return null;
                item=classify(noun);
            }else if(dictionary.queryAliases.disaster.includes(noun)){
                if(when==='tomorrow')return null;
                item=classify(noun);
            }else item=personalQuery(noun,explicit||inherited);
            if(!item?.intent||!['weather.query','traffic.query','disaster.query','calendar.query','task.query','mail.query','feed.query','stock.query'].includes(item.intent))return null;
            if(queries.some(v=>JSON.stringify(v)===JSON.stringify(item)))return null;
            queries.push(item);
        }
        return queries;
    }
    function personalQuery(noun,when){
        for(const target of ['calendar','task','mail','feed','stock']){
            if(!dictionary.queryAliases[target].includes(noun))continue;
            if(target==='calendar')return {intent:'calendar.query',target,params:{period:when==='tomorrow'?'tomorrow':'today'}};
            if(target==='task')return {intent:'task.query',target,params:{period:when==='tomorrow'?'tomorrow':when==='today'?'today':'all'}};
            if(when==='tomorrow')return null;
            return {intent:target+'.query',target,params:{}};
        }
        return null;
    }
    // Pure semantic classifier; input validation and result wrapping stay separate.
    function classify(n){
        const success=(intent,target,params)=>({intent,target,params});
        const fail=code=>({code});
        // User-facing tab numbers 1–4 are converted to the internal 0–3.
        let m=match(n,'(?:タブ([1-4一二三四])|第?([1-4一二三四])(?:番目)?のタブ)(?:を(?:開いて|表示して|選択して)|に(?:移動して|切り替えて|切替えて))(?:ください)?');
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
        for(const target of ['calendar','task','mail','feed','stock']){
            m=match(n,'(?:'+day+join+')?('+alternatives(dictionary.queryAliases[target])+')(?:'+ending+'|'+queryEnd+'|(?:は|が)?(?:何件(?:ですか)?|何個(?:ですか)?|ある(?:の|かな)?|ありますか))');
            if(m){
                const item=personalQuery(m[2],m[1]?period(m[1]):null);
                if(item)return item;
            }
        }
        if(match(n,'(?:メモ|memo)(?:widget|ウィジェット)?(?:を)?(?:'+alternatives(dictionary.actions.show)+')'))
            return success('widget.show','memo',{});
        // Weather adapter resolves relative days using its forecast timezone,
        // not the browser clock at parse time.
        m=match(n,'(?:'+day+'(?:の|は)?)?(天気予報|天気|気温|weather|ウェザー)'+queryEnd);
        if(m)return success('weather.query','weather',{period:period(m[1]),metric:m[2]==='気温'?'temperature':'forecast'});
        m=match(n,'(?:'+day+'(?:の|は)?)?(降水確率|雨の予報|雨の状況|降水情報)'+queryEnd);
        if(m&&period(m[1])!=='now')return success('weather.query','weather',{period:period(m[1]),metric:'precipitation'});
        m=match(n,'(?:'+day+'(?:の|は)?)?(?:雨(?:は|が)?降る(?:の|かな|か|んですか|ですか)?|雨(?:は|が)?降りますか|雨はいつ降る(?:の|か|ですか)?|雨はいつから(?:降る|降りますか)?)');
        if(m&&period(m[1])!=='now')return success('weather.query','weather',{period:period(m[1]),metric:'rain'});
        m=match(n,'(?:'+day+'(?:の|は)?)?(?:傘(?:は|が)?(?:必要(?:ですか|かな|か)?|いる(?:の|かな|か)?|いりますか)|傘を持っていくべき(?:ですか)?)');
        if(m&&period(m[1])!=='now')return success('weather.query','weather',{period:period(m[1]),metric:'umbrella'});
        // Only known, explicit route aliases; never manufacture a provider ID.
        const routes=alternatives(Object.keys(routeAliases));
        m=match(n,'(?:(電車|鉄道|列車|バス|'+routes+')(?:の|は)?)?(運行状況|運行情報|交通情報|遅延情報|遅延状況|運休情報|運休状況|traffic|トラフィック)'+queryEnd);
        if(m){
            const route=Object.prototype.hasOwnProperty.call(routeAliases,m[1])?routeAliases[m[1]]:null;
            const mode=m[1]==='バス'?'bus':['電車','鉄道','列車'].includes(m[1])?'rail':'all';
            const metric=m[2].startsWith('遅延')?'delay':m[2].startsWith('運休')?'suspension':'status';
            return success('traffic.query','traffic',{metric,mode,routeQuery:route});
        }
        m=match(n,'(電車|鉄道|列車|バス|'+routes+')(?:は|が)?(遅れて(?:いる|いますか|ないですか)|遅延して(?:いる|いますか)|運休して(?:いる|いますか))');
        if(m){
            // The suffix "ないですか" is a negative question; fail closed.
            if(m[2].includes('ない'))return fail('negated');
            const route=Object.prototype.hasOwnProperty.call(routeAliases,m[1])?routeAliases[m[1]]:null;
            return success('traffic.query','traffic',{metric:m[2].startsWith('運休')?'suspension':'delay',mode:m[1]==='バス'?'bus':['電車','鉄道','列車'].includes(m[1])?'rail':'all',routeQuery:route});
        }
        if(match(n,'(?:現在の|今の)?(?:災害情報|防災情報|disaster|ディザスター)'+queryEnd))
            return success('disaster.query','disaster',{});
        // Composable, anchored Japanese grammar. Never infer an action from
        // a substring; unconsumed words, unsupported conditions and multiple
        // actions must still fail closed. Existing exact commands remain valid.
        const metricAliases=[
            ...Object.entries(dictionary.metricAliases),
            ['forecast',dictionary.queryAliases.weather]
        ];
        for(const [metric,words] of metricAliases){
            m=match(n,'(?:'+day+join+')?(?:'+alternatives(words)+')(?:'+ending+'|'+queryEnd+')');
            if(m&&(metric!=='precipitation'||period(m[1])!=='now'))return success('weather.query','weather',{period:period(m[1]),metric});
        }
        m=match(n,'(?:'+day+join+')?(?:最高気温|最低気温|気温)(?:は|って)?(?:何度|どれくらい)(?:ですか|かな|なの|になる)?');
        if(m)return success('weather.query','weather',{period:period(m[1]),metric:'temperature'});
        m=match(n,'(?:'+day+join+')?(寒|暑)(?:そう(?:ですか|かな|なの)?|くなりそう(?:ですか|かな)?|い(?:ですか|かな|の)?|くなる(?:の|かな|んですか)?)');
        if(m)return success('weather.query','weather',{period:period(m[1]),metric:m[2]==='寒'?'cold':'heat'});
        m=match(n,'(?:'+day+join+')?雨(?:は|が)?降りそう(?:ですか|かな|なの|か)?');
        if(m&&period(m[1])!=='now')return success('weather.query','weather',{period:period(m[1]),metric:'rain'});
        m=match(n,'(?:'+day+join+')?傘(?:(?:は|が)?(?:必要そう|必要でしょうか|必要ですか)|(?:を)?(?:持っていった方がいい|持って行った方がいい))(?:ですか|かな)?');
        if(m&&period(m[1])!=='now')return success('weather.query','weather',{period:period(m[1]),metric:'umbrella'});
        for(const target of ['traffic','disaster']){
            m=match(n,'(?:'+day+join+')?(?:'+alternatives(dictionary.queryAliases[target])+')(?:'+ending+'|'+queryEnd+')');
            if(m&&(!m[1]||period(m[1])==='now'||period(m[1])==='today'))
                return success(target+'.query',target,target==='traffic'?{metric:'status',mode:'all',routeQuery:null}:{});
        }
        if(match(n,'(?:今|現在)?(?:何か)?災害(?:は|が)?起きて(?:る|いる|いますか|るの)'))
            return success('disaster.query','disaster',{});
        return fail('unsupported');
    }
    function describe(result){
        if(!result?.ok)return ({
            ambiguous:'曖昧な入力は解析できません。複数の照会は「天気と運行情報を教えて」の形式で入力してください。',
            negated:'否定・取り消しを含む命令は受け付けません。',
            unsupported:'対応していない命令です。天気・運行情報・災害情報・予定・タスク・未読メール・RSS新着・Widget・タブの命令を入力してください。',
            'context-unsupported':'引き継いだ日時では照会できません。今日・明日など日時を指定してください。',
            'empty-text':'命令を入力してください。','too-long':'命令は600文字以内です。','invalid-text':'入力内容を確認してください。'
        })[result?.code]||'命令を解析できません。';
        const p=result.params;
        if(result.intent==='multi.query')return p.queries.map(q=>describe({...q,ok:true})).join('／');
        if(result.intent==='dashboard.switchTab')return 'タブ '+(p.tabIndex+1)+' に切り替え';
        if(result.intent==='widget.refresh'||result.intent==='widget.show')return labels[result.target]+' Widgetを'+(result.intent==='widget.refresh'?'更新':'表示');
        if(result.intent==='weather.query')return ({today:'今日',tomorrow:'明日',now:'現在'})[p.period]+'の'+({forecast:'天気',temperature:'気温',precipitation:'降水情報',rain:'雨の予報',umbrella:'傘の必要性',cold:'寒さの目安',heat:'暑さの目安'})[p.metric]+'を確認';
        if(result.intent==='traffic.query')return (p.routeQuery||(p.mode==='rail'?'鉄道':p.mode==='bus'?'バス':'登録路線'))+'の'+({status:'運行状況',delay:'遅延情報',suspension:'運休情報'})[p.metric]+'を確認';
        if(result.intent==='disaster.query')return '登録地域の災害・防災情報を確認';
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
    const weatherWords={forecast:'天気',temperature:'気温',precipitation:'降水確率',rain:'雨が降る',umbrella:'傘は必要',cold:'寒そう',heat:'暑そう'};
    function contextFrom(command){
        if(!command?.ok)return null;
        const verified=parse(command.raw);
        if(!verified.ok||JSON.stringify(verified)!==JSON.stringify(command))return null;
        const items=verified.schema===2?verified.params.queries:[verified];
        if(!items.every(q=>datedTargets.includes(q.intent)&&Object.prototype.hasOwnProperty.call(dateWords,q.params.period)))return null;
        const periods=new Set(items.map(q=>q.params.period));
        if(periods.size!==1)return null;
        const item=items.length===1?items[0]:null;
        return Object.freeze({period:items[0].params.period,intent:item?.intent??null,metric:item?.intent==='weather.query'?item.params.metric:null});
    }
    function followUp(value,previous){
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
            const explicit=new RegExp('^(?:'+alternatives(Object.values(dictionary.periods).flat())+')','u').test(body);
            if(explicit){
                if(body===n)return ordinary;
                expanded=body;
            }else if(previous.period==='now'&&parsed.intent!=='weather.query'){
                return ordinary;
            }else{
                expanded=dateWords[previous.period]+'の'+body;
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
        function remember(command,check){
            clear();
            const value=contextFrom(command);
            if(!value||typeof check!=='function')return;
            saved={value,check,wall:wall(),mono:mono(),day:new Date(wall()).toDateString()};
            current();
        }
        function resolve(raw){
            const snapshot=current(),r=followUp(raw,snapshot?.value);
            return {...r,isCurrent:()=>!r.expanded||(snapshot!==null&&current()===snapshot)};
        }
        function describeContext(){
            const v=current()?.value;
            return v?dateWords[v.period]+'の条件を引き継ぎ中（次の照会）':'';
        }
        return Object.freeze({clear,remember,resolve,describe:describeContext});
    }
    window.IGuguruVoiceParser=Object.freeze({parse,describe,createContext});
})(window);
