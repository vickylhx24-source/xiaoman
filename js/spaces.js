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
      储物架:5,梳妆台:['顶层','洞洞板','桌面'],马卡龙柜:['第1层（粉）','第2层（黄）','第3层（绿）'],床头:0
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
      level.value=levels.find(l=>path(room.value,key,l)===value)||'';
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
    const level=levels.find(l=>path(room,unit,l)===location);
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
    return location===query || location?.startsWith(query+'-');
  }

  function markMap(root,items,query) {
    const zones=Array.from(root.querySelectorAll('button'));
    const counts=new Map();
    let mapped=0;
    for (const item of items) {
      // 侧面挂钩优先于整个储物柜，同一批只计一次。
      const zone=zones.filter(b=>matches(item.location,b.title))
        .sort((a,b)=>b.title.length-a.title.length)[0];
      if (!zone) continue;
      counts.set(zone,(counts.get(zone)||0)+1);
      mapped++;
    }
    for (const button of zones) {
      const n=counts.get(button)||0;
      button.textContent='';
      button.classList.toggle('located',!!query && n>0);
      button.setAttribute('aria-label',button.title+'，'+n+' 批');
      if (n) {
        const badge=document.createElement('span');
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
  return {picker,roomOf,rooms,describe,bindMap,markMap,shelves,matches};
})();
