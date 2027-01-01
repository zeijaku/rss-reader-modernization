'use strict';
// Real Settings, browser worker, Web Locks and IndexedDB. Replace only the
// audio hardware with deterministic, synthetic mono blocks (no speech).
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
module.exports=async function(browser,html,check){
    const context=await browser.newContext({viewport:{width:1280,height:900}});
    const errors=[],unexpected=[],url='https://settings.test/reader/settings#voice';
    const root=path.resolve(__dirname,'../public');
    await context.route('**/*',route=>{
        const req=route.request(),u=new URL(req.url());
        if(u.hostname!=='settings.test'||req.method()!=='GET'||!u.pathname.startsWith('/reader/')){
            unexpected.push(u.pathname);
            return route.abort();
        }
        if(u.pathname==='/reader/settings')return route.fulfill({contentType:'text/html',body:html});
        const file=path.join(root,u.pathname.slice(8));
        if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
        return route.fulfill({path:file});
    });
    await context.addInitScript(()=>{
        window.fixture={calls:0,tracks:0,freq:340,mode:'normal'};
        const f=window.fixture;
        Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
            f.calls++;
            if(f.mode==='delayed')await new Promise(resolve=>{f.grant=resolve;});
            const track=Object.assign(new EventTarget(),{readyState:'live',stop(){
                if(this.readyState==='live'){this.readyState='ended';f.tracks--;}
            }});
            f.tracks++;
            return {getTracks:()=>[track],getAudioTracks:()=>[track]};
        }});
        window.AudioContext=class{
            sampleRate=48000;
            audioWorklet={addModule:async uri=>{if(!uri.includes('/voice-wake-worklet.js?v='))throw Error();}};
            async resume(){}
            async close(){}
            createMediaStreamSource(){return {connect:node=>node,disconnect(){}};}
        };
        window.AudioWorkletNode=class{
            port={postMessage:link=>{if(link!=='close')this.link=link;}};
            disconnect(){this.link.close();}
            connect(){
                if(f.mode==='hold')return;
                for(let n=0;n<32;n++){
                    const pcm=Float32Array.from({length:4800},(_,i)=>{
                        const t=(n*4800+i)/48000;
                        return f.freq&&t>.35&&t<1.05?
                            (Math.sin(2*Math.PI*(f.freq*t+350*t*t))+.5*Math.sin(2*Math.PI*f.freq*3.544*t))*.2594:0;
                    });
                    this.link.postMessage({pcm,seq:n+1,endFrame:(n+1)*4800},[pcm.buffer]);
                }
            }
        };
        window.readProfile=()=>new Promise((resolve,reject)=>{
            const open=indexedDB.open('iguguru.skynet.profiles',1);
            open.onerror=reject;
            open.onsuccess=()=>{
                const db=open.result;
                const query=db.transaction('profiles').objectStore('profiles').get('["/reader/","1"]');
                query.onsuccess=()=>resolve(query.result?.text());
                query.onerror=reject;
                db.close();
            };
        });
        localStorage.setItem('iguguru.skynet.speed.v1.["/reader/","1"]','on');
    });
    const page=await context.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>errors.push(e.message));
    const mic=id=>page.locator('#mic'+id);
    const click=id=>mic(id).click();
    const importFile=async content=>{
        const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'rss-registration-'));
        try{
            const file=path.join(dir,'synthetic.json');
            fs.writeFileSync(file,content);
            const [chooser]=await Promise.all([page.waitForEvent('filechooser'),click('Import')]);
            await chooser.setFiles(file);
            await page.waitForFunction(()=>!document.getElementById('micImport').disabled);
        }finally{fs.rmSync(dir,{recursive:true,force:true});}
    };
    const read=()=>page.evaluate(()=>window.readProfile());
    const tone=freq=>page.evaluate(freq=>{fixture.freq=freq;},freq);
    const waitText=(id,text)=>page.waitForFunction(([id,t])=>document.getElementById('mic'+id).textContent.includes(t),[id,text]);
    const sample=async freq=>{
        await tone(freq);
        await click('Record');
        await mic('Review').waitFor();
        await click('Keep');
    };
    const test=async(freq,value)=>{
        await mic('Trial').selectOption(value);
        await tone(freq);
        const count=await page.evaluate(()=>fixture.calls);
        await click('Test');
        await page.waitForFunction(n=>fixture.calls>n&&!document.getElementById('micTest').disabled,count);
    };
    const apply=async okay=>{
        page.once('dialog',d=>okay?d.accept():d.dismiss());
        await click('Apply');
        if(okay)await waitText('Notice','適用しました');
    };
    try{
        await page.goto(url);
        await mic('Editor').waitFor();
        check(await mic('Test').isDisabled()&&await page.evaluate(()=>!fixture.calls&&!window.IGuguruVoiceStandby),
            'registration does not start a microphone or assistant when opened');
        await mic('Record').evaluate(b=>b.click());
        check(await page.evaluate(()=>!fixture.calls),'untrusted activation ignored');
        await tone(0);
        await click('Record');
        await waitText('Notice','声を確認できません');
        check(await mic('Review').isHidden()&&await page.evaluate(()=>!fixture.tracks),'silence rejected, tracks released');
        for(let n=0;n<12;n++)await sample((n<6?340:720)+n%6*5);
        check(await mic('Test').isEnabled()&&await mic('Apply').isDisabled()&&await read()===undefined,
            'basic 6 + 6 draft stays private until explicit verification and apply');
        const threshold=await mic('Calibration').textContent();
        for(let n=0;n<8;n++)await sample(390+11*n);
        check(await mic('Record').isDisabled()&&await mic('Calibration').textContent()===threshold&&threshold.includes('オン'),
            'eight additional calls fill the 14+6 profile without changing calibration or saved speed setting');
        await test(345,'normal');
        await test(345,'other');
        check(await mic('Apply').isDisabled()&&(await mic('Guide').textContent()).includes('誤反応'),
            'a confusable hit blocks application');
        await click('Clear');
        await test(345,'normal');
        await test(720,'other');
        await apply(false);
        check(await read()===undefined,'dismissing confirmation preserves original storage');
        await apply(true);
        const saved=await read();
        const profile=JSON.parse(saved);
        check(profile.clips.length===12&&profile.extra.length===8&&profile.extra.every(c=>c.target),
            'completed registration stores a compatible profile under the existing account and path');
        await page.reload();
        await waitText('Saved','呼びかけ 14件');
        await page.setViewportSize({width:320,height:850});
        check(await page.evaluate(()=>document.querySelector('#voice').scrollWidth<=document.querySelector('#voice').clientWidth+1),
            'saved profile restored at mobile width with no horizontal overflow');
        await mic('Slot').selectOption('2');
        await sample(522);
        check(await read()===saved&&await mic('Apply').isDisabled(),'replacement is staged and clears old verification');
        const [download]=await Promise.all([page.waitForEvent('download'),click('Export')]);
        const exported=JSON.parse(fs.readFileSync(await download.path(),'utf8'));
        assert.deepEqual(exported.clips,profile.clips);
        assert.notDeepEqual(exported.extra[2],profile.extra[2]);
        exported.extra[2]=profile.extra[2];
        assert.deepEqual(exported,profile);
        check(true,'exported draft changes only the selected extra call, retaining all original basic features');
        await click('Undo');
        check(await read()===saved&&await mic('Reset').isDisabled(),'undo restores original draft');
        await importFile('{"schema":"mic-standby/results/4.5.2"}');
        await waitText('Notice','基本12件');
        check(await read()===saved&&await mic('Test').isEnabled(),'results file cannot replace existing profile');
        const copy=' \n'+saved+'\n';
        await importFile(copy);
        await waitText('Notice','JSONを読み込みました');
        await test(345,'normal');
        await test(720,'other');
        await apply(true);
        check(await read()===copy,'applying an unchanged 14+6 file preserves exact bytes');
        await page.setViewportSize({width:1280,height:900});
        for(const name of ['standby','audio']){
            const count=await page.evaluate(name=>new Promise(resolve=>{
                navigator.locks.request('iguguru.skynet.'+name,()=>new Promise(done=>{
                    fixture.unlock=done;resolve(fixture.calls);
                }));
            }),name);
            await click('Test');
            // Both conflicts display the same notice. Keep the lock until THIS
            // attempt finishes, even if the previous notice is still visible.
            await page.waitForFunction(()=>!document.getElementById('micTest').disabled&&
                document.getElementById('micCapture').hidden);
            await waitText('Notice','別の音声機能');
            check(await page.evaluate(n=>{fixture.unlock();return fixture.calls===n;},count),
                'busy '+name+' lock prevents microphone acquisition');
            await page.waitForFunction(async key=>!(await navigator.locks.query()).held.some(lock=>lock.name===key),
                'iguguru.skynet.'+name);
        }
        await page.evaluate(()=>{fixture.mode='hold';});
        await click('Test');
        await waitText('Cue','お話しください');
        await page.evaluate(()=>new BroadcastChannel('iguguru.skynet.control').postMessage('yield'));
        await page.waitForFunction(async()=>!fixture.tracks&&
            !(await navigator.locks.query()).held.some(lock=>lock.name.startsWith('iguguru.skynet')));
        check(await mic('Capture').isHidden(),'foreground voice request preempts registration');
        await click('Test');
        await waitText('Cue','お話しください');
        await page.locator('#settingsTabsTab').click();
        check(await page.evaluate(()=>!fixture.tracks),'leaving registration closes active tracks');
        await page.locator('#settingsVoiceTab').click();
        await mic('Slot').selectOption('3');
        await page.evaluate(()=>{fixture.mode='normal';});
        await sample(530);
        await page.evaluate(()=>new BroadcastChannel('iguguru.skynet.profiles.["/reader/","1"]').postMessage('changed'));
        await waitText('Notice','別のタブで保存分');
        check(await mic('Apply').isDisabled()&&await read()===copy,'an external profile change prevents stale application');
        page.once('dialog',d=>d.accept());
        await click('Reset');
        await waitText('Notice','保存分を読み込みました');
        await page.evaluate(()=>{fixture.mode='delayed';});
        await click('Test');
        await page.waitForFunction(()=>!!fixture.grant);
        await page.evaluate(()=>new BroadcastChannel('iguguru.skynet.control').postMessage('logout'));
        await mic('Editor').waitFor({state:'hidden'});
        await page.evaluate(()=>fixture.grant());
        await page.waitForFunction(async()=>!fixture.tracks&&!(await navigator.locks.query()).held.some(x=>x.name.startsWith('iguguru.skynet')));
        check(await read()===copy,'logout cancels pending permission and releases locks without deleting profile');
        assert.deepEqual(unexpected,[]);
        assert.deepEqual(errors,[]);
        check(true,'no network mutations, external requests or registration exceptions');
    }catch(error){
        console.error('Registration state:',await mic('Notice').textContent(),await mic('Guide').textContent(),errors);
        throw error;
    }finally{await context.close();}
};
