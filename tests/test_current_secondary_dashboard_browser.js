'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright':'playwright');
const root=path.resolve(__dirname,'..');
// Use the actual entrypoint's static asset declarations, not a manually fixed script list.
function scripts(entry){
 const source=fs.readFileSync(path.join(root,'public',entry),'utf8');
 return [...source.matchAll(/<script src="<\?php echo (?:htmlspecialchars|app_html)\(app_asset_url\('(js\/[^']+)'\)/g)]
  .map(m=>m[1]).filter(p=>p!=='js/article-openai.js').map(p=>'<script src="/'+p+'"></script>').join('');
}
const menu='<div id="articleActionsMenu" class="article-actions-menu" role="menu" hidden>'+
 ['reader','stock','copy','x','task','stock-remove'].map(x=>'<button class="article-actions-item article-action-'+x+(x==='stock-remove'?' article-action-stock-only':'')+'">'+x+'</button>').join('')+'</div>';
const card='<article class="stock-card" style="width:95%;height:250px"><button class="article-actions-trigger stock-actions-trigger" data-article-context="stock" data-article-title="Fixture" data-article-url="https://example.test/article" data-stock-id="17" aria-expanded="false">Actions</button></article>';
function html(entry){
 return '<!doctype html><html><head><meta charset="utf-8"><meta name="csrf-token" content="'+'a'.repeat(64)+'"><link rel="stylesheet" href="/css/bootstrap-5.3.8.min.css"><link rel="stylesheet" href="/css/dashboard.css"></head><body><div id="app-notice" hidden></div><script id="rssHighlightKeywordData" type="application/json">{"available":true,"keywords":[],"max_keywords":20}</script><main id="main-content" tabindex="-1" style="min-height:1800px">'+(entry==='stock.php'?'<div class="stock-grid">'+card+'</div>'+menu+'<div id="stockTaskSingleTarget" data-widget-id="9" hidden></div>':'<button id="outside">Settings</button>')+'</main><p id="page-top"><a href="#main-content">Top</a></p>'+scripts(entry)+'</body></html>';
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.GAME_TEST_CHROME||chromium.executablePath(),headless:true,args:['--no-sandbox']});
 try{
 for(const width of [1280,360]){
 const context=await browser.newContext({viewport:{width,height:800}});
 const page=await context.newPage(),errors=[],actions=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await context.route('**/*',async route=>{
 const u=new URL(route.request().url());
 if(u.hostname!=='secondary.test')return route.abort();
 if([' /stock.php',' /settings.php'].includes(' '+u.pathname))return route.fulfill({contentType:'text/html',body:html(u.pathname.slice(1))});
 if(u.pathname==='/api_v1.php'){
 const data=Object.fromEntries(new URLSearchParams(route.request().postData()||''));actions.push(data);
 return route.fulfill({json:{ok:true,data:{}}});
 }
 const file=path.join(root,'public',u.pathname);
 if(fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
 return route.fulfill({status:404,body:''});
 });
 await page.goto('http://secondary.test/stock.php');
 await page.waitForFunction(()=>jQuery('body').data('iguguru-dashboard-initialized')===true);
 const trigger=page.locator('.stock-actions-trigger'),m=page.locator('#articleActionsMenu');
 await trigger.click();await m.waitFor({state:'visible'});
 assert.equal(await trigger.getAttribute('aria-expanded'),'true');
 assert(await m.locator('.article-action-reader').isHidden(),'Stock reader remains hidden');
 await page.keyboard.press('Escape');await m.waitFor({state:'hidden'});
 await trigger.click();await m.locator('.article-action-task').click();
 await page.waitForFunction(()=>document.querySelector('#app-notice').textContent.includes('Taskへ追加'));
 assert(actions.some(x=>x.action==='task.item.create'&&x.widget_id==='9'));
 await trigger.click();await m.locator('.article-action-stock-remove').click();
 await trigger.waitFor({state:'detached'});assert(actions.some(x=>x.action==='stock.delete'&&x.stock_id==='17'));
 assert.deepEqual(errors,[]);
 await page.goto('http://secondary.test/settings.php');
 await page.waitForFunction(()=>jQuery('body').data('iguguru-dashboard-initialized')===true);
 await page.locator('#outside').click();
 await page.evaluate(()=>{window.scrollTo(0,700);window.dispatchEvent(new Event('resize'));});
 await page.locator('#page-top').waitFor({state:'visible'});
 await page.locator('#page-top a').click();
 await page.waitForFunction(()=>window.scrollY===0);
 assert.deepEqual(errors,[]);
 await context.close();
 console.log('PASS: actual Stock/Settings asset lists, real browser menu/task/delete and scroll at '+width+'px');
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
