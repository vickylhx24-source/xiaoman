const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
global.window = {};
require('../js/knowledge.js');
require('../js/nutrition.js');
require('../js/recipes.js');
const { Nutri, KB, RECIPES } = window;
const { parseFoods, analyzeFoods, DB } = Nutri;
for (const [key, data] of Object.entries(DB)) {
  const foods = parseFoods(key);
  assert(foods.length && foods.every(f => Object.hasOwn(DB, f)), key);
  assert(data.n.length && data.n.every(n => Nutri.NUTRIENTS[n]), key);
  assert(data.k[1] >= data.k[0] && data.k[0] >= 0, key);
}
const gallery = KB.gallery.filter(a => ['veg','fruit','protein','pantry'].includes(a.sheet));
gallery.push({pattern:/茶叶|绿茶|红茶|馒头|包子|水饺/});
let names = 0;
for (const item of gallery) {
  for (const name of item.pattern.source.split('|')) {
    const hits = parseFoods(name);
    assert.equal(hits.length, 1, name);
    assert(DB[hits[0]], name);
    names++;
  }
}
for (const recipe of RECIPES) assert(parseFoods(recipe.name).length, recipe.name);
for (const [text, expected] of Object.entries({
  竹笋炒肉丝:['竹笋','肉'], 油焖春笋:['竹笋'], 冬笋炖排骨:['竹笋','排骨'],
  笋干老鸭汤:['笋干','鸭','汤'], 竹笋干:['笋干'], 芦笋尖:['芦笋'], 青笋丝:['莴笋'],
  '莴笋、芦笋、春笋、鲜竹笋':['莴笋','芦笋','竹笋'],
  '竹笋排骨汤 + 一碗米饭':['竹笋','排骨','汤','米饭'],
  水煮鸡胸肉:['鸡胸'], 鸡蛋炒饭:['鸡蛋','米饭'], 红薯叶:['红薯叶'],
  '番茄、西红柿、番茄':['番茄'], '三文鱼三文鱼':['三文鱼'],
  '午饭 无糖酸奶、茶叶蛋、全麦吐司':['酸奶','鸡蛋','全麦面包'],
  '西红柿鸡蛋面':['番茄','鸡蛋','面条'], '面膜 洗发水 水杯':[],
  '牛油果、金针菇、牛腩':['牛油果','金针菇','牛肉']
})) assert.deepEqual(parseFoods(text), expected, text);
assert.deepEqual(analyzeFoods('竹笋、未知食品').unmatched, ['未知食品']);
assert(DB['竹笋'].n.includes('钾') && DB['竹笋'].n.includes('膳食纤维'));

async function checkForm() {
  const record = {raw:'竹笋',foods:[],photo:'demo'};
  window.DB = {getAllNutrition: async () => [record]};
  const fields = {'nutri-text':{value:'竹笋、<未知>'},'nutri-preview':{}};
  const document = {readyState:'loading', addEventListener(){}, getElementById:id=>fields[id]};
  const app = fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8');
  vm.runInNewContext(app.replace('  // ---------- 启动 ----------',
    '  window.ui = {previewNutriFoods,loadNutrition};'), {window,document,Nutri});
  const [loaded] = await window.ui.loadNutrition();
  assert.deepEqual(loaded.foods,['竹笋']);
  assert.equal(loaded.photo,record.photo);
  assert.deepEqual(record.foods,[]);
  await window.ui.previewNutriFoods();
  const html = fields['nutri-preview'].innerHTML;
  assert(html.includes('竹笋') && html.includes('膳食纤维') && html.includes('&lt;未知&gt;'));
  console.log(Object.keys(DB).length, '个营养条目，',names,'个图库名称，',RECIPES.length,'道菜谱及表单检查通过');
}
checkForm().catch(err=>{ console.error(err); process.exitCode=1; });
