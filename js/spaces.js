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
  return {picker,roomOf,rooms};
})();
