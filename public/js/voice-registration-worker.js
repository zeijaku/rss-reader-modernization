'use strict';
// One short-lived worker per inspection or utterance. Share the production
// profile validator, resampler, features and detector with standby.
importScripts('voice-wake-worker.js'+self.location.search);

(function registration(){
    const fail=message=>postMessage({kind:'error',message});
    const positives=data=>data.extra.filter(x=>x.target);
    async function read(file,partial=false){
        if(!(file instanceof Blob)||!file.size||file.size>262144)invalid();
        const data=read42(await file.text());
        if(!partial&&data.clips.length!==SIZE)invalid();
        return data;
    }
    function describe(file,data,duration){
        const {clips,extra}=data,more=positives(data);
        const ready=clips.length===SIZE;
        postMessage({kind:'profile',file,duration,base:clips.length,next:prompts[clips.length]||KEY,
            calls:Math.min(clips.length,Q)+more.length,
            others:Math.max(0,clips.length-Q)+extra.length-more.length,
            added:more.map(x=>x.vectors.length*20),full:more.length===LIMIT,
            threshold:ready?createBank(clips,extra).thresholds.enhanced:null});
    }
    function addSample(data,segment,part,slot){
        const {clips,extra}=data,more=positives(data);
        const basic=clips.length<SIZE;
        const vectors=basic?segment.vectors:part.vectors;
        if(vectors.length<9||vectors.length>85){
            fail('発音が短すぎるか、長すぎます。普段の速さで一言だけお話しください。');
            return;
        }
        if(basic){
            clips.push({text:prompts[clips.length],vectors,pair:null});
        }else{
            const sample={text:KEY,target:true,vectors};
            if(slot===-1&&more.length<LIMIT)extra.push(sample);
            else if(Number.isInteger(slot)&&more[slot])extra[extra.indexOf(more[slot])]=sample;
            else invalid();
        }
        const raw=JSON.stringify({schema:SCHEMA42,keyword:KEY,algorithm:ALGO,method:METHOD,
            modelSha256:MODEL,clips,extra});
        const file=new Blob([raw],{type:'application/json'});
        if(file.size>262144){fail('本人用JSONの上限（256KB）を超えるため追加できません。');return;}
        describe(file,read42(raw),vectors.length*20);
    }
    function evaluateSample(frames,clipped,task,data,original){
        const segment=cut(frames);
        if(!segment){fail('声を確認できません。マイクに少し近づいてお試しください。');return;}
        if(segment.edge){fail('発音の端が切れました。前後に少し間を空けてください。');return;}
        if(clipped>20){fail('音が割れています。少し離れてお試しください。');return;}
        const parts=islands(frames,segment);
        if(task.kind==='record'){
            if(parts.length!==1){fail('音が複数に分かれました。一言だけ続けてお話しください。');return;}
            addSample(data,segment,parts[0],task.slot);
            return;
        }
        // Both decisions use the same sound and speed setting. No wake event
        // or command can be produced by an accuracy check.
        function verdict({clips,extra}){
            const templates=createBank(clips,extra);
            const speed=task.speed===true&&parts.length===1;
            const score=Math.max(...parts.map(part=>wholePart(part,templates,speed).score));
            return {score,hit:score>templates.thresholds.enhanced};
        }
        postMessage({kind:'comparison',before:verdict(original),draft:verdict(data)});
    }
    function capture(task,data,original){
        const input=new Mono16k(task.rate),processor=new StreamingPreprocessor(),frames=[];
        let endFrame,count=0,clipped=0;
        task.link.onmessage=({data:{pcm,seq,endFrame:next}})=>{
            try{
                if(!(pcm instanceof Float32Array)||pcm.length!==input.size||
                    seq!==count+1||(count&&next!==endFrame+input.size))invalid();
                endFrame=next;
                for(const value of pcm)if(Math.abs(value)>=.999)clipped++;
                processor.ingest(input.convert(pcm));
                frames.push(...frames20(processor,true));
                pcm.fill(0);
                task.link.postMessage(pcm,[pcm.buffer]);
                if(++count===32){
                    task.link.close();
                    evaluateSample(frames,clipped,task,data,original);
                }else postMessage({kind:'progress',count});
            }catch(ignore){
                task.link.close();
                fail('発音を確認できませんでした。音切れや同じ発音の重複がないか確認してください。');
            }
        };
        postMessage({kind:'ready'});
    }
    self.onmessage=async({data:task})=>{
        try{
            if(task.kind==='inspect'){
                describe(task.file,await read(task.file));
                return;
            }
            if(task.kind!=='record'&&task.kind!=='test')invalid();
            const data=task.file?await read(task.file,task.kind==='record'):{clips:[],extra:[]};
            let original;
            if(task.kind==='test'){
                if(!data.clips.length)invalid();
                original=task.saved?await read(task.saved):{clips:data.clips,extra:[]};
            }
            capture(task,data,original);
        }catch(ignore){fail('本人用JSONを確認できません。基本12件が揃ったファイルを選んでください。');}
    };
})();
