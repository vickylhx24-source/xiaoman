/* 内置常识库：分类、默认保质期、开封后保质期、单位、位置预设
 * 仅作为录入时的智能默认值，用户可随时覆盖。 */
window.KB = (function () {
  // 分类：图标 / 末开封默认保质期(天, null=不默认) / 默认位置
  const categories = [
    { id: '零食', icon: '🍪', shelf: 180, loc: '客厅-储物架' },
    { id: '饮料', icon: '🥤', shelf: 365, loc: '冰箱-冷藏室' },
    { id: '蔬菜肉类', icon: '🥩', shelf: 5, loc: '冰箱-冷藏室' },
    { id: '水果', icon: '🍎', shelf: 10, loc: '冰箱-冷藏室' },
    { id: '粮油', icon: '🍚', shelf: 540, loc: '厨房-储物柜' },
    { id: '调料', icon: '🧂', shelf: 720, loc: '厨房-储物柜' },
    { id: '蛋奶', icon: '🥚', shelf: 30, loc: '冰箱-冷藏室' },
    { id: '冷冻食品', icon: '🧊', shelf: 180, loc: '冰箱-冷冻室' },
    { id: '日用品', icon: '🧻', shelf: null, loc: '卫生间-洗漱台' },
    { id: '母婴', icon: '🍼', shelf: 365, loc: '卧室-衣柜' },
    { id: '医药', icon: '💊', shelf: 730, loc: '药箱' },
    { id: '美妆', icon: '💄', shelf: 540, loc: '卧室-梳妆台' },
    { id: '衣物床品', icon: '👕', shelf: null, loc: '卧室-一号衣柜' },
    { id: '厨具', icon: '🍳', shelf: null, loc: '厨房-杂物架' },
    { id: '数码文具', icon: '🔌', shelf: null, loc: '客厅-储物架' },
    { id: '其他', icon: '📦', shelf: null, loc: '' }
  ];

  // 常见「开封后保质期」(天)，按商品名关键词匹配（常识，可覆盖）
  const afterOpen = {
    '牛奶': 7, '鲜奶': 7, '酸奶': 7,
    '面包': 3, '蛋糕': 2,
    '熟食': 3, '卤味': 3, '剩菜': 2,
    '番茄酱': 30, '沙拉酱': 30, '蛋黄酱': 30, '酱油': 90, '醋': 180,
    '花生酱': 60, '果酱': 30, '蜂蜜': 9999,
    '咖啡': 30, '茶叶': 180, '奶粉': 30,
    '果汁': 7, '啤酒': 1, '葡萄酒': 3,
    '牙膏': 180, '护肤品': 365, '化妆品': 365,
    '罐头': 7, '米': 90, '面': 60
  };

  // 单位
  const units = ['个', '瓶', '袋', '盒', '包', '罐', '根', '条', '斤', '克', '千克', '升', '毫升', '卷', '支', '片', '双'];

  // 存放位置预设（多层级用「-」分隔）
  const locations = [
    '冰箱-冷藏室', '冰箱-冷冻室', '厨房-储物柜', '厨房-杂物架', '客厅-储物架',
    '卧室-储物架', '卧室-一号衣柜', '卧室-二号衣柜', '卧室-梳妆台', '冰箱-门架', '冰箱-变温室',
    '零食柜', '厨房-吊柜', '厨房-地柜', '厨房-角落',
    '卫生间-洗漱台', '卫生间-柜子', '阳台', '玄关', '书房',
    '卧室-衣柜', '卧室-床头', '药箱', '梳妆台', '储藏间', '鞋柜'
  ];

  // 关键词 -> 分类（用于扫码/批量录入时的智能归类）
  const classifyHints = {
    '零食': ['薯片', '饼干', '巧克力', '糖果', '坚果', '辣条', '膨化'],
    '饮料': ['可乐', '雪碧', '水', '果汁', '茶饮料', '咖啡', '牛奶', '酸奶', '酒'],
    '蔬菜肉类': ['肉', '鸡', '牛', '猪', '鱼', '虾', '蔬菜', '青菜', '西红柿', '土豆', '鸡蛋'],
    '水果': ['苹果', '香蕉', '橙', '梨', '葡萄', '草莓', '西瓜', '芒果'],
    '粮油': ['米', '面', '油', '粮', '粉'],
    '调料': ['酱', '醋', '盐', '糖', '椒', '香料', '料酒'],
    '日用品': ['纸', '巾', '洗', '洁', '肥', '衣', '袜', '电池', '垃圾'],
    '医药': ['药', '膏', '贴', '片', '感冒', '体温'],
    '美妆': ['护肤', '化妆', '唇', '面膜', '香水']
  };

  // 每行对应图集中的五格。先匹配具体名称，避免洗衣液、衣架等被当作衣服。
  const itemSheets = {
    daily: [
      /牙刷/, /牙膏/, /牙线/, /漱口水|漱口液/, /剃须刀|刮胡刀|剃毛刀/,
      /洗发水|洗发露|洗发液|洗头膏|洗发膏|洗头水|护发素/, /沐浴|浴液|洗手液/, /肥皂|香皂|洗衣皂|手工皂/, /梳子|发梳|木梳|气垫梳/, /毛巾|浴巾|方巾/,
      /抽纸|面巾纸|餐巾纸|纸巾/, /卷纸|卷筒纸|卫生纸|厕纸|卷筒卫生纸/, /湿巾|湿纸巾|湿卫生纸|湿厕纸|湿手帕/, /卫生巾|护垫|姨妈巾|安睡裤/, /棉签|棉棒/,
      /洗衣液|洗衣粉|洗衣凝珠|柔顺剂|衣物清洁剂/, /洗洁精|洗碗液|洗涤灵|餐具洗涤剂/, /百洁布|洗碗海绵|海绵擦|洗碗棉/, /橡胶手套|乳胶手套|清洁手套|家务手套|洗碗手套|一次性手套/, /垃圾袋/,
      /扫把|扫帚|笤帚/, /拖把|拖布/, /马桶刷|厕所刷/, /抹布|擦桌布|清洁布|洗碗布/, /电池/
    ],
    wardrobe: [
      /t恤|短袖(?!衬)|体恤衫|汗衫|上衣|衣服|衣裳/, /衬衫|衬衣/, /毛衣|针织衫|羊毛衫|羊绒衫/, /羽绒服|棉服|棉衣|外套|夹克|大衣/, /卫衣|帽衫/,
      /牛仔裤|长裤|休闲裤|运动裤|西裤|裤子/, /短裤|中裤|牛仔短裤/, /半身裙|短裙|裙子|百褶裙/, /连衣裙|长裙|吊带裙/, /睡衣|睡裤|家居服/,
      /袜/, /内裤|底裤/, /内衣|文胸|胸罩/, /运动鞋|跑鞋|球鞋|板鞋|鞋子|帆布鞋|休闲鞋/, /拖鞋|凉拖/,
      /帽子|棒球帽|鸭舌帽|遮阳帽/, /围巾|围脖/, /手套/, /背包|双肩包|书包/, /雨伞|遮阳伞|折叠伞|太阳伞|^伞$/,
      /枕头|枕芯|枕套|乳胶枕/, /被子|棉被|被芯|被套|羽绒被|空调被|毛毯|毯子/, /衣架|衣撑|衣挂/, /床单|床笠|床垫|床罩/, /闹钟|闹铃/
    ]
  };
  // 每组按图集位置排列，竖线分隔别名。已保存的编号依赖格子顺序。
  const sheets = {
    daily: ['洗护清洁', '牙刷 牙膏 牙线 漱口水 剃须刀 洗发水 沐浴露 香皂 梳子 毛巾 抽纸 卫生纸 湿巾 卫生巾 棉签 洗衣液 洗洁精 百洁布 清洁手套 垃圾袋 扫把 拖把 马桶刷 抹布 电池'],
    wardrobe: ['衣物床品', '衣服 衬衫 毛衣 羽绒服 卫衣 牛仔裤 短裤 半身裙 连衣裙 睡衣 袜子 内裤 文胸 运动鞋 拖鞋 帽子 围巾 手套 背包 雨伞 枕头 被子 衣架 床单 闹钟'],
    veg: ['蔬菜', '番茄|西红柿|圣女果 黄瓜|青瓜 土豆|洋芋|马铃薯 胡萝卜|红萝卜 洋葱 西兰花|西蓝花 大白菜|白菜|娃娃菜 小白菜|青菜|上海青 菠菜 生菜 茄子 青椒|彩椒|甜椒 玉米 南瓜 红薯|地瓜|番薯 香菇|蘑菇 金针菇 莲藕|藕 白萝卜|萝卜 四季豆|豆角 大蒜|蒜头|蒜 生姜|姜 小葱|香葱|大葱|葱 香菜|芫荽 辣椒|小米辣'],
    fruit: ['水果饮品', '苹果 香蕉 橙子|橙|桔子|橘子 梨 葡萄|提子 草莓 蓝莓 西瓜 芒果 牛油果|鳄梨 桃子|水蜜桃|黄桃 樱桃|车厘子 菠萝|凤梨 猕猴桃|奇异果 柠檬 火龙果 荔枝 哈密瓜|甜瓜 西柚|柚子|葡萄柚 红枣|椰枣 牛奶|鲜奶 酸奶|优格 咖啡 茶叶|绿茶|红茶 矿泉水|纯净水|饮用水'],
    protein: ['肉蛋水产', '鸡胸肉|鸡胸 鸡翅 鸡腿 鸭肉|整鸭 排骨|猪肋排 五花肉|猪肉 里脊 肉末|肉馅|肉沫 牛排|牛肉 牛腩 羊排 羊肉卷|羊肉 培根 香肠|腊肠|火腿肠 火腿 鲜鱼|鱼 三文鱼|鲑鱼 虾 螃蟹|蟹 鱿鱼 蛤蜊|花甲 扇贝 鸡蛋|鸡子 豆腐 奶酪|芝士|起司'],
    pantry: ['粮油调味与零食', '生抽|酱油 老抽 蚝油 醋 料酒 食盐|盐 白糖|砂糖|方糖 胡椒|黑胡椒 辣椒酱|老干妈 香油|芝麻油 食用油|花生油|菜籽油|橄榄油|玉米油 番茄酱|西红柿酱 沙拉酱|蛋黄酱 蜂蜜 果酱|草莓酱|蓝莓酱 大米|糙米 面粉|小麦粉 挂面|面条|意面 燕麦|麦片 面包|吐司 泡面|方便面 薯片|土豆片 坚果|核桃|腰果 巧克力 可乐'],
    care: ['美妆医药', '面膜 面霜|保湿霜 精华 防晒霜|防晒 口红|唇膏 卸妆水|卸妆油 洗面奶|洁面 香水 眼影 睫毛膏 粉饼|粉底 腮红 指甲油 眼线笔 美妆蛋 创可贴|创口贴 体温计|温度计 口罩 眼药水|滴眼液 药片|感冒药 药膏|软膏 止咳糖浆|糖浆 纱布 碘伏|碘酒 胶囊'],
    home: ['厨房家居', '平底锅|炒锅|煎锅 汤锅|炖锅 饭碗|碗 盘子|餐盘 筷子 勺子|汤匙 叉子 菜刀 砧板|菜板 锅铲 保鲜膜 保鲜袋|密封袋 锡纸|铝箔 饭盒|便当盒|保鲜盒 玻璃杯|水杯 水壶 电饭煲|电饭锅 搅拌机|破壁机|榨汁机 保温杯 沥水篮|滤盆 消毒液 香薰|空气清新剂 除湿袋|除湿盒 驱蚊液|防蚊液|花露水 粘毛器|粘毛滚'],
    tools: ['数码文具', '充电器|充电头 数据线|充电线 耳机 充电宝|移动电源 插线板|排插|插排 手机|苹果手机 笔记本电脑|电脑 鼠标 键盘 U盘 圆珠笔|中性笔|钢笔|笔 铅笔 笔记本|记事本 剪刀 胶带 钥匙 收纳盒|收纳箱 尺子|直尺 橡皮擦|橡皮 胶棒|固体胶 订书机 回形针|曲别针 手电筒 灯泡 螺丝刀']
  };
  const gallery = Object.entries(sheets).flatMap(([sheet, [group, words]]) =>
    words.split(' ').map((word, index) => {
      const label = word.split('|')[0];
      const pattern = itemSheets[sheet]?.[index] || new RegExp(word, 'i');
      return { sheet, index, group, label, pattern, id: sheet + '-' + index };
    }));
  gallery.splice(gallery.findIndex(a=>a.label==='白萝卜'),0,
    {sheet:'yellow-carrot',single:true,group:'蔬菜',label:'黄萝卜',pattern:/黄萝卜|黄胡萝卜|黄色胡萝卜/,id:'yellow-carrot'});
  gallery.splice(gallery.findIndex(a=>a.label==='抽纸'),0,
    {sheet:'pocket-tissue',ext:'svg',single:true,group:'洗护清洁',label:'小包纸巾',pattern:/手帕纸|手帕巾|袖珍纸巾|小包纸巾|便携纸巾|迷你纸巾|口袋纸巾|随身纸巾|小纸巾|(?:小包|小袋|便携|迷你|随身|口袋|旅行|袖珍)(?:装|的|型|式|款|小包)*(?:面巾纸|纸巾|抽纸|餐巾纸)|纸巾小包/,id:'pocket-tissue'});
  // 复用早餐图集的格子，保持已有手选插画 ID 不变。
  const breakfast = [
    [5,'包子',/包子|小笼包|肉包|菜包|豆沙包|奶黄包|叉烧包|灌汤包|鲜肉包|素包/],
    [6,'生煎包',/生煎包|水煎包/],[7,'馒头',/馒头|馍馍/],[8,'花卷',/花卷/],
    [9,'烧麦',/烧麦|烧卖/],[10,'煎饺',/煎饺|锅贴/],[11,'水饺',/水饺|饺子|蒸饺|速冻饺|虾饺/],
    [12,'馄饨',/馄饨|云吞|抄手/],[15,'葱油饼',/葱油饼/],[17,'油条',/油条/],
    [18,'豆浆',/豆浆/,'饮料'],[19,'茶叶蛋',/茶叶蛋/,'蛋奶']
  ];
  for (const [index,label,pattern,category='粮油'] of breakfast) {
    gallery.push({id:'breakfast-'+index,recipeSheet:5,index,label,pattern,category,group:'早餐与面点'});
  }
  Object.assign(gallery.find(a=>a.label==='茶叶'),{
    sheet:'tea',single:true,category:'饮料',pattern:/茶叶|绿茶|红茶|乌龙茶|铁观音|普洱|龙井|白茶|茉莉花茶|碧螺春|大红袍|毛峰|黑茶/
  });
  function itemIllustration(name) {
    const text = (name || '').toLowerCase().replace(/\s+/g, '');
    if (!text) return null;
    let best = null, length = 0;
    for (const art of gallery) {
      const match = text.match(art.pattern);
      if (!match || match[0].length < length) continue;
      if (match[0].length === length && match.index === 0) continue;
      best = art;
      length = match[0].length;
    }
    return best;
  }

  function classifyByName(name) {
    const n = (name || '').toLowerCase().replace(/\s+/g,'');
    if (!n) return '其他';
    if (/速冻|冷冻|冰淇淋|雪糕|冰棍|水饺|饺子|汤圆/.test(n)) return '冷冻食品';
    if (/奶粉|尿不湿|纸尿裤|奶瓶/.test(n)) return '母婴';
    if (/果汁|汽水|气泡水|奶茶|饮料|酸奶饮品/.test(n)) return '饮料';
    if (/鸭蛋|鹌鹑蛋|鸡蛋|牛奶|酸奶|羊奶|奶酪/.test(n)) return '蛋奶';
    if (/竹笋|冬笋|春笋|芦笋|西葫芦|芹菜|油麦菜|豆芽|豌豆/.test(n)) return '蔬菜肉类';
    if (/榴莲|山竹|杨梅|龙眼|桂圆|百香果|石榴|枇杷|杨桃/.test(n)) return '水果';
    const art = itemIllustration(n);
    if (art?.category) return art.category;
    if (art) {
      const i = art.index;
      switch (art.sheet) {
        case 'fruit': return i < 20 ? '水果' : i < 22 ? '蛋奶' : '饮料';
        case 'protein': return i===22 || i===24 ? '蛋奶' : '蔬菜肉类';
        case 'yellow-carrot': case 'veg': return '蔬菜肉类';
        case 'pantry': return i===10 || (i>=15 && i<=20) ? '粮油' : i<15 ? '调料' : i===24 ? '饮料' : '零食';
        case 'care': return i<15 ? '美妆' : '医药';
        case 'wardrobe': return [18,19,22,24].includes(i) ? '日用品' : '衣物床品';
        case 'home': return i<20 ? '厨具' : '日用品';
        case 'tools': return '数码文具';
        case 'pocket-tissue': case 'daily': return '日用品';
      }
    }
    if (/护肤|化妆|爽肤水|乳液/.test(n)) return '美妆';
    if (/酱油|香油|料酒|酱|醋/.test(n)) return '调料';
    for (const cat in classifyHints) {
      if (classifyHints[cat].some(k => n.includes(k.toLowerCase()))) return cat;
    }
    return '其他';
  }

  function suggestAfterOpen(name) {
    if (!name) return null;
    const n = name.toLowerCase();
    for (const key in afterOpen) {
      if (n.includes(key.toLowerCase())) return afterOpen[key];
    }
    return null;
  }

  function categoryById(id) {
    return categories.find(c => c.id === id) || categories[categories.length - 1];
  }

  return { categories, afterOpen, units, locations, gallery, itemIllustration, classifyByName, suggestAfterOpen, categoryById };
})();
