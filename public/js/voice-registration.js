(function(window,document){
    'use strict';
    const entry=new URL(document.currentScript.src);
    const asset=name=>new URL(name+entry.search,entry).href;
    const standbyLock='iguguru.skynet.standby';
    const audioLock='iguguru.skynet.audio';
    const labels=['通常','高め','低め','早口','ゆっくり','誤反応'];
    const blocked='別の音声機能を使用中です。スカイネットの待機や音声入力を停止してからお試しください。';

    window.IGuguruVoiceRegistration=function(pane,owner,key,record){
        const get=id=>pane.querySelector('#mic'+id);
        const tab=document.getElementById('settingsVoiceTab');
        const lifetime=Number(pane.dataset.registrationSeconds)*1000;
        const remaining=()=>lifetime-Math.max(performance.now(),Date.now()-performance.timeOrigin);
        const active=()=>!closed&&remaining()>0&&pane.isConnected&&
            document.getElementById('main-content')?.dataset.dashboardUserId===owner;
        const visible=()=>active()&&!document.hidden&&pane.classList.contains('active');
        if(!navigator.locks?.request||!navigator.mediaDevices?.getUserMedia||!window.Worker||
            !window.AudioContext||!window.AudioWorkletNode||!tab)return;
        let changes;
        try{changes=new BroadcastChannel('iguguru.skynet.profiles.'+key);}catch(ignore){return;}

        let closed=false,loaded=false,storage=false,stale=false,exists=false;
        let saved=null,draft=null,preview=null,previous=null,pending=null,trials=[],speed=false;
        const dirty=()=>draft!==saved;
        const complete=()=>draft?.threshold!=null;
        const counts=data=>'呼びかけ '+(data?.calls||0)+'件・別の言葉 '+(data?.others||0)+'件';
        function notice(message,warning=false){
            get('Notice').textContent=message;
            get('Notice').classList.toggle('mic-warning',warning);
        }
        function resetTrials(){
            trials=labels.map(()=>({count:0,before:0,draft:0}));
            get('Verdict').textContent='';
            try{speed=window.localStorage.getItem('iguguru.skynet.speed.v1.'+key)==='on';}
            catch(ignore){speed=false;}
        }
        function showProfile(data,undo=false){
            previous=undo?{data:draft}:null;
            draft=data;
            preview=null;
            resetTrials();
            const slot=get('Slot');
            slot.replaceChildren(new Option(data?.full?'入れ替える発音を選択':'新しく追加する',data?.full?'':'-1'));
            data?.added.forEach((duration,i)=>slot.add(new Option('追加 #'+(i+1)+'（'+duration+' ms）を入れ替え',String(i))));
        }
        function results(){
            const list=get('Results');
            list.replaceChildren();
            trials.forEach(({before,draft:after,count},i)=>{
                if(!count&&i>0&&i<labels.length-1)return;
                const row=list.insertRow();
                const title=document.createElement('th');
                title.scope='row';
                title.className='text-start';
                title.textContent=labels[i];
                row.append(title);
                for(const value of [before,after])row.insertCell().textContent=count?value+' / '+count:'—';
            });
        }
        function paint(){
            if(!loaded||closed)return;
            const ready=complete(),busy=!!pending,lock=busy||!!preview;
            const base=draft?.base||0,negative=trials.at(-1);
            const verified=trials.slice(0,-1).some(row=>row.draft>0)&&negative.count>0&&!negative.draft;
            get('Editor').hidden=false;
            get('Saved').textContent=stale?'別のタブで変更あり':saved?counts(saved):exists?'読み込み失敗':storage?'未登録':'保存先を利用できません';
            get('Counts').textContent=counts(draft)+(dirty()?'（未適用）':'');
            get('Step').textContent=ready?'追加 '+draft.added.length+' / 8件'+(draft.full?'（入れ替え可）':''):
                '基本 '+(base+1)+' / 12　'+(base<6?'普段の声で呼びかけ':'別の言葉を発音');
            get('Phrase').textContent=draft?.next||'スカイネット';
            get('Extra').hidden=!ready;
            get('Calibration').textContent=ready?'判定閾値 '+draft.threshold.toFixed(4)+' ・ 速度補正'+(speed?'オン':'オフ'):
                '基本12件を登録すると確認できます。';
            get('Before').textContent=saved?'保存分':'基本12件';
            get('Clear').hidden=!trials.some(row=>row.count);
            get('Review').hidden=!preview;
            get('Record').hidden=!!preview;
            get('Undo').hidden=!previous||!!preview;
            get('Record').textContent=ready?'呼びかけを録る':'発音を録る';
            get('Guide').textContent=stale?'保存分が変わりました。必要な下書きを書き出し、保存分に戻してください。':
                !storage?'端末内の保存先を利用できません。完成後にJSONを書き出せます。':
                !dirty()&&saved?'適用済みです。ダッシュボードの「音声操作」から待機を開始できます。':
                negative.draft?'誤反応がありました。登録内容を見直してください。':
                verified?'適用すると保存分を更新します。待機は自動で開始しません。':
                '呼びかけを検出し、「スカイネットワーク」に反応しないことを確認してください。';
            results();
            for(const id of ['Import','New','Slot','Undo'])get(id).disabled=lock;
            get('Record').disabled=lock||(ready&&!get('Slot').value);
            get('Reset').disabled=lock||(!stale&&!dirty()&&storage);
            get('Keep').disabled=get('Retry').disabled=busy||!preview;
            get('Test').disabled=get('Trial').disabled=lock||!ready;
            get('Clear').disabled=lock;
            get('Export').disabled=lock||!ready;
            get('Apply').disabled=lock||!ready||!dirty()||!verified||!storage||stale;
        }

        // All promises belong to one cancellable operation. In particular, a
        // permission grant can arrive after stop, tab change, expiry or logout.
        function disconnect(job){
            job.worker?.terminate();
            job.stream?.getTracks().forEach(track=>track.stop());
            job.source?.disconnect();
            job.node?.port.postMessage('close');
            job.node?.disconnect();
            job.context?.close().catch(()=>{});
            job.worker=job.stream=job.node=job.source=job.context=null;
        }
        function release(job){
            job.controller.abort();
            clearTimeout(job.timer);
            disconnect(job);
            job.unlock?.();
            get('Capture').hidden=true;
        }
        function cancel(message){
            if(!pending)return;
            const job=pending;
            pending=null;
            release(job);
            notice(message,true);
            paint();
        }
        function stop(){
            if(pending?.audio)cancel('録音を中止しました。保存分への変更はありません。');
        }
        function clear(){
            if(closed)return;
            closed=true;
            cancel('');
            changes.close();
            saved=draft=preview=previous=null;
            get('File').value='';
            get('Editor').hidden=true;
            get('Results').replaceChildren();
            get('Slot').replaceChildren();
            for(const id of ['Counts','Step','Phrase','Sample','Saved','Verdict','Calibration','Cue'])get(id).textContent='';
            notice('音声登録を終了しました。再開するにはページを再読み込みしてください。',true);
        }
        function timeout(job,ms){
            clearTimeout(job.timer);
            job.timer=setTimeout(()=>{
                if(pending!==job)return;
                if(job.loading){
                    loaded=true;
                    storage=false;
                    exists=false;
                    saved=null;
                    showProfile(null);
                }
                cancel('処理がタイムアウトしました。再度お試しください。');
            },ms);
        }
        async function run(audio,action){
            if(pending||!visible())return;
            const job={audio,controller:new AbortController()};
            job.signal=job.controller.signal;
            job.live=()=>pending===job&&active()&&(!audio||visible());
            pending=job;
            timeout(job,15000);
            paint();
            try{await action(job);}
            catch(reason){
                if(pending===job)notice(typeof reason==='string'?reason:'処理に失敗しました。マイクやブラウザーの設定を確認してください。',true);
            }finally{
                if(pending===job){
                    pending=null;
                    release(job);
                    paint();
                }
            }
        }
        function process(job,request,link){
            return new Promise((resolve,reject)=>{
                const worker=job.worker=new Worker(asset('voice-registration-worker.js'));
                job.signal.addEventListener('abort',()=>reject(),{once:true});
                worker.onerror=worker.onmessageerror=()=>reject('登録処理を開始できません。更新ファイルを確認してください。');
                worker.onmessage=({data})=>{
                    if(!job.live()){reject();return;}
                    if(data.kind==='ready'){
                        get('Cue').textContent='お話しください　'+job.phrase;
                        timeout(job,6500);
                        job.source.connect(job.node).connect(job.context.destination);
                    }else if(data.kind==='progress')get('Progress').value=data.count;
                    else if(data.kind==='error')reject(data.message);
                    else if(data.kind==='profile'||data.kind==='comparison')resolve(data);
                    else reject();
                };
                worker.postMessage({...request,link},link?[link]:[]);
            });
        }
        function load(){
            return run(false,async job=>{
                job.loading=true;
                notice('このブラウザーの本人用JSONを確認しています。');
                let file,profile=null,message='';
                try{
                    file=await record('load',null,job.signal);
                    if(!job.live())return;
                    storage=true;
                    exists=file!==undefined;
                    if(exists)profile=await process(job,{kind:'inspect',file});
                }catch(ignore){
                    if(!job.live())return;
                    storage=exists=file!==undefined;
                    message=storage?'保存分を確認できません。別の本人用JSONを読み込むか、新規登録してください。':
                        '保存先を利用できません。登録とファイルの書き出しはできます。';
                }
                if(!job.live())return;
                loaded=true;
                stale=false;
                saved=profile;
                showProfile(saved);
                notice(message||(saved?'保存分を読み込みました。精度確認だけでも利用できます。':
                    '本人用JSONがある場合は読み込んでください。初めての方は下の言葉から登録できます。'),!!message);
            });
        }
        function apply(){
            if(!window.confirm((exists?'保存済みの本人用JSONを上書きします。':'声の特徴データをこのブラウザーに保存します。')+
                '\n'+counts(draft)+'\nログアウト後も残ります。適用しますか？'))return;
            void run(false,async job=>{
                await navigator.locks.request(standbyLock,{ifAvailable:true},async lock=>{
                    if(!lock)throw blocked;
                    if(!job.live()||!visible()||stale)return;
                    const data=await process(job,{kind:'inspect',file:draft.file});
                    if(!job.live()||!visible()||stale)return;
                    // A suspended tab may have missed the change notification.
                    const current=await record('load',null,job.signal);
                    if(!job.live()||!visible()||stale)return;
                    if((current!==undefined)!==exists||(saved&&(!(current instanceof Blob)||
                        current.size!==saved.file.size||await current.text()!==await saved.file.text()))){
                        stale=true;
                        throw '保存分が変わっています。保存分を読み直してください。';
                    }
                    if(!job.live()||!visible()||stale)return;
                    await record('save',data.file,job.signal);
                    if(!job.live())return;
                    changes.postMessage('changed');
                    exists=true;
                    saved=data;
                    showProfile(saved);
                    notice('適用しました。ダッシュボードの「音声操作」からスカイネットの待機を開始してください。');
                    get('Notice').scrollIntoView({block:'nearest'});
                });
            });
        }

        async function listen(job,kind,slot){
            const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
            if(!job.live()){stream.getTracks().forEach(track=>track.stop());return;}
            job.stream=stream;
            const track=stream.getAudioTracks()[0];
            if(!track||track.muted||track.readyState!=='live')throw 'マイクに接続できません。';
            const lost=()=>{if(pending===job)cancel('マイクとの接続が切れました。');};
            for(const event of ['ended','mute'])track.addEventListener(event,lost,{once:true});
            await job.context.audioWorklet.addModule(asset('voice-wake-worklet.js'));
            if(!job.live())return;
            job.source=job.context.createMediaStreamSource(stream);
            job.node=new AudioWorkletNode(job.context,'skynet-input',{
                channelCount:1,channelCountMode:'explicit',outputChannelCount:[1]
            });
            job.node.onprocessorerror=lost;
            const {port1,port2}=new MessageChannel();
            job.node.port.postMessage(port2,[port2]);
            return process(job,{kind,rate:job.context.sampleRate,file:draft?.file,
                saved:kind==='test'?saved?.file:null,speed,slot},port1);
        }
        function capture(kind){
            const test=kind==='test',select=get('Trial'),index=select.selectedIndex;
            const slot=Number(get('Slot').value);
            void run(true,async job=>{
                job.phrase=test?select.options[index].text:get('Phrase').textContent;
                get('Progress').value=0;
                get('Cue').textContent='マイクを準備しています。';
                get(test?'Test':'Record').after(get('Capture'));
                get('Capture').hidden=false;
                get('Capture').scrollIntoView({block:'nearest'});
                job.context=new AudioContext();
                await job.context.resume();
                if(!job.live())return;
                // Do not suspend or replace an existing standby/assistant.
                // End lock ownership even when a permission prompt stays open.
                const held=new Promise(resolve=>{job.unlock=resolve;});
                const result=await navigator.locks.request(standbyLock,{ifAvailable:true},standby=>{
                    if(!standby)throw blocked;
                    if(!job.live())return;
                    return navigator.locks.request(audioLock,{ifAvailable:true},audio=>{
                        if(!audio)throw blocked;
                        if(job.live())return Promise.race([held,listen(job,kind,slot)]).finally(()=>disconnect(job));
                    });
                });
                if(!job.live()||!result)return;
                if(!test){
                    preview=result;
                    const target=complete()?get('Slot').selectedOptions[0].text:'基本 '+result.base+'件目';
                    get('Sample').textContent='「'+job.phrase+'」 '+result.duration+' ms ・ '+target;
                    notice('発音を確認しました。登録すると編集中の内容に反映します。');
                    paint();
                    get('Review').scrollIntoView({block:'nearest'});
                    return;
                }
                const other=select.value==='other',row=trials[index];
                row.count++;
                if(result.before.hit)row.before++;
                if(result.draft.hit)row.draft++;
                const verdict=data=>(data.hit?(other?'誤反応':'検出'):(other?'反応なし':'未検出'))+' '+data.score.toFixed(4);
                get('Verdict').textContent=labels[index]+'　'+verdict(result.before)+' → '+verdict(result.draft);
                notice('精度確認が終了しました。録音は保存していません。');
                get('Verdict').scrollIntoView({block:'nearest'});
            }).then(()=>{
                if(visible()&&get('Notice').classList.contains('mic-warning'))get('Notice').scrollIntoView({block:'nearest'});
            });
        }
        const discard=()=>!dirty()||window.confirm('未適用の登録内容を破棄しますか？ 保存分は残ります。');
        function click(id,action){
            const button=get(id);
            button.addEventListener('click',event=>{
                if(event.isTrusted&&visible()&&!button.disabled)action();
            });
        }
        click('New',()=>{
            if(!discard())return;
            showProfile(null);
            notice('新しく登録します。基本の呼びかけ6回、別の言葉6回の順に進みます。');
            paint();
        });
        click('Reset',()=>{if(discard())void load();});
        click('Import',()=>get('File').click());
        get('File').addEventListener('change',event=>{
            const file=event.target.files[0];
            event.target.value='';
            if(!event.isTrusted||pending||preview||!visible()||!file)return;
            if(!file.size||file.size>262144){notice('256KB以内の本人用JSONを選んでください。',true);return;}
            if(!discard())return;
            void run(false,async job=>{
                const copy=new Blob([await file.arrayBuffer()],{type:'application/json'});
                if(!job.live())return;
                const data=await process(job,{kind:'inspect',file:copy});
                if(!job.live())return;
                showProfile(data);
                notice('本人用JSONを読み込みました。適用するまで保存分は変わりません。');
            });
        });
        get('Slot').addEventListener('change',paint);
        click('Record',()=>capture('record'));
        click('Test',()=>capture('test'));
        click('Stop',stop);
        click('Keep',()=>{
            showProfile(preview,true);
            notice(complete()?'発音を登録しました。精度を確認してください。':'発音を登録しました。次の言葉に進みます。');
            paint();
        });
        click('Retry',()=>{preview=null;notice('発音を破棄しました。もう一度録音してください。');paint();});
        click('Undo',()=>{showProfile(previous.data);notice('直前の登録を取り消しました。');paint();});
        click('Clear',()=>{resetTrials();paint();});
        click('Apply',apply);
        click('Export',()=>{
            const url=URL.createObjectURL(draft.file),a=document.createElement('a');
            a.href=url;
            a.download='MicStandby-private-profile.json';
            a.click();
            setTimeout(()=>URL.revokeObjectURL(url),30000);
        });

        changes.onmessage=({data})=>{
            if(data!=='changed'||!active())return;
            cancel('別のタブで保存分が変更されました。');
            stale=true;
            if(!dirty()&&!preview&&visible())void load();
            else{
                notice('別のタブで保存分が変更されました。保存分を読み直してください。',true);
                paint();
            }
        };
        function enter(){
            if(!active()){clear();return;}
            if(visible()&&(!loaded||(stale&&!dirty()&&!preview)))void load();
        }
        tab.addEventListener('shown.bs.tab',enter);
        tab.addEventListener('hide.bs.tab',stop);
        for(const event of ['show.bs.offcanvas','show.bs.modal'])document.addEventListener(event,stop);
        document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else enter();});
        document.addEventListener('freeze',stop);
        window.addEventListener('pagehide',clear);
        if(remaining()>0)setTimeout(clear,Math.min(remaining(),2147483647));
        enter();
        return {clear,stop};
    };
})(window,document);
