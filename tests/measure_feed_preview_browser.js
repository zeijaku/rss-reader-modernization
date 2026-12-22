'use strict';
const {execFileSync}=require('node:child_process');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES
    ? process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright':'playwright');
const samples=JSON.parse(execFileSync('php',[path.join(__dirname,'measure_feed_preview.php')],{encoding:'utf8'}));
const scripts=['jquery-3.7.1.min','dashboard-core','dashboard-feed-render','dashboard-feed-fetch'];
const assets=new Map(scripts.map(name=>['/js/'+name+'.js',readFileSync(path.join(__dirname,'../public/js/'+name+'.js'))]));
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const median=a=>{const s=a.slice().sort((a,b)=>a-b);return +((s[(s.length-1)>>1]+s[s.length>>1])/2).toFixed(2);};
function html(rows){
    return '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
        '<meta name="csrf-token" content="'+'a'.repeat(64)+'"><main id="main-content">'+
        rows.map((row,i)=>'<section class="feed-card" data-feed-state="loading" data-feed-content-id="'+(i+1)+'">'+
            '<div class="feed-card-inner"><div class="content-title"></div><button class="feed-refresh-trigger"><i></i></button>'+
            '<table><tbody class="content-body">'+(row||'<tr><td>Loading</td></tr>')+'</tbody></table></div></section>').join('')+
        '</main><script>function observe(){const t=performance.now();'+
        'if(!window.first && document.querySelector("[data-feed-preview] + [data-feed-preview], .feed-item-title-text"))window.first=t;'+
        'if(document.querySelectorAll(".feed-card[data-feed-state=ready],.feed-card[data-feed-state=error]").length===8)window.done=t;'+
        'else requestAnimationFrame(observe)} requestAnimationFrame(observe)</script>'+
        Array.from(assets.keys(),src=>'<script src="'+src+'"></script>').join('')+
        '<script>IGuguruDashboardCore.markFeedObservationInit(8);jQuery(".feed-card").each(function(){'+
        'IGuguruDashboardFeedFetch.fetch_content(jQuery(this),{initial:true})})</script>';
}
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.GAME_TEST_CHROME||chromium.executablePath(),args:['--no-sandbox']});
    try{
        for(const width of [1280,360]){
            const page=await browser.newPage({viewport:{width,height:800}});
            const errors=[],results=[];
            page.on('pageerror',e=>errors.push(String(e)));
            let sample,requests;
            await page.route('**/*',async route=>{
                const req=route.request(),url=new URL(req.url());
                if(url.hostname!=='trial.test')return route.abort();
                if(url.pathname==='/'){
                    await wait(20+sample.ms);
                    return route.fulfill({contentType:'text/html',body:html(sample.rows)});
                }
                if(assets.has(url.pathname))return route.fulfill({contentType:'text/javascript',body:assets.get(url.pathname)});
                if(url.pathname!=='/api_v1.php')return route.abort();
                const data=new URLSearchParams(req.postData()),id=Number(data.get('content_id'));
                requests.push(id);
                await wait(120);
                if(id===2)return route.fulfill({status:503,json:{ok:false,error:{code:'rss_temporarily_unavailable',message:'Unavailable'}}});
                return route.fulfill({json:{ok:true,data:{result_feed:{channel:{title:'Feed '+id,link:'https://example.test/'},
                    item:[{title:'Fresh '+id,link:'https://example.test/'+id}]}}}});
            });
            for(const next of samples.slice(0,14)){
                sample=next;requests=[];
                await page.goto('http://trial.test/');
                await page.waitForFunction(()=>window.done>0,null,{timeout:6000});
                const r=await page.evaluate(()=>({first:window.first,done:window.done,
                    ttfb:performance.getEntriesByType('navigation')[0].responseStart,
                    failed:document.querySelectorAll('.feed-card[data-feed-state=error]').length,
                    fresh:document.querySelectorAll('.feed-item-title-text').length,
                    stale:document.querySelectorAll('[data-feed-preview]').length}));
                assert.deepEqual(errors,[]);
                assert.deepEqual(requests.sort(),[1,2,3,4,5,6,7,8]);
                assert.ok(r.first>0 && r.failed===1 && r.fresh===7 && r.stale===0,JSON.stringify(r));
                results.push({...r,enabled:sample.enabled,requests:requests.length,previews:sample.rows.filter(Boolean).length});
            }
            for(const enabled of [false,true]){
                const runs=results.slice(2).filter(r=>r.enabled===enabled);
                const report={width,enabled,runs:runs.length,phpMs:median(samples.filter(s=>s.enabled===enabled).map(s=>s.ms))};
                for(const key of ['ttfb','first','done','requests','failed','previews'])report[key]=median(runs.map(r=>r[key]));
                console.log('RSS_TRIAL '+JSON.stringify(report));
            }
            await page.close();
        }
    }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
