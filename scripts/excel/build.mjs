import {Workbook,SpreadsheetFile,FileBlob} from '@oai/artifact-tool'
import fs from 'node:fs/promises'
import vm from 'node:vm'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('../../',import.meta.url)))
await fs.mkdir('private/inventory',{recursive:true})
await fs.mkdir('previews/excel/full',{recursive:true})
const c={window:{}}
for(const f of ['spaces','knowledge','stockbook']) vm.runInNewContext((await fs.readFile('js/'+f+'.js','utf8')).replace('return {picker,roomOf','return {path,picker,roomOf'),c)
const {Spaces:s,KB:k}=c.window, loc=[]
for(const [r,units] of Object.entries(s.rooms)){
 for(const [u,v] of Object.entries(units)){
 for(const l of Array.isArray(v)?v:v?Array.from({length:v},(_,i)=>'第'+(i+1)+'层'):[''])loc.push([s.path(r,u,l),r,u,l,'空间预设'])
 }
 if(r==='客厅')loc.push(['客厅-地面盒子',r,'地面盒子','','截图自定义'])
}
const count=loc.length
for(const p of k.locations)if(!loc.some(a=>a[0]===p))loc.push([p,s.roomOf(p)||'其他','','','通用备选'])
import {galleryRows} from './gallery.mjs'
const date=new Date().toLocaleDateString('sv-SE')
await fs.mkdir('private/inventory/outputs/v53',{recursive:true})
const file='private/inventory/outputs/v53/小满全品类库存清单-'+date+'.xlsx'
if(await fs.stat(file).catch(()=>null))throw Error('同名工作簿已存在，请先归档，避免覆盖')
const entries=k.categories.flatMap(c=>{
 const rows=k.gallery.filter(a=>k.classifyByName(a.label)===c.id).map(art=>({art,id:c.id}))
 return rows.length?rows:[{id:c.id}]
})
const arts=entries.filter(e=>e.art).map(e=>e.art)
if(new Set(arts.map(a=>a.id)).size!==k.gallery.length)throw Error('图库不完整')
const pics=await galleryRows(arts)
console.log(date,pics.length)
const last=k.categories.length+1
const w=Workbook.create()
function make(name,data,widths,id){
 const sh=w.worksheets.add(name),n=data.length,range=sh.getRangeByIndexes(0,0,n,widths.length)
 range.values=data.map(row=>widths.map((_,i)=>row[i]??null))
 sh.showGridLines=true
 if(id){const t=sh.tables.add(range,true,id);t.style='TableStyleLight1';t.showBandedRows=false;t.showFilterButton=true}
 range.format.font={name:'Helvetica Neue',size:10,color:'#253D37'}
 range.format.rowHeight=22
 range.format.verticalAlignment='center'
 widths.forEach((x,i)=>sh.getRangeByIndexes(0,i,n,1).format.columnWidth=x)
 const h=sh.getRangeByIndexes(0,0,1,widths.length)
 h.format.fill='#D9EFE5';h.format.font={name:'Helvetica Neue',size:10,bold:true,color:'#134E3E'}
 sh.freezePanes.freezeRows(1)
 return sh
}
const extra=Array.from({length:50},()=>[])
const {headers,extensions}=c.window.StockBook
const a=make('按位置填写',[headers[0],...loc.slice(0,count).flatMap(([p,r])=>Array(4).fill([r,p])),...extra],[12,43,25,21,22,15,12,18,24,16,17,17,17,22,40,18,16,13,36,32,22,18,18],'Stock')
let serial=0
const tag=i=>String(i).padStart(3,'0')
const b=make('全品类清单',[headers[1],...entries.map(({art,id})=>[null,id,art?tag(++serial)+' '+art.label:'自填',art?.label||'',null,null,null,art?k.typeOf({category:id,name:art.label}):'']),...extra],[22,21,29,26,43,15,12,18,24,16,17,17,17,22,40,18,16,13,36,32,22,18,18],'Inventory')
for(const [i,[name,cols]] of extensions.entries()){
 const sh=make(name,[cols,...extra],cols.map(h=>/编号|配件|故事/.test(h)?36:23),'Detail'+i)
 cols.forEach((h,j)=>{if(h.endsWith('日期'))sh.getRangeByIndexes(1,j,50,1).setNumberFormat('yyyy-mm-dd')})
}
make('分类目录',[['一级分类','大分组','图库举例'],...k.categories.map(c=>[c.id,c.group,k.gallery.filter(a=>k.classifyByName(a.label)===c.id).slice(0,5).map(a=>a.label).join('、')||(c.id==='待分类'?'暂未识别的物品':'')])],[22,20,74],'Categories')
make('位置目录',[['完整存放位置','房间','柜体或区域','层或格','来源'],...loc],[40,12,24,24,19],'Locations')
const refs=make('图库对照',[['图例','编号和物品','图例 ','编号和物品 ','图例  ','编号和物品  '],...Array.from({length:Math.ceil(arts.length/3)},(_,r)=>[0,1,2].flatMap(j=>{
 const i=r*3+j;return [null,arts[i]?tag(i+1)+' '+arts[i].label:'']
}))],[12,27,12,27,12,27])
refs.getRange('A2:F'+(Math.ceil(arts.length/3)+1)).format.rowHeight=49
pics.forEach((dataUrl,i)=>refs.images.add({dataUrl,anchor:{from:{row:1+Math.floor(i/3),col:2*(i%3)},extent:{widthPx:58,heightPx:58}}}))
make('填写说明',[['小满库存清单','生成日期 '+date],['选择填法','按位置清点用第一张，按分类清点用第二张。每批只填一次。'],['全品类清单','按大分组和一级分类筛选。图库示例编号对应「图库对照」，名称可改为品牌、书名等。'],['确认库存','预填名称只作参考。请填实际名称、完整位置、数量和单位，没有的留空，不清零。'],['分批登记','多处存放或不同到期日分行填写，可复制整行。新物品可用表尾空行。'],['分类','选一级分类后自动显示大分组。没有合适分类时选待分类或其他物品。'],['收纳容器','每个容器单独登记为 1 件。同名容器请加编号，便于关联。'],['完整路径','容器填「卧室-储物架-第3层」，盒内物品填「卧室-储物架-第3层-白色收纳盒」。'],['所属容器','盒内物品在所属容器列再填「白色收纳盒」。完整路径可直接输入。'],['属性或备注','可写系列、来源、已读或未玩、保修日期等。日期不确定时可留空。'],['选填扩展表','主表 S 列填唯一编号如 XM001，在扩展表填同编号。会员资料两处选一处填写。'],['配件和借还','配件每行一个，已齐配件填对应名称。借还可多行，同一批只允许一条未归还。'],['隐私','请勿填写密码或卡密。图片与完整数据请在小满中另存 JSON。'],['核对','交回时请附小满最新备份，先核对已有批次。请勿将表格直接作为 JSON 导入。']],[23,104])
for(const [sh,col,cat,group,n] of [[a,'B','D','E',count*4+51],[b,'E','B','A',entries.length+51]]){
 sh.getRange(group+'2:'+group+n).formulas=Array.from({length:n-1},(_,i)=>{
  const ref=cat+(i+2)
  return ['=IF('+ref+'="","",IFERROR(VLOOKUP('+ref+",'分类目录'!$A$2:$B$"+last+',2,FALSE),"待核对"))']
 })
 sh.getRange(cat+'2:'+cat+n).dataValidation={rule:{type:'list',formula1:"'分类目录'!$A$2:$A$"+last}}
 for(const [x,values] of [['G',[...k.units]],['H',[...k.types]],['J',['未开封','已开封','不适用']]])sh.getRange(x+'2:'+x+n).dataValidation={rule:{type:'list',values}}
 sh.getRange(col+'2:'+col+n).dataValidation={rule:{type:'list',formula1:"'位置目录'!$A$2:$A$"+(loc.length+1)}}
 sh.getRange('V2:V'+n).setNumberFormat('yyyy-mm-dd')
 sh.getRange('K2:M'+n).setNumberFormat('yyyy-mm-dd')
}
w.recalculate()
await (await SpreadsheetFile.exportXlsx(w)).save(file)
await fs.rename(file+'.inspect.ndjson','previews/excel/full/inspection.ndjson').catch(()=>{})
const v=await SpreadsheetFile.importXlsx(await FileBlob.load(file))
console.log((await v.inspect({kind:'table',maxChars:1600})).ndjson.slice(0,160))
for(const [i,range] of ['A1:F5','A1:H5','A1:F5','A1:E5','A1:F5','A1:F5','A1:C6','A1:E5','A1:F5','A1:B14'].entries()){
 const sh=v.worksheets.getItemAt(i)
 const rows=sh.getUsedRange().values
 if(/#REF!|#VALUE!|#DIV\/0!/.test(JSON.stringify(rows))||i===0&&loc.slice(0,count).some(([p],j)=>rows[j*4+1][1]!==p)||i===1&&entries.some(({id},j)=>rows[j+1][1]!==id))throw Error('check')
 await fs.writeFile('previews/excel/full/'+i+'.png',new Uint8Array(await (await w.render({sheetName:sh.name,range,scale:0.8,format:'png'})).arrayBuffer()))
}
