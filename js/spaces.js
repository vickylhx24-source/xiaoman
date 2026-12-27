window.Spaces = (() => {
  const tiers = n => Array.from({length:n}, (_,i)=>'第'+(i+1)+'层');
  const steel = tiers(6);
  steel[0] += '（开放）';
  steel[2] += '（饮水区）';
  const kitchen = tiers(6);
  kitchen[0] += '（开放）';
  const rooms = {
    客厅: {
      '冰箱-冷藏室':3,'冰箱-门架':3,'冰箱-变温室':1,'冰箱-冷冻室':3,
      零食柜:3,木质置物架:4,钢制置物架:steel,
      鞋柜:tiers(6).flatMap(t=>[t+'左格',t+'右格']),
      鞋柜下钢架:['上层','下层'],鞋柜顶收纳筐:['左筐','右筐'],入户门挂钩:0,茶几:0
    },
    卧室: {
      一号衣柜:['上层（约30%）','下层（挂衣区）'],
      二号衣柜:['左侧上层','左侧下层',...tiers(3).map(t=>'右侧'+t)],
      储物架:5,梳妆台:['顶层','洞洞板','桌面'],马卡龙柜:['第1层（粉）','第2层（黄）','第3层（绿）'],床头:['上格','下格']
    },
    厨房:{储物柜:[...kitchen,'侧面挂钩'],水池下置物架:2,调味架:2,壁挂调味盒:['上排调味罐','左筐','右筐'],操作台:0,水池侧挂架:0,杂物架:0},
    阳台:{洗衣机:0,晾衣架:0,地面:0},
    卫生间:{飘窗:0,洗漱收纳篮:0,洗漱台:0,毛巾架:0}
  };
  const names = {一号衣柜:'一号衣柜 · 黄色双开',二号衣柜:'二号衣柜 · 白色推拉','冰箱-门架':'冰箱 · 冷藏门架'};
  function roomOf(value='') {
    return Object.keys(rooms).find(r=>value?.startsWith(r)) ||
      (/^(冰箱|零食柜|鞋柜|玄关)/.test(value)?'客厅':/^梳妆台/.test(value)?'卧室':'');
  }
  function path(room,unit,level) {
    const prefix = room==='客厅' && /^(冰箱-|零食柜$|鞋柜$)/.test(unit)?'':room;
    return [prefix,unit,level].filter(Boolean).join('-');
  }
  function picker(root,change) {
    const [room,unit,level] = ['空间','柜子','层数'].map(label=>{
      const el=document.createElement('select');
      el.setAttribute('aria-label',label);
      root.append(el);
      return el;
    });
    function fill(el,title,values) {
      el.replaceChildren(new Option(title,''),...values.map(v=>new Option(names[v]||v,v)));
      el.disabled=!values.length;
    }
    fill(room,'空间',Object.keys(rooms));
    function sync(value='') {
      room.value=roomOf(value);
      const units=rooms[room.value]||{};
      const keys=Object.keys(units);
      fill(unit,'柜子',keys);
      const key=keys.find(k=>value===path(room.value,k)||value.startsWith(path(room.value,k)+'-'));
      unit.value=key||'';
      const spec=units[key]||0;
      const levels=Array.isArray(spec)?spec:tiers(spec);
      fill(level,'层数',levels);
      level.value=levels.find(l=>matches(value,path(room.value,key,l)))||'';
    }
    root.onchange=e=>{
      const key=e.target===room?'':unit.value;
      const value=path(room.value,key,e.target===level?level.value:'');
      sync(value);
      change(value);
    };
    sync();
    return sync;
  }
  function describe(location='') {
    const room=roomOf(location);
    const unit=Object.keys(rooms[room]||{}).find(k=>{
      const prefix=path(room,k);
      return location===prefix || location.startsWith(prefix+'-');
    });
    const label=names[unit]||unit||'';
    const spec=rooms[room]?.[unit];
    const levels=Array.isArray(spec)?spec:tiers(spec||0);
    const level=location==='冰箱-变温室'?levels[0]:levels.find(l=>matches(location,path(room,unit,l)));
    return {room,unit,level,levels,base:path(room,unit),search:[room,label,location].join(' ')};
  }

  // 插画原图上的矩形坐标，按百分比随图片缩放。
  function bindMap(root,select) {
    const zones={
      客厅:[
        ['木质置物架',103,190,193,445],['冰箱-冷藏室',193,162,291,310],
        ['冰箱-门架',291,153,359,310],['冰箱-变温室',193,310,296,349],
        ['冰箱-冷冻室',193,349,296,450],['零食柜',296,310,366,445],
        ['茶几',366,382,546,462],['鞋柜顶收纳筐',645,168,760,222],
        ['鞋柜',645,222,760,382],['鞋柜下钢架',645,382,760,450],
        ['入户门挂钩',760,188,878,450],['钢制置物架',878,181,1008,450]],
      卧室:[
        ['一号衣柜',16,562,200,832],['二号衣柜',200,562,340,832],
        ['梳妆台',340,550,540,742],['马卡龙柜',340,742,540,845],
        ['床头',540,635,834,825],['储物架',834,564,1010,836]],
      厨房:[
        ['储物柜',165,917,327,1210],['储物柜',327,936,377,1110,'侧面挂钩'],
        ['操作台',377,985,564,1210],['水池下置物架',564,1065,811,1210],
        ['壁挂调味盒',819,915,993,1015],['调味架',819,1015,993,1082],
        ['操作台',812,1082,1010,1210]],
      阳台:[['晾衣架',25,1266,465,1379],['洗衣机',279,1379,395,1496],['地面',35,1379,279,1496]],
      卫生间:[['洗漱台',505,1280,627,1498],['毛巾架',627,1280,739,1410],
        ['洗漱收纳篮',739,1368,855,1489],['飘窗',855,1270,1012,1495]]
    };
    for(const [room,areas] of Object.entries(zones)){
      for(const [unit,x,y,right,bottom,level] of areas){
        const value=path(room,unit,level);
        const button=document.createElement('button');
        button.type='button';
        button.title=value;
        button.setAttribute('aria-label',value);
        button.style.cssText='left:'+x/10.24+'%;top:'+y/15.36+'%;width:'+(right-x)/10.24+'%;height:'+(bottom-y)/15.36+'%';
        button.onclick=()=>select(value);
        root.append(button);
      }
    }
  }
  function matches(location,query) {
    return location===query || location?.startsWith(query+'-') ||
      (location==='冰箱-变温室' && query==='冰箱-变温室-第1层');
  }

  function markMap(root,items,query,status,kinds=false) {
    const zones=Array.from(root.querySelectorAll('button'));
    const counts=new Map(), flags=new Map();
    let mapped=0;
    for (const item of items) {
      // 侧面挂钩优先于整个储物柜，同一批只计一次。
      const zone=zones.filter(b=>matches(item.location,b.title))
        .sort((a,b)=>b.title.length-a.title.length)[0];
      if (!zone) continue;
      const flag=status(item).primary;
      if (flag==='expired' || (flag==='expiring' && !flags.has(zone))) flags.set(zone,flag);
      if(kinds){
        if(!counts.has(zone))counts.set(zone,new Set());
        counts.get(zone).add(item.name.trim());
      }else counts.set(zone,(counts.get(zone)||0)+1);
      mapped++;
    }
    for (const button of zones) {
      const n=(kinds?counts.get(button)?.size:counts.get(button))||0;
      button.textContent='';
      button.classList.toggle('located',!!query && n>0);
      button.setAttribute('aria-label',button.title+'，'+n+(kinds?' 种':' 批'));
      if (n) {
        const badge=document.createElement('span');
        badge.className=flags.get(button)||'';
        badge.textContent=n;
        button.append(badge);
      }
    }
    return mapped;
  }

  function shelves(root,selection,stock,choose,add,unassigned) {
    const previous=root.dataset.base;
    const scroll=root.firstChild?.scrollLeft||0;
    root.replaceChildren();
    const {unit,base,levels}=describe(selection);
    if (!unit) return;
    root.dataset.base=base;
    const strip=document.createElement('div');
    root.append(strip);
    const rows=stock.filter(i=>matches(i.location,base));
    const chip=(label,value,count,missing=false)=>{
      const button=document.createElement('button');
      button.textContent=label+' · '+count;
      button.setAttribute('aria-pressed',String(selection===value && missing===unassigned));
      button.onclick=()=>choose(value,missing);
      strip.append(button);
    };
    chip('全柜',base,rows.length);
    for (const level of levels) {
      const value=base+'-'+level;
      chip(level,value,rows.filter(i=>matches(i.location,value)).length);
    }
    const missing=rows.filter(i=>!describe(i.location).level).length;
    if (levels.length && (missing || unassigned)) chip('未分层',base,missing,true);
    const action=document.createElement('button');
    action.textContent='＋ 在此添加';
    action.onclick=()=>add(selection);
    root.append(action);
    if (previous===base) strip.scrollLeft=scroll;
    const current=strip.querySelector('[aria-pressed=true]');
    if (current && (current.offsetLeft<strip.scrollLeft ||
      current.offsetLeft+current.offsetWidth>strip.scrollLeft+strip.clientWidth))
      strip.scrollLeft=current.offsetLeft-8;
  }
  // 柜体裁切框使用全景图像素。每组依次为左、右边界、各层分界线和起始层位。
  const cabinets={
    床头:[603,620,755,752,[654,704,[654,673,692]]],
    木质置物架:[103,190,193,445,[103,193,[190,284,329,378,445]]],
    零食柜:[294,308,366,444,[294,366,[308,350,394,444]]],
    鞋柜:[650,219,756,384,[650,704,[219,250,276,302,328,354,384],0,2],[704,756,[219,250,276,302,328,354,384],1,2]],
    鞋柜顶收纳筐:[647,180,757,223,[647,704,[180,223]],[704,757,[180,223],1]],
    鞋柜下钢架:[649,381,760,448,[649,760,[381,421,448]]],
    钢制置物架:[874,163,1008,449,[874,1008,[163,198,232,312,349,386,449]]],
    一号衣柜:[20,560,201,832,[20,201,[560,645,832]]],
    二号衣柜:[199,569,341,827,[199,267,[569,685,827]],[267,341,[569,647,715,827],2]],
    梳妆台:[340,550,538,746,[340,538,[550,625,701,746]]],
    马卡龙柜:[392,739,471,845,[392,471,[739,775,805,845]]],
    储物架:[829,557,1011,830,[829,1011,[557,635,678,720,764,830]]],
    储物柜:[173,920,377,1205,[173,327,[920,980,1024,1065,1106,1147,1205]],[327,377,[920,1205],6]],
    水池下置物架:[563,1067,814,1203,[563,814,[1067,1139,1203]]],
    调味架:[866,1018,946,1069,[866,946,[1018,1042,1069]]],
    壁挂调味盒:[857,952,950,1009,[857,950,[952,983]],[857,904,[983,1009],1],[904,950,[983,1009],2]]
  };
  function previews(button,rows,thumbnail,limit) {
    if (!rows.length || !thumbnail) return;
    const strip=document.createElement('i');
    strip.className='tier-art';
    strip.setAttribute('aria-hidden','true');
    strip.innerHTML=rows.slice(0,limit).map(thumbnail).join('');
    if (rows.length>limit) {
      const extra=document.createElement('b');
      extra.textContent='+'+(rows.length-limit);
      strip.append(extra);
    }
    button.append(strip);
    button.setAttribute('aria-label',button.getAttribute('aria-label')+'，'+rows.slice(0,limit).map(i=>i.name).join('、'));
  }
  function cabinet(root,selection,items,status,choose,thumbnail) {
    const {unit,base,levels}=describe(selection);
    const spec=cabinets[unit];
    root.querySelector('#bed-note, #move-bed-note').hidden=unit!=='床头';
    root.hidden=!spec;
    if (!spec) { root.open=false; return; }
    const [x,y,r,b,...columns]=spec, w=r-x,h=b-y;
    const rows=items.filter(it=>matches(it.location,base));
    const map=root.querySelector('#cabinet-map, #move-cabinet-map');
    map.replaceChildren();
    map.classList.toggle('headboard',unit==='床头');
    map.style.aspectRatio=w+' / '+h;
    map.style.maxWidth=Math.min(360,470*w/h)+'px';
    map.style.backgroundSize=102400/w+'% '+153600/h+'%';
    map.style.backgroundPosition=100*x/(1024-w)+'% '+100*y/(1536-h)+'%';
    root.querySelector('summary').textContent=(names[unit]||unit)+' · '+rows.length+' 批';
    const actions=root.querySelector('#cabinet-actions, #move-cabinet-actions');
    actions.replaceChildren();
    for (const [key,label] of [['','全柜'],['expiring','临期'],['expired','已过期'],['unset','未分层']]) {
      const n=rows.filter(i=>!key || (key==='unset'?!describe(i.location).level:status(i).primary===key)).length;
      if (!n && key) continue;
      const btn=document.createElement('button');
      btn.textContent=label+' '+n;
      btn.onclick=()=>choose(base,key==='unset'?'':key,key==='unset');
      actions.append(btn);
    }
    for (const [left,right,edges,start=0,step=1] of columns) {
      edges.slice(1).forEach((end,i)=>{
        const label=levels[start+i*step],value=base+'-'+label;
        const batch=rows.filter(it=>matches(it.location,value));
        const flags=batch.map(it=>status(it).primary);
        const btn=document.createElement('button');
        btn.title=value;
        btn.setAttribute('aria-pressed',String(selection===value));
        btn.setAttribute('aria-label',value+'，'+flags.length+' 批');
        btn.className='fridge-tier '+(flags.includes('expired')?'expired':flags.includes('expiring')?'expiring':'');
        btn.style.cssText='left:'+100*(left-x)/w+'%;width:'+100*(right-left)/w+'%;top:'+100*(edges[i]-y)/h+'%;height:'+100*(end-edges[i])/h+'%';
        const tag=document.createElement('span');
        tag.textContent=(label.split('（')[0].replace('第','').replace('层','').replace('侧','').replace('格',''))+' · '+flags.length;
        btn.type='button';
        btn.append(tag);
        previews(btn,batch,thumbnail,Math.min(360/w,470/h)*(right-left)<135?1:3);
        btn.onclick=()=>choose(value);
        map.append(btn);
      });
    }
  }
  function fridge(root,items,status,choose,selected,thumbnail) {
    const actions=root.querySelector('#fridge-actions, #move-fridge-actions');
    const stock=items.filter(i=>i.location?.startsWith('冰箱-'));
    const groups=new Map();
    const totals={expired:0,expiring:0};
    for (const item of stock) {
      const {base,level}=describe(item.location);
      const key=base==='冰箱-变温室' ? base+'-第1层' : (level?base+'-'+level:base);
      if (!groups.has(key)) groups.set(key,[]);
      const flag=status(item).primary;
      if (Object.hasOwn(totals,flag)) totals[flag]++;
      groups.get(key).push(item);
    }
    const make=(label,action)=>{
      const b=document.createElement('button');
      b.type='button'; b.textContent=label; b.onclick=action;
      return b;
    };
    root.querySelector('#fridge-total, #move-fridge-total').textContent=stock.length+' 批'+
      (totals.expired?' · 已过期 '+totals.expired:'')+(totals.expiring?' · 临期 '+totals.expiring:'');
    actions.replaceChildren();
    for (const [type,label] of [['','全部'],['expiring','临期'],['expired','已过期']]) {
      const n=type?totals[type]:stock.length;
      const b=make(label+' '+n,()=>choose('冰箱',type));
      b.disabled=!n && !!type;
      actions.append(b);
    }
    const map=root.querySelector('#fridge-map, #move-fridge-map');
    map.querySelectorAll('.fridge-tier').forEach(b=>b.remove());
    const unset=root.querySelector('#fridge-unset, #move-fridge-unset');
    unset.replaceChildren();
    for(const [unit,x,w,edges] of [
      ['冷藏室',5,53,[7,22,33,47]],['门架',59,36,[6,20,33,47]],
      ['变温室',5,53,[48,59]],['冷冻室',5,53,[60,70,81,94]]
    ]) {
      const base='冰箱-'+unit;
      for(let i=0;i<edges.length-1;i++){
        const value=base+'-第'+(i+1)+'层';
        const rows=groups.get(value)||[];
        const label=unit==='变温室'?unit:unit+' '+(i+1);
        const flags=rows.map(it=>status(it).primary);
        const flag=flags.includes('expired')?'expired':flags.includes('expiring')?'expiring':'';
        const b=make('',()=>choose(value));
        b.className='fridge-tier '+flag;
        b.style.cssText='left:'+x+'%;width:'+w+'%;top:'+edges[i]+'%;height:'+(edges[i+1]-edges[i])+'%';
        b.title=value;
        b.setAttribute('aria-pressed',String(value===selected));
        b.setAttribute('aria-label',value+'，'+rows.length+' 批'+(flag==='expired'?'，有过期':flag?'，有临期':''));
        const tag=document.createElement('span');
        tag.textContent=label+' · '+rows.length;
        b.append(tag);
        previews(b,rows,thumbnail,unit==='门架'?2:3);
        map.append(b);
      }
      const count=groups.get(base)?.length;
      if(count) unset.append(make(unit+'未分层 · '+count,()=>choose(base,'',true)));
    }
  }
  function positions(){
    return Object.entries(rooms).flatMap(([room,units])=>Object.entries(units).flatMap(([unit,spec])=>
      (Array.isArray(spec)?spec:spec?tiers(spec):['']).map(level=>path(room,unit,level))));
  }
  return {picker,roomOf,rooms,describe,bindMap,markMap,shelves,matches,fridge,cabinet,positions};
})();
