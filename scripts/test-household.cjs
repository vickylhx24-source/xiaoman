const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
// 测试依赖单独安装，不进入 PWA 部署文件。
const devRequire = require('node:module').createRequire(path.resolve(__dirname,'../node_modules/devtools/package.json'));
const { JSDOM } = devRequire('jsdom');
const { indexedDB } = devRequire('fake-indexeddb');
const read = name => fs.readFileSync(path.join(__dirname,'..',name),'utf8');
async function run() {
  const dom = new JSDOM(read('index.html'),{runScripts:'outside-only',url:'https://example.org/xiaoman/'});
  const w = dom.window;
  w.indexedDB = indexedDB;
  w.IDBKeyRange=devRequire('fake-indexeddb').IDBKeyRange;
  w.confirm = () => true;
  w.HTMLCanvasElement.prototype.getContext = () => new Proxy({},{get:()=>()=>{}});
  const el = id => w.document.getElementById(id);
  for (const file of ['knowledge','db','recipes','nutrition','spaces','app']) {
    w.eval(read('js/'+file+'.js').replace(/  \/\/ ---------- 启动 ----------[\s\S]*$/, `
    window.ui = {openItemSheet,onItemSubmit,openMove,recipeGroup,cycleHints, saveBackupAs, dishes,exportData,importData,clearSamples,loadSample,init, state, showView, openRecipe, addDays, todayStr, makeItem, statusOf, rankRecipes,
      prepareMeal, saveMeal, weekData, openNutriSheet, onNutriSubmit, loadNutrition, changeBatch, stockPurchase,
      renderItems, renderNutrition, openRecipeEdit, removeRecords, openRecipeLink, importRecipe, onRecipeEditSubmit};
    })();`));
  }
  const a = w.ui;
  await a.init();
  assert.equal(el('item-cat').querySelectorAll('optgroup').length,8);
  assert.equal(el('batch-category').querySelectorAll('optgroup').length,8);
  const submit={preventDefault(){}};
  async function create(name,path,parent){
    a.openItemSheet(null);
    el('item-name').value=name;el('item-name').dispatchEvent(new w.Event('input'));
    if(parent){
      el('item-container').value=parent.id;el('item-container').onchange();
    }else el('item-loc').value=path;
    if(name==='书籍')el('item-attributes').querySelector('[name=progress]').value='在读';
    await a.onItemSubmit(submit);
    const row=a.state.items.find(i=>i.name===name);
    assert(row,name);
    return row;
  }
  const box=await create('白色收纳盒','卧室-储物架-第3层');
  const inner=await create('收纳袋','',box);
  const book=await create('书籍','',inner);
  a.openItemSheet(book.id);
  el('item-brand').value='测试品牌';
  el('asset-city').value='杭州';
  el('asset-who').value='小林';
  el('asset-order').value='TEST-01';
  el('asset-parts').value='书签\n明信片';
  el('asset-parts').oninput();
  el('parts-check').querySelector('input').click();
  await a.onItemSubmit(submit);
  assert.equal(a.state.items.find(r=>r.id===book.id).brand,'测试品牌');
  a.openItemSheet(book.id,true);
  assert.equal(el('asset-who').value,'');
  assert.equal(el('asset-order').value,'');
  el('item-cancel').click();
  el('assets-panel').open=true;
  el('assets-panel').ontoggle();
  assert(el('assets-grid').textContent.includes(book.location));
  el('assets-filter').value='借出中';
  el('assets-filter').onchange();
  const detail=el('distribution');
  detail.showModal=()=>{};detail.close=()=>{};
  el('assets-grid').querySelector('button').click();
  assert.match(detail.textContent,/配件齐备 1\/2/);
  const back=[...detail.querySelectorAll('button')].find(b=>b.textContent==='确认归还');
  back.click();
  for(let i=0;i<80&&a.state.items.find(r=>r.id===book.id).borrower;i++)await new Promise(resolve=>setTimeout(resolve,5));
  const returned=a.state.items.find(r=>r.id===book.id);
  assert.equal(returned.loans[0].who,'小林');
  assert.equal(returned.location,book.location);
  el('assets-panel').open=false;
  el('recent-stock').open=true;
  el('recent-stock').ontoggle();
  assert(el('recent-stock').textContent.includes(book.location));
  el('recent-stock').open=false;
  const verify=data=>el('verify-file').onchange({target:{files:[{text:async()=>JSON.stringify(data)}]}});
  const backup={app:'item-keeper',items:a.state.items,events:[],recipes:[],shopping:[],nutrition:[]};
  await verify(backup);
  assert.match(el('verify-result').textContent,/通过检查/);
  await verify({...backup,items:[book]});
  assert.match(el('verify-result').textContent,/检查失败/);
  await verify({...backup,items:[book,book]});
  assert.match(el('verify-result').textContent,/编号无效/);
  assert.equal(book.location,'卧室-储物架-第3层-白色收纳盒-收纳袋');
  assert.equal(book.attributes.progress,'在读');
  assert.equal(w.Spaces.describe(book.location).level,'第3层');
  await assert.rejects(w.DB.commit([{store:'items',put:{...box,containerId:inner.id}}]),/自身/);
  await assert.rejects(w.DB.commit([{store:'items',remove:inner.id}]),/移出/);
  a.openItemSheet(box.id);
  el('item-name').value='灰色收纳盒';await a.onItemSubmit(submit);
  a.openMove(box.id);
  el('move-to').value='客厅-钢制置物架-第4层';
  await el('move-form').onsubmit(submit);
  assert.equal(a.state.items.find(i=>i.id===book.id).location,'客厅-钢制置物架-第4层-灰色收纳盒-收纳袋');
  a.openMove(book.id);
  el('move-to').value='卧室-床头-上格';
  await el('move-form').onsubmit(submit);
  assert(!a.state.items.find(i=>i.id===book.id).containerId);
  await w.DB.commit([{store:'items',clear:true},{store:'events',clear:true}],false);
  a.state.items=[];a.state.events=[];
  // Original purchase cost must not change with the remaining count or location.
  const bought={id:'tea-a',name:'红茶',category:'饮料',price:2.35,quantity:10,unit:'盒',
    purchaseDate:'2026-01-12',purchaseSource:'超市',location:'客厅'};
  const second={...bought,id:'tea-b',price:1.25,quantity:2,purchaseSource:'网店',purchaseDate:'2026-02-12'};
  await w.DB.commit([{store:'items',add:bought},{store:'items',add:second}]);
  await w.DB.commit([{store:'items',put:{...bought,quantity:4}},
    {store:'items',add:{...bought,id:'part',rootId:'tea-a',quantity:6,location:'厨房'}}],'拆分移位');
  await w.DB.commit([{store:'items',put:{...bought,quantity:0}}],'快捷消耗');
  await w.DB.commit([{store:'items',remove:'tea-b'},{store:'events',add:{id:'loss',date:'2026-02-13',type:'waste',category:'饮料',itemName:'红茶',value:2.5}}],'丢弃');
  a.state.items=await w.DB.getAllItems();a.state.events=await w.DB.getAllEvents();
  a.state.items.push({id:'unused',name:'相机',category:'摄影器材',attributes:{assetStatus:'闲置'},price:100,unit:'台',quantity:1});
  a.showView('stats');
  assert.equal(el('stat-total').textContent,'2');
  assert.equal(el('stat-value').textContent,'¥114.10');
  assert.match(el('idle-title').textContent,/100\.00/);
  assert.match(el('missing-title').textContent,/1 笔/);
  el('report-month').value='2026-01';el('report-month').onchange();
  assert.equal(el('month-total').textContent,'已记录采购 ¥23.50');
  el('report-month').value='2026-02';el('report-month').onchange();
  assert.equal(el('month-total').textContent,'已记录采购 ¥2.50');
  assert.equal(el('month-loss').textContent,'丢弃损耗 ¥2.50');
  assert.match(el('price-lines').textContent,/最低 ¥1.25\/盒.*网店.*超市/);
  a.state.events.push({id:'loss-unknown',type:'waste',itemName:'未标价',date:'2026-02-14',value:0,priceMissing:true,expiredAtDiscard:true});
  a.showView('stats');
  assert.match(el('month-note').textContent,/已标记过期 1 笔.*1 笔待补损耗金额/);
  assert.match(el('waste-list').textContent,/未标价 · 待补金额/);
  assert.equal(el('month-loss').textContent,'丢弃损耗 ¥2.50');
  await w.DB.commit([{store:'items',clear:true},{store:'events',clear:true}],false);
  a.state.items=[];a.state.events=[];
  const oldStock={id:'v7',name:'冰箱贴',category:'其他',quantity:2,unit:'个',location:'客厅-地面盒子'};
  await w.DB.putItem(oldStock);
  const [legacy]=await w.DB.getAllItems();
  assert.equal(legacy.category,'其他物品');
  assert.equal(legacy.location,oldStock.location);
  await w.DB.commit([{store:'items',expect:legacy,put:{...legacy,category:'收藏纪念'}}],false);
  a.state.items=await w.DB.getAllItems();
  for(const [value,expected] of [['@group:兴趣收藏',1],['@group:居家生活',0],['收藏纪念',1],['全部',1]]){
    el('filter-cat').value=value;
    el('filter-cat').dispatchEvent(new w.Event('change'));
    assert.equal(el('items-list').querySelectorAll('.card').length,expected);
  }
  await w.DB.deleteItem('v7');
  a.state.items=await w.DB.getAllItems();
  for(const d of a.dishes) {
    assert(w.Nutri.parseFoods(d.label).length, d.label);
    assert(fs.existsSync(path.join(__dirname, '..','assets/recipes', d.sheet ? 'dish-'+d.sheet+'.webp' : 'dishes.webp')));
  }
  assert.equal(a.state.items.length,0);
  assert.equal(a.state.nutrition.length,0);
  assert.equal(a.addDays('2026-03-01',-1),'2026-02-28');
  for (const view of ['home','items','recipes','nutrition','me','stats','reminders']) a.showView(view);
  const today = a.todayStr();
  const check=(category,days)=>a.statusOf({category,quantity:1,expiryDate:a.addDays(today,days)});
  for(const [cat,n] of Object.entries({水果:2,蛋奶豆制品:3,饮料:7,速冻食品:14,其他物品:3})){
    assert(check(cat,n).expiring);
    assert(!check(cat,n+1).expiring);
    assert(check(cat,-1).expired);
  }
  a.state.settings.categoryDays.水果=0;
  assert(check('水果',0).expiring && !check('水果',1).expiring);
  a.state.settings.categoryDays.水果=2;
  const inUse={category:'日用品',quantity:1,name:'试用洗发水',openDate:today,shelfAfterOpen:2,expiryDate:a.addDays(today,8)};
  assert.equal(a.statusOf(inUse).expiryDays,2);
  assert.equal(a.statusOf({...inUse,expiryDate:today}).expiryDays,0);
  assert(!a.statusOf({...inUse,quantity:0}).expiring);
  a.state.items.push({...inUse,openDate:'',quantity:2});
  assert(!a.statusOf({...inUse,quantity:0}).stockLow);
  a.state.items.pop();
  assert(a.statusOf({...inUse,quantity:0}).stockLow);
  assert(check('美妆护肤',90).expiring && !check('美妆护肤',91).expiring);
  const cabinet=el('cabinet');
  for(const [room,units] of Object.entries(w.Spaces.rooms)){
    for(const [unit,spec] of Object.entries(units)){
      if(!spec || unit.startsWith('冰箱-')) continue;
      const path=['鞋柜','零食柜'].includes(unit)?unit:room+'-'+unit;
      w.Spaces.cabinet(cabinet,path,[],a.statusOf,()=>{});
      assert(!cabinet.hidden,path);
      const keys=Array.from(cabinet.querySelectorAll('.fridge-tier'),b=>b.title);
      assert.equal(new Set(keys).size,Array.isArray(spec)?spec.length:spec,path);
      for(const value of keys) assert(w.Spaces.describe(value).level,value);
    }
  }
  const itemsAtDoor=[-1,1,2].map(days=>({location:'冰箱-门架-第1层',category:'水果',quantity:1,expiryDate:a.addDays(today,days)}));
  w.Spaces.fridge(el('fridge'),itemsAtDoor,a.statusOf,()=>{},'');
  assert.equal(el('fridge-map').querySelectorAll('.expired').length,1);
  assert.match(el('fridge-total').textContent,/已过期 1 · 临期 2/);
  a.showView('items');
  const r = {id:'dish',name:'番茄豆腐汤',ingredients:['西红柿','豆腐'],steps:[],images:[]};
  await w.DB.putRecipe(r);
  const items = ['豆腐','豆腐','番茄'].map((name,i)=>a.makeItem({name,quantity:2,expiryDate:a.addDays(today,i-1)}));
  for(const item of items) await w.DB.putItem(item);
  a.state.items = await w.DB.getAllItems(); a.state.recipes = await w.DB.getAllRecipes();
  assert(a.rankRecipes().find(x=>x.r.id===r.id).reason.includes('食材齐全'));
  const savedStock=a.state.items, savedRecipes=a.state.recipes;
  a.state.recipes=[r,{...r,id:'only',ingredients:['苹果']},{...r,id:'skip',stage:'不再做'}];
  a.state.items=[
    {...items[0],location:'冰箱-冷藏室-第1层'},
    {...items[1],location:'厨房-储物柜-第2层'},
    {...items[2],location:'冰箱-冷藏室-第3层',quantity:0},
    a.makeItem({name:'苹果',location:'零食柜-第2层',quantity:1})
  ];
  assert.equal(a.rankRecipes(true).length,0);
  a.state.items.push({...items[1],id:'fresh',location:'冰箱-冷藏室-第2层',expiryDate:a.addDays(today,2)});
  assert.deepEqual(Array.from(a.rankRecipes(true),x=>x.r.id),['dish']);
  assert.equal(a.rankRecipes(true)[0].complete,false);
  a.showView('recipes');
  el('dish-modes').querySelector('[data-mode=fridge]').click();
  a.openRecipe(r.id);
  const loc=el('recipe-body').querySelectorAll('[data-locate]');
  assert.equal(loc.length,2);
  assert.match(loc[0].textContent,/冰箱-冷藏室-第2层/);
  assert.match(loc[1].textContent,/厨房-储物柜-第2层/);
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  loc[0].click();
  assert.equal(el('space-filter').lastElementChild.value,'第2层');
  el('back-dish').click();
  el('recipe-close').click();
  a.state.items=savedStock; a.state.recipes=savedRecipes;
  a.showView('items');
  a.showView('home'); a.openRecipe('dish'); el('rd-eat').click();
  const checks = el('meal-stock').querySelectorAll('[data-use]');
  assert.equal(checks.length,2);
  assert.equal(checks[0].checked,false);
  checks[0].checked = true;
  await a.onNutriSubmit({preventDefault(){}});
  assert.equal((await w.DB.getAllItems()).find(i=>i.id===items[1].id).quantity,1);
  assert.equal((await w.DB.getAllItems()).find(i=>i.id===items[0].id).quantity,2);
  assert.equal(a.weekData().counts.size,2);
  assert.equal(a.state.nutrition[0].recipeId,r.id);
  a.showView('nutrition');
  assert.match(el('nutri-kcal').textContent,/种食物/);
  a.openNutriSheet(null);
  el('alias-input').value='家里的小白'; el('alias-target').value='牛奶';
  await el('alias-save').onclick();
  assert.equal(w.Nutri.parseFoods('家里的小白')[0],'牛奶');
  el('custom-name').value='家电'; el('custom-location').value='客厅';
  await el('custom-save').onclick();
  a.showView('items'); el('batch-all').click(); el('batch-category').value='家电';
  el('batch-brand').value='示例品牌';el('batch-source').value='超市';
  await a.changeBatch(false);
  assert(a.state.items.every(i=>i.brand==='示例品牌'&&i.purchaseSource==='超市'));
  assert(a.state.items.every(i=>i.category==='家电'));
  await a.removeRecords('items',[items[0].id]); await el('undo-delete').onclick();
  assert.equal(a.state.items.length,3);
  assert.equal((await w.DB.getSetting('stockTrash')).length,0);
  await a.removeRecords('items',[items[0].id],{type:'waste',id:'trash-test',date:a.todayStr()});
  el('trash').open=true;
  await el('trash').ontoggle();
  await el('trash').querySelector('button').onclick();
  assert.equal((await w.DB.getAllItems()).length,3);
  assert(!a.state.events.some(e=>e.id==='trash-test'));
  assert.equal((await w.DB.getSetting('stockTrash')).length,0);
  el('trash').open=false;
  const shopping={name:'牛奶',qty:2,id:'sh'};
  await w.DB.putShopping(shopping); a.state.shopping=[shopping];
  await a.stockPurchase({dataset:{stock:'sh'}});
  assert.equal(a.state.items.length,4); assert.equal(a.state.shopping.length,0);
  a.openRecipeLink(); el('r-link').value='现发同款烧烤牛肉大揭秘！减脂也能吃得好 https://xhslink.com/o/abc';
  await a.importRecipe(false);
  assert.equal(el('r-name').value,'烧烤牛肉');
  el('dish-library').open=true; el('dish-library').ontoggle();
  assert.equal(el('dish-choices').children.length,201);
  el('dish-choices').querySelector('[data-cover="清蒸鲈鱼"]').click();
  await a.onRecipeEditSubmit({preventDefault(){}});
  assert(a.state.recipes.some(r=>r.cover==='清蒸鲈鱼' && r.shareTitle.includes('减脂')));
  const original=await w.DB.getAllItems();
  await assert.rejects(w.DB.adjustStock([
    {before:original[0],after:{...original[0],quantity:0}},
    {before:{...original[1],quantity:9999},after:{...original[1],quantity:42}}
  ]),/库存已变动/);
  assert.equal(JSON.stringify(await w.DB.getAllItems()),JSON.stringify(original));
  await assert.rejects(w.DB.commit([{store:'items',add:{id:'rollback'}},{store:'items',add:items[1]}]));
  assert(!(await w.DB.getAllItems()).some(i=>i.id==='rollback'));
  await a.loadSample();
  assert(a.state.items.some(it=>it.demo));
  await a.clearSamples();
  assert.equal(a.state.items.length,4);
  const photo = 'data:image/png;base64,c2FtcGxl';
  a.state.items[0].photo = photo;
  let file;
  w.URL.createObjectURL = blob => { file = blob; return 'blob:local'; };
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = () => {};
  a.exportData();
  await w.DB.clearItems();
  a.state.items = [];
  w.Nutri.setAliases([]);
  a.importData({target:{files:[file]}});
  for(let i=0;i<100 && el('toast').textContent!=='导入完成';i++) await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(el('toast').textContent,'导入完成');
  assert.equal(a.state.items.length,4);
  assert(a.state.items.some(it=>it.photo===photo));
  assert.equal(w.Nutri.parseFoods('家里的小白')[0],'牛奶');
  assert.equal(w.KB.categoryById('家电').loc,'客厅');
  a.state.nutrition.push({date:a.addDays(today,-7),foods:['苹果']});
  assert(!a.weekData().counts.has('苹果'));
  for (const [name,category] of [['黄萝卜','蔬菜肉类'],['车厘子','水果'],['牛奶','蛋奶']]) {
    const food = {name,category,quantity:0.5,finishDate:today};
    assert(!a.statusOf(food).stockLow);
    assert(!a.statusOf({...food,quantity:0}).stockLow);
    assert(a.statusOf({...food,expiryDate:today}).expiring);
    assert(a.statusOf({...food,restock:'on',lowThreshold:1}).stockLow);
  }
  assert(a.statusOf({category:'日用品',quantity:0}).stockLow);
  assert(!a.statusOf({category:'日用品',quantity:0,restock:'off'}).stockLow);
  assert(!a.statusOf({category:'日用品',quantity:0.5,finishDate:today}).stockLow);
  for(const name of ['双皮奶','芒果慕斯','草莓蛋糕','提拉米苏']) assert.equal(a.recipeGroup({name,ingredients:['牛奶','鸡蛋','面粉']}),'🍰 甜品');
  a.state.items = [{name:'牙刷',quantity:1,category:'日用品'}];
  a.state.events = [-26,-16,-6].map(n => ({type:'consume',date:a.addDays(today,n),itemName:'牙刷'}));
  assert.equal(a.cycleHints(),'');
  a.state.events[0].finished = a.state.events[1].finished = true;
  assert.equal(a.cycleHints(),'');
  a.state.events[2].finished = true;
  assert(a.cycleHints().includes(a.addDays(today,4)));
  a.state.events[0].date = a.addDays(today,-80);
  assert.equal(a.cycleHints(),'');
  a.state.settings.personal.backup = '';
  w.showSaveFilePicker = async () => { throw new w.DOMException('取消','AbortError'); };
  await a.saveBackupAs();
  assert.equal(a.state.settings.personal.backup,'');
  let closed = false;
  w.showSaveFilePicker = async () => ({createWritable:async()=>({
    write:async blob=>assert(blob.size>0),close:async()=>{closed=true;}
  })});
  await a.saveBackupAs();
  assert(closed);
  assert.equal(a.state.settings.personal.backup,today);
  const beforeBackup=await w.DB.getAllItems();
  for(let i=0;i<4;i++) await w.DB.snapshot('day'+i);
  assert.equal((await w.DB.snapshots()).length,3);
  await w.DB.clearItems();
  assert.equal((await w.DB.getAllItems()).length,0);
  await w.DB.snapshot('day3',true);
  assert.equal(JSON.stringify(await w.DB.getAllItems()),JSON.stringify(beforeBackup));
  await assert.rejects(w.DB.snapshot('absent',true));
  assert.equal((await w.DB.getAllItems()).length,beforeBackup.length);
  const ingredient=a.makeItem({name:'鸡蛋',category:'蛋奶',quantity:5});
  await w.DB.putItem(ingredient);
  a.state.items=[ingredient];
  a.prepareMeal({id:'egg',ingredients:['鸡蛋']});
  el('meal-stock').querySelector('[data-use]').checked=true;
  const amt=el('meal-stock').querySelector('[type=number]');
  amt.value='8';
  const meal={id:'qtytest',raw:'鸡蛋',date:today,foods:['鸡蛋']};
  assert.equal(await a.saveMeal(meal),false);
  assert(!(await w.DB.getAllNutrition()).some(n=>n.id===meal.id));
  amt.value='2.5';
  assert(await a.saveMeal(meal));
  assert(await a.saveMeal(meal));
  assert.equal((await w.DB.getAllItems()).find(i=>i.id===ingredient.id).quantity,2.5);
  assert((await w.DB.getAllEvents()).some(e=>e.action==='做饭扣减' && e.qty===2.5));
  dom.window.close();
  console.log('家庭看板、库存与记餐、七日回顾、词典、图库、批量管理、撤销、购物入库和事务回滚通过');
}
run().catch(err=>{console.error(err);process.exitCode=1});
