/* 内置常识库：分类、默认保质期、开封后保质期、单位、位置预设
 * 仅作为录入时的智能默认值，用户可随时覆盖。 */
window.KB = (function () {
  // 分类：图标 / 末开封默认保质期(天, null=不默认) / 默认位置
  const legacy = [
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
  const units = ['个', '瓶', '袋', '盒', '包', '罐', '根', '条', '斤', '克', '千克', '升', '毫升', '卷', '支', '片', '双', '提', '件', '台', '只', '套', '本', '把', '枚', '块', '张', '箱', '颗', '杯'];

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
    tools: ['数码文具', '充电器|充电头 数据线|充电线 耳机 充电宝|移动电源 插线板|排插|插排 手机|苹果手机 笔记本电脑|电脑 鼠标 键盘 U盘 圆珠笔|中性笔 铅笔 笔记本|记事本 剪刀 胶带 钥匙 收纳盒|收纳箱 尺子|直尺 橡皮擦|橡皮 胶棒|固体胶 订书机 回形针|曲别针 手电筒 灯泡 螺丝刀']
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
  // 菜谱和物品共用同一张图，避免重复下载。
  const prepared = [
    [4,22,'披萨','比萨'],[4,23,'汉堡'],[4,24,'炸鸡'],
    [5,0,'小米粥'],[5,1,'皮蛋瘦肉粥'],[5,2,'燕麦粥'],[5,3,'南瓜粥'],[5,4,'八宝粥'],
    [5,13,'肠粉'],[5,14,'煎饼','煎饼果子'],[5,16,'鸡蛋饼'],[5,21,'三明治'],[5,22,'贝果'],[5,23,'可颂','牛角包'],[5,24,'松饼'],
    [7,0,'蛋糕','草莓蛋糕'],[7,1,'巧克力蛋糕'],[7,2,'芝士蛋糕'],[7,3,'提拉米苏'],[7,4,'蛋挞'],
    [7,5,'曲奇','饼干'],[7,6,'布丁'],[7,7,'冰淇淋','冰激凌|雪糕'],[7,8,'芒果西米露'],[7,9,'杨枝甘露'],
    [7,10,'银耳羹'],[7,11,'红豆汤'],[7,12,'绿豆汤'],[7,13,'汤圆','元宵'],[7,14,'芋圆'],
    [7,15,'香蕉奶昔'],[7,16,'草莓奶昔'],[7,17,'柠檬茶'],[7,18,'奶茶','珍珠奶茶'],[7,19,'抹茶拿铁'],
    [7,20,'拿铁'],[7,21,'美式咖啡'],[7,22,'果汁','橙汁'],[7,23,'西瓜汁'],[7,24,'热可可']
  ];
  for (const [recipeSheet,index,label,alias] of prepared) {
    const category = recipeSheet===7 ? (index>=15?'饮料':'零食') : (label==='炸鸡'?'蔬菜肉类':'粮油');
    gallery.push({id:'prepared-'+recipeSheet+'-'+index,recipeSheet,index,label,
      pattern:new RegExp(alias ? alias+'|'+label : label),category,group:recipeSheet===7?'甜品与饮品':'主食与小吃'});
  }

  // 每张图集按行读取 25 格；同格别名用竖线分开。
  const extraSheets = {
    camera: ['摄影与办公', [
      ['数码文具','相机|照相机|摄影机|数码相机|单反|微单|拍立得 相机电池|摄影机电池|单反电池|微单电池|相机备用电池 订书机|订书器|钉书机|订书钉机 卷笔刀|削笔刀|转笔刀|削笔器|刨笔刀 订书钉|订书针|钉书针|钉书钉 镜头|相机镜头 内存卡|存储卡|sd卡|tf卡 三脚架|相机支架 相机包|摄影包 相机充电器|相机电池充电器 镜头盖 相机背带|相机肩带 气吹|吹气球 读卡器 移动硬盘 长尾夹|燕尾夹 便签纸|便利贴|便签 胶带座 计算器 笔芯 打孔器 起钉器|拔钉器 放大镜 文件夹|文件袋 圆规']
    ]],
    essentials: ['家用小物', [
      ['日用品','针线盒|针线包|缝纫盒|针线套装 卷尺|钢卷尺|伸缩尺 镜子|化妆镜|梳妆镜|台镜 梳子|木梳|发梳|气垫梳|梳头梳'],
      ['数码文具','笔记本|记事本|手账本|日记本|笔记簿 笔|签字笔|水笔'],
      ['日用品','垃圾袋|垃圾桶袋|抽绳垃圾袋'],
      ['数码文具','鼠标|无线鼠标|蓝牙鼠标'],
      ['水果','红枣|干枣|大枣|椰枣|灰枣'],
      ['调料','红糖|黑糖|赤砂糖|红砂糖'],
      ['医药','酒精消毒液|消毒酒精|医用酒精|酒精喷雾|酒精消毒剂|酒精'],
      ['日用品','棉签|棉棒|棉花棒|棉花签'],
      ['厨具','饭盒|便当盒|餐盒|保鲜盒|便当箱'],
      ['日用品','软尺|皮尺|量衣尺 折叠镜|随身镜|小镜子|便携镜 缝纫线|棉线|线轴 别针|安全别针 顶针 针插|针垫 补丁贴|补衣贴'],
      ['数码文具','钢笔 荧光笔 修正带|涂改带 笔袋|文具盒 鼠标垫']
    ]],
    special: ['其他鲜食', [
      ['蔬菜肉类','荠菜 西洋菜 折耳根|鱼腥草 茴香 芦蒿 山葵 海螺 蛏子 海蜇 黄鳝|鳝鱼 泥鳅 墨鱼|乌贼 兔肉 鸽子肉|乳鸽 牛肚 猪肚 鸡心 猪心 鸡肝 鸭肝 牛肝 汤'],
      ['水果','水果'],
      ['蔬菜肉类','羊肉串 鹅肉']
    ]],
    greens: ['绿叶菜与根茎', [
      ['蔬菜肉类', '竹笋|春笋|冬笋|毛笋|鲜笋|雷笋 芦笋 茭白 莴笋|莴苣 山药 芋头|芋艿|香芋 冬瓜 苦瓜 丝瓜 西葫芦 卷心菜|包心菜|包菜|圆白菜|洋白菜 花菜|菜花|花椰菜 紫甘蓝 芹菜|西芹|水芹 韭菜 油麦菜 空心菜 芥蓝 茼蒿 秋葵 豆芽|绿豆芽|黄豆芽 荷兰豆 豌豆 毛豆 豇豆|长豆角']
    ]],
    plants: ['菌菇与鲜蔬', [
      ['蔬菜肉类', '木耳|黑木耳|云耳 银耳|白木耳 口蘑 平菇 杏鲍菇 茶树菇 海鲜菇 竹荪 白玉菇|白雪菇 蟹味菇 海带 紫菜 笋干 酸笋 魔芋 蒜苗|青蒜 蒜薹|蒜苔 豌豆苗|豆苗 菜心 荸荠|马蹄 紫薯 芥菜 苋菜 香椿 韭黄']
    ]],
    orchard: ['时令水果', [
      ['水果', '榴莲 山竹 龙眼|桂圆 杨梅 木瓜 椰子 柿子 杏 枇杷 杨桃 百香果 番石榴|芭乐 桑葚 石榴 莲雾 李子 青梅 无花果 树莓|覆盆子 人参果 鲜枣 车厘子 青提|阳光玫瑰 青苹果 橘子|柑橘|砂糖橘|沙糖桔']
    ]],
    grains: ['杂粮与坚果', [
      ['粮油', '小米 黑米 藜麦 薏米|薏仁 荞麦 黄豆 黑豆 红豆|赤小豆|红小豆 绿豆 鹰嘴豆 扁豆 蚕豆 芸豆|白芸豆'],
      ['零食', '花生|花生米|花生仁 杏仁 芝麻|黑芝麻|白芝麻 瓜子|葵花籽|葵瓜子 开心果 板栗|栗子 榛子 夏威夷果 核桃 腰果 松子 碧根果']
    ]],
    market: ['肉蛋与豆制品', [
      ['蛋奶', '鸭蛋 鹌鹑蛋 皮蛋|松花蛋 咸鸭蛋 蛋黄|咸蛋黄'],
      ['蔬菜肉类', '鸡爪|凤爪 猪蹄|猪脚 猪肝 鸭血|猪血 鸡胗 牡蛎|生蚝 鲍鱼 章鱼 海参 贻贝|青口贝|青口 腊肉 午餐肉 肉松 肉丸|牛肉丸|猪肉丸|肉圆 蟹棒 千张|豆皮|豆腐皮|百叶 腐竹 油面筋 豆干|豆腐干|香干 鱼丸']
    ]],
    kitchen: ['厨房常备', [
      ['蛋奶', '黄油|牛油 奶油|淡奶油 奶粉'],
      ['饮料', '椰汁|椰奶 啤酒'],
      ['调料', '花椒|麻椒 八角|大料 芝麻酱|麻酱 豆瓣酱|郫县豆瓣 腐乳'],
      ['粮油', '粉丝 粉条|红薯粉条 米粉|米线 年糕 粽子'],
      ['调料', '榨菜 酸菜 泡菜|辣白菜 咸菜'],
      ['粮油', '凉皮'],
      ['零食', '薯条 春卷 月饼 麻花 甜甜圈']
    ]],
    clean: ['家务清洁', [
      ['日用品', '洗手液 护发素|发膜 洗衣凝珠 洗衣粉 柔顺剂 洁厕灵|洁厕剂|洁厕液|洁厕宝 玻璃清洁剂|玻璃水 油污净|油烟净|油污清洁剂 漂白水|漂白剂|漂白液 管道疏通剂|下水道疏通剂 洗衣袋|洗衣网 晾衣夹|衣夹 洗碗刷|锅刷 钢丝球|清洁球 马桶垫 地垫|脚垫 脸盆 水桶 垃圾桶 簸箕 鸡毛掸子 除尘纸 鞋刷 肥皂盒 纸巾盒']
    ]],
    personal: ['个人护理', [
      ['美妆', '护手霜 身体乳|润肤乳 爽肤水|化妆水|柔肤水 眼霜'],
      ['日用品', '卸妆棉|化妆棉 洗脸巾 浴巾 浴帽 发夹 发圈|皮筋|头绳 吹风机|电吹风 指甲剪|指甲刀'],
      ['美妆', '眉笔 眉夹 化妆刷'],
      ['日用品', '隐形眼镜 护理液|隐形眼镜护理液 电动牙刷 牙刷头|电动牙刷头|替换刷头 冲牙器|水牙线 暖宝宝|暖贴 热水袋 棉柔巾'],
      ['母婴', '纸尿裤|尿不湿|拉拉裤 奶瓶']
    ]],
    staples: ['主食与饮料', [
      ['粮油', '白米饭|米饭 白粥|大米粥|稀饭 杂粮饭 烧饼 发糕 烙饼 馕 法棍 豆沙|红豆沙|绿豆沙'],
      ['零食', '蛋黄酥 蛋卷'],
      ['饮料', '纯净水|白开水 酸梅汤 雪碧|汽水 乳酸菌饮料 运动饮料'],
      ['粮油', '菜籽油 糯米 高粱 大麦 亚麻籽 奇亚籽 青豆'],
      ['零食', '巴旦木'],
      ['蔬菜肉类', '鹌鹑']
    ]],
    house: ['居家用品', [
      ['日用品', '牙线棒 漱口杯|牙杯|刷牙杯 电动剃须刀 刮胡泡|剃须泡沫|剃须膏 浴球|沐浴球 搓澡巾 护垫 棉条|卫生棉条 婴儿湿巾 驱蚊喷雾'],
      ['厨具', '保鲜盖'],
      ['日用品', '厨房纸|厨房用纸|厨房纸巾'],
      ['厨具', '油纸|烘焙纸|烘焙油纸 一次性纸杯|纸杯 吸管 一次性筷子 刷锅海绵|刷碗海绵 砧板架 削皮刀|刨皮刀 开瓶器 电子秤|体重秤|厨房秤'],
      ['日用品', '雨衣 充电宝线 纽扣电池 小夜灯']
    ]]
  };
  for (const [sheet,[group,sections]] of Object.entries(extraSheets)) {
    let index=0;
    for (const [category,words] of sections) for (const word of words.split(' ')) {
      const names = word.split('|');
      const old = gallery.findIndex(art=>art.label===names[0]);
      const id = old<0 ? sheet+'-'+index : gallery.splice(old,1)[0].id;
      gallery.push({sheet,index:index++,group,label:names[0],category,id,
        pattern:new RegExp(names.sort((a,b)=>b.length-a.length).join('|'))});
    }
  }

  gallery.splice(gallery.findIndex(a=>a.label==='运动饮料')+1,0,...[
    ['王老吉',/王老吉|绿色盒装王老吉|凉茶|wanglaoji/],
    ['娃哈哈AD钙奶',/娃哈哈ad钙奶|ad钙奶|^娃哈哈$|wahaha/],
    ['统一阿萨姆奶茶',/统一(?:晴蓝)?阿萨姆奶茶|阿萨姆奶茶|阿萨姆|assam/],
  ].map(([label,pattern],index)=>({
    id:'drinks-'+index,sheet:['wanglaoji','wahaha-ad','assam'][index],single:true,label,pattern,category:'饮料',group:'主食与饮料'
  })));
  const layouts = {
    食品饮食:'蔬菜菌菇🥬 肉禽🥩 水产海鲜🦐 水果🍎 蛋奶豆制品🥚 粮油主食🍚 调料🧂 零食🍪 饮料🥤 速冻食品🧊',
    居家生活:'家庭清洁🧹 纸品卫生🧻 家居用品🏠 收纳用品🧺 厨具餐具🍳 五金工具🔧',
    个护健康:'个人护理🪥 美妆护肤💄 医药健康💊',
    衣物家纺:'衣物👕 鞋包配饰👟 家纺床品🛏',
    学习办公:'书籍📚 文具本册📓 证件资料📄 办公用品📎',
    兴趣收藏:'收藏纪念🎁 装饰摆件🧸 桌游娱乐🎲 手工创作🎨 运动户外🏸',
    数码电器:'数码设备📱 电子配件🔌 家用电器🔋 摄影器材📷',
    其他:'会员与权益🎫 待分类❔ 其他物品📦'
  };
  const groups=Object.keys(layouts);
  const legacyIds={
    蔬菜菌菇:'蔬菜肉类',肉禽:'蔬菜肉类',水产海鲜:'蔬菜肉类',蛋奶豆制品:'蛋奶',粮油主食:'粮油',速冻食品:'冷冻食品',
    个人护理:'日用品',家庭清洁:'日用品',纸品卫生:'日用品',家居用品:'日用品',厨具餐具:'厨具',
    美妆护肤:'美妆',医药健康:'医药',衣物:'衣物床品',鞋包配饰:'衣物床品',家纺床品:'衣物床品',
    数码设备:'数码文具',电子配件:'数码文具',摄影器材:'数码文具',文具本册:'数码文具',办公用品:'数码文具',
    其他物品:'其他'
  };
  const categories=groups.flatMap(group=>layouts[group].split(' ').map(token=>{
    const id=token.match(/^[一-鿿]+/)[0],icon=token.slice(id.length);
    const base=legacy.find(c=>c.id===(legacyIds[id]||id));
    return {shelf:null,loc:'',...base,id,icon,group};
  }));
  const groupOf=id=>categories.find(c=>c.id===id)?.group||'其他';
  const special=[
    ['收藏纪念',/冰箱贴|明信片|纪念品|徽章|票根|盲盒|潮玩|纪念币/],
    ['桌游娱乐',/剧本杀|桌游|扑克|拼图|卡牌|棋牌/],
    ['装饰摆件',/摆件|装饰画|毛绒|玩偶|花瓶|香薰/],
    ['书籍',/书籍|图书|小说|读物|教科书|漫画|绘本|杂志|教材|工具书|^书$/],
    ['证件资料',/合同|证件|护照|身份证|保修卡|发票|档案|说明书/],
    ['运动户外',/瑜伽|帐篷|哑铃|跳绳|球拍|露营/],
    ['手工创作',/画笔|画布|水彩|颜料|手工材料|毛线/],
    ['收纳用品',/收纳|整理箱|压缩袋|分隔盒|置物架|挂钩|衣架/],
    ['摄影器材',/相机|镜头|摄影|三脚架|气吹|微单|单反/],
    ['五金工具',/螺丝|卷尺|工具箱|扳手|电钻|钳子|锤子|手电筒|灯泡/],
    ['家用电器',/吹风机|电饭煲|搅拌机|电子秤|洗衣机|空调机|电磁炉|小夜灯|微波炉|^冰箱$|电视机/],
    ['数码设备',/笔记本电脑|笔电|手机$|平板电脑|电脑$|电子书/],
    ['电子配件',/电池|充电|耳机|插线板|键盘|鼠标|数据线|内存卡|读卡器|硬盘|u盘/i],
    ['文具本册',/笔记本|手账|手帐|便签|笔芯|笔袋|笔$|橡皮|修正带|卷笔刀|圆规|尺子/],
    ['办公用品',/文件夹|订书|起钉|回形针|长尾夹|打孔器|计算器|胶带|胶棒|剪刀/],
    ['鞋包配饰',/行李箱|旅行箱|背包|手提包|帽子|围巾|拖鞋|运动鞋|手套$|项链|耳环|鞋子/],
    ['家纺床品',/枕头|枕套|床单|被子|被套|毛毯|床垫/],
    ['家庭清洁',/刷锅海绵|洗洁精|洗碗|清洁|扫把|拖把|马桶刷|抹布|百洁布|垃圾袋|消毒液|洗衣|柔顺剂|洁厕|油污|漂白|疏通|钢丝球|簸箕|掸子|除尘|鞋刷|粘毛器/],
    ['纸品卫生',/纸巾$|抽纸|卫生纸|湿巾|卫生巾|护垫|棉条|厨房纸|柔巾|洗脸巾/],
    ['个人护理',/牙刷|牙膏|牙线|冲牙|漱口|剃须|刮胡|洗发|护发|沐浴|香皂|毛巾|浴巾|浴帽|浴球|搓澡|梳子|洗手液|隐形眼镜|护理液|指甲剪|棉签|发夹|发圈/],
    ['美妆护肤',/卸妆棉|洗面奶/],
    ['家居用品',/钥匙|雨伞|雨衣|闹钟|针线盒|晾衣夹|纸巾盒|地垫|脸盆|水桶|垃圾桶|除湿|驱蚊/]
  ];
  const fresh=n=>/菇|菌/.test(n)?'蔬菜菌菇':/豆腐|千张|腐竹|豆干|豆皮|豆制品|豆浆粉/.test(n)?'蛋奶豆制品':
    /鱼|虾|蟹(?!味菇)|蛤|贝|牡蛎|鲍|章鱼|海参|海鲜|水产|生蚝/.test(n)?'水产海鲜':
    /肉|猪|牛(?!蒡)|羊(?!肚菌)|鸡(?!毛菜|腿菇|枞)|鸭|鹅|排骨|里脊|培根|香肠|火腿|鹌鹑|腊肠/.test(n)?'肉禽':'蔬菜菌菇';
  const membership=/会员|权益卡|充值卡|礼品卡|储值卡|次卡|月卡|季卡|年卡|订阅|^(优酷|爱奇艺|腾讯视频|芒果TV).*VIP/i;
  function classifyByName(name){
    const n=String(name||'').replace(/\s+/g,'');
    if(membership.test(n))return '会员与权益';
    const old=legacyClassify(n);
    const art=itemIllustration(n);
    if(art?.sheet==='leisure') return art.category;
    if(/眉笔|眼线笔|唇笔/.test(n))return '美妆护肤';
    if(/清洁手套/.test(n))return '家庭清洁';
    if(/鸡腿菇|鸡枞菌/.test(n))return '蔬菜菌菇';
    const match=special.find(([,re])=>re.test(n))||
      (art&&special.find(([,re])=>re.test(art.label)));
    if(match)return match[0];
    if(old==='冷冻食品'&&/冷冻|速冻/.test(n)&&!/冰淇淋|雪糕|冰棍|饺|汤圆|馄饨/.test(n)){
      const base=classifyByName(n.replace(/冷冻|速冻/g,''));
      if(['蔬菜菌菇','肉禽','水产海鲜','水果','蛋奶豆制品'].includes(base))return base;
    }
    if(old==='蔬菜肉类'||(old==='其他'&&/豆腐|肉|海鲜|鱼|虾|鸡胸|排骨/.test(n)))return fresh(art?.label||n);
    return ({母婴:'其他物品',其他:'待分类',日用品:'家居用品',数码文具:'办公用品',衣物床品:'衣物'})[old]||
      categories.find(c=>legacyIds[c.id]===old)?.id||old;
  }
  // Resolve historical IDs on read. Leave original database rows intact until edited.
  function resolveCategory(id,name){
    if(!id)return '待分类';
    if(!legacy.some(c=>c.id===id)||categories.some(c=>c.id===id))return id;
    if(id==='其他')return '其他物品';
    if(id==='母婴')return '其他物品';
    const chosen=classifyByName(name);
    if(id==='蔬菜肉类')return ['肉禽','水产海鲜','蛋奶豆制品','蔬菜菌菇'].includes(chosen)?chosen:fresh(name||'');
    if(['日用品','衣物床品','数码文具','厨具'].includes(id)&&chosen!=='待分类'&&groupOf(chosen)!=='食品饮食')return chosen;
    return categories.find(c=>legacyIds[c.id]===id)?.id||'其他物品';
  }
  const normalize=row=>({...row,category:resolveCategory(row.category,row.name||row.itemName)});
  [
    ['冰箱贴','收藏纪念',/冰箱贴|冰箱磁贴/],['书籍','书籍',/书籍|图书|小说|教材|绘本|工具书|^书$/],
    ['小摆件','装饰摆件',/摆件|摆饰/],['剧本杀','桌游娱乐',/剧本杀|桌游/],
    ['收纳筐','收纳用品',/收纳[筐篮]/],['收纳袋','收纳用品',/收纳袋|压缩袋/],
    ['合同','证件资料',/合同|档案|协议书/],['护照','证件资料',/护照/],
    ['扑克牌','桌游娱乐',/扑克|卡牌/],['拼图','桌游娱乐',/拼图/],
    ['毛绒玩具','装饰摆件',/毛绒|玩偶/],['装饰画','装饰摆件',/装饰画|挂画/],
    ['水彩画具','手工创作',/画笔|水彩|颜料/],['瑜伽垫','运动户外',/瑜伽垫/],
    ['行李箱','鞋包配饰',/行李箱|旅行箱/],['工具箱','五金工具',/工具箱/]
  ].forEach(([label,category,pattern],index)=>gallery.push({
    label,category,pattern,index,grid:4,sheet:'leisure',id:'leisure-'+index,group:groupOf(category)
  }));
  const exactArt = new Map(gallery.map(a=>[a.label,a]));
  // 单字和宽泛名称只作整词匹配，避免“水”抢占“洗发水”等名称。
  const aliases = {
    鸡蛋:'蛋 蛋白',鸡腿:'鸡 鸡肉',五花肉:'肉',鸭肉:'鸭 鸭胸',鹅肉:'鹅',
    矿泉水:'水',茶叶:'茶',白糖:'糖',白米饭:'饭',白粥:'粥',食用油:'植物油',
    花生:'花生碎',豆瓣酱:'豆瓣',大麦:'黑麦',小白菜:'油菜',青椒:'青辣椒',
    马桶刷:'洁厕刷',抽纸:'纸抽',纸巾盒:'抽纸盒',垃圾袋:'垃圾桶袋',
    牙刷头:'替换牙刷头',洗洁精:'洗碗精',卷心菜:'圆包菜'
  };
  for (const [label,names] of Object.entries(aliases)) {
    for (const name of names.split(' ')) exactArt.set(name,exactArt.get(label));
  }
  function itemIllustration(name) {
    const text = (name || '').toLowerCase().replace(/\s+/g, '');
    if(membership.test(text))return exactArt.get('合同');
    if (!text) return null;
    if (/笔记本电脑|笔电/.test(text)) return exactArt.get('笔记本电脑');
    if (/相机.*电池.*充电/.test(text)) return exactArt.get('相机充电器');
    if (/(相机|单反|微单|摄影机).*电池/.test(text)) return exactArt.get('相机电池');
    if (exactArt.get(text)) return exactArt.get(text);
    const plain = text.replace(/^(?:新鲜|有机|冷冻|速冻|散装|袋装|进口|国产|冻|鲜)+/,'');
    if (plain.length>1 && exactArt.has(plain)) return exactArt.get(plain);
    if (/小米(?:手机|充电|耳机|手环|电视|电池|插线板)/.test(text)) return itemIllustration(text.slice(2));
    let best = null, length = 0;
    for (const art of gallery) {
      const match = text.match(art.pattern);
      if (!match || match[0].length < length) continue;
      if (match[0].length === length && best?.category && !art.category) continue;
      if (match[0].length === length && match.index === 0 && !extraSheets[art.sheet]) continue;
      best = art;
      length = match[0].length;
    }
    return best;
  }

  function legacyClassify(name) {
    const n = (name || '').toLowerCase().replace(/\s+/g,'');
    if (!n) return '其他';
    if (/速冻|冷冻|冰淇淋|雪糕|冰棍|水饺|饺子|汤圆/.test(n)) return '冷冻食品';
    if (/婴儿奶粉|婴幼儿奶粉|配方奶粉|尿不湿|纸尿裤|奶瓶/.test(n)) return '母婴';
    if (/果汁|汽水|气泡水|奶茶|饮料|酸奶饮品/.test(n)) return '饮料';
    const art = itemIllustration(n);
    if (art?.category) return art.category;
    if (/鸭蛋|鹌鹑蛋|鸡蛋|牛奶|酸奶|羊奶|奶酪/.test(n)) return '蛋奶';
    if (/竹笋|冬笋|春笋|芦笋|西葫芦|芹菜|油麦菜|豆芽|豌豆/.test(n)) return '蔬菜肉类';
    if (/榴莲|山竹|杨梅|龙眼|桂圆|百香果|石榴|枇杷|杨桃/.test(n)) return '水果';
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

  const types=['消耗品','耐用品','收藏品','收纳容器','阅读娱乐','重要资料'];
  function typeOf(it){
    if(types.includes(it.itemType))return it.itemType;
    const cat=resolveCategory(it.category,it.name);
    if(cat==='收纳用品'&&/盒|筐|箱|袋|篮|柜|罐|桶|包/.test(it.name))return '收纳容器';
    if(['收藏纪念','装饰摆件'].includes(cat))return '收藏品';
    if(['书籍','桌游娱乐'].includes(cat))return '阅读娱乐';
    if(cat==='证件资料'||cat==='会员与权益')return '重要资料';
    if(['数码电器','衣物家纺','学习办公','兴趣收藏'].includes(groupOf(cat))||
        ['收纳用品','五金工具','厨具餐具','家居用品'].includes(cat)||
        /电动牙刷$|吹风机|卷尺|体温计|指甲剪|水杯|脸盆|扫把|拖把/.test(it.name))return '耐用品';
    return '消耗品';
  }
  const containerPath=box=>[box.location,box.name].filter(Boolean).join('-');
  // Called inside the same IndexedDB transaction as the original edits.
  // Only explicit parent IDs create links. Textually identical paths stay independent.
  function cascade(items,changes){
    const prior=new Map(items.map(i=>[i.id,i])),next=new Map(prior),edits=new Map();
    for(const c of changes){
      if(c.store!=='items')continue;
      let row=c.put||c.add;
      // A finished batch retains its last known path, not a live link.
      if(row?.containerId&&Number(row.quantity)===0){
        row={...row,containerId:''};
        c[c.put?'put':'add']=row;
      }
      if(c.clear)next.clear();
      else if(row){next.set(row.id,row);edits.set(row.id,c);}
      else next.delete(c.remove);
    }
    const active=new Set(),done=new Set(),extra=[];
    function resolve(row){
      if(!row.containerId||done.has(row.id))return row;
      if(active.has(row.id))throw Error('容器不能放入自身或下级容器');
      active.add(row.id);
      const parent=next.get(row.containerId);
      if(!parent||typeOf(parent)!=='收纳容器'||Number(parent.quantity)!==1)
        throw Error('请先移出容器内的物品，关联容器须单独登记为 1 件');
      const location=containerPath(resolve(parent));
      if(location!==row.location){
        const edit=edits.get(row.id);
        row={...row,location,updatedAt:Date.now()};
        next.set(row.id,row);
        if(edit)edit[edit.add?'add':'put']=row;
        else extra.push({store:'items',put:row,expect:prior.get(row.id)});
      }
      active.delete(row.id);done.add(row.id);
      return row;
    }
    for(const row of next.values())resolve(row);
    return changes.concat(extra);
  }
  return { types,typeOf,containerPath,cascade,groups,groupOf,legacyIds,normalize,resolveCategory,legacyClassify,categories, afterOpen, units, locations, gallery, itemIllustration, classifyByName, suggestAfterOpen, categoryById };
})();
