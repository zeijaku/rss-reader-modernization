'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const assert = require('assert/strict'), {execFileSync} = require('child_process');
const {chromium} = require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES
    ? process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES + '/playwright' : 'playwright');
const root = path.resolve(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rss-dashboard-bundles-'));
const revision = 'bundle-fixture';
const index = fs.readFileSync(path.join(root, 'public/index.php'), 'utf8');
const start = index.lastIndexOf('<!-- Bootstrap -->');
const end = index.indexOf('</body>', start);
assert.ok(start >= 0 && end > start);
const template = index.slice(start, end);
const original = [...template.matchAll(/app_asset_url\('js\/([^']+)'\)/g)].map(m => m[1]);
const php = "const APP_ASSET_REVISION='bundle-fixture'; function app_asset_url($p){return '/'.$p.'?v='.APP_ASSET_REVISION;} function app_html($v){return htmlspecialchars($v,ENT_QUOTES,'UTF-8');} function openai_widget_allowed_user($id){return $id===1;} $currentUserId=(int)$argv[1]; $showVoiceAssistant=$argv[3]==='1'; $showOpenaiWidget=$argv[2]==='1'; eval('?>'.stream_get_contents(STDIN));";
function render(owner, widget, voice=widget) {
    return execFileSync('php', ['-r', php, owner?'1':'2', widget?'1':'0', voice?'1':'0'], {
        cwd:tmp, input:template, encoding:'utf8'
    });
}
function names(html) {
    return [...html.matchAll(/<script src="\/js\/([^"?]+)\?v=bundle-fixture"/g)].map(m=>m[1]);
}
(async()=>{
    let browser;
    try {
        fs.mkdirSync(path.join(tmp,'js'));
        const fallback = names(render(true,true));
        assert.deepEqual(fallback,original,'source checkout retains exact original order');
        assert.deepEqual(names(render(false,false)),original.filter(x=>!['article-openai.js','voice-audio.js','voice-engine.js','voice-synthesis.js','voice-settings.js','voice-input.js','voice-parser.js','voice-router.js','voice-weather.js','voice-traffic.js','voice-disaster.js','voice-widgets.js','voice-dashboard.js','voice-assistant.js','openai-widget.js'].includes(x)));
        execFileSync('python3',['-B','-c',
            'import sys,pathlib; sys.path.insert(0,sys.argv[1]+"/tools"); from dashboard_bundles import build_dashboard_bundles; r=pathlib.Path(sys.argv[1]); out=pathlib.Path(sys.argv[2]); bundles=build_dashboard_bundles((r/"public/index.php").read_text(),sys.argv[3],lambda p:(r/p).read_bytes()); [(out/pathlib.Path(p).name).write_bytes(v) for p,v in bundles.items()]',
            root,path.join(tmp,'js'),revision]);
        const bundled = names(render(true,true));
        assert.equal(bundled.filter(x=>x.includes('.bundle.bundle-fixture.js')).length,5);
        assert.ok(bundled.length < fallback.length / 2);
        for (const name of bundled.filter(x=>x.includes('.bundle.bundle-fixture.js'))) {
            execFileSync(process.execPath,['--check',path.join(tmp,'js',name)]);
        }
        assert.deepEqual(names(render(false,false)),bundled.filter(x=>!['article-openai.js','voice-audio.js','voice-engine.js','voice-synthesis.js','voice-settings.js','voice-input.js','voice-parser.js','voice-router.js','voice-weather.js','voice-traffic.js','voice-disaster.js','voice-widgets.js','voice-dashboard.js','voice-assistant.js','openai-widget.js'].includes(x)));
        assert.ok(!names(render(true,false)).includes('openai-widget.js'));
        for (const asset of ['voice-audio.js','voice-engine.js','voice-synthesis.js','voice-settings.js','voice-input.js','voice-parser.js','voice-router.js','voice-weather.js','voice-traffic.js','voice-disaster.js','voice-widgets.js','voice-dashboard.js','voice-assistant.js']) {
            assert.ok(!names(render(true,false)).includes(asset));
        }
        for (const namesList of [fallback,bundled]) {
            const pos=namesList.indexOf('voice-audio.js');
            assert.ok(pos>=0);
            assert.deepEqual(namesList.slice(pos,pos+14),['voice-audio.js','voice-engine.js','voice-synthesis.js','voice-settings.js','voice-input.js','voice-parser.js','voice-router.js','voice-weather.js','voice-traffic.js','voice-disaster.js','voice-widgets.js','voice-dashboard.js','voice-assistant.js','openai-widget.js']);
        }
        for (const asset of ['voice-audio.js','voice-engine.js','voice-synthesis.js','voice-settings.js','voice-input.js','voice-parser.js','voice-router.js','voice-weather.js','voice-traffic.js','voice-disaster.js','voice-widgets.js','voice-dashboard.js','voice-assistant.js']) {
            assert.ok(names(render(false,false,true)).includes(asset),'ordinary dashboard user receives voice assets');
        }
        assert.ok(!names(render(false,false,true)).includes('openai-widget.js'),'voice does not grant GPT');
        assert.ok(!names(render(false,false,true)).includes('article-openai.js'),'voice does not grant article GPT');
        const utility = path.join(tmp,'js','dashboard-utility.bundle.bundle-fixture.js');
        fs.renameSync(utility,utility+'.off');
        assert.ok(names(render(false,false)).includes('utility-widgets.js'));
        assert.ok(!names(render(false,false)).includes(path.basename(utility)));
        fs.renameSync(utility+'.off',utility);
        console.log('PASS: PHP selection, source fallback, capability gating, syntax and direct script count '+fallback.length+' -> '+bundled.length);
        browser = await chromium.launch({executablePath:process.env.GAME_TEST_CHROME||chromium.executablePath(),headless:true,args:['--no-sandbox']});
        for (const width of [1280,360]) {
            for (const useBundle of [false,true]) {
                const context=await browser.newContext({viewport:{width,height:800}});
                const page=await context.newPage(), errors=[], fetched=[];
                const scripts=useBundle?render(false,false):'';
                // Baseline uses the original individually versioned source scripts.
                const tags=useBundle?scripts:original.filter(x=>!['article-openai.js','voice-audio.js','voice-engine.js','voice-synthesis.js','voice-settings.js','voice-input.js','voice-parser.js','voice-router.js','voice-weather.js','voice-traffic.js','voice-disaster.js','voice-widgets.js','voice-dashboard.js','voice-assistant.js','openai-widget.js'].includes(x)).map(x=>'<script src="/js/'+x+'?v='+revision+'"></script>').join('');
                const html='<!doctype html><html><head><meta name="csrf-token" content="'+'a'.repeat(64)+'"></head><body><div id="app-notice" hidden></div><main id="main-content" data-dashboard-user-id="7"></main><script id="rssHighlightKeywordData" type="application/json">{"available":true,"keywords":[],"max_keywords":20}</script>'+tags+'</body></html>';
                page.on('pageerror',e=>errors.push(String(e)));
                await context.route('**/*',async route=>{
                    const u=new URL(route.request().url());
                    if(u.hostname!=='bundle.test')return route.abort();
                    if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:html});
                    if(u.pathname==='/api_v1.php')return route.fulfill({contentType:'application/json',body:'{"ok":true,"data":{}}'});
                    let file=path.join(root,'public',u.pathname);
                    if(u.pathname.includes('.bundle.bundle-fixture.js'))file=path.join(tmp,'js',path.basename(u.pathname));
                    if(!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
                    if(u.pathname.endsWith('.js'))fetched.push(u.pathname);
                    return route.fulfill({contentType:u.pathname.endsWith('.css')?'text/css':'text/javascript',body:fs.readFileSync(file)});
                });
                await page.goto('http://bundle.test/');
                await page.waitForFunction(()=>window.jQuery&&window.IGuguruDashboardCore&&window.IGuguruDashboardFeedFetch&&window.IGuguruDashboardMemo&&window.IGuguruDashboardArticleStock);
                await page.waitForFunction(()=>jQuery('body').data('iguguru-dashboard-initialized')===true);
                assert.ok(fetched.includes('/js/calendar.js'));
                assert.ok(fetched.includes('/js/game-widget.js'));
                assert.ok(fetched.includes('/js/memo-counter.js'));
                assert.ok(!fetched.includes('/js/openai-widget.js'));
                for (const asset of ['voice-audio.js','voice-engine.js','voice-synthesis.js','voice-settings.js','voice-input.js','voice-parser.js','voice-router.js','voice-weather.js','voice-traffic.js','voice-disaster.js','voice-widgets.js','voice-dashboard.js','voice-assistant.js']) assert.ok(!fetched.includes('/js/'+asset));
                assert.equal(errors.length,0,errors.join('\n'));
                console.log('PASS: Chromium '+width+'px '+(useBundle?'bundle':'source')+' bootstrap, feature globals, standalone loaders and no uncaught errors');
                await context.close();
            }
        }
    } finally {
        if(browser)await browser.close();
        fs.rmSync(tmp,{recursive:true,force:true});
    }
})().catch(e=>{console.error(e);process.exitCode=1;});
