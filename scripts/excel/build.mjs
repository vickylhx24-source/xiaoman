import {Workbook,SpreadsheetFile,FileBlob} from '@oai/artifact-tool'
import fs from 'node:fs/promises'
import vm from 'node:vm'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('../../',import.meta.url)))
await fs.mkdir('private/inventory',{recursive:true})
await fs.mkdir('previews/excel/v8',{recursive:true})
const c={window:{}}
for(const f of ['spaces','knowledge']) vm.runInNewContext((await fs.readFile('js/'+f+'.js','utf8')).replace('return {picker,roomOf','return {path,picker,roomOf'),c)
const {Spaces:s,KB:k}=c.window, loc=[]
for(const [r,units] of Object.entries(s.rooms)){
 for(const [u,v] of Object.entries(units)){
 for(const l of Array.isArray(v)?v:v?Array.from({length:v},(_,i)=>'第'+(i+1)+'层'):[''])loc.push([s.path(r,u,l),r,u,l,'空间预设'])
 }
 if(r==='客厅')loc.push(['客厅-地面盒子',r,'地面盒子','','截图自定义'])
}
const count=loc.length
for(const p of k.locations)if(!loc.some(a=>a[0]===p))loc.push([p,s.roomOf(p)||'其他','','','通用备选'])
const daily=[...new Map(k.gallery.filter(a=>k.legacyClassify(a.label)==='日用品'||a.category==='日用品'||a.group==='洗护清洁').map(a=>[a.label,a.group])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'zh'))
const names=new Set(daily.map(([l])=>l))
const more=k.gallery.map(a=>[a.label,k.classifyByName(a.label)]).filter(([l,id])=>!names.has(l)&&k.groupOf(id)!=='食品饮食').sort((a,b)=>k.categories.findIndex(c=>c.id===a[1])-k.categories.findIndex(c=>c.id===b[1]))
console.log(count,loc.length,daily.length,more.length)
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
const extra=Array.from({length:30},()=>[])
const tail=['现有数量','单位','一级分类','开封状态','到期日期','开封日期','购入日期','采购来源','备注']
const a=make('按位置填写',[['房间','完整存放位置','物品名称',...tail,'大分组（自动）'],...loc.slice(0,count).flatMap(([p,r])=>Array(4).fill([r,p])),...extra],[12,40,24,14,12,22,15,17,17,17,20,35,22],'Stock')
function checklist(title,list,id){
 return make(title,[['大分组（自动）','物品名称','完整存放位置',...tail],...list.map(([l])=>[null,l,null,null,null,k.classifyByName(l)]),...extra],[22,25,40,14,12,22,15,17,17,17,20,35],id)
}
const b=checklist('日用品',daily,'Daily')
const d=checklist('其他物品清单',more,'MoreItems')
make('分类目录',[['一级分类','大分组','图库举例'],...k.categories.map(c=>[c.id,c.group,k.gallery.filter(a=>k.classifyByName(a.label)===c.id).slice(0,5).map(a=>a.label).join('、')||(c.id==='待分类'?'暂未识别的物品':'')])],[22,20,74],'Categories')
make('位置目录',[['完整存放位置','房间','柜体或区域','层或格','来源'],...loc],[40,12,24,24,19],'Locations')
make('填写说明',[['项目','填写方法'],['每批只填一次','可按位置清点，也可按第二、三张清单填写。分开存放时按位置分行。'],['按位置填写','筛选房间或位置，每个位置预留四行。不够可复制行或使用表尾空行。'],['日用品','名称来自小满图库。选好位置并填现有数量和单位，没买过的直接留空。'],['分类','选择一级分类后自动显示大分组。拿不准选「待分类」，确实无归属选「其他物品」。'],['其他物品清单','涵盖图库中其余非食品，如冰箱贴、笔记本和剧本杀。名称可改成具体款式或书名。'],['分批记录','同一物品分放多处、到期日不同或开封状态不同，请分行填写。'],['自定义位置','目录含空间预设、截图中可确认的位置及通用备选。新位置填在表尾空行。'],['日期和备注','日期按年-月-日填写。不确定可留空，品牌、规格或整箱换算可写入备注。'],['回传核对','仅处理有名称、位置、数量和单位的行。空白不清零，已有库存需与最新备份核对。']],[21,105])
for(const [sh,col,n] of [[a,'B',count*4+31],[b,'C',daily.length+31],[d,'C',more.length+31]]){
 const groupCol=sh===a?'M':'A'
 sh.getRange(groupCol+'2:'+groupCol+n).formulas=Array.from({length:n-1},(_,i)=>['=IF(F'+(i+2)+'="","",IFERROR(VLOOKUP(F'+(i+2)+",'分类目录'!$A$2:$B$"+last+',2,FALSE),"待核对"))'])
 sh.getRange('F2:F'+n).dataValidation={rule:{type:'list',formula1:"'分类目录'!$A$2:$A$"+last}}
 for(const [x,values] of [['E',[...k.units]],['G',['未开封','已开封','不适用']]])sh.getRange(x+'2:'+x+n).dataValidation={rule:{type:'list',values}}
 sh.getRange(col+'2:'+col+(n-30)).dataValidation={rule:{type:'list',formula1:"'位置目录'!$A$2:$A$"+(loc.length+1)}}
 sh.getRange('H2:J'+n).setNumberFormat('yyyy-mm-dd')
}
w.recalculate()
const file='private/inventory/小满分区库存录入-第八期.xlsx'
if(await fs.stat(file).catch(()=>null))throw Error('已有同名工作簿，请先归档，避免覆盖')
await (await SpreadsheetFile.exportXlsx(w)).save(file)
await fs.rename(file+'.inspect.ndjson','previews/excel/v8/inspection.ndjson').catch(()=>{})
const v=await SpreadsheetFile.importXlsx(await FileBlob.load(file))
console.log((await v.inspect({kind:'table',maxChars:1600})).ndjson.slice(0,160))
for(const [i,range] of ['A1:F5','A1:F5','A1:F5','A1:C6','A1:E5','A1:B10'].entries()){
 const sh=v.worksheets.getItemAt(i)
 const rows=sh.getUsedRange().values
 if(/#REF!|#VALUE!|#DIV\/0!/.test(JSON.stringify(rows))||i===0&&loc.slice(0,count).some(([p],j)=>rows[j*4+1][1]!==p)||i===1&&daily.some(([l],j)=>rows[j+1][1]!==l))throw Error('check')
 await fs.writeFile('previews/excel/v8/'+i+'.png',new Uint8Array(await (await w.render({sheetName:sh.name,range,scale:0.8,format:'png'})).arrayBuffer()))
}
