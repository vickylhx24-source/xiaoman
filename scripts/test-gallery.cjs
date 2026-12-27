const fs = require('node:fs');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const fields = {};
const document = {
  readyState: 'loading', addEventListener() {},
  getElementById(id) {
    assert(read('index.html').includes('id="' + id + '"'), id);
    return fields[id] ||= { value: '', style: {}, dataset: {}, getAttribute(key) { return this[key]; } };
  }
};
const context = vm.createContext({ window: {}, document });
vm.runInContext(read('js/knowledge.js'), context);
vm.runInContext(read('js/app.js').replace('  // ---------- 启动 ----------',
  '  window.ui = {previewArt,renderGallery,illustrations,itemThumbnail};'), context);
const artPath = art => art.recipeSheet ? './assets/recipes/dish-'+art.recipeSheet+'.webp' : './assets/items/' + art.sheet + '.' + (art.ext || 'webp');
const { KB, ui } = context.window;
assert.equal(KB.groups.length,8);
assert.equal(KB.groups.at(-1),'其他');
assert.equal(KB.categories.length,38);
assert.equal(KB.classifyByName('优酷会员卡'),'会员与权益');
assert.equal(new Set(KB.categories.map(c=>c.id)).size,38);
for(const [name,id] of Object.entries({
  冰箱贴:'收藏纪念',书籍:'书籍',笔记本:'文具本册',笔记本电脑:'数码设备',小摆件:'装饰摆件',
  收纳盒:'收纳用品',剧本杀:'桌游娱乐',卷纸:'纸品卫生',便利贴:'文具本册',冷冻鸡胸肉:'肉禽',
  冷冻虾:'水产海鲜',杏鲍菇:'蔬菜菌菇',蟹味菇:'蔬菜菌菇',眉笔:'美妆护肤',豆腐:'蛋奶豆制品'
})) {
  assert.equal(KB.classifyByName(name),id,name);
  assert(KB.itemIllustration(name),name);
}
for(const a of KB.gallery)assert(KB.categories.some(c=>c.id===KB.classifyByName(a.label)),a.label);
assert.equal(new Set(ui.illustrations.map(a => a.id)).size, 640);
for (const art of KB.gallery) {
  assert.equal(KB.itemIllustration(art.label)?.id, art.id, art.label);
  assert(ui.itemThumbnail('', '', art.id).includes(artPath(art)));
}
for (const [name, label] of Object.entries({
  阿萨姆:'统一阿萨姆奶茶',王老吉:'王老吉',娃哈哈:'娃哈哈AD钙奶','AD钙奶':'娃哈哈AD钙奶',绿茶:'茶叶',普洱茶:'茶叶',茶叶蛋:'茶叶蛋',白馒头:'馒头',肉包子:'包子',速冻水饺:'水饺',饺子:'水饺',云吞:'馄饨',
  便携的小包纸巾:'小包纸巾',手帕纸:'小包纸巾',迷你面巾纸:'小包纸巾',便携湿纸巾:'湿巾',抽纸:'抽纸',卷纸:'卫生纸',
  洋芋:'土豆', 马铃薯:'土豆', 西红柿:'番茄', 番茄酱:'番茄酱', 苹果手机:'手机',
  '儿童牙刷':'牙刷', 'T 恤':'衣服', '纯牛奶':'牛奶', '洗衣液':'洗衣液'
})) assert.equal(KB.itemIllustration(name)?.label, label, name);
for (const [name,category] of Object.entries({车厘子:'水果',牛奶:'蛋奶豆制品',鸡蛋:'蛋奶豆制品',竹笋:'蔬菜菌菇',牙刷:'个人护理',羽绒服:'衣物',口红:'美妆护肤',炒锅:'厨具餐具',未知物品:'待分类'})) assert.equal(KB.classifyByName(name),category,name);
for (const name of ['胡萝卜','黄萝卜','白萝卜']) assert.equal(KB.itemIllustration(name).label,name);
for (const [name,expected] of Object.entries({
  冬笋:'竹笋',西芹:'芹菜',新鲜蟹味菇:'蟹味菇',鱼丸:'鱼丸',花生油:'食用油',番石榴:'番石榴',
  豆腐干:'豆干',红豆沙:'豆沙',红豆汤:'红豆汤',茶叶蛋:'茶叶蛋',小米手机:'手机',
  护发素:'护发素',洗手液:'洗手液',儿童电动牙刷:'电动牙刷',电动牙刷头:'牙刷头',
  厨房纸巾:'厨房纸',洗衣凝珠:'洗衣凝珠',洗衣粉:'洗衣粉',浴巾:'浴巾',婴儿湿巾:'婴儿湿巾'
})) assert.equal(KB.itemIllustration(name)?.label,expected,name);
vm.runInContext(read('js/nutrition.js'),context);
const foods=Object.keys(context.window.Nutri.DB);
assert.deepEqual(foods.filter(n=>!KB.itemIllustration(n)),[], '以下营养条目缺图');
console.log(foods.length+' 个营养条目均有插画匹配');
for(const name of '相机 相机电池 订书机 卷笔刀 针线盒 卷尺 镜子 梳子 笔记本 笔 垃圾袋 鼠标 红枣 红糖 酒精消毒液 棉签 饭盒 笔记本电脑 鼠标垫 铅笔'.split(' ')) assert.equal(KB.itemIllustration(name)?.label,name);
const extraGroups = new Set('camera essentials greens plants orchard grains market kitchen clean personal staples house special'.split(' '));
for (const sheet of extraGroups) {
  const entries = KB.gallery.filter(a=>a.sheet===sheet);
  assert.equal(entries.length,25,sheet);
  for(const art of entries) {
    assert.notEqual(KB.classifyByName(art.label),'其他',art.label);
    for (const alias of art.pattern.source.split('|')) {
      assert.equal(KB.itemIllustration(alias)?.id,art.id,alias);
    }
  }
}
const field = document.getElementById;
field('art-search').value = '洋芋';
ui.renderGallery();
assert(field('art-grid').innerHTML.includes('土豆'));
field('art-search').value = '';
ui.renderGallery();
assert.equal(field('art-grid').innerHTML.match(/data-art=/g).length, 640);
const data = field('item-form').dataset;
data.photo = 'photo';
ui.previewArt();
assert.equal(field('item-photo-preview').style.display, 'block');
data.art = 'veg-2';
field('item-name').value = '苹果';
ui.previewArt();
assert.equal(field('art-label').textContent, '已选 · 土豆');
assert.equal(field('item-photo-preview').style.display, 'none');
data.art = 'auto';
ui.previewArt();
assert.equal(field('art-label').textContent, '自动 · 苹果');
data.art = '';
ui.previewArt();
assert.equal(field('item-photo-preview').src, 'photo');
assert.deepEqual(fs.readdirSync(root).filter(name=>/\.(png|svg|webp|jpe?g)$/i.test(name)),[], '图片请按用途存入 assets 子目录');
for(const icon of JSON.parse(read('manifest.webmanifest')).icons) assert(fs.existsSync(path.join(root,icon.src)),icon.src);
const assets = vm.runInNewContext(read('sw.js').split('self.addEventListener')[0] + 'ASSETS');
for (const asset of assets) assert(fs.existsSync(path.join(root, asset.split("?")[0])), asset);
for (const art of KB.gallery) assert(assets.includes(artPath(art)));
console.log('图库、名称匹配、搜索、预览切换和离线资源检查通过');
