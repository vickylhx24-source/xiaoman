const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { publicMetadata, publicImage } = require('../recipe-proxy/server');
const fields = {};
function el(id) {
  return fields[id] ||= {
    value: id === 'r-cat' ? 'auto' : '', dataset: {}, style: {}, reset() {},
    classList: { toggle() {} }, querySelectorAll() { return []; }
  };
}
const context = {
  window: {KB:{gallery:[]}}, URL, AbortSignal, location: {href:'https://example.org/'},
  document: { readyState:'loading', addEventListener() {}, getElementById:el }
};
const source = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
vm.runInNewContext(source.replace('  // ---------- 启动 ----------',
  '  window.ui = {dishes,parseRecipeShare,importRecipe,matchDish,recipeGroup,state,loadProxyImages, attach(files) { shareFiles = files; compressImageFile = async f => f.image; }, getImages: () => editImages};'), context);
const ui = context.window.ui;
const url = 'https://xhslink.com/o/6jUpFmH1H9B';
const title = '现发同款烧烤牛肉大揭秘！减脂也能吃得好~';
const share = title + ' ' + url + ' 复制后前往【小红书】，好内容不容错过！';
async function run() {
  for (const text of [share, share.replace(':','\\:').replace('~','\\~'),share.replace(/ /g,'\n')]) {
    const info = ui.parseRecipeShare(text);
    assert.equal(info.url,url);
    assert.equal(info.title,title);
  }
  assert.equal(ui.parseRecipeShare(url).title,'');
  assert.equal(ui.parseRecipeShare('菜名 https://example.org/p?a=x&b=2。').url,'https://example.org/p?a=x&b=2');
  assert.equal(ui.parseRecipeShare('只有文字').url,'');
  el('r-link').value = share;
  await ui.importRecipe(false);
  assert.equal(el('r-source').value,url);
  assert.equal(el('r-name').value,'烧烤牛肉');
  assert(el('r-fallback').innerHTML.includes('烧烤牛肉'));
  assert(!el('r-ing').value);
  assert.equal(new Set(ui.dishes.map(d => d.label)).size,200);
  for (const dish of ui.dishes) assert.equal(ui.matchDish({name:dish.label}).label,dish.label);
  assert(el('r-tags').value.includes('减脂'));
  const dishes = '烧烤牛肉 烧烤牛肉串 番茄牛腩 土豆烧牛肉 青椒牛柳 煎牛排 黑椒牛肉 牛肉面 水煮牛肉 肥牛饭 烤鸡翅 香煎鸡胸 宫保鸡丁 白切鸡 香菇炖鸡 红烧肉 糖醋排骨 竹笋炒肉 清蒸鲈鱼 蒜蓉虾 西红柿炒鸡蛋 蛋炒饭 麻婆豆腐 西蓝花炒虾仁 蒸蛋羹'.split(' ');
  dishes.forEach((name, i) => assert.equal(ui.matchDish({name})?.index, i === 18 ? 6 : i, name));
  assert.equal(ui.matchDish({name:'牛肉'}),null);
  assert.equal(ui.matchDish({name:'减脂餐',shareTitle:title}).index,0);
  assert.equal(ui.matchDish({name:'炭烤',ingredients:['牛肉 200g']}).index,0);
  el('r-paste').value = '食材：牛肉、洋葱\n步骤：切片\n2. 烤熟';
  await ui.importRecipe(true);
  assert.equal(el('r-ing').value,'牛肉\n洋葱');
  assert.equal(el('r-steps').value,'切片\n烤熟');
  el('r-paste').value = '';
  ui.state.settings.recipeProxy = 'https://example.org/parse';
  let sent;
  context.fetch = async endpoint => {
    sent = endpoint.searchParams.get('url');
    return {ok:true,json:async()=>({title:'小红书 - 你的生活兴趣社区',images:['https://example.org/logo']})};
  };
  await ui.importRecipe(false);
  assert.equal(sent,url);
  assert.equal(el('r-name').value,'烧烤牛肉');
  ui.attach([{image:'data:image/jpeg;base64,YQ=='},{image:'data:image/jpeg;base64,Yg=='}]);
  await ui.importRecipe(false);
  assert.deepEqual(Array.from(ui.getImages()),['data:image/jpeg;base64,YQ==','data:image/jpeg;base64,Yg==']);
  assert.equal(el('r-fallback').innerHTML,'');
  assert.throws(()=>publicMetadata('<title>小红书</title>', 'https://www.xiaohongshu.com/login'));
  const page = publicMetadata('<meta content="牛肉" property="og:title"><meta property="og:image" content="//a.xhscdn.com/a?b=1&amp;c=2"><meta content="/b" property="og:image"><meta property="og:image" content="/b">','https://www.xiaohongshu.com/explore/id');
  assert.equal(page.title,'牛肉');
  assert.deepEqual(page.images,['https://a.xhscdn.com/a?b=1&c=2','https://www.xiaohongshu.com/b']);
  const savedFetch = global.fetch;
  global.fetch = async () => new Response('sample',{headers:{'content-type':'image/jpeg'}});
  try { assert.equal(await publicImage(page.images[0]),'data:image/jpeg;base64,c2FtcGxl'); }
  finally { global.fetch = savedFetch; }
  console.log('分享文案、代理参数、登录页回退、分类封面、正文拆分和公开图片测试通过');
}
run().catch(err=>{console.error(err);process.exitCode=1});
