'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright':'playwright');
const root=path.resolve(__dirname,'..');
const html='<!doctype html><html><head><meta charset="utf-8"><meta name="csrf-token" content="'+'a'.repeat(64)+'"></head><body><div id="notificationCenterList"></div><div id="notificationCenterEmpty"></div><div id="notificationCenterStatus"></div><script src="/js/jquery-3.7.1.min.js"></script><script src="/js/notification-center.js"></script></body></html>';
const urls=['./?tab=2&calendar=9','?calendar=3','#target','javascript:alert(1)','https://evil.invalid/','//evil.invalid/','./\\evil.invalid','./?x=\n'];
const items=urls.map((url,i)=>({notification_id:i+1,title:'<img src=x onerror=alert(1)>',body:'<script>alert(2)</script>',target_url:url,type:'reminder',read:false}));
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.GAME_TEST_CHROME||chromium.executablePath(),headless:true,args:['--no-sandbox']});
 try{
  for(const width of [1280,360]){
   const page=await browser.newPage({viewport:{width,height:800}});const external=[],errors=[],reads=[];
   page.on('pageerror',e=>errors.push(e.message));
   page.on('dialog',async d=>{errors.push(d.message());await d.dismiss();});
   await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.hostname!=='notice.test'){external.push(u.href);return route.abort();}
    if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:html});
    if(u.pathname==='/api_v1.php'){
      const data=new URLSearchParams(route.request().postData()||'');
      if(data.get('action')==='notification.read'){reads.push(data.get('notification_id'));return route.fulfill({json:{ok:true,data:{}}});}
      if(data.get('action')==='notification.list')return route.fulfill({json:{ok:true,data:{notifications:items,unread_count:items.length}}});
      return route.abort();
    }
    if(['/js/jquery-3.7.1.min.js','/js/notification-center.js'].includes(u.pathname))return route.fulfill({contentType:'application/javascript',body:fs.readFileSync(path.join(root,'public',u.pathname.slice(1)))});
    return route.abort();
   });
   await page.goto('https://notice.test/');
   await page.waitForFunction(()=>document.querySelectorAll('.notification-center-item').length===8);
   const links=page.locator('.notification-center-link');
   assert.equal(await links.count(),3);
   assert.deepEqual(await links.evaluateAll(xs=>xs.map(x=>x.getAttribute('href'))),urls.slice(0,3));
   assert.equal(await page.locator('#notificationCenterList img,#notificationCenterList script').count(),0);
   assert((await page.locator('.notification-center-title').first().textContent()).includes('<img'));
   await Promise.all([page.waitForURL('https://notice.test/?tab=2&calendar=9'),links.first().click()]);
   assert.deepEqual(reads,['1']);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
   await page.close();
   console.log('PASS: D5 notification link validation, literal text and same-origin read/navigation '+width+'px');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
