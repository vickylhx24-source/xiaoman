const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const req=require('node:module').createRequire(path.resolve(__dirname,'../node_modules/devtools/package.json'));
const {JSDOM}=req('jsdom');
const w=new JSDOM('',{runScripts:'outside-only'}).window;
w.fflate=require('../js/fflate.js');
for(const n of ['knowledge','spaces','stockbook'])w.eval(fs.readFileSync(path.join(__dirname,'../js/'+n+'.js'),'utf8'));
const {KB,StockBook:b}=w;
let seq=0;
const make=row=>({id:'id'+(++seq),member:'我',quantity:1,unit:'件',...row});
const items=[
 make({name:'白盒',category:'收纳用品',location:'卧室-储物架-第3层',itemType:'收纳容器'}),
 make({name:'袋子',category:'收纳用品',location:'卧室-储物架-第3层-白盒',itemType:'收纳容器',containerId:'id1'}),
 make({name:'书籍',category:'书籍',unit:'本',location:'卧室-储物架-第3层-白盒-袋子',containerId:'id2',note:'A&B <书>'}),
 make({name:'优酷会员卡',category:'会员与权益',unit:'张',location:'线上-优酷-个人账号',expiryDate:'2028-01-01',attributes:{platform:'优酷',renewal:'手动续费'}})
];
Object.assign(items[2],{attributes:{model:'A12',series:'测试',collected:'2026-12-01'},parts:[{name:'封套',present:true}],loans:[{who:'甲',start:'2026-12-10',end:'2026-12-15'}],borrower:'乙',story:'纪念'});
const bytes=b.exportBytes(items),rows=b.read(bytes);
assert.equal(rows.length,4);
const plan=stock=>b.plan(rows,stock,make,new Map());
const fresh=plan([]);
assert(fresh.every(r=>r.status==='新增'),JSON.stringify(fresh));
assert.equal(fresh.find(r=>r.item.id==='id3').item.containerId,'id2');
const book=fresh.find(r=>r.item.id==='id3').item;
assert.equal(book.attributes.model,'A12');
assert.equal(book.story,'纪念');
assert.equal(book.parts[0].present,true);
assert.equal(book.loans[0].who,'甲');
assert.equal(book.borrower,'乙');
assert.equal(fresh.find(r=>r.item.id==='id4').item.attributes.platform,'优酷');
assert(plan(items).every(r=>r.status==='已有'));
const original=rows.find(r=>r.fields['批次编号']==='id3');
const update={...original,fields:{...original.fields,'现有数量':'2','属性或备注':''}};
const stock=items.map(i=>({...i,photo:'保留照片'}));
const [preview]=b.plan([update],stock,make,new Map());
assert.equal(preview.status,'可更新');
assert.equal(preview.item.photo,'保留照片');
assert.equal(preview.item.containerId,'id2');
assert.equal(preview.item.note,items[2].note);
assert.equal(preview.item.quantity,2);
assert.equal(stock[2].quantity,1);
assert(b.plan([update,update],stock,make,new Map()).every(r=>r.status==='待确认'));
for(const wrong of [{'单位':'件'},{'完整存放位置':'书房'},{'实际物品名称':'别的书'}]){
  const [conflict]=b.plan([{...update,fields:{...update.fields,...wrong}}],stock,make,new Map());
  assert.equal(conflict.status,'待确认');
}
const row=rows.find(r=>r.fields['实际物品名称']==='优酷会员卡');
row.fields['批次编号']='';row.fields['现有数量']='3';row.fields['到期日期']='45658';
const x=b.plan([row,row],[],make,new Map());
assert.equal(x[0].item.expiryDate,'2025-01-01');
assert.equal(x[1].status,'疑似重复');
row.fields['现有数量']='0';
assert.equal(plan([]).find(r=>r.item.name==='优酷会员卡').status,'待确认');
if(process.argv[2])console.log('本机模板识别行数',b.read(fs.readFileSync(process.argv[2])).length);
console.log('导出回读、嵌套容器、会员、日期与重复检查通过',bytes.length);
w.close();
