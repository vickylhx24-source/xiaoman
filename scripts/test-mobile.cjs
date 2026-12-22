const fs=require('node:fs'), path=require('node:path'), http=require('node:http'), assert=require('node:assert/strict');
const {chromium}=require('../node_modules/browser-tests/node_modules/playwright-core');
const root=path.resolve(__dirname,'..');
fs.mkdirSync(path.join(root,'previews'),{recursive:true});
let failCamera=false;
const server=http.createServer((req,res)=>{
 const rel=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
 if(failCamera && rel==='assets/items/camera.png')return res.writeHead(503).end();
 if(!/^(js\/|ocr\/|assets\/(?:app|items|recipes|docs)\/)?[\w.-]+\.(html|js|png|css|webmanifest|svg|gz)$/.test(rel)||!fs.existsSync(path.join(root,rel)))return res.writeHead(404).end();
 res.setHeader('Content-Type',({html:'text/html; charset=utf-8',css:'text/css',js:'application/javascript',svg:'image/svg+xml',png:'image/png',webmanifest:'application/manifest+json'})[rel.split('.').pop()]||'application/octet-stream');
 fs.createReadStream(path.join(root,rel)).pipe(res);
});
async function test(){
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true});
 try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:'Asia/Shanghai',locale:'zh-CN'});
 const p=await ctx.newPage(), errors=[];
 p.setDefaultTimeout(6000);
 p.on('response',r=>{if(r.status()>=400 && r.url().includes('/assets/')) errors.push(r.url())});
 p.on('pageerror',err=>{errors.push(err.message);console.log('ERROR',err.message)});
 p.on('dialog',d=>d.accept());
 await p.goto('http://127.0.0.1:'+server.address().port);
 const nav=name=>p.click('.nav-btn[data-view="'+name+'"]');
 const snap=async name=>{await p.waitForTimeout(320);await p.screenshot({path:path.join(root,'previews',name+'.png')})};
 await p.waitForSelector('#home-plan button');
 await snap('empty');
 await nav('me');await p.click('#btn-sample');await p.waitForFunction(()=>document.querySelector('#hero-summary').textContent.includes('10 批'));
 await nav('items');await p.locator('#items-list [data-act=buy]').first().click();
 await p.waitForFunction(async()=> (await DB.getAllShopping()).length>0);
 await nav('home');await p.waitForSelector('#home-shopping');
 assert(await p.evaluate(()=>document.querySelector('#home-shopping').offsetTop > document.querySelector('#home-alerts').offsetTop));
 assert.equal(await p.locator('#home-plan img,#home-plan .category-art').count(),0);
 await p.click('#pick-another');
 await p.waitForTimeout(2500);await snap('home');
 for (const width of [320,390,430,1100]){
 await p.setViewportSize({width,height:844});
 for (const v of ['items','recipes','nutrition','reminders','me','home']){
 await nav(v);
 const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
 if(overflow>1)errors.push(v+' '+width+' overflow '+overflow);
 if(width===390 && ['items','nutrition','recipes'].includes(v))await snap(v);
 }}
 await p.setViewportSize({width:390,height:844});
 await nav('items');
 assert.match(await p.locator('.stock-title').first().textContent(),/已过期/);
 await p.selectOption('#filter-location','冰箱-冷藏室');
 assert(await p.locator('#items-list .card').count()>0);
 await p.selectOption('#filter-location','');
 await nav('recipes');await p.click('[data-seg=mine]');
 await nav('nutrition');await p.click('#nutri-prog-seg button:nth-child(2)');
 await nav('recipes');
 if(!await p.isVisible('#rec-seg-mine'))errors.push('收藏状态丢失');
 await nav('home');
 assert.equal(await p.evaluate(()=>scrollY),0);
 await p.click('#quick-eat');
 await p.fill('#nutri-text','早上吃了两个鸡蛋喝了牛奶，中午吃了竹笋炒肉和米饭，晚上吃了苹果和酸奶。');
 await p.waitForSelector('#meal-split p');assert.equal(await p.locator('#meal-split p').count(),3);
 await p.click('#nutri-form [type=submit]');
 await p.waitForSelector('#sheet-nutri:not(.show)',{state:'attached'});
 await nav('nutrition'); assert.match(await p.textContent('#nutri-kcal'),/kcal/);
 assert.equal(await p.evaluate(async()=> (await DB.getAllNutrition()).length),3);
 await p.click('details:has(#meal-month) summary');
 await p.click('#meal-month [data-prev]');await p.click('#meal-month [data-next]');
 await p.click('#meal-month [data-date]:enabled');
 assert.match(await p.textContent('#nutri-manage-list'),/kcal/);
 await p.click('#nutri-manage-cancel');
 await nav('home');await p.click('#quick-save');
 await p.fill('#r-link','可乐鸡翅 https://xhslink.com/o/abc\n烧烤牛肉 https://xhslink.com/o/xyz');
 await p.click('#r-fetch');
 await p.waitForSelector('#rec-mine-grid .rec-card');assert.equal(await p.locator('#rec-mine-grid .rec-card').count(),2);
 await p.click('#rec-mine-grid .rec-card:first-child');
 for(const n of [1,2,1,2]){
   await p.click(n===1 && (await p.textContent('#cook-total')).includes('2')?'#cook-minus':'#cook-plus');
   await p.waitForFunction(n=>document.querySelector('#cook-total').textContent.includes(n+' 次'),n);
 }
 await p.click('#rd-edit');
 assert.equal(await p.inputValue('#r-count'),'2');
 await p.fill('#r-count','5');await p.selectOption('#r-cat','🍰 甜品');
 await p.fill('#r-name','双皮奶');await p.selectOption('#r-stage','喜欢');await p.fill('#r-note','下次少放盐');
 await p.click('#recipe-edit-form [type=submit]');
 await p.waitForSelector('#sheet-recipe-edit:not(.show)',{state:'attached'});
 await p.selectOption('#stage-filter','喜欢');
 assert.equal(await p.locator('#rec-mine-grid .rec-card').count(),1);
 await p.selectOption('#stage-filter','');
 await p.selectOption('#cook-sort','most');
 assert.match(await p.locator('#rec-mine-grid .rec-card').first().textContent(),/双皮奶.*5 次/);
 await p.selectOption('#cook-filter','often');
 assert.equal(await p.locator('#rec-mine-grid .rec-card').count(),1);
 await p.click('#rec-mine-cat [data-cat="🍰 甜品"]');
 assert.equal(await p.locator('#rec-mine-grid .rec-card').count(),1);
 await snap('collection');
 await nav('me');await p.selectOption('#set-theme','dark');
 await nav('home');await snap('dark');
 await nav('me');await p.selectOption('#set-theme','light');
 await nav('items');await p.fill('#search-q','找不到');
 await nav('home');await p.click('.alert-counts [data-jump="expiring"]');
 assert.equal(await p.locator('#items-list .card').count(),3);
 await nav('home');await p.click('#quick-add');
 await p.fill('#item-name','茶叶');
 await p.waitForFunction(()=>document.querySelector('#art-preview img')?.naturalWidth>0);
 await p.click('#art-picker summary');
 for (const [group,file] of [['摄影与办公','camera'],['家用小物','essentials'],['绿叶菜与根茎','vegetables'],['家务清洁','cleaning'],['个人护理','care']]) {
   await p.fill('#art-search',group);
   assert.equal(await p.locator('#art-grid button').count(),25);
   await snap(file);
 }
 await p.fill('#art-search','早餐与面点');
 await p.waitForTimeout(1900);await snap('breakfast');
 await p.click('#art-picker summary');
 for(const name of ['馒头','包子','水饺']){
   await p.fill('#item-name',name);
   assert.match(await p.innerHTML('#art-preview'),/dish-5/);
 }
 for(const name of ['相机','相机电池','订书机','卷笔刀']){
   await p.fill('#item-name',name);
   await p.waitForFunction(n=>document.querySelector('#art-preview img')?.alt===n && document.querySelector('#art-preview img').naturalWidth>0,name);
 }
 await p.fill('#item-name','车厘子');
 assert.equal(await p.inputValue('#item-cat'),'水果');
 assert.equal(await p.inputValue('#item-loc'),'冰箱-冷藏室');
 await p.waitForTimeout(2100);await snap('add-item');
 await p.click('details:has(#item-expiry) summary');
 for(const width of [320,390,430]){
   await p.setViewportSize({width,height:844});
   assert(await p.evaluate(()=>['item-expiry','item-open','item-finish'].every(id=>{
     const input=document.getElementById(id), label=input.parentElement;
     return input.offsetWidth<=label.offsetWidth && input.getBoundingClientRect().right<=innerWidth;
   })));
 }
 await p.setViewportSize({width:390,height:844});
 await p.click('details:has(#item-expiry) summary');
 await p.click('#art-picker summary');await p.fill('#art-search','萝卜');
 await p.waitForFunction(()=>document.querySelector('#art-grid img')?.naturalWidth>0);
 await snap('radishes');await p.click('#art-picker summary');
 await p.fill('#item-name','便携的小包纸巾');
 assert.equal(await p.inputValue('#item-cat'),'日用品');
 await p.waitForFunction(()=>document.querySelector('#art-preview img[src$="pocket-tissue.svg"]')?.naturalWidth>0);
 await p.fill('#art-search','纸巾');await snap('pocket');
 await p.fill('#item-name','黄萝卜');
 assert.equal(await p.inputValue('#item-cat'),'蔬菜肉类');
 await p.waitForSelector('#art-preview img');
 await p.selectOption('#loc-choice','厨房-储物柜');
 await p.fill('#item-name','测试牙刷');
 assert.equal(await p.inputValue('#item-cat'),'日用品');
 assert.equal(await p.inputValue('#item-loc'),'厨房-储物柜');
 await p.fill('#item-loc','卧室-床头柜第二层');
 await p.selectOption('#item-cat','其他');
 await p.fill('#item-name','我的牙刷');
 assert.equal(await p.inputValue('#item-cat'),'其他');
 assert.equal(await p.inputValue('#item-loc'),'卧室-床头柜第二层');
 await p.fill('#item-name','测试牙刷');
 await p.click('#art-picker summary');await p.fill('#art-search','牙刷');
 const art=await p.locator('#art-grid button').first().getAttribute('data-art');
 await p.locator('#art-grid button').first().click();
 await p.click('#item-form [type=submit]');
 await p.waitForSelector('#sheet-item',{state:'hidden'});
 await nav('home');await p.click('#quick-add');await p.fill('#item-name','测试牙刷');
 assert.equal(await p.getAttribute('#item-form','data-art'),art);
 assert.equal(await p.locator('#loc-choice option[value="卧室-床头柜第二层"]').count(),1);
 await p.selectOption('#loc-choice','卧室-床头柜第二层');
 await p.fill('#item-loc','');
 await p.fill('#item-name','牙刷');
 assert.equal(await p.inputValue('#item-loc'),'');
 await p.click('#item-cancel');
 await p.evaluate(()=>navigator.serviceWorker.ready);
 await ctx.setOffline(true);await p.reload();await p.waitForSelector('#home-plan button');
 await p.evaluate(async()=>{
   const files=new Set(window.KB.gallery.map(art=>art.recipeSheet?'recipes/dish-'+art.recipeSheet+'.png':'items/'+art.sheet+'.'+(art.ext||'png')));
   for(const file of files) {
     const img = new Image();
     img.src='./assets/'+file;
     await img.decode();
   }
 });
 await nav('nutrition');assert.match(await p.textContent('#nutri-kcal'),/kcal/);
 await nav('items');
 await p.locator('#items-list .card').filter({hasText:'测试牙刷'}).locator('[data-act=edit]').click();
 assert.equal(await p.inputValue('#item-loc'),'卧室-床头柜第二层');
 await p.fill('#item-loc','卫生间-镜柜');
 await p.click('#item-form [type=submit]');
 await p.waitForSelector('#sheet-item',{state:'hidden'});
 assert.match(await p.textContent('#items-list'),/卫生间-镜柜/);
 await nav('recipes');await p.click('[data-seg=mine]');
 await p.selectOption('#cook-filter','often');
 assert.match(await p.textContent('#rec-mine-grid'),/双皮奶.*5 次/);
 await nav('items');
 await p.locator('#items-list .card').filter({hasText:'测试牙刷'}).locator('[data-act=del]').click();
 await p.waitForFunction(async()=> (await DB.getAllEvents()).some(e=>e.itemName==='测试牙刷'&&e.type==='waste'));
 await nav('me');await p.click('#btn-stats');
 await p.locator('#waste-list summary').filter({hasText:'测试牙刷'}).click();
 const waste=p.locator('#waste-list details[open]');
 await waste.locator('[name=itemName]').fill('测试红糖');
 await waste.locator('[name=category]').selectOption('调料');
 await waste.locator('[name=date]').fill('2025-02-01');
 await waste.locator('[name=value]').fill('8.25');
 await waste.locator('.primary').click();
 await p.waitForSelector('#waste-list summary:has-text("测试红糖")');
 assert.match(await p.textContent('#waste-list'),/8.25.*2025-02-01.*调料/);
 await p.locator('#waste-list summary').filter({hasText:'测试红糖'}).click();
 await waste.locator('.danger').click();
 await p.waitForSelector('#waste-list summary:has-text("测试红糖")',{state:'detached'});
 await p.click('#undo-delete');
 await p.waitForSelector('#waste-list summary:has-text("测试红糖")');
 failCamera=true;
 const isolated=await browser.newContext({viewport:{width:390,height:844}});
 const probe=await isolated.newPage();
 probe.setDefaultTimeout(10000);
 await probe.goto('http://127.0.0.1:'+server.address().port);
 await probe.waitForFunction(()=>navigator.serviceWorker.controller!==null);
 await probe.click('#quick-add');
 await probe.fill('#item-name','相机');
 await probe.waitForSelector('#art-preview .unavailable');
 await isolated.setOffline(true);
 await probe.fill('#item-name','牙刷');
 await probe.waitForFunction(()=>document.querySelector('#art-preview img')?.naturalWidth>0);
 await probe.fill('#item-name','相机');
 await probe.waitForSelector('#art-preview .unavailable');
 failCamera=false;
 await isolated.setOffline(false);
 await probe.waitForFunction(()=>document.querySelector('#art-preview img')?.naturalWidth>0 && !document.querySelector('#art-preview .unavailable'));
 await isolated.close();
 console.log('checks',errors);assert.deepEqual(errors,[]);
 } finally {await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
