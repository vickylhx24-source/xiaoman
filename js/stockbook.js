// Offline reader and writer for the two Xiaoman inventory sheets.
window.StockBook=(()=>{
  const tail=['现有数量','单位','物品类型','所属容器','开封状态','到期日期','开封日期','购入日期','采购来源','属性或备注','品牌','使用者','单价','批次编号','插画编号','平台或商家','生效日期','续费方式'];
  const headers=[
    ['房间','完整存放位置','实际物品名称','一级分类','大分组（自动）',...tail],
    ['大分组（自动）','一级分类','图库示例','实际物品名称','完整存放位置',...tail]
  ];
  const extensions=[
    ['物品扩展属性',['型号','使用状态','保修截止日期','配件','已齐配件','订单编号','闲置处理','进度','作者或发行方','季节','颜色']],
    ['会员与权益',['平台或商家','生效日期','续费方式']],
    ['收藏与纪念',['系列','来源','收藏日期','城市','纪念日期','故事']],
    ['借出与归还',['借用人','借出日期','应还日期','归还日期']]
  ].map(([name,cols])=>[name,['批次编号','实际物品名称',...cols]]);
  function details(i,n){
    const a=i.attributes||{},p=i.parts||[];
    if(n===3)return [...(i.borrower?[[i.borrower,i.lentOn,i.returnDue]]:[]),...(i.loans||[]).map(l=>[l.who,l.start,l.due,l.end])].map(row=>row.map(x=>x||''));
    const values=[
      [a.model,a.assetStatus,i.warranty,p.map(x=>x.name).join('\n')||i.accessories,p.filter(x=>x.present).map(x=>x.name).join('\n'),i.orderNumber,i.disposal,a.progress,a.titleInfo,i.season,i.color],
      [a.platform,a.validFrom,a.renewal],
      [a.series,a.origin,a.collected,i.memoryCity,i.memoryDate,i.story]
    ][n];
    return values.some(Boolean)?[values.map(x=>x||'')]:[];
  }
  const names=['按位置填写','全品类清单',...extensions.map(x=>x[0]),'分类目录','位置目录','图库对照','填写说明'];
  const tag=(node,key)=>Array.from(node.getElementsByTagNameNS('*',key));
  const value=(node,key)=>tag(node,key).map(n=>n.textContent).join('').trim();
  function read(bytes){
    if(bytes.length>32*1024*1024)throw Error('文件超过 32 MB');
    let size=0;
    const files=fflate.unzipSync(bytes,{filter:f=>{
      if(!/^xl\/(workbook\.xml|_rels\/workbook.xml.rels|sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(f.name))return false;
      if((size+=f.originalSize)>32*1024*1024)throw Error('工作表过大');
      return true;
    }});
    function xml(path){
      if(!files[path])throw Error('缺少工作表，请使用小满 xlsx 模板');
      const doc=new DOMParser().parseFromString(fflate.strFromU8(files[path]),'application/xml');
      if(tag(doc,'parsererror').length)throw Error('工作表损坏');
      return doc;
    }
    const wb=xml('xl/workbook.xml'),rels=tag(xml('xl/_rels/workbook.xml.rels'),'Relationship');
    const epoch=/^(1|true)$/.test(tag(wb,'workbookPr')[0]?.getAttribute('date1904'))?24107:25569;
    const shared=files['xl/sharedStrings.xml']?tag(xml('xl/sharedStrings.xml'),'si').map(n=>value(n,'t')):[];
    const rows=[];
    let found=false;
    const linked=[];
    for(const sheet of tag(wb,'sheet')){
      const name=sheet.getAttribute('name'),idx=names.indexOf(name);
      if(idx<0||idx>5)continue;
      if(idx<2)found=true;
      const id=Array.from(sheet.attributes).find(a=>a.localName==='id')?.value;
      const target=rels.find(r=>r.getAttribute('Id')===id)?.getAttribute('Target');
      const doc=xml(new URL(target,'https://local/xl/workbook.xml').pathname.slice(1));
      const lines=tag(doc,'row');
      function cells(line){
        const data={};
        for(const c of tag(line,'c')){
          const t=c.getAttribute('t'),v=value(c,'v');
          data[c.getAttribute('r').replace(/\d/g,'')]=t==='s'?shared[v]:t==='inlineStr'?value(c,'t'):v;
        }
        return data;
      }
      if(!lines.length)throw Error(name+' 无表头');
      const labels=cells(lines[0]);
      if(!(idx>1?extensions[idx-2][1]:['实际物品名称','完整存放位置','一级分类','现有数量','单位']).every(k=>Object.values(labels).includes(k)))throw Error(name+' 表头不完整');
      for(const line of lines.slice(1)){
        const cellsByKey=cells(line),fields=Object.fromEntries(Object.entries(labels).map(([c,k])=>[k,cellsByKey[c]||'']));
        if(idx>1){
          if(Object.values(fields).some(Boolean))linked.push({idx,fields,where:name+' 第'+line.getAttribute('r')+'行'});
          continue;
        }
        if(!['现有数量','单位','所属容器','到期日期','购入日期','开封日期','采购来源','属性或备注','批次编号','品牌','单价','使用者','开封状态',idx?'完整存放位置':'实际物品名称'].some(k=>fields[k]))continue;
        rows.push({fields,epoch,source:name+' 第'+line.getAttribute('r')+'行'});
      }
    }
    if(!found)throw Error('找不到小满库存工作表');
    for(const {idx,fields:f,where} of linked){
      const id=f['批次编号'],matches=rows.filter(r=>r.fields['批次编号']===id);
      if(!id||matches.length!==1)throw Error(where+' 请对应唯一的主表批次编号');
      const r=matches[0],t=r.fields;
      if(f['实际物品名称']&&f['实际物品名称']!==t['实际物品名称'])throw Error(where+' 名称不一致');
      if(idx===5){(r.loans??=[]).push(f);continue;}
      if((r.seen??=new Set()).has(idx))throw Error(where+' 批次重复');
      r.seen.add(idx);
      for(const k of extensions[idx-2][1].slice(2))if(f[k]){
        if(t[k]&&t[k]!==f[k])throw Error(where+' '+k+' 不一致');
        t[k]=f[k];
      }
    }
    return rows;
  }
  const key=s=>String(s||'').normalize('NFKC').replace(/[\s·._-]/g,'').toLowerCase();
  function plan(lines,items,make,artIds){
    const result=[],known=items.filter(i=>i.quantity>0);
    const similar=new Map(),exact=new Map();
    const hash=i=>JSON.stringify([i.name,i.location,i.quantity,i.unit,i.expiryDate||'',i.purchaseDate||'',i.brand||'',i.member||'',i.openDate||'',i.purchaseSource||'',i.category,i.note||'',String(i.price??'')]);
    const loose=i=>JSON.stringify([key(i.name).replace(/\d+(?:ml|kg|克|升|毫升|g)装?$/,'')||key(i.name),key(i.location)]);
    const index=i=>{similar.set(loose(i),i);exact.set(hash(i),i);};
    known.forEach(index);
    const byId=new Map(items.map(i=>[i.id,i]));
    const ids=new Set(),duplicates=new Set();
    for(const {fields} of lines){
      const id=fields['批次编号'];
      if(id&&ids.has(id))duplicates.add(id);
      ids.add(id);
    }
    for(const {fields:f,source,epoch,loans=[]} of lines){
      const row={source,parent:f['所属容器'],status:'待确认'};
      result.push(row);
      const date=(k,record=f)=>{
        let d=record[k]||'';
        if(!d)return '';
        if(/^\d+(\.\d+)?$/.test(d)&&Number(d)<2958466)d=new Date((Math.floor(Number(d))-epoch)*86400000).toISOString().slice(0,10);
        d=d.replace(/^(\d{4})[./-](\d\d?)[./-](\d\d?)$/,(m,y,a,b)=>y+'-'+a.padStart(2,'0')+'-'+b.padStart(2,'0'));
        if(!/^\d{4}-\d\d-\d\d$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d)throw Error(k+'无效');
        return d;
      };
      const it=row.item=make({name:f['实际物品名称'],location:f['完整存放位置'],category:f['一级分类'],quantity:Number(f['现有数量']),unit:f['单位'],
        itemType:f['物品类型']||'',purchaseSource:f['采购来源']||'',note:f['属性或备注']||'',brand:f['品牌']||'',price:f['单价']?Number(f['单价']):'',art:f['插画编号']||''});
      if(f['使用者'])it.member=f['使用者'];
      if(!it.category&&KB.classifyByName(it.name)==='会员与权益')it.category='会员与权益';
      try{
        if(!it.name||!it.location||!it.unit||!Number.isFinite(it.quantity)||it.quantity<=0)throw Error('请填名称、完整位置、正数数量和单位');
        if(!KB.categories.some(c=>c.id===it.category))throw Error('请核对一级分类');
        if(!KB.units.includes(it.unit))throw Error('请核对单位');
        if(it.itemType&&!KB.types.includes(it.itemType))throw Error('请核对物品类型');
        if(KB.typeOf(it)==='收纳容器'&&it.quantity!==1)throw Error('容器请逐件登记');
        if(it.price!==''&&(!Number.isFinite(it.price)||it.price<0))throw Error('单价无效');
        if(it.art&&!artIds.has(it.art))throw Error('插画编号无效');
        if(!it.art&&f['图库示例']&&!KB.itemIllustration(it.name))it.art=KB.gallery.find(a=>a.label===f['图库示例'].replace(/^\d+\s*/,''))?.id||'';
        if(it.category==='会员与权益')it.attributes={platform:f['平台或商家']||'',validFrom:date('生效日期'),renewal:f['续费方式']||''};
        for(const [k,v] of Object.entries({model:'型号',assetStatus:'使用状态',progress:'进度',titleInfo:'作者或发行方',series:'系列',origin:'来源',collected:'收藏日期',platform:'平台或商家',validFrom:'生效日期',renewal:'续费方式'}))
          if(f[v])(it.attributes??={})[k]=v.endsWith('日期')?date(v):f[v];
        for(const [k,v] of Object.entries({warranty:'保修截止日期',orderNumber:'订单编号',disposal:'闲置处理',season:'季节',color:'颜色',memoryCity:'城市',memoryDate:'纪念日期',story:'故事'}))
          if(f[v])it[k]=v.endsWith('日期')?date(v):f[v];
        const parts=k=>(f[k]||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
        if(f['配件']){
          it.accessories=f['配件'];it.parts=parts('配件').map(name=>({name,present:parts('已齐配件').includes(name)}));
        }
        for(const l of loans){
          const who=l['借用人'],start=date('借出日期',l),due=date('应还日期',l),end=date('归还日期',l);
          if(!who||end&&end<start||due&&due<start||!end&&it.borrower)throw Error('请核对借用人、日期及未归还记录');
          if(end)(it.loans??=[]).push({who,start,due,end});
          else Object.assign(it,{borrower:who,lentOn:start,returnDue:due});
        }
        it.expiryDate=date('到期日期');it.purchaseDate=date('购入日期');it.openDate=date('开封日期');
        if((f['开封状态']==='已开封'&&!it.openDate)||(it.openDate&&f['开封状态']==='未开封'))throw Error('请核对开封日期与状态');
        if(it.expiryDate&&[it.openDate,it.purchaseDate,it.attributes?.validFrom].some(d=>d>it.expiryDate))throw Error('日期晚于到期日');
        const id=f['批次编号'],old=byId.get(id);
        if(duplicates.has(id))throw Error('批次编号重复，请每批只填一次');
        if(old){
          if(!(old.quantity>0))throw Error('已结束批次不能覆盖，请用新编号');
          if(old.name!==it.name||old.unit!==it.unit)throw Error('同编号名称或单位不同，请核对原批次');
          if(old.containerId && (old.location!==it.location || row.parent && byId.get(old.containerId)?.name!==row.parent)
            || !old.containerId && row.parent)throw Error('容器关联变动，请在物品详情移位');
          if(old.location!==it.location && known.some(i=>i.containerId===id))throw Error('容器有内容物，请在应用内整盒移动');
          if(f['物品类型']&&KB.typeOf(old)!==KB.typeOf(it))throw Error('物品类型变动，请在详情核对');
          if(loans.length&&JSON.stringify(details(old,3))!==JSON.stringify(details(it,3)))throw Error('借还变动请在应用内登记');
          const next={...old},diff=[];
          function change(target,k,v,label){
            if(v==null||v===''||String(target[k]??'')===String(v))return;
            diff.push(label+'：'+(target[k]??'')+' → '+v);
            target[k]=v;
          }
          for(const [k,label] of Object.entries({quantity:'现有数量',category:'一级分类',location:'完整存放位置',expiryDate:'到期日期',openDate:'开封日期',purchaseDate:'购入日期',purchaseSource:'采购来源',brand:'品牌',price:'单价',member:'使用者',note:'属性或备注',art:'插画编号',season:'季节',color:'颜色',orderNumber:'订单编号',warranty:'保修截止日期',disposal:'闲置处理',memoryCity:'城市',memoryDate:'纪念日期',story:'故事'}))
            if(f[label])change(next,k,it[k],label);
          if(it.attributes){
            next.attributes={...old.attributes};
            for(const [k,label] of Object.entries({model:'型号',assetStatus:'使用状态',progress:'进度',titleInfo:'作者或发行方',series:'系列',origin:'来源',collected:'收藏日期',platform:'平台或商家',validFrom:'生效日期',renewal:'续费方式'}))
              change(next.attributes,k,it.attributes[k],label);
          }
          if(f['配件']&&JSON.stringify(details(old,0)[0]?.slice(3,5))!==JSON.stringify(details(it,0)[0]?.slice(3,5)))throw Error('配件变动请在物品详情核对');
          if(next.openDate&&f['开封状态']==='未开封')throw Error('原批次已开封，请在详情核对');
          if(next.expiryDate&&[next.openDate,next.purchaseDate,next.attributes?.validFrom].some(d=>d>next.expiryDate))throw Error('日期与原记录冲突');
          if(KB.typeOf(next)==='收纳容器'&&next.quantity!==1)throw Error('容器须逐件登记');
          row.status=diff.length?'可更新':'已有';
          row.reason=diff.length?diff.join('；'):'编号已存在';
          row.item=next;
          row.old=old;continue;
        }
        if(id){
          if(!/^[\w.:-]{1,120}$/.test(id))throw Error('批次编号无效');
          if(result.some(r=>r!==row&&r.item.id===id))throw Error('编号重复');
          it.id=id;
        }
        const match=similar.get(loose(it));
        row.status=exact.has(hash(it))&&known.includes(exact.get(hash(it)))?'已有':match?'疑似重复':'新增';
        if(match)row.reason='对照 '+match.name+' × '+match.quantity+match.unit+' · '+(match.expiryDate||'未填到期日');
        index(it);
      }catch(e){row.reason=e.message;}
    }
    const parents=known.concat(result.filter(r=>r.status==='新增').map(r=>r.item)).filter(i=>KB.typeOf(i)==='收纳容器'&&i.quantity===1);
    for(const r of result){
      if(!r.parent||!['新增','疑似重复'].includes(r.status))continue;
      const matches=parents.filter(p=>p.name===r.parent&&KB.containerPath(p)===r.item.location);
      if(matches.length===1)r.item.containerId=matches[0].id;
      else {r.status='待确认';r.reason='所属容器缺失、重名或路径不符';}
    }
    return result;
  }

  function exportBytes(items){
    const rows=items.filter(i=>i.quantity>0).sort((a,b)=>(a.location||'').localeCompare(b.location||'','zh'));
    const locations=Spaces.positions();
    const byId=new Map(rows.map(i=>[i.id,i]));
    const paths=[...new Set([...locations,...rows.map(i=>i.location).filter(Boolean)])];
    const room=p=>Spaces.roomOf(p)|| (p?.startsWith('线上-')?'线上':'其他');
    const inventory=rows.map(i=>[room(i.location),i.location,i.name,i.category,KB.groupOf(i.category),i.quantity,i.unit,KB.typeOf(i),byId.get(i.containerId)?.name,
      i.openDate?'已开封':KB.typeOf(i)==='消耗品'?'未开封':'不适用',i.expiryDate,i.openDate,i.purchaseDate,i.purchaseSource,i.note,i.brand,i.member,i.price,i.id,i.art,i.attributes?.platform,i.attributes?.validFrom,i.attributes?.renewal]);
    const gallery=[],examples=[];
    for(const c of KB.categories){
      const arts=KB.gallery.filter(a=>KB.classifyByName(a.label)===c.id);
      if(!arts.length)examples.push([c.group,c.id,'自填']);
      for(const a of arts){
        const label=String(gallery.length+1).padStart(3,'0')+' '+a.label;
        examples.push([c.group,c.id,label,a.label,'','','',KB.typeOf({category:c.id,name:a.label})]);
        gallery.push([label,c.id,a.id]);
      }
    }
    const sheets=[
      [headers[0],...inventory,...locations.filter(p=>!rows.some(i=>i.location===p)).map(p=>[room(p),p])],
      [headers[1],...examples],
      ...extensions.map(([,head],n)=>[head,...rows.flatMap(i=>details(i,n).map(values=>[i.id,i.name,...values]))]),
      [['一级分类','大分组'],...KB.categories.map(c=>[c.id,c.group])],
      [['完整存放位置','房间','柜体或区域','层或格'],...paths.map(p=>[p,room(p),Spaces.describe(p).unit,Spaces.describe(p).level])],
      [['编号和物品','一级分类','插画编号'],...gallery],
      [['小满库存清单','填写方法'],['库存快照','第一张为在库批次，第二张为分类补录。每批只填一次。'],['新增','填写名称、完整位置、分类、正数数量和单位。关联扩展表时填写唯一批次编号，如 XM001。配件按行分隔。'],['容器','容器每行 1 件。内容物填写所属容器名称，完整位置包含容器名。'],['核对','同编号更新逐行确认，空白保留原值。日期填 YYYY-MM-DD。未填数量的示例不入库。'],['备份','图片以图库编号保存。完整恢复请另存 JSON。请勿填写密码和卡密。']]
    ];
    const files={},ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const esc=v=>String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    const put=(p,s)=>files[p]=fflate.strToU8('<?xml version="1.0" encoding="UTF-8"?>'+s);
    const relations=links=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+links.map(([type,path],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+type+'" Target="'+path+'"/>').join('')+'</Relationships>';
    put('_rels/.rels',relations([['officeDocument','xl/workbook.xml']]));
    put('xl/_rels/workbook.xml.rels',relations([...names.map((n,i)=>['worksheet','worksheets/sheet'+(i+1)+'.xml']),['styles','styles.xml']]));
    put('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+['workbook','styles',...names.map((n,i)=>'worksheets/sheet'+(i+1))].map((n,i)=>'<Override PartName="/xl/'+n+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.'+(['sheet.main','styles'][i]||'worksheet')+'+xml"/>').join('')+'</Types>');
    put('xl/workbook.xml','<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+names.map((n,i)=>'<sheet name="'+n+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>');
    put('xl/styles.xml','<styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="10"/></font><font><b/><color rgb="FF15523F"/><sz val="10"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+['D9EFE5','FFF0CA'].map(c=>'<fill><patternFill patternType="solid"><fgColor rgb="FF'+c+'"/></patternFill></fill>').join('')+'</fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3">'+[0,2,3].map(n=>'<xf numFmtId="0" fontId="'+Number(!!n)+'" fillId="'+n+'" borderId="0" xfId="0" applyFill="1" applyFont="1"/>').join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
    sheets.forEach(([head,...data],i)=>{
      const col=j=>String.fromCharCode(65+j),end=data.length+1;
      const cols=head.map((h,j)=>'<col min="'+(j+1)+'" max="'+(j+1)+'" width="'+(i===9&&j===1?96:/位置|备注|编号/.test(h)?42:/名称|示例/.test(h)?29:20)+'" customWidth="1"/>').join('');
      const body=[head,...data].map((r,n)=>'<row ht="22" customHeight="1" r="'+(n+1)+'">'+head.map((h,j)=>{
        const v=r[j]??'',ref=col(j)+(n+1);
        if(n&&h==='大分组（自动）'){
          const cat=(i?'B':'D')+(n+1);
          return '<c r="'+ref+'" t="str"><f>IF('+cat+'="","",IFERROR(VLOOKUP('+cat+',分类目录!$A$2:$B$'+sheets[6].length+',2,FALSE),"待核对"))</f><v>'+esc(v)+'</v></c>';
        }
        if(v==='')return '';
        const st=n?0:i<2&&['一级分类','实际物品名称','完整存放位置','现有数量','单位'].includes(h)?2:1;
        return '<c r="'+ref+'" s="'+st+'" '+(typeof v==='number'?'t="n"><v>'+v+'</v>':'t="inlineStr"><is><t xml:space="preserve">'+esc(v)+'</t></is>')+'</c>';
      }).join('')+'</row>').join('');
      const rules=i<2?[[i?'B':'D','分类目录!$A$2:$A$'+sheets[6].length],[i?'E':'B','位置目录!$A$2:$A$'+sheets[7].length],['G','"'+KB.units.join(',')+'"'],['H','"'+KB.types.join(',')+'"'],['J','"未开封,已开封,不适用"']]:[];
      const validations=rules.length?'<dataValidations count="'+rules.length+'">'+rules.map(([c,list])=>'<dataValidation type="list" allowBlank="1" sqref="'+c+'2:'+c+(end+500)+'"><formula1>'+list+'</formula1></dataValidation>').join('')+'</dataValidations>':'';
      put('xl/worksheets/sheet'+(i+1)+'.xml','<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+cols+'</cols><sheetData>'+body+'</sheetData><autoFilter ref="A1:'+col(head.length-1)+end+'"/>'+validations+'</worksheet>');
    });
    return fflate.zipSync(files,{level:5});
  }
  return {headers,extensions,read,plan,exportBytes,key};
})();
