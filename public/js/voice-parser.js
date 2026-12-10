(function installVoiceParser(window){
    'use strict';
    if(window.IGuguruVoiceParser)return;
    const input=window.IGuguruVoiceInput;
    // Closed grammar: aliases are explicit, not approximate substring matches.
    const widgetAliases=Object.freeze({
        weather:Object.freeze(['天気','天気予報','weather','ウェザー']),
        traffic:Object.freeze(['運行情報','交通情報','運行状況','traffic','トラフィック']),
        disaster:Object.freeze(['災害情報','防災情報','disaster','ディザスター'])
    });
    const routeAliases=Object.freeze({
        '山陽本線':'山陽本線','さんようほんせん':'山陽本線',
        '呉線':'呉線','くれせん':'呉線','可部線':'可部線','かべせん':'可部線',
        '芸備線':'芸備線','げいびせん':'芸備線','広島電鉄':'広島電鉄','広電':'広島電鉄',
        'アストラムライン':'アストラムライン'
    });
    const labels=Object.freeze({weather:'天気',traffic:'交通・運行情報',disaster:'災害・防災情報'});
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
        const n=normalize(prepared.text).replace(/^(?:ねえ|すみません|お願いします|あの)[、,]/u,'');
        const success=(intent,target,params)=>({schema:1,ok:true,raw,normalized:n,intent,target,params});
        if(!n)return fail('empty-text',n);
        if(/[\r\n\u2028\u2029\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u.test(n))return fail('ambiguous',n);
        if(/(?:しないで|しなくて|しない|するな|ではなく|じゃなく|ではない|じゃない|不要|やめて|取り消|キャンセル|禁止|なければ|なかったら|ないで|なくて)/u.test(n))return fail('negated',n);
        if(/[、,。;；\/?！!「」『』"“”]/u.test(n)||/(?:そして|それから|その後|ついでに|もしくは|または|かつ|および|同時に|まとめて|両方)/u.test(n))return fail('ambiguous',n);
        // User-facing tab numbers 1–4 are converted to the internal 0–3.
        let m=match(n,'(?:タブ([1-4一二三四])|第?([1-4一二三四])(?:番目)?のタブ)(?:を(?:開いて|表示して|選択して)|に(?:移動して|切り替えて|切替えて))(?:ください)?');
        if(m){
            const digit=m[1]||m[2],tabIndex='一二三四'.includes(digit)?'一二三四'.indexOf(digit):Number(digit)-1;
            return success('dashboard.switchTab','dashboard',{tabIndex});
        }
        for(const [target,aliases] of Object.entries(widgetAliases)){
            const named='(?:'+aliases.join('|')+')(?:widget|ウィジェット)?';
            if(match(n,named+'(?:を)?(?:更新して(?:ください)?|再取得して(?:ください)?|リフレッシュして(?:ください)?|更新)'))
                return success('widget.refresh',target,{});
            if(match(n,named+'(?:を)?(?:表示して(?:ください)?|開いて(?:ください)?|見せて(?:ください)?)'))
                return success('widget.show',target,{});
        }
        // Weather adapter resolves relative days using its forecast timezone,
        // not the browser clock at parse time.
        const day='(今日|本日|きょう|明日|あした|あす|現在|今|いま)';
        const period=d=>['明日','あした','あす'].includes(d)?'tomorrow':['現在','今','いま'].includes(d)?'now':'today';
        m=match(n,'(?:'+day+'(?:の|は)?)?(天気予報|天気|気温|weather|ウェザー)'+queryEnd);
        if(m)return success('weather.query','weather',{period:period(m[1]),metric:m[2]==='気温'?'temperature':'forecast'});
        m=match(n,'(?:'+day+'(?:の|は)?)?(降水確率|雨の予報|雨の状況|降水情報)'+queryEnd);
        if(m&&period(m[1])!=='now')return success('weather.query','weather',{period:period(m[1]),metric:'precipitation'});
        m=match(n,'(?:'+day+'(?:の|は)?)?(?:雨(?:は|が)?降る(?:の|かな|か|んですか|ですか)?|雨(?:は|が)?降りますか|雨はいつ降る(?:の|か|ですか)?|雨はいつから(?:降る|降りますか)?)');
        if(m&&period(m[1])!=='now')return success('weather.query','weather',{period:period(m[1]),metric:'rain'});
        m=match(n,'(?:'+day+'(?:の|は)?)?(?:傘(?:は|が)?(?:必要(?:ですか|かな|か)?|いる(?:の|かな|か)?|いりますか)|傘を持っていくべき(?:ですか)?)');
        if(m&&period(m[1])!=='now')return success('weather.query','weather',{period:period(m[1]),metric:'umbrella'});
        // Only known, explicit route aliases; never manufacture a provider ID.
        const routes=Object.keys(routeAliases).join('|');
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
            if(m[2].includes('ない'))return fail('negated',n);
            const route=Object.prototype.hasOwnProperty.call(routeAliases,m[1])?routeAliases[m[1]]:null;
            return success('traffic.query','traffic',{metric:m[2].startsWith('運休')?'suspension':'delay',mode:m[1]==='バス'?'bus':['電車','鉄道','列車'].includes(m[1])?'rail':'all',routeQuery:route});
        }
        if(match(n,'(?:現在の|今の)?(?:災害情報|防災情報|disaster|ディザスター)'+queryEnd))
            return success('disaster.query','disaster',{});
        // Composable, anchored Japanese grammar. Never infer an action from
        // a substring; unconsumed words, unsupported conditions and multiple
        // actions must still fail closed. Existing exact commands remain valid.
        const aliases=Object.freeze({
            weather:['天気','天候','天気予報','気象情報'],
            traffic:['交通情報','運行情報','運行状況','電車の状況'],
            disaster:['災害情報','防災情報','災害の状況']
        });
        const ending='(?:を|って|は|が)?(?:どうなって(?:いる|る)(?:の|かな|んですか|んでしょうか)?|どう(?:かな|でしょうか)|知りたい(?:です)?|教えて(?:もらえる|くれる|ほしい|いただけますか|ください)?|確認して(?:もらえる|くれる|ほしい|ください)?|どうなの|どうですか)';
        const date='(今日|本日|きょう|明日|あした|あす|現在|今|いま)';
        const join='(?:の|は|って|が)?';
        const metricAliases=[
            ['temperature','気温|最高気温|最低気温'],
            ['precipitation','降水確率'],
            ['forecast',aliases.weather.join('|')]
        ];
        for(const [metric,words] of metricAliases){
            m=match(n,'(?:'+date+join+')?(?:'+words+')'+ending);
            if(m&&(metric!=='precipitation'||period(m[1])!=='now'))return success('weather.query','weather',{period:period(m[1]),metric});
        }
        m=match(n,'(?:'+date+join+')?(?:最高気温|最低気温|気温)(?:は|って)?(?:何度|どれくらい)(?:ですか|かな|なの|になる)?');
        if(m)return success('weather.query','weather',{period:period(m[1]),metric:'temperature'});
        m=match(n,'(?:'+date+join+')?(寒|暑)(?:そう(?:ですか|かな|なの)?|くなりそう(?:ですか|かな)?|い(?:ですか|かな|の)?|くなる(?:の|かな|んですか)?)');
        if(m)return success('weather.query','weather',{period:period(m[1]),metric:m[2]==='寒'?'cold':'heat'});
        m=match(n,'(?:'+date+join+')?雨(?:は|が)?降りそう(?:ですか|かな|なの|か)?');
        if(m&&period(m[1])!=='now')return success('weather.query','weather',{period:period(m[1]),metric:'rain'});
        m=match(n,'(?:'+date+join+')?傘(?:(?:は|が)?(?:必要そう|必要でしょうか|必要ですか)|(?:を)?(?:持っていった方がいい|持って行った方がいい))(?:ですか|かな)?');
        if(m&&period(m[1])!=='now')return success('weather.query','weather',{period:period(m[1]),metric:'umbrella'});
        for(const target of ['traffic','disaster']){
            m=match(n,'(?:'+date+join+')?(?:'+aliases[target].join('|')+')'+ending);
            if(m&&(!m[1]||period(m[1])==='now'||period(m[1])==='today'))
                return success(target+'.query',target,target==='traffic'?{metric:'status',mode:'all',routeQuery:null}:{});
        }
        if(match(n,'(?:今|現在)?(?:何か)?災害(?:は|が)?起きて(?:る|いる|いますか|るの)'))
            return success('disaster.query','disaster',{});
        return fail('unsupported',n);
    }
    function describe(result){
        if(!result?.ok)return ({
            ambiguous:'複数・曖昧な入力は解析できません。命令を1つずつ入力してください。',
            negated:'否定・取り消しを含む命令は受け付けません。',
            unsupported:'対応していない命令です。天気・運行情報・災害情報・Widget・タブの命令を入力してください。',
            'empty-text':'命令を入力してください。','too-long':'命令は600文字以内です。','invalid-text':'入力内容を確認してください。'
        })[result?.code]||'命令を解析できません。';
        const p=result.params;
        if(result.intent==='dashboard.switchTab')return 'タブ '+(p.tabIndex+1)+' に切り替え';
        if(result.intent==='widget.refresh'||result.intent==='widget.show')return labels[result.target]+' Widgetを'+(result.intent==='widget.refresh'?'更新':'表示');
        if(result.intent==='weather.query')return ({today:'今日',tomorrow:'明日',now:'現在'})[p.period]+'の'+({forecast:'天気',temperature:'気温',precipitation:'降水情報',rain:'雨の予報',umbrella:'傘の必要性',cold:'寒さの目安',heat:'暑さの目安'})[p.metric]+'を確認';
        if(result.intent==='traffic.query')return (p.routeQuery||(p.mode==='rail'?'鉄道':p.mode==='bus'?'バス':'登録路線'))+'の'+({status:'運行状況',delay:'遅延情報',suspension:'運休情報'})[p.metric]+'を確認';
        if(result.intent==='disaster.query')return '登録地域の災害・防災情報を確認';
        return '命令を解析できません。';
    }
    window.IGuguruVoiceParser=Object.freeze({parse,describe});
})(window);
