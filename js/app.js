/* 小满 · 家用库存助手 —— 主逻辑 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const KB = window.KB, DB = window.DB;

  // ---------- 全局状态 ----------
  const state = {
    items: [],
    shopping: [],
    events: [],
    recipes: [],
    nutrition: [],
    nutritionProfile: { gender: '女', age: 30, height: 165, weight: 55, goal: '维持' },
    settings: { advanceDays: 3, theme: 'light', notify: true, members: ['我'], member: '我', autoCal: false, recipeProxy: '' },
    filter: { cat: '全部', member: '全部', q: '', status: '' },
    recFilter: '',
    editingId: null
  };
  let calDirty = false;

  // ---------- 日期工具 ----------
  function localDate(d) {
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
  }
  const todayStr = () => localDate(new Date());
  function addDays(str, n) {
    const d = new Date(str + 'T00:00:00');
    d.setDate(d.getDate() + n);
    return localDate(d);
  }
  function daysLeft(str) {
    if (!str) return null;
    const a = new Date(todayStr() + 'T00:00:00');
    const b = new Date(str + 'T00:00:00');
    return Math.round((b - a) / 86400000);
  }
  function fmtDate(str) { return str || '—'; }

  // ---------- 预警引擎 ----------
  function needsRestock(it) {
    if (it.restock === 'off') return false;
    return it.restock === 'on' || ['日用品','家庭清洁','个人护理','纸品卫生'].includes(it.category) || (!it.restock && Number(it.lowThreshold)>0);
  }
  function updateRestockField() {
    const enabled = needsRestock({restock:$('item-restock').value,category:$('item-cat').value});
    $('low-field').hidden = !enabled;
    $('item-low').disabled = !enabled;
  }
  const defaultWindows={蔬菜肉类:2,水果:2,蛋奶:3,饮料:7,零食:7,冷冻食品:14,调料:30,粮油:30,日用品:60,美妆:90};
  function alertDays(category) {
    const s=state.settings;
    const days=s.categoryDays?.[category];
    return s.useCategoryDays && Number.isInteger(days) && days>=0 && days<=365 ? days : Number(s.advanceDays);
  }
  function renderWindows() {
    const s=state.settings;
    $('expiry-enabled').checked=s.useCategoryDays;
    $('expiry-options').hidden=!s.useCategoryDays;
    $('expiry-days').replaceChildren(...KB.categories.map(({id})=>{
      const row=document.createElement('label');
      row.className='row';
      const field=document.createElement('input');
      field.type='number'; field.min=0; field.max=365;
      field.placeholder=s.advanceDays;
      field.value=Object.hasOwn(s.categoryDays,id)?s.categoryDays[id]:'';
      field.onchange=()=>{
        if (!field.checkValidity()) { field.reportValidity(); return; }
        if (field.value==='') delete s.categoryDays[id];
        else s.categoryDays={...s.categoryDays,[id]:field.valueAsNumber};
        saveSetting('categoryDays',s.categoryDays);
      };
      row.append(id,field,'天');
      return row;
    }));
  }
  function effectiveExpiry(it) {
    const afterOpen=it.openDate && it.shelfAfterOpen ? addDays(it.openDate,Number(it.shelfAfterOpen)) : '';
    return [afterOpen,it.expiryDate].filter(Boolean).sort()[0] || '';
  }
  function statusOf(it) {
    const lowThreshold = (it.lowThreshold === '' || it.lowThreshold == null) ? null : Number(it.lowThreshold);
    let stockLow = needsRestock(it) && Number(it.quantity) <= (lowThreshold ?? 0);
    if (stockLow && it.name) {
      let available=Number(it.quantity);
      for(const other of state.items) {
        if(other===it || (it.id && other.id===it.id) || other.quantity<=0 || other.name!==it.name ||
           other.category!==it.category || other.unit!==it.unit || other.member!==it.member) continue;
        if(daysLeft(effectiveExpiry(other))<0) continue;
        available+=Number(other.quantity);
        if(available>(lowThreshold??0)){stockLow=false;break;}
      }
    }
    const eff=effectiveExpiry(it);
    const d = it.quantity > 0 ? daysLeft(eff) : null;
    const expired = d != null && d < 0;
    const expiring = d != null && d >= 0 && d <= alertDays(it.category);
    const opened = !!it.openDate;
    let primary = 'ok';
    if (expired) primary = 'expired';
    else if (expiring) primary = 'expiring';
    else if (stockLow) primary = 'low';
    return { stockLow, expired, expiring, opened, eff, expiryDays: d, primary };
  }

  // ---------- 初始化 ----------
  async function init() {
    function reloadPreview(img) {
      const url=new URL(img.src);
      url.searchParams.set('retry',Date.now());
      img.src=url.href;
    }
    document.addEventListener('error', e=>{
      const img = e.target;
      if (!img.matches?.('img.item-sprite')) return;
      img.parentElement.classList.add('unavailable');
      if (!img.dataset.retried && navigator.onLine) {
        img.dataset.retried = '1';
        setTimeout(()=>{ if (img.isConnected) reloadPreview(img); },2000);
      }
    },true);
    document.addEventListener('load', e=>{
      const img=e.target;
      if (!img.matches?.('img.item-sprite')) return;
      const frame=img.parentElement;
      if (!frame) return;
      frame.classList.remove('unavailable');
      // 内置浏览器使用独立画布显示单格，避免依赖超大图片的定位及裁剪。
      if (navigator.serviceWorker?.controller || img.loading==='lazy') return;
      const tile=document.createElement('canvas');
      tile.width=tile.height=144;
      const ctx=tile.getContext('2d');
      if(!ctx) return;
      const grid=Number(img.dataset.grid)||5;
      const w=img.naturalWidth/grid,h=img.naturalHeight/grid;
      ctx.drawImage(img,-parseFloat(img.style.left)*w/100,-parseFloat(img.style.top)*h/100,w,h,0,0,144,144);
      tile.setAttribute('role','img');tile.setAttribute('aria-label',img.alt);
      img.replaceWith(tile);
    },true);
    window.addEventListener('online',()=>{
      document.querySelectorAll('.unavailable img.item-sprite').forEach(reloadPreview);
    });
    await DB.open();
    state.settings.personal = await DB.getSetting('personal') || { aliases:[], categories:[], locations:[] };
    applyPersonal();
    // 读取设置
    const adv = await DB.getSetting('advanceDays');
    const theme = await DB.getSetting('theme');
    const notify = await DB.getSetting('notify');
    const members = await DB.getSetting('members');
    const member = await DB.getSetting('member');
    if (adv != null) state.settings.advanceDays = adv;
    state.settings.categoryDays=(await DB.getSetting('categoryDays')) ?? {...defaultWindows};
    migrateReminderDays(state.settings.categoryDays);
    state.settings.useCategoryDays=(await DB.getSetting('useCategoryDays')) ?? (adv==null);
    if (theme) state.settings.theme = theme;
    if (notify != null) state.settings.notify = notify;
    if (Array.isArray(members)) state.settings.members = members;
    if (member) state.settings.member = member;
    const autoCal = await DB.getSetting('autoCal');
    if (autoCal != null) state.settings.autoCal = autoCal;
    const proxy = await DB.getSetting('recipeProxy');
    if (proxy != null) state.settings.recipeProxy = proxy;

    state.items = await DB.getAllItems(); markCalDirty();

    state.shopping = await DB.getAllShopping();
    state.events = await DB.getAllEvents();
    state.recipes = await DB.getAllRecipes();
    if (!(await DB.getSetting('seededLib'))) {
      await seedRecipes();
      await DB.putSetting('seededLib', true);
      state.recipes = await DB.getAllRecipes();
    }

    // 营养目标与记录
    const prof = await DB.getSetting('nutritionProfile');
    if (prof) Object.assign(state.nutritionProfile, prof);
    state.nutrition = await loadNutrition();


    applyTheme();
    buildCategoryFilter();
    buildCatSelect();
    buildLocationSelect();
    buildUnitSelect();
    buildMemberSelect();
    buildMemberFilter();
    buildStatusChips();

    // 底部导航
    document.querySelectorAll('.nav-btn').forEach(b => b.addEventListener('click', () => { if (b.dataset.view) showView(b.dataset.view,true); }));
    const top=$('page-top');
    window.addEventListener('scroll',()=>{top.hidden=window.scrollY<window.innerHeight;},{passive:true});
    top.onclick=()=>window.scrollTo(0,0);
    $('more-recipes').onclick=()=>{recipeLimit+=24;renderRecipes();};
    $('check-storage').onclick=inspectStorage;
    $('fab-add').addEventListener('click', () => openItemSheet(null));
    $('item-next').onclick=()=>{
      const f=$('item-form');
      if(f.reportValidity())onItemSubmit({preventDefault(){}},true);
    };
    $('btn-voice').addEventListener('click', voiceInput);
    $('btn-batch').addEventListener('click', () => showSheet('sheet-batch', true));
    $('btn-photo').addEventListener('click', () => $('file-photo').click());
    $('file-photo').addEventListener('change', onPhotoPicked);
    $('item-name').addEventListener('input', e => {
      const f = $('item-form');
      const prev = lastItem(e.target.value);
      if (!f.dataset.categoryLocked) $('item-cat').value = prev?.category || KB.classifyByName(e.target.value);
      if (!f.dataset.unitLocked) $('item-unit').value = prev?.unit || ($('item-cat').value==='会员与权益'?'张':'个');
      suggestLocation();
      if (!state.editingId && !f.dataset.artChosen && !f.dataset.photo) {
        f.dataset.art = remembered('item', e.target.value) || '';
      }
      previewArt();
    });
    let gesture;
    bindStockShortcuts();
    bindDisplay();
    bindAssets();
    $('show-item-options').onclick=()=>{
      $('item-form').dataset.allOptions='1';
      itemFields($('item-cat').value,$('item-name').value);
    };
    bindInventoryBook();
    $('space-insight').ontoggle=renderSpaceInsight;
    $('items-list').addEventListener('touchstart',e=>{
      const t=e.touches[0];
      gesture=e.touches.length===1?{card:e.target.closest('.card'),x:t.clientX,y:t.clientY}:null;
    },{passive:true});
    $('items-list').addEventListener('touchend',e=>{
      if(!gesture?.card || $('batch-tools').open) return;
      const t=e.changedTouches[0],dx=t.clientX-gesture.x;
      if(Math.abs(dx)>52 && Math.abs(t.clientY-gesture.y)<30) {
        const card=gesture.card;
        if(card.classList.contains('expanded') && dx>0) toggleActions(card,false);
        else (card.querySelector(dx<0?'[data-act=use]':'[data-act=edit]') || card.querySelector('[data-act=more]')).click();
      }
      gesture=null;
    },{passive:true});
    $('item-unit').onchange = ()=>{ $('item-form').dataset.unitLocked='1';syncLimit(); };
    $('item-restock').onchange = updateRestockField;
    $('item-cat').onchange = () => {
      $('item-form').dataset.categoryLocked = '1';
      suggestLocation();
      previewArt();
    };
    $('loc-choice').onchange = e => {
      $('item-form').dataset.locationLocked = '1';
      setLocation(e.target.value);
      e.target.selectedIndex = 0;
    };
    $('item-loc').addEventListener('input',()=>{$('item-container').value='';requestAnimationFrame(sizeLocation);});
    $('item-loc').oninput = () => { $('item-loc').value=$('item-loc').value.replace(/[\r\n]/g,''); $('place-hint').hidden=true; syncEntry($('item-loc').value); $('item-form').dataset.locationLocked = '1'; };
    syncEntry = Spaces.picker($('space-entry'), value=>{
      $('item-form').dataset.locationLocked='1';
      setLocation(value);
    });
    function filterSpace(value) {
      unassigned=false;
      spacePath=value;
      $('filter-location').value='';
      renderItems();
    }
    syncFilter = Spaces.picker($('space-filter'),filterSpace);
    $('find-map').onclick=()=>{
      $('map-alert').checked=false;
      renderItems();
      $('space-map').open=true;
      $('home-map').classList.remove('large');
      $('map-zoom').textContent='放大插画';
      $('space-map').scrollIntoView({block:'start'});
    };
    Spaces.bindMap($('home-map'),value=>openMappedSpace(value,true));
    $('fridge').ontoggle=()=>{if ($('fridge').open) $('space-map').open=false;};
    $('space-map').ontoggle=()=>{
      if ($('space-map').open) { $('fridge').open=false; $('cabinet').open=false; }
    };
    $('cabinet').ontoggle=()=>{if ($('cabinet').open) $('space-map').open=false;};
    $('map-count').onchange=$('map-alert').onchange=renderItems;
    function leaveSpace(showMap) {
      $('home-map').classList.remove('large');
      $('map-zoom').textContent='放大插画';
      $('map-alert').checked=false;
      jumpToSpace('');
      $('space-map').open=showMap;
      $('space-map').querySelector('summary').focus({preventScroll:true});
    }
    $('back-map').onclick=()=>leaveSpace(true);
    $('leave-space').onclick=()=>leaveSpace(false);
    function updateExit() {
      $('space-exit').hidden=!spacePath && !$('fridge').open && !$('cabinet').open;
    }
    for (const id of ['fridge','cabinet']) $(id).addEventListener('toggle',updateExit);
    $('map-zoom').onclick=()=>{
      const large=$('home-map').classList.toggle('large');
      $('map-zoom').textContent=large?'缩小插画':'放大插画';
    };
    $('filter-location').onchange = ()=>{ spacePath=''; unassigned=false; syncFilter(); renderItems(); };
    $('remember-place').onclick=async()=>{
      const value=$('item-loc').value.trim();
      if (!value) return toast('请先输入位置');
      const places=state.settings.personal.locations;
      if (places.includes(value)) return toast('已在常用位置中');
      places.push(value);
      await persistPersonal();
      applyPersonal();
      buildLocationSelect();
      toast('已保存常用位置');
    };
    const searchArt=()=>{
      if (!$('art-picker').open) $('art-picker').open=true;
      else renderGallery();
    };
    $('art-search').addEventListener('focus',searchArt);
    $('art-search').addEventListener('input',searchArt);
    $('art-search').addEventListener('click',()=>{ $('art-picker').open=true; });
    $('art-search').addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
    $('art-picker').addEventListener('toggle', () => { if ($('art-picker').open) renderGallery(); });
    $('art-controls').addEventListener('click', e => {
      const button = e.target.closest('[data-art]');
      if (!button) return;
      $('art-search').value='';
      $('item-form').dataset.art = button.dataset.art;
      $('item-form').dataset.artChosen = '1';
      $('art-picker').open = false;
      previewArt();
    });
    $('item-form').addEventListener('submit', onItemSubmit);
    $('item-cancel').addEventListener('click', () => showSheet('sheet-item', false));
    $('item-del').addEventListener('click', deleteEditing);
    $('batch-form').addEventListener('submit', onBatchSubmit);
    $('batch-cancel').addEventListener('click', () => showSheet('sheet-batch', false));

    // 物品筛选
    $('filter-cat').addEventListener('change', e => { state.filter.cat = e.target.value; renderItems(); });
    $('filter-member').addEventListener('change', e => { state.filter.member = e.target.value; renderItems(); });
    $('search-q').addEventListener('input', e => { state.filter.q = e.target.value.trim(); renderItems(); });

    // 首页 KPI 与预警条点击跳转
    document.querySelectorAll('.kpi[data-jump]').forEach(el => el.addEventListener('click', () => jumpToStatus(el.dataset.jump)));
    $('open-stock').onclick=()=>jumpToStatus('opened');
    $('sealed-stock').onclick=()=>jumpToStatus('sealed');
    $('rem-settings').onclick=()=>{
      showView('me');
      $('expiry-settings').open=true;
      $('expiry-settings').scrollIntoView({block:'center'});
    };
    $('home-alerts').addEventListener('click', (e) => { const p = e.target.closest('[data-jump]'); if (p) jumpToStatus(p.dataset.jump); });
    $('quick-add').onclick = () => openItemSheet(null);
    $('quick-eat').onclick = () => openNutriSheet(null);
    $('quick-save').onclick = openRecipeLink;
    $('stats-home').onclick = () => showView('stats');
    $('home-shop-go').onclick = () => { showView('stats'); $('shopping-list').scrollIntoView({block:'center'}); };

    // 菜谱与日历
    $('recipe-close').addEventListener('click', () => showSheet('sheet-recipe', false));
    // 菜谱来源链接：确保能点开（补全协议 + 新窗口打开）
    $('recipe-body').addEventListener('click', (e) => {
      const a = e.target.closest('.recipe-src-link');
      if (!a) return;
      e.preventDefault();
      const url = a.getAttribute('href');
      const w = window.open(url, '_blank', 'noopener,noreferrer');
      if (!w) location.href = url;
    });
    $('btn-cal').addEventListener('click', exportCalendar);
    $('home-cal-btn').addEventListener('click', () => { exportCalendar(); calDirty = false; renderHome(); });
    $('set-autocal').addEventListener('change', e => { state.settings.autoCal = e.target.checked; saveSetting('autoCal', e.target.checked); renderHome(); });
    $('btn-sample').addEventListener('click', loadSample);
    $('clear-samples').onclick = clearSamples;

    // 菜谱模块（推荐与收藏均在底部「菜谱」Tab）
    document.querySelectorAll('.seg-btn[data-seg]').forEach(b => b.addEventListener('click', () => {
      document.querySelectorAll('.seg-btn[data-seg]').forEach(x => x.classList.toggle('active', x === b));
      const mine = b.dataset.seg === 'mine';
      $('rec-seg-recommend').style.display = mine ? 'none' : 'block';
      $('rec-seg-mine').style.display = mine ? 'block' : 'none';
    }));
    $('dish-modes').onclick=e=>{
      const button=e.target.closest('[data-mode]');
      if(button){dishMode=button.dataset.mode;dishOffset=0;renderDishPicks();}
    };
    $('dish-next').onclick=()=>{dishOffset+=3;renderDishPicks();};
    $('clean-fridge').onclick=cleanFridge;
    $('dish-picks').onclick=e=>{
      const button=e.target.closest('[data-recipe]');
      if(button) openRecipe(button.dataset.recipe);
    };
    $('rec-mine-grid').addEventListener('click', (e) => { const c = e.target.closest('.rec-card'); if (c) openRecipe(c.dataset.recipe); });
    $('cook-filter').onchange = $('cook-sort').onchange = renderRecipes;
    $('stage-filter').onchange = renderRecipes;
    $('rec-search').addEventListener('input', (e) => { state.recFilter = e.target.value; renderRecipes(); });
    // 「我的收藏」按食材分类切换（分段条会被 renderRecipes 重建，故用事件委托）
    $('recipe-category').onchange = e => {
      recMineCat = e.target.value;
      renderRecipes();
    };
    $('rec-mine-cat').addEventListener('click', (e) => {
      const b = e.target.closest('.seg-btn'); if (!b) return;
      recMineCat = b.dataset.cat;
      renderRecipes();
    });
    bindRecipeTools();
    bindHousehold();
    bindStockTools();
    $('btn-add-recipe').addEventListener('click', () => openRecipeLink());
    $('recipe-edit-cancel').addEventListener('click', () => showSheet('sheet-recipe-edit', false));
    $('recipe-edit-form').addEventListener('submit', onRecipeEditSubmit);
    $('r-imgs').addEventListener('change', onRecipeImages);
    // 菜谱分类下拉（自动 + 各食材大类 + 其他），由 RECIPE_GROUPS 生成
    $('r-cat').innerHTML = ['auto', ...Object.keys(RECIPE_GROUPS), '📦 其他']
      .map(o => `<option value="${escapeHtml(o)}">${o === 'auto' ? '🤖 自动（按食材）' : escapeHtml(o)}</option>`).join('');
    $('recipe-link-cancel').addEventListener('click', () => {
      linkVersion++;
      shareFiles = [];
      showSheet('sheet-recipe-link', false);
    });
    $('recipe-link-form').addEventListener('submit', onRecipeLinkSubmit);
    for (const id of ['r-link', 'r-paste']) $(id).addEventListener('input', previewShare);
    $('r-share-files').addEventListener('change', e => {
      shareFiles = Array.from(e.target.files);
      previewShare();
    });
    for (const id of ['r-name','r-ing','r-cat']) $(id).addEventListener('input', renderRecipeFallback);
    document.addEventListener('paste', e => {

      const files = Array.from(e.clipboardData?.files || []).filter(f => f.type.startsWith('image/'));
      if (!files.length) return;
      if ($('sheet-recipe-link').classList.contains('show')) {
        e.preventDefault();
        shareFiles.push(...files);
        previewShare();
      } else if ($('sheet-recipe-edit').classList.contains('show')) {
        e.preventDefault();
        appendRecipeImages(files);
      }
    });

    // 图片大图浏览（灯箱）控件
    const iv = $('img-viewer');
    iv.querySelector('.iv-close').addEventListener('click', () => showSheet('img-viewer', false));
    iv.querySelector('.iv-backdrop').addEventListener('click', () => showSheet('img-viewer', false));
    iv.querySelector('.iv-prev').addEventListener('click', () => viewerStep(-1));
    iv.querySelector('.iv-next').addEventListener('click', () => viewerStep(1));
    const ivImg = iv.querySelector('.iv-img');
    let ivStartX = 0;
    ivImg.addEventListener('touchstart', e => { ivStartX = e.touches[0].clientX; }, { passive: true });
    ivImg.addEventListener('touchend', e => {
      const dx = e.changedTouches[0].clientX - ivStartX;
      if (Math.abs(dx) > 40) viewerStep(dx < 0 ? 1 : -1);
    });
    document.addEventListener('keydown', e => {
      if (!iv.classList.contains('show')) return;
      if (e.key === 'Escape') showSheet('img-viewer', false);
      else if (e.key === 'ArrowLeft') viewerStep(-1);
      else if (e.key === 'ArrowRight') viewerStep(1);
    });
    $('set-proxy').addEventListener('change', e => { state.settings.recipeProxy = e.target.value.trim(); saveSetting('recipeProxy', state.settings.recipeProxy); });
    $('btn-stats').addEventListener('click', () => showView('stats'));

    // 营养模块
    $('btn-add-meal').addEventListener('click', () => openNutriSheet(null));
    $('nutri-cancel').addEventListener('click', () => showSheet('sheet-nutri', false));
    $('nutri-form').addEventListener('submit', onNutriSubmit);
    $('nutri-text').addEventListener('input', () => previewNutriFoods());
    $('nutri-parse').onclick=()=>{
      if(!$('meal-split').children.length)previewNutriFoods();
      if(!$('meal-split').children.length)return toast('请先填写吃了什么');
      $('meal-total').scrollIntoView({block:'start'});
    };
    $('meal-examples').querySelectorAll('button').forEach((btn,i)=>btn.onclick=()=>{
      if($('nutri-text').value.trim()&&!confirm('使用示例替换当前输入及明细？'))return;
      $('nutri-text').value=mealSamples[i];
      previewNutriFoods();
    });
    $('nutri-voice').addEventListener('click', nutriVoice);
    $('nutri-photo').addEventListener('click', () => $('nutri-file').click());
    $('nutri-file').addEventListener('change', onNutriPhoto);
    $('nutri-del').addEventListener('click', deleteNutri);
    // 管理饮食记录（今日记录模块已移出主页，此处提供删除/编辑入口）
    $('btn-manage-meal').addEventListener('click', () => { renderNutriManage(); showSheet('sheet-nutri-manage', true); });
    $('nutri-manage-cancel').addEventListener('click', () => showSheet('sheet-nutri-manage', false));
    // 今日营养进度：维度分段切换（维生素/矿物质/宏量）
    document.querySelectorAll('#nutri-prog-seg .seg-btn').forEach(b => b.addEventListener('click', () => {
      document.querySelectorAll('#nutri-prog-seg .seg-btn').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      nutriProgCat = nutriWarnCat = b.dataset.cat;
      drawNutrition();
    }));
    $('today-analysis').ontoggle=()=>{if($('today-analysis').open)drawNutrition();};
    $('calendar-panel').ontoggle=()=>{if($('calendar-panel').open)renderMealMonth();};
    $('week-panel').ontoggle=()=>{if($('week-panel').open)renderWeek();};
    $('data-check').ontoggle=()=>{if($('data-check').open)inspectData();};
    $('inspect-data').onclick=inspectData;
    ['nutri-gender', 'nutri-age', 'nutri-height', 'nutri-weight', 'nutri-goal'].forEach(id =>
      $(id).addEventListener('change', saveNutriProfile));

    // 设置页
    $('set-advance').onchange=e=>{
      const field=e.target;
      if (!field.value || !field.checkValidity()) {field.value=state.settings.advanceDays;return;}
      saveSetting('advanceDays',state.settings.advanceDays=field.valueAsNumber);
      saveSetting('useCategoryDays',state.settings.useCategoryDays);
      renderWindows();
    };
    $('expiry-enabled').onchange=e=>{
      saveSetting('useCategoryDays',state.settings.useCategoryDays=e.target.checked);
      renderWindows();
    };
    $('set-theme').addEventListener('change', e => { state.settings.theme = e.target.value; saveSetting('theme', e.target.value); applyTheme(); });
    $('set-notify').addEventListener('change', e => { state.settings.notify = e.target.checked; saveSetting('notify', e.target.checked); if (e.target.checked) askNotify(); });
    $('set-member').addEventListener('change', e => { state.settings.member = e.target.value; saveSetting('member', e.target.value); });
    $('btn-add-member').addEventListener('click', addMember);
    if (window.showSaveFilePicker) {
      $('backup-as').hidden = false;
      $('backup-as').onclick = saveBackupAs;
    }
    $('export-table').onclick = exportTable;
    $('gallery-check').onclick = checkGallery;
    $('rollback-import').onclick = restoreImport;
    $('btn-export').addEventListener('click', exportData);
    $('file-import').addEventListener('change', importData);
    $('btn-test-notify').addEventListener('click', testNotify);
    $('btn-clear-all').addEventListener('click', clearAll);

    // 注册 Service Worker
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    showView('home');
    await maybeNotify();
  }

  function saveSetting(k, v) { return DB.putSetting(k, v); }

  // ---------- 视图切换 ----------
  const viewOffsets=new Map();
  function showView(name,resume=false) {
    if(name!=='items') $('back-dish').hidden=true;
    const changed = !$('view-'+name).classList.contains('active');
    if(changed){
      const previous=document.querySelector('.view.active');
      if(previous)viewOffsets.set(previous.id,document.documentElement.scrollTop);
    }
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + name));
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.view === name));
    if (name === 'home') renderHome();
    if (name === 'items') renderItems();
    if (name === 'reminders') renderReminders();
    if (name === 'stats') renderStats();
    if (name === 'me') renderMe();
    if (name === 'recipes') renderRecipes();
    if (name === 'nutrition') { renderNutrition(); }
    if(changed)document.documentElement.scrollTop=resume?viewOffsets.get('view-'+name)||0:0;
  }

  const sheetStack=[];
  function showSheet(id,show){
    const sheet=$(id);
    const previous=sheetStack.findIndex(entry=>entry.sheet===sheet);
    const entry=previous>=0?sheetStack.splice(previous,1)[0]:{sheet,trigger:document.activeElement};
    if(show)sheetStack.push(entry);
    sheet.classList.toggle('show',show);
    if(!show){
      if(id==='sheet-item')photoRequest++;
      if(document.activeElement&&sheet.contains(document.activeElement))document.activeElement.blur();
      if(entry.trigger?.isConnected&&entry.trigger.matches('button'))entry.trigger.focus({preventScroll:true});
    }
  }
  let filteredIds=[],selectedIds=new Set(),pageFilter='';
  const visibleCount=new Map();
  const archiveView={filter:'',limit:24,selected:new Set()};
  function updateCount(){
    $('batch-count').textContent='已选 '+selectedIds.size+' / '+filteredIds.length+' 批';
    $('batch-all').textContent=filteredIds.length&&selectedIds.size===filteredIds.length?'取消全选':'全选当前列表';
  }
  function showStockStyle(){
    const value=state.settings.personal.stockStyle==='compact'?'compact':'art';
    $('items-list').dataset.style=value;
    for(const b of $('stock-style').children)b.setAttribute('aria-pressed',String(b.dataset.style===value));
  }
  function bindDisplay(){
    $('stock-style').onclick=async e=>{
      if(!e.target.dataset.style)return;
      state.settings.personal.stockStyle=e.target.dataset.style;
      showStockStyle();
      try{await persistPersonal();}catch{toast('显示偏好保存失败');}
    };
    $('items-list').addEventListener('change',e=>{
      const c=e.target;
      if(!c.matches('.batch-check'))return;
      if(c.checked)selectedIds.add(c.value);else selectedIds.delete(c.value);
      updateCount();
    });
    document.addEventListener('keydown',e=>{
      if(e.key!=='Escape'||e.defaultPrevented||document.querySelector('dialog[open]'))return;
      const top=sheetStack.at(-1)?.sheet;
      if(top&&top.id!=='img-viewer')top.querySelector('.sheet-head .x')?.click();
    },true);
    const vp=window.visualViewport;
    if(!vp)return;
    let frame;
    function resize(){
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        if(vp.scale!==1)return;
        const root=document.documentElement;
        root.style.setProperty('--visible-height',vp.height+'px');
        root.style.setProperty('--visible-top',vp.offsetTop+'px');
        const active=document.activeElement;
        if(active.closest('.sheet.show')&&active.matches('input,textarea,select')){
          const rect=active.getBoundingClientRect();
          if(rect.bottom>vp.offsetTop+vp.height-84||rect.top<vp.offsetTop+60)
            active.scrollIntoView({block:'center',behavior:'instant'});
        }
      });
    }
    vp.addEventListener('resize',resize);vp.addEventListener('scroll',resize);resize();
  }

  // ---------- 下拉框构建 ----------
  function categoryOptions(filter=false) {
    return KB.groups.map(group=>{
      const items=KB.categories.filter(c=>KB.groupOf(c.id)===group);
      const all=filter?'<option value="@group:'+group+'">全部 · '+group+'</option>':'';
      return '<optgroup label="'+group+'">'+all+items.map(c=>'<option value="'+escapeHtml(c.id)+'">'+escapeHtml(c.icon)+' '+escapeHtml(c.id)+'</option>').join('')+'</optgroup>';
    }).join('');
  }
  function buildCategoryFilter() {
    $('filter-cat').innerHTML='<option value="全部">全部分类</option>'+categoryOptions(true);
    $('custom-group').replaceChildren(...KB.groups.map(g=>new Option(g,g)));$('custom-group').value='其他';
  }
  function buildCatSelect() {
    $('item-cat').innerHTML=categoryOptions();
  }
  let syncEntry, syncFilter, spacePath='', unassigned=false;
  const placeKey=it=>JSON.stringify([it.category,it.name.trim().toLowerCase()]);
  async function commitLocation(changes,item,action='',limits=state.settings.personal.limits) {
    const personal=state.settings.personal;
    const lastPlaces={...personal.lastPlaces};
    if (item.location) lastPlaces[placeKey(item)]=item.location;
    else delete lastPlaces[placeKey(item)];
    await DB.commit([...changes,{store:'settings',put:{key:'personal',value:{...personal,lastPlaces,limits}}}],action);
    personal.lastPlaces=lastPlaces; personal.limits=limits;
  }
  function sizeLocation(){
    const el=$('item-loc');
    if(!el.clientWidth)return;
    el.style.height='auto';
    el.style.height=(el.scrollHeight+2)+'px';
  }
  function setLocation(value,containerId='') {
    $('item-container').value=containerId||'';
    $('place-hint').hidden=true;
    $('item-loc').value = value || '';
    syncEntry?.(value || '');
    sizeLocation();
  }
  function lastItem(name) {
    return state.items.filter(it=>it.name.trim().toLowerCase()===name.trim().toLowerCase())
      .sort((a,b)=>b.updatedAt-a.updatedAt)[0];
  }
  const childrenOf=id=>state.items.filter(i=>i.containerId===id);
  function boxSelect(el,item,selected,change){
    const excluded=new Set(item?[item.id]:[]);
    if(item){
      const queue=[item.id];
      while(queue.length)for(const child of childrenOf(queue.pop())){
        if(!excluded.has(child.id)){excluded.add(child.id);queue.push(child.id);}
      }
    }
    const boxes=state.items.filter(i=>!excluded.has(i.id)&&i.quantity===1&&KB.typeOf(i)==='收纳容器');
    const labels=boxes.map(KB.containerPath);
    el.replaceChildren(new Option('不关联容器',''),...boxes.map((b,i)=>
      new Option(labels[i]+(labels.indexOf(labels[i])!==labels.lastIndexOf(labels[i])?' · '+(i+1)+'号':''),b.id)));
    el.value=selected||'';
    el.closest('label').hidden=!boxes.length;
    let last=boxes.find(b=>b.id===selected);
    el.onchange=()=>{
      const box=boxes.find(b=>b.id===el.value);
      change(box?KB.containerPath(box):last?.location||'',box);
      last=box;
    };
  }
  function setupAttributes(item,copy){
    const sel=$('item-type');
    sel.replaceChildren(new Option('自动',''),...KB.types.map(t=>new Option(t,t)));
    sel.value=item?.itemType||'';
    sel.onchange=suggestLocation;
    const root=$('item-attributes');
    root.replaceChildren();
    root.draft=copy?{model:item?.attributes?.model||''}:{...item?.attributes};
    delete root.dataset.kind;
    boxSelect($('item-container'),copy?null:item,item?.containerId,(path,box)=>{
      $('item-form').dataset.locationLocked='1';
      setLocation(path,box?.id);
    });
  }
  const attributeLabels={series:'系列',origin:'收藏来源',collected:'收藏日期',titleInfo:'作者或发行方',progress:'进度',validFrom:'生效日期',issuer:'签发机构',model:'型号',assetStatus:'使用状态'};
  Object.assign(attributeLabels,{platform:'平台或商家',renewal:'续费方式'});
  function renderAttributes(category,name){
    const sel=$('item-type'),auto=KB.typeOf({category,name}),type=sel.value||auto;
    sel.options[0].textContent='自动 · '+auto;
    const root=$('item-attributes'),kind=type+category;
    if(root.dataset.kind===kind)return type;
    root.dataset.kind=kind;
    for(const input of root.querySelectorAll('[name]'))root.draft[input.name]=input.value;
    root.replaceChildren();
    const fields=category==='会员与权益'?['platform','validFrom','renewal']:{
      耐用品:['model','assetStatus'],收藏品:['series','origin','collected'],
      阅读娱乐:['titleInfo','progress'],重要资料:['issuer','validFrom']
    }[type]||[];
    for(const key of fields){
      const label=document.createElement('label');
      label.textContent=attributeLabels[key];
      const options=key==='progress'?(category==='书籍'?['未读','在读','已读']:['未玩','进行中','已玩']):
        key==='renewal'?['自动续费','手动续费','不续费']:key==='assetStatus'?['在用','备用','闲置','维修中']:null;
      const input=document.createElement(options?'select':'input');
      if(options)input.replaceChildren(new Option('未设置',''),...options.map(v=>new Option(v,v)));
      else input.type=['collected','validFrom'].includes(key)?'date':'text';
      input.name=key;input.value=root.draft[key]||'';
      label.append(input);root.append(label);
    }
    if(type==='收纳容器'){
      const p=document.createElement('small');
      p.textContent='每个容器单独登记为 1 件。移位或改名时，盒内物品会一起更新位置。';
      root.append(p);
    }
    return type;
  }
  function blockedRemoval(ids){
    if(!state.items.some(i=>ids.includes(i.containerId)&&!ids.includes(i.id)))return false;
    toast('容器内还有物品，请先移出再删除');return true;
  }
  function itemFields(category,name) {
    const tool = /卷尺|针线盒|螺丝刀|扳手|钳子|锤子|剪刀|电钻|工具箱/.test(name);
    const type=renderAttributes(category,name),durable=type!=='消耗品';
    const editing = state.items.find(it=>it.id===state.editingId);
    const same = state.items.filter(it=>it.id!==state.editingId && it.quantity>0 && it.name.trim().toLowerCase()===name.toLowerCase());
    const history=$('item-history');
    const log=[];
    const root=editing && (editing.rootId||editing.id);
    const ledger=state.events.filter(e=>e.type==='stock' && (root?e.root===root:e.itemName===name));
    for(const e of ledger) log.push([e.date,describeChange(e),e.ts]);
    for(const item of state.items.filter(i=>i.name===name && (!root || (i.rootId||i.id)===root))){
      if(ledger.some(e=>e.itemId===item.id && e.oldQty===0 && (e.action==='入库'||e.action.startsWith('拆分')))) continue;
      const date=item.purchaseDate || (item.createdAt && localDate(new Date(item.createdAt)));
      if(date) log.push([date,(item.purchaseDate?'购买':'入库')+(item.price!==''&&item.price!=null?' · ¥'+item.price:'')]);
      if(item.openDate) log.push([item.openDate,'开封']);
    }
    const finished=[];
    for(const e of state.events.filter(e=>e.itemName===name && e.date)){
      if(e.finished) finished.push(e.date);
      if(e.type==='stock'||e.type==='purchase'||(e.itemId && ledger.some(l=>l.itemId===e.itemId && l.date===e.date))) continue;
      if(root && e.itemId && !state.items.some(i=>i.id===e.itemId && (i.rootId||i.id)===root)) continue;
      log.push([e.date,e.type==='waste'?'丢弃':e.finished?'用完':'使用']);
    }
    const dates=[...new Set(finished)].sort();
    const average=dates.length>=3 ? ' · 平均约 '+Math.round((daysLeft(dates.at(-1))-daysLeft(dates[0]))/(dates.length-1))+' 天用完一批':'';
    history.hidden=!log.length;
    history.innerHTML='<summary>'+(root?'物品生命周期 · 含拆分批次':'同名物品历史')+average+'</summary>'+log.sort((a,b)=>b[0].localeCompare(a[0]) || (b[2]||0)-(a[2]||0)).map(([date,action])=>'<p class="tip">'+escapeHtml(date+' · '+action)+'</p>').join('');
    const stock = $('existing-stock');
    stock.hidden = !same.length;
    const totals=new Map();
    for(const it of same) totals.set(it.unit,(totals.get(it.unit)||0)+Number(it.quantity));
    stock.textContent=same.length?'已有 '+[...totals].map(([unit,n])=>Number(n.toPrecision(12))+unit).join('、')+' · '+
      same.map(it=>it.quantity+it.unit+'（'+(it.location||'未定位')+(statusOf(it).expired?'，已过期':'')+'）').join('、'):'';
    if(same.length===1) stock.textContent='已有 '+same[0].quantity+same[0].unit+'（'+(same[0].location||'未定位')+(statusOf(same[0]).expired?'，已过期':'')+'）';
    const showDates = !durable || type==='重要资料' || !!($('item-expiry').value || $('item-finish').value);
    const all=$('item-form').dataset.allOptions;
    const pack=$('pack-panel'),care=$('care-settings');
    pack.hidden=!!(!all&&durable&&!pack.open&&!['pack-size','pack-full','pack-loose'].some(id=>$(id).value));
    care.hidden=!!(!all&&['重要资料','收藏品','阅读娱乐'].includes(type)&&!care.open&&!$('stock-limit').value&&!careTypes.some((_,i)=>$('cycle-'+i).value));
    $('item-restock').closest('label').hidden=!!(!all&&durable&&$('item-restock').value==='auto');
    $('item-opening').hidden=!all&&durable&&!$('item-open').value&&!$('item-shelf').value;
    $('item-dates').hidden=!all&&!showDates;
    $('item-finish').closest('label').hidden=!!(!all&&durable&&!$('item-finish').value);
    $('item-dates').parentElement.querySelector('p.tip').hidden=$('item-finish').closest('label').hidden;
    $('show-item-options').hidden=!!all||!durable;
    const panel = $('type-details');
    const kind=category+type+(tool?'-工具':'');
    if (panel.dataset.category===kind) return;
    panel.dataset.category=kind;
    const fields = [['purchaseDate','购买日期','date']];
    if(type==='耐用品') fields.push(['warranty','保修截止日期','date']);
    if(KB.groupOf(category)==='衣物家纺') fields.push(['season','季节'],['color','颜色']);
    const draft = $('item-form').typeDraft;
    panel.querySelectorAll('input').forEach(input=>draft[input.name]=input.value);
    panel.innerHTML=fields.map(([key,label,type])=>'<label>'+label+'<input name="'+key+'" type="'+(type||'text')+'"></label>').join('');
    panel.querySelectorAll('input').forEach(input=>input.value=draft[input.name]??editing?.[input.name]??'');
    $('item-dates').parentElement.querySelector('summary').textContent = durable?'购买与使用信息 · 选填':'日期与提醒 · 选填';
  }
  const careTypes=['更换','清洁','保养'];
  const limitKey=i=>JSON.stringify([placeKey(i),i.unit]);
  function syncLimit(){
    const input=$('stock-limit'),key=limitKey({name:$('item-name').value,category:$('item-cat').value,unit:$('item-unit').value});
    if(input.dataset.key===key)return;
    input.dataset.key=key;
    input.value=state.settings.personal.limits?.[key]??'';
  }
  function setupCare(it){
    delete $('stock-limit').dataset.key;
    $('care-inputs').innerHTML=careTypes.map((label,k)=>
      '<div class="two"><label>'+label+'周期（天）<input type="number" min="1" max="36500" step="1" id="cycle-'+k+'"></label>'+
      '<label>起算日<input type="date" id="since-'+k+'" max="'+todayStr()+'"></label></div><p class="tip" id="next-'+k+'"></p>').join('');
    careTypes.forEach((label,k)=>{
      const cycle=$('cycle-'+k),since=$('since-'+k),rule=it?.care?.[label];
      cycle.value=rule?.days||'';
      since.value=rule?.date||todayStr();
      cycle.oninput=since.oninput=()=>{
        $('next-'+k).textContent=cycle.value && cycle.validity.valid && since.value?'下次'+label+' · '+addDays(since.value,+cycle.value):'';
      };
      cycle.oninput();
    });
  }
  function renderCare(){
    const box=$('care-list'),groups=new Map(),stock=new Map();
    box.replaceChildren();
    function group(title){
      if(!groups.has(title)) groups.set(title,[]);
      return groups.get(title);
    }
    for(const it of state.items){
      if(!(it.quantity>0))continue;
      for(const label of careTypes){
        const rule=it.care?.[label];
        if(!rule?.date || !(rule.days>0))continue;
        const due=addDays(rule.date,rule.days),left=daysLeft(due);
        if(left<=7) group(label+'提醒').push({it,label,due,left});
      }
      const key=limitKey(it),limit=state.settings.personal.limits?.[key];
      if(limit==null || daysLeft(effectiveExpiry(it))<0)continue;
      if(!stock.has(key))stock.set(key,{it,limit,total:0});
      stock.get(key).total+=Number(it.quantity);
    }
    for(const row of stock.values()){
      row.total=Number(row.total.toPrecision(14));
      if(row.total>row.limit)group('囤货预警').push(row);
    }
    for(const [title,entries] of groups){
      const panel=document.createElement('details');
      panel.className='xm-panel';
      panel.innerHTML='<summary>'+title+' · '+entries.length+' 项</summary>';
      for(const cat of new Set(entries.map(e=>e.it.category))){
        const part=document.createElement('details'),list=entries.filter(e=>e.it.category===cat);
        part.innerHTML='<summary>'+escapeHtml(cat)+' · '+list.length+' 项</summary>';
        for(const {it,label,due,left,total,limit} of list.sort((a,b)=>a.left-b.left)){
          const row=document.createElement('div'),edit=document.createElement('button');
          edit.className='link-btn';
          edit.textContent=it.name+' · '+(label?(it.location||'未定位')+' · '+due+(left<0?' 已逾期':left===0?' 今天':''):'库存 '+total+it.unit+' / 上限 '+limit+it.unit);
          edit.onclick=()=>{openItemSheet(it.id);$('care-settings').open=true;$('care-settings').scrollIntoView({block:'center'});};
          row.append(edit);
          if(label){
            const done=document.createElement('button');
            done.className='link-btn';
            done.textContent='已'+label;
            done.onclick=async()=>{
              if(done.disabled || !confirm('确认今天已'+label+'「'+it.name+'」？下次从今天起算。'))return;
              done.disabled=true;
              const care={...it.care,[label]:{...it.care[label],date:todayStr()}};
              try{
                await DB.commit([{store:'items',expect:it,put:{...it,care,updatedAt:Date.now()}}],'已'+label);
                state.items=await DB.getAllItems();
                renderReminders();
                toast('下次'+label+' · '+addDays(todayStr(),care[label].days));
              }catch{done.disabled=false;toast('未保存，请刷新重试');}
            };
            row.append(done);
          }
          part.append(row);
        }
        panel.append(part);
      }
      box.append(panel);
    }
  }
  function stockHelper(name) {
    const box=$('stock-helper');
    box.replaceChildren();
    box.hidden=true;
    if(state.editingId) return;
    if(!name){
      const recent=new Set();
      for(const it of [...state.items].sort((a,b)=>Number(favorite(b))-Number(favorite(a))||b.updatedAt-a.updatedAt)){
        const key=it.name.trim().toLowerCase();
        if(!key || recent.has(key)) continue;
        recent.add(key);
        const btn=document.createElement('button');
        btn.type='button';
        btn.textContent=it.name;
        btn.onclick=()=>{
          const input=$('item-name');
          input.value=it.name;
          input.dispatchEvent(new Event('input',{bubbles:true}));
        };
        box.append(btn);
        if(recent.size===4) break;
      }
      if(!recent.size) return;
      box.prepend('常用与最近 ');
    }else{
      const totals=new Map();
      let expired=0,count=0;
      for(const it of state.items){
        if(it.name.trim().toLowerCase()!==name.toLowerCase() || !(it.quantity>0)) continue;
        if(statusOf(it).expired){expired++;continue;}
        count++;
        totals.set(it.unit,(totals.get(it.unit)||0)+Number(it.quantity));
      }
      if(!count && !expired) return;
      const amount=[...totals].map(([unit,n])=>Number(n.toPrecision(14))+(unit||'')).join('、');
      box.textContent=[count?'同名库存 '+amount+'（'+count+' 批）':'',expired?'已过期 '+expired+' 批':''].filter(Boolean).join(' · ');
    }
    box.hidden=false;
  }
  function suggestLocation() {
    updateRestockField();
    const cat = KB.categoryById($('item-cat').value);
    const name = $('item-name').value.trim();
    const form = $('item-form');
    stockHelper(name);
    syncLimit();
    itemFields(cat.id,name);
    if (!form.dataset.locationLocked) {
      const previous = state.items.filter(it=>it.name.trim().toLowerCase()===name.toLowerCase() && it.category===cat.id && it.location)
        .sort((a,b)=>b.updatedAt-a.updatedAt)[0];
      const loc = KB.itemIllustration(name)?.label === '茶叶' ? '厨房-储物柜' : /被子|床单|枕头/.test(name) ? '卧室-二号衣柜' :
        /洗洁精|抹布|百洁布/.test(name) ? '厨房-杂物架' :
        /抽纸|卫生纸|纸巾|手帕纸|电池/.test(name) ? '客厅-储物架' : '';
      const saved=previous?.location||state.settings.personal.lastPlaces?.[placeKey({name,category:cat.id})];
      setLocation(saved || (!form.dataset.categoryLocked && loc) || cat.loc,previous?.containerId);
      $('place-hint').hidden=!saved;
      if (saved) $('place-hint').textContent='已沿用上次位置 · '+saved;
    }
    $('item-suggestion').textContent = cat.shelf ? '未填到期日和开封日期时，按分类估算 '+cat.shelf+' 天，可在下方修改。' : '';
  }
  function buildLocationSelect() {
    $('my-places').replaceChildren(...state.settings.personal.locations.map(value=>{
      const button=document.createElement('button');
      button.type='button';
      button.textContent=value;
      button.onclick=()=>{ setLocation(value); $('item-form').dataset.locationLocked='1'; };
      return button;
    }));
    const recent = state.items.filter(i=>i.location).sort((a,b)=>b.updatedAt-a.updatedAt).map(i=>i.location);
    const choices = [...new Set([...recent,...KB.locations])];
    $('loc-choice').innerHTML = '<option value="" disabled selected>常用位置</option>' +
      choices.map(l=>'<option value="'+escapeHtml(l)+'">'+escapeHtml(l)+'</option>').join('');
    const dl = $('loc-list');
    if (dl) dl.innerHTML = choices.map(l => `<option value="${escapeHtml(l)}"></option>`).join('');
  }
  function buildUnitSelect() {
    $('item-unit').innerHTML = KB.units.map(u => `<option value="${u}">${u}</option>`).join('');
  }
  function buildMemberSelect() {
    const opts = state.settings.members.map(m => `<option value="${m}">${m}</option>`).join('');
    $('item-member').innerHTML = opts;
    $('batch-member').replaceChildren(new Option('不修改使用者',''),...state.settings.members.map(m=>new Option(m,m)));
    $('item-member').value = state.settings.member;
  }
  function buildMemberFilter() {
    const opts = ['全部', ...state.settings.members].map(m => `<option value="${escapeHtml(m)}">${m==='全部'?'全部成员':escapeHtml(m)}</option>`).join('');
    $('filter-member').innerHTML = opts;
  }
  function buildStatusChips() {
    const opts = [['全部', ''], ['常购','regular'], ['已用完','finished'], ['已过期', 'expired'], ['临近过期', 'expiring'], ['需要补货', 'low'], ['使用中','opened'], ['未开封','sealed']];
    const box = $('status-chips');
    box.innerHTML = opts.map(([label, val]) =>
      `<button class="status-chip ${state.filter.status === val ? 'active' : ''}" data-status="${val}">${label}</button>`).join('');
    box.querySelectorAll('[data-status]').forEach(b => b.addEventListener('click', () => {
      state.filter.status = b.dataset.status;
      box.querySelectorAll('.status-chip').forEach(x => x.classList.toggle('active', x.dataset.status === b.dataset.status));
      renderItems();
    }));
  }
  function jumpToStatus(status) {
    state.filter.cat = state.filter.member = '全部';
    state.filter.q = $('search-q').value = '';
    $('filter-location').value = '';
    spacePath=''; unassigned=false; syncFilter();
    $('filter-cat').value = $('filter-member').value = '全部';
    state.filter.status = (status === 'total' || status === '') ? '' : status;
    showView('items');
    buildStatusChips();
  }

  // ---------- 智能录入：语音 ----------
  function voiceInput() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast('当前浏览器不支持语音，请手动输入'); return; }
    const r = new SR();
    r.lang = 'zh-CN';
    r.interimResults = false;
    toast('请说出物品名称…（如「两盒牛奶 冰箱」）');
    r.onresult = (e) => {
      const text = e.results[0][0].transcript;
      parseVoice(text);
    };
    r.onerror = () => toast('语音识别失败，请手动输入');
    r.start();
  }
  function parseVoice(text) {
    openItemSheet(null);
    const m = text.match(/(\d+(\.\d+)?)\s*([个瓶袋盒包罐支片斤克])/);
    let name = text, qty = 1, unit = '个';
    if (m) { qty = Number(m[1]); unit = m[3]; name = text.replace(m[0], ''); }
    // 尝试从位置预设中匹配
    let loc = '', cat = KB.classifyByName(name);
    for (const l of KB.locations) if (name.includes(l) || name.includes(l.split('-').pop())) { loc = l; break; }
    $('item-name').value = name.trim();
    $('item-qty').value = qty;
    $('item-unit').value = unit;syncLimit();
    $('item-cat').value = cat;
    suggestLocation();
    if (loc) setLocation(loc);
    previewArt();
    toast('已识别：' + name.trim());
  }

  // ---------- 智能录入：拍照 ----------
  let photoRequest=0;
  async function onPhotoPicked(e) {
    const file=e.target.files[0];
    if(!file)return;
    e.target.value='';
    const request=++photoRequest;
    try{
      const data=await compressImageFile(file,720,.72,100*1024);
      if(request!==photoRequest)return;
      if(!$('sheet-item').classList.contains('show'))openItemSheet(null);
      const duplicate=state.items.find(i=>i.photo===data&&i.id!==state.editingId);
      if(duplicate)toast('相同照片已用于 '+duplicate.name+'，请核对是否重复');
      $('item-form').dataset.photo=data;
      $('item-form').dataset.art='';
      previewArt();
    }catch{toast('照片读取失败，请选择其他图片');}
  }

  // ---------- 智能录入：小票批量 ----------
  function onBatchSubmit(e) {
    e.preventDefault();
    const text = $('batch-text').value.trim();
    if (!text) return;
    const lines = text.split(/[、；;\n]+/).flatMap(line=>{
      const columns=line.split(/[,，]/).map(t=>t.trim());
      // 兼容原有“名称,数量,分类,位置”格式。
      return columns.length>1 && !/^\d/.test(columns[1]) ? columns : [line];
    }).map(l => l.trim()).filter(Boolean);
    let n = 0;
    const items = [];
    for (const line of lines) {
      const parts = line.split(/[,，\s]+/).filter(Boolean);
      if (!parts.length) continue;
      const units=KB.units.join('|');
      const match=parts[0].match(new RegExp('^(.+?)([0-9]+(?:[.][0-9]+)?)('+units+')$'));
      const name=match?.[1] || parts.shift();
      if (match) parts.shift();
      const prev=lastItem(name);
      const qty=match ? Number(match[2]) : /^[0-9]+(?:[.][0-9]+)?$/.test(parts[0]) ? Number(parts.shift()) : 1;
      const unit=match?.[3] || (KB.units.includes(parts[0]) ? parts.shift() : prev?.unit || '个');
      const cat=KB.categories.some(c=>c.id===parts[0]) ? parts.shift() : prev?.category || KB.classifyByName(name);
      const loc=parts.join(' ') || (prev?.category===cat && prev.location) || KB.categoryById(cat).loc;
      const shelf = KB.categoryById(cat).shelf;
      items.push(makeItem({ name, quantity: qty, unit, category: cat, location: loc,
        expiryDate: shelf ? addDays(todayStr(), shelf) : '', member: state.settings.member }));
      n++;
    }
    if (!n) return;
    (async () => {
      if (!confirm('确认添加以下批次？\n'+items.map(i=>i.name+' × '+i.quantity+i.unit+' · '+i.location).join('\n'))) return;
      await DB.commit(items.map(add=>({store:'items',add})));
      state.items = await DB.getAllItems(); markCalDirty();
      showSheet('sheet-batch', false);
      $('batch-text').value = '';
      toast('已批量添加 ' + n + ' 项');
      renderItems();
    })().catch(()=>toast('批量保存失败，未写入任何物品'));
  }
  function makeItem(o) {
    const now=Date.now();
    return Object.assign({
      id: Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      name: '', category: KB.classifyByName(o?.name), location: '', quantity: 1, unit: '个',
      lowThreshold: '', openDate: '', expiryDate: '', shelfAfterOpen: '',
      barcode: '', price: '', photo: '', note: '', member: state.settings.member,
      createdAt: now, updatedAt: now
    }, o);
  }

  // ---------- 物品表单 ----------
  function openItemSheet(id,copy=false,rebuy=false) {
    delete $('item-form').dataset.rebuy;
    photoRequest++;
    delete $('item-form').dataset.allOptions;
    state.editingId = id;
    buildLocationSelect();
    const f = $('item-form');
    f.reset();
    f.scrollTop = 0;
    $('item-open').max=todayStr();
    setupCare(id&&!copy?state.items.find(i=>i.id===id):null);
    loadAssets(id&&!copy?state.items.find(i=>i.id===id):undefined);
    $('item-history').open=false;
    $('pack-panel').open=false;
    $('pack-total').textContent='';
    f.typeDraft={}; $('type-details').replaceChildren();delete $('type-details').dataset.category;
    setupAttributes(id&&state.items.find(i=>i.id===id),copy);
    f.querySelectorAll('.item-extra').forEach(d=>d.open=false);
    f.dataset.unitLocked = f.dataset.categoryLocked = f.dataset.locationLocked = id ? '1' : '';
    f.dataset.photo = '';
    f.dataset.art = '';
    delete f.dataset.artChosen;
    $('art-picker').open = false;
    $('art-search').value = '';
    $('item-photo-preview').removeAttribute('src');
    $('item-member').value = state.settings.member;
    if (id) {
      const it = state.items.find(x => x.id === id);
      if (!it) return;
      f.dataset.art = it.art || '';
      $('item-title').textContent = '编辑物品';
      $('item-name').value = it.name;
      $('item-cat').value = it.category;
      setLocation(it.location,it.containerId);
      $('item-qty').value = it.quantity;
      $('item-unit').value = it.unit;
      if(it.packSize){
        $('pack-size').value=it.packSize;
        $('pack-kind').value=it.packKind;
        updatePack(false);
      }
      $('item-restock').value = it.restock || (Number(it.lowThreshold)>0 ? 'on' : 'auto');
      $('item-low').value = it.lowThreshold ?? '';
      $('item-open').value = it.openDate;
      $('item-expiry').value = it.expiryDate;
      $('item-finish').value = it.finishDate || '';
      $('item-shelf').value = it.shelfAfterOpen;
      $('item-barcode').value = it.barcode || '';
      $('item-brand').value=it.brand||'';
      $('item-source').value=it.purchaseSource||'';
      $('item-price').value = it.price;
      $('purchase-qty').value=copy?'':it.purchaseQty||'';
      $('item-note').value = it.note;
      $('item-member').value = it.member;
      if (it.photo) f.dataset.photo = it.photo;
      $('item-del').style.display = 'block';
    } else {
      $('item-title').textContent = '添加物品';
      $('item-del').style.display = 'none';
      $('item-cat').value = '待分类';
    }
    if(copy){
      state.editingId=null;
      $('item-title').textContent='复制添加 · 新批次';
      const source=state.items.find(i=>i.id===id);
      if(rebuy||source.quantity<=0){
        f.dataset.rebuy=id;
        $('item-title').textContent='再次入库 · 新批次';
        $('item-qty').value=1;
        $('pack-loose').value=source.packSize?'1':'';
        $('pack-full').value='';
      }
      $('item-del').style.display='none';
      for(const key of ['open','expiry','finish','note']) $('item-'+key).value='';
    }
    $('item-next').hidden=!!state.editingId;
    suggestLocation();
    if(f.dataset.rebuy){
      const source=state.items.find(i=>i.id===f.dataset.rebuy);
      for(const key of ['season','color']){
        const el=f.querySelector('[name="'+key+'"]');
        if(el)el.value=source[key]||'';
      }
      const purchase=f.querySelector('[name="purchaseDate"]');
      if(purchase)purchase.value=todayStr();
    }
    previewArt();
    showSheet('sheet-item', true);
    sizeLocation();
  }

  async function onItemSubmit(e,again=false) {
    e.preventDefault();
    const f = $('item-form');
    if(f.dataset.saving)return;
    f.dataset.saving='1';
    try{
    const data = {
      name: $('item-name').value.trim(),
      category: $('item-cat').value,
      itemType:$('item-type').value,
      containerId:$('item-container').value,
      attributes:Object.fromEntries([...$('item-attributes').querySelectorAll('[name]')].map(el=>[el.name,el.value.trim()])),
      location: $('item-loc').value.trim(),
      quantity: Number($('item-qty').value || 1),
      unit: $('item-unit').value,
      packSize:Number($('pack-size').value)||0,packKind:$('pack-kind').value,
      restock: $('item-restock').value,
      lowThreshold: $('item-low').disabled || $('item-low').value === '' ? '' : Number($('item-low').value),
      openDate: $('item-open').value,
      expiryDate: $('item-expiry').value,
      finishDate: $('item-finish').value,
      shelfAfterOpen: $('item-shelf').value === '' ? '' : Number($('item-shelf').value),
      barcode: $('item-barcode').value.trim(),
      brand:$('item-brand').value.trim(),
      purchaseSource:$('item-source').value.trim(),
      price: $('item-price').value === '' ? '' : Number($('item-price').value),
      purchaseQty:$('purchase-qty').valueAsNumber||'',
      note: $('item-note').value.trim(),
      member: $('item-member').value,
      art: f.dataset.art || '',
      photo: f.dataset.photo || ''
    };
    $('type-details').querySelectorAll('input').forEach(input=>data[input.name]=input.value.trim());
    if(proofBusy)return toast('凭证压缩中，请稍后保存');
    for(const [id,k] of Object.entries(assetFields))data[k]=$('asset-'+id).value.trim();
    if(!data.borrower&&(data.lentOn||data.returnDue))return toast('请填写借给谁');
    if(data.borrower&&!data.lentOn&&!state.items.find(i=>i.id===state.editingId)?.borrower)data.lentOn=todayStr();
    if(data.returnDue&&data.returnDue<data.lentOn)return toast('归还日不能早于借出日');
    showParts();
    data.parts=parts;data.accessories=parts.map(p=>p.name).join('\n');data.receipt=proof;
    data.care={};
    for(const [k,label] of careTypes.entries()){
      const days=$('cycle-'+k).valueAsNumber,date=$('since-'+k).value;
      if(days && !date){$('care-settings').open=true;return toast('请填写'+label+'起算日');}
      if(days)data.care[label]={date,days};
    }
    const limits={...state.settings.personal.limits};
    if($('stock-limit').dataset.key===limitKey(data) && $('stock-limit').value==='')delete limits[limitKey(data)];
    else if($('stock-limit').dataset.key===limitKey(data)) limits[limitKey(data)]=$('stock-limit').valueAsNumber;
    if(data.packSize && data.packKind===data.unit) return toast('请将上方单位改为瓶、盒等单件单位');
    if(!data.packSize && ($('pack-full').value || $('pack-loose').value)){
      $('pack-panel').open=true;return toast('请填写每包装几件');
    }
    if (!data.name) { toast('请填写物品名称'); return; }
    // 智能建议：填了开封日期但没填开封后保质期
    if (data.openDate && !data.shelfAfterOpen && !state.editingId && KB.typeOf(data)==='消耗品') {
      const sug = KB.suggestAfterOpen(data.name);
      if (sug && sug < 9999) data.shelfAfterOpen = sug;
    }
    // 智能建议：填了分类但没填到期日且有默认保质期
    if (!data.expiryDate && !data.openDate && KB.typeOf(data)==='消耗品') {
      const shelf = KB.categoryById(data.category).shelf;
      if (shelf) data.expiryDate = addDays(todayStr(), shelf);
    }
    if(KB.typeOf(data)==='收纳容器'&&data.quantity!==1)return toast('请将每个容器单独登记为 1 件，批量存放可改为耐用品');
    try {
    if (state.editingId) {
      const old = state.items.find(x => x.id === state.editingId);
      const updated = {...old,...data,updatedAt:Date.now()};
      const before=state.settings.personal.lastPlaces?.[placeKey(updated)];
      await commitLocation([{store:"items",put:updated,expect:old}],updated,"",limits);
      offerItemUndo(old,updated,null,before);
      toast('已更新');
    } else {
      const it = makeItem(data);
      const source=state.items.find(i=>i.id===f.dataset.rebuy);
      if(source&&!(data.quantity>0))return toast('再次入库请填写正数数量');
      const row=source&&productKey(source)===productKey(it)&&shoppingMatch(source);
      const changes=[{store:'items',add:it}];
      if(row)changes.push({store:'shopping',remove:row.id,expect:row});
      await commitLocation(changes,it,"",limits);
      if(row)state.shopping=await DB.getAllShopping();
      toast(row?'已入库并移出待购':'已添加');
    }
    } catch(error){return toast(error.message);}
    if (f.dataset.artChosen) await rememberPicture('item', data.name, data.art);
    state.items = await DB.getAllItems(); markCalDirty();
    showSheet('sheet-item', false);
    if($('view-reminders').classList.contains('active')) renderReminders();
    if($('view-stats').classList.contains('active'))renderStats();
    if($('data-check').open)inspectData();
    renderItems();
    if(again){
      openItemSheet(null);
      f.dataset.categoryLocked=f.dataset.locationLocked='1';
      $('item-cat').value=data.category;
      suggestLocation();
      setLocation(data.location,data.containerId);
      $('item-source').value=data.purchaseSource;
      $('item-name').focus();
    }
    }finally{delete f.dataset.saving;}
  }

  async function deleteEditing() {
    if (!state.editingId) return;
    if(blockedRemoval([state.editingId]))return;
    if (!confirm('确定删除该物品？')) return;
    await removeRecords('items',[state.editingId]);
    state.items = await DB.getAllItems(); markCalDirty();
    showSheet('sheet-item', false);
    if($('view-stats').classList.contains('active'))renderStats();
    if($('view-reminders').classList.contains('active')) renderReminders();
    if($('data-check').open)inspectData();
    renderItems();
  }

  async function discardItem(id) {
    if(blockedRemoval([id]))return;
    const it = state.items.find(x => x.id === id);
    if (!it) return;
    if (!confirm('标记为「已丢弃/过期」？将记录浪费金额并从清单移除。')) return;
    const val = costOf(it)/100;
    await removeRecords('items',[id],{ id: 'ev-' + Date.now(), type:'waste',date:todayStr(),
      itemName:it.name,category:it.category,value:val,priceMissing:!hasPrice(it.price),expiredAtDiscard:statusOf(it).expired });
    state.items = await DB.getAllItems(); markCalDirty();
    state.events = await DB.getAllEvents();
    toast(hasPrice(it.price)?'已记录浪费 ¥'+val.toFixed(2):'已记录丢弃，金额可在浪费明细补填');
    renderItems();
  }

  // ---------- 渲染：物品列表 ----------
  function toggleActions(card,open) {
    card.classList.toggle('expanded',open);
    card.querySelector('[data-act=more]').setAttribute('aria-expanded',String(open));
  }
  function sameLot(a,b){
    if((a.rootId||a.id)!==(b.rootId||b.id)) return false;
    if((a.containerId||'')!==(b.containerId||''))return false;
    const ignore=new Set(['id','rootId','quantity','location','updatedAt','containerId']);
    return [...new Set([...Object.keys(a),...Object.keys(b)])].every(k=>ignore.has(k)||a[k]===b[k]||(['care','attributes','parts','loans'].includes(k) && JSON.stringify(a[k]||{})===JSON.stringify(b[k]||{})));
  }
  function openMove(id,opening=false) {
    const item=state.items.find(i=>i.id===id);
    if (!item || !(item.quantity>0)) return;
    const form=$('move-form'), qty=$('move-qty'), target=$('move-to');
    form.reset();
    $('move-from').textContent=item.name+' · '+(item.location||'未填位置')+' · '+item.quantity+(item.unit||'');
    const extra=$('move-extra'),routes=$('move-routes');
    extra.replaceChildren();
    routes.replaceChildren();
    const container=KB.typeOf(item)==='收纳容器';
    const parent=$('move-container');
    $('move-splits').hidden=opening||container;
    qty.readOnly=container;
    const allocations=()=>[{location:target.value.trim(),n:qty.valueAsNumber},...[...extra.children].map(row=>({
      location:row.children[0].value.trim(),n:row.children[1].valueAsNumber
    }))];
    const sum=rows=>Number(rows.reduce((total,r)=>total+r.n,0).toPrecision(14));
    function remaining(){
      const value=Number((item.quantity-sum(allocations())).toPrecision(14));
      $('move-left').textContent=!Number.isFinite(value)?'请填写各位置数量':value<0?'分配数量超出库存':'原位置剩余 '+value+item.unit;
    }
    qty.oninput=extra.oninput=remaining;
    $('move-add').onclick=()=>{
      const row=document.createElement('div');
      row.innerHTML='<input list="loc-list" required placeholder="完整位置" aria-label="分配位置"><input required type="number" step="any" min="0" placeholder="数量" aria-label="分配数量"><button class="link-btn" type="button">移除</button>';
      row.lastElementChild.onclick=()=>{row.remove();remaining();};
      extra.append(row);
      remaining();
      row.firstElementChild.focus();
    };
    qty.max=item.quantity;
    qty.value=opening?Math.min(1,item.quantity):item.quantity;
    remaining();
    $('move-title').textContent=opening?'登记开封':'移动物品';
    $('move-close').setAttribute('aria-label',opening?'取消开封':'取消移动');
    $('qty-label').textContent=opening?'开封数量':'移动数量';
    form.querySelector('[type=submit]').textContent=opening?'确认开封':'确认移动';
    $('move-note').textContent=opening?'只开封部分时，剩余数量保留为未开封。':'移动部分数量会分成两批，原位置保留剩余数量。';
    if(container)$('move-note').textContent='整件移动，内含 '+childrenOf(id).length+' 批物品，完整位置会同步更新。';
    $('move-visual').hidden=$('move-picker').hidden=target.closest('label').hidden=target.disabled=opening;
    const fields=$('opening-fields'),date=$('opened-on'),days=$('opened-days');
    date.value=date.max=todayStr();
    days.value=item.shelfAfterOpen||'';
    function previewLimit(){
      const after=date.value && days.value && days.validity.valid?addDays(date.value,days.valueAsNumber):'';
      const limit=[item.expiryDate,after].filter(Boolean).sort()[0];
      $('opening-limit').textContent=limit?'提醒依据 · '+limit+' 到期':'未设期限，仅记录开封日期';
    }
    date.oninput=days.oninput=previewLimit;
    $('move-open').onchange=()=>{
      fields.disabled=fields.hidden=!(opening || $('move-open').checked);
      previewLimit();
    };
    $('move-open').onchange();
    $('move-opening').hidden=opening||!!item.openDate||KB.typeOf(item)!=='消耗品';
    $('move-picker').replaceChildren();
    const sync=Spaces.picker($('move-picker'),v=>{target.value=v;parent.value='';});
    boxSelect(parent,item,'',path=>{target.value=path;sync(path);});
    if(opening)parent.closest('label').hidden=true;
    const paths=new Map();
    for(const e of state.events){
      if(e.type!=='stock'||!item.location||e.routeFrom!==item.location||!e.routeTo) continue;
      paths.set(e.routeTo,(paths.get(e.routeTo)||0)+1);
    }
    for(const [to] of [...paths].sort((a,b)=>b[1]-a[1]).slice(0,3)){
      const btn=document.createElement('button');
      btn.type='button';btn.className='link-btn';btn.textContent='常用 › '+to;
      btn.onclick=()=>{parent.value='';target.value=to;sync(to);};
      routes.append(btn);
    }
    const visual=$('move-visual'), home=$('move-home'), back=$('move-back');
    const cabinet=$('move-cabinet'), fridge=$('move-fridge');
    function resetMap() {
      home.hidden=false;
      back.hidden=cabinet.hidden=fridge.hidden=true;
    }
    function selectDestination(value) {
      parent.value='';
      target.value=value;
      sync(value);
      visual.open=false;
      resetMap();
      target.scrollIntoView({block:'center'});
    }
    visual.open=false;
    resetMap();
    back.onclick=resetMap;
    home.querySelectorAll('button').forEach(b=>b.remove());
    Spaces.bindMap(home,value=>{
      const info=Spaces.describe(value);
      if (!info.levels.length || info.level) return selectDestination(value);
      home.hidden=true;
      back.hidden=false;
      if(value.startsWith('冰箱-')) {
        fridge.hidden=false;
        Spaces.fridge(fridge,[],statusOf,selectDestination,target.value);
      } else {
        Spaces.cabinet(cabinet,value,[],statusOf,selectDestination);
        if (cabinet.hidden) return selectDestination(value);
      }
      visual.scrollIntoView({block:'nearest'});
    });
    target.oninput=()=>{parent.value='';target.value=target.value.replace(/[\r\n]/g,'');sync(target.value);};
    $('move-close').onclick=()=>showSheet('sheet-move',false);
    form.onsubmit=async e=>{
      e.preventDefault();
      const submit=form.querySelector('[type=submit]');
      if (submit.disabled) return;
      const rows=opening?[{location:item.location,n:qty.valueAsNumber}]:allocations();
      const total=Number(item.quantity),amount=sum(rows),location=rows[0].location;
      if(!opening && (rows.some((r,i)=>!r.location||(r.location===item.location&&(i||parent.value===(item.containerId||'')))) ||
        new Set(rows.map(r=>r.location)).size!==rows.length)) return toast('请为每份选择不同的新位置');
      if(rows.some(r=>!(r.n>0)) || !(amount<=total)) return toast('请检查各位置数量及总数');
      if(item.borrower&&(amount<total||rows.length>1))return toast('借出中的物品请先确认归还再拆分');
      const updatedAt=Date.now(),moved={...item,location,updatedAt};
      if(!fields.disabled){
        moved.openDate=date.value;
        moved.shelfAfterOpen=days.value?days.valueAsNumber:'';
      }
      const changes=[];
      let sourceUsed=false;
      if(amount<total){
        changes.push({store:'items',expect:item,put:{...item,quantity:Number((total-amount).toPrecision(14)),updatedAt}});
        sourceUsed=true;
      }
      for(const {location:to,n} of rows){
        const part={...moved,location:to,quantity:n};
        if(!opening){
          if(to===location&&parent.value)part.containerId=parent.value;
          else delete part.containerId;
        }
        const peer=!opening && !container && state.items.find(i=>i.id!==item.id && i.quantity>0 && i.location===to && sameLot(i,part));
        const route=opening?{}:{routeFrom:item.location,routeTo:to,routeQty:n};
        if(peer){
          changes.push({store:'items',expect:peer,put:{...peer,quantity:Number((Number(peer.quantity)+n).toPrecision(14)),updatedAt},...route});
        }else if(!sourceUsed){
          changes.push({store:'items',expect:item,put:part,...route});
          sourceUsed=true;
        }else{
          changes.push({store:'items',add:{...part,id:makeItem({}).id,rootId:item.rootId||item.id},...route});
        }
      }
      if(!sourceUsed) changes.push({store:'items',remove:item.id,expect:item});
      submit.disabled=true;
      try {

        const action=(rows.length>1?'分配':amount<total?'拆分':'')+(opening?'开封':!fields.disabled?'移位并开封':'移位');
        if (opening) await DB.commit(changes,action);
        else await commitLocation(changes,moved,action);
        state.items=await DB.getAllItems();
        showSheet('sheet-move',false);
        markCalDirty();
        renderItems();
        toast(opening?'已登记开封':rows.length>1?'已分配到 '+rows.length+' 个位置':'已移至 '+location);
      } catch (err) { toast(err.message||'保存时出错，请刷新核对库存'); }
      finally { submit.disabled=false; }
    };
    showSheet('sheet-move',true);
  }
  function locateStock(it){
    if(!it?.location || !(it.quantity>0)) return toast('暂无在库位置');
    showView('items');
    state.filter.q=$('search-q').value=it.name;
    $('map-alert').checked=false;
    jumpToSpace(it.location,true);
    const panel=[$('fridge'),$('cabinet')].find(el=>!el.hidden);
    if(panel){
      panel.open=true;
      panel.scrollIntoView({block:'start'});
    }else{
      $('filter-location').value=it.location;
      renderItems();
      $('items-list').scrollIntoView({block:'start'});
      toast(it.location);
    }
  }
  function stockGroups(box,groups,focus){
    for(const [key,rows] of groups){
      const group=document.createElement('details');
      group.className='xm-panel';
      group.open=rows.some(i=>i.name===focus);
      group.innerHTML='<summary>'+escapeHtml(key||'未定位')+' · '+rows.length+' 批</summary>';
      for(const row of rows){
        const btn=document.createElement('button');
        btn.className='link-btn';
        btn.textContent=row.name+' · '+row.quantity+row.unit+(statusOf(row).expired?' · 已过期':'')+
          (focus?'':' · '+(row.location||'未定位'))+' ›';
        btn.onclick=()=>{
          if(focus) $('distribution').close();
          if(row.location) locateStock(row);
          else openItemSheet(row.id);
        };
        group.append(btn);
      }
      box.append(group);
    }
  }
  function favorite(it){
    return state.settings.personal.favorites?.includes(placeKey(it)) || false;
  }
  const assetFields={city:'memoryCity',day:'memoryDate',story:'story',plan:'disposal',who:'borrower',start:'lentOn',due:'returnDue',order:'orderNumber'};
  let proof='',proofBusy=false,proofVersion=0,parts=[];
  function setProof(src){
    proof=src||'';
    const img=$('asset-preview');
    img.hidden=$('asset-clear').hidden=!proof;
    if(proof)img.src=proof;else img.removeAttribute('src');
  }
  function showParts(){
    const names=$('asset-parts').value.split('\n').map(s=>s.trim()).filter(Boolean);
    const old=parts.slice();
    parts=names.map(name=>{
      const at=old.findIndex(p=>p.name===name);
      return at<0?{name,present:false}:old.splice(at,1)[0];
    });
    const box=$('parts-check');box.replaceChildren();
    if(parts.length)box.append('勾选已齐备的配件');
    for(const part of parts){
      const label=document.createElement('label'),check=document.createElement('input');
      check.type='checkbox';check.checked=part.present;
      check.onchange=()=>part.present=check.checked;
      label.append(check,part.name);box.append(label);
    }
  }
  function loadAssets(it={}){
    proofVersion++;proofBusy=false;
    for(const [id,k] of Object.entries(assetFields))$('asset-'+id).value=it[k]||'';
    $('asset-start').max=todayStr();
    $('asset-who').readOnly=!!it.borrower;
    $('asset-who').placeholder=it.borrower?'请在详情归还':'部分借出请先拆分批次';
    parts=(it.parts||[]).map(p=>({...p}));
    $('asset-parts').value=parts.map(p=>p.name).join('\n')||it.accessories||'';
    showParts();setProof(it.receipt);
  }
  function bindAssets(){
    $('assets-panel').ontoggle=renderAssetGallery;
    $('assets-filter').onchange=renderAssetGallery;
    $('asset-parts').oninput=showParts;
    $('asset-clear').onclick=()=>{proofVersion++;proofBusy=false;setProof('');};
    $('asset-file').onchange=async e=>{
      const file=e.target.files[0];if(!file)return;
      e.target.value='';
      const token=++proofVersion;proofBusy=true;
      try{
        const src=await compressImageFile(file,1400,.8,260*1024);
        if(token===proofVersion)setProof(src);
      }catch{toast('凭证读取失败，请重新选择');}
      finally{if(token===proofVersion)proofBusy=false;}
    };
  }
  function renderAssetGallery(){
    const grid=$('assets-grid');grid.replaceChildren();
    if(!$('assets-panel').open)return;
    const mode=$('assets-filter').value;
    const rows=state.items.filter(i=>i.quantity>0&&({
      收藏图鉴:KB.typeOf(i)==='收藏品'||favorite(i)||i.story||i.memoryCity||i.memoryDate,
      借出中:i.borrower,借还历史:i.loans?.length,待处理:i.disposal||i.attributes?.assetStatus==='闲置',
      套装配件:i.parts?.length||i.accessories,购买凭证:i.orderNumber||i.receipt||i.warranty
    })[mode]);
    if(mode==='借出中')rows.sort((a,b)=>(a.returnDue||'9999').localeCompare(b.returnDue||'9999'));
    $('assets-total').textContent=rows.length?'在库 '+rows.length+' 批 · 点击查看详情':'暂无记录，可在物品编辑页填写';
    function draw(start){
      for(const i of rows.slice(start,start+18)){
        const b=document.createElement('button');
        if(i.photo&&!i.art){
          const img=new Image();img.loading='lazy';img.className='thumb';lazyPhoto(img,i.photo);img.alt='';b.append(img);
        }else b.innerHTML=itemThumbnail(i.name,i.category,i.art,true);
        const note=mode==='借出中'?[i.borrower,i.returnDue,i.returnDue&&i.returnDue<todayStr()?'已逾期':''].filter(Boolean).join(' · '):
          mode==='待处理'?i.disposal||'闲置':mode==='套装配件'?partStatus(i):i.memoryCity||'';
        const name=document.createElement('strong'),loc=document.createElement('small');
        name.textContent=i.name;loc.textContent=i.location||'未定位';
        b.append(name,note,loc);b.onclick=()=>stockDetail(i.id);grid.append(b);
      }
      if(rows.length>start+18){
        const more=document.createElement('button');more.textContent='查看更多';
        more.onclick=()=>{more.remove();draw(start+18);};grid.append(more);
      }
    }
    draw(0);
  }
  function partStatus(i){
    return i.parts?.length?'配件齐备 '+i.parts.filter(p=>p.present).length+'/'+i.parts.length:i.accessories||'';
  }
  function assetDetail(row,section,line,action){
    for(const [key,label] of [['memoryCity','纪念地点'],['memoryDate','纪念日期'],['story','故事'],['disposal','闲置处理'],['orderNumber','订单编号'],['warranty','保修截止']]){
      if(row[key])line(section,label+' · '+row[key]);
    }
    if(row.receipt){
      const details=document.createElement('details'),head=document.createElement('summary'),img=new Image();
      head.textContent='查看凭证';img.alt='购买或保修凭证';img.loading='lazy';img.src=row.receipt;
      details.append(head,img);section.append(details);
    }
    if(row.parts?.length||row.accessories)line(section,partStatus(row));
    for(const part of row.parts||[])line(section,(part.present?'✓ ':'待核对 · ')+part.name);
    if(row.borrower){
      line(section,'借给 '+row.borrower+' · '+(row.lentOn||'日期未记')+(row.returnDue?' · 应还 '+row.returnDue:''));
      action(section,'确认归还',async()=>{
        if(!confirm('确认 '+row.borrower+' 已归还整批「'+row.name+'」？'))return;
        const loan={who:row.borrower,start:row.lentOn||'',due:row.returnDue||'',end:todayStr()};
        const put={...row,borrower:'',lentOn:'',returnDue:'',loans:[loan,...(row.loans||[])],updatedAt:Date.now()};
        try{
          await DB.commit([{store:'items',expect:row,put}],'归还');
          state.items=await DB.getAllItems();renderItems();toast('已归还，原存放位置已保留');
        }catch{toast('记录已变化，请刷新核对');}
      });
    }
    if(row.loans?.length){
      const d=document.createElement('details'),head=document.createElement('summary');
      head.textContent='借还历史 · '+row.loans.length;d.append(head);
      for(const l of row.loans)line(d,l.who+' · '+(l.start||'日期未记')+' 借出 · '+l.end+' 归还');
      section.append(d);
    }
  }
  function stockDetail(id){
    const it=state.items.find(i=>i.id===id);
    if(!it) return;
    const dialog=$('distribution'),box=dialog.querySelector('div');
    dialog.querySelector('h3').textContent=it.name;
    const key=productKey(it);
    const rows=state.items.filter(i=>productKey(i)===key).sort(useOrder);
    const totals=new Map();
    for(const i of rows) if(i.quantity>0 && !statusOf(i).expired)
      totals.set(i.unit,(totals.get(i.unit)||0)+Number(i.quantity));
    const line=(root,text)=>{
      const p=document.createElement('p');
      p.textContent=text;
      root.append(p);
    };
    const action=(root,title,fn)=>{
      const btn=document.createElement('button');
      btn.className='link-btn';
      btn.textContent=title;
      btn.onclick=()=>{dialog.close();fn();};
      root.append(btn);
    };
    box.replaceChildren();
    const hero=document.createElement('header');
    hero.className='product-hero';
    hero.innerHTML=itemThumbnail(it.name,it.category,it.art,true);
    if(it.photo&&!it.art){
      const img=new Image();img.alt='';img.className='thumb';lazyPhoto(img,it.photo);hero.replaceChildren(img);
    }
    line(hero,[it.quantity<=0?'已用完':'',it.brand,it.category,it.attributes?.model,it.color,it.season,it.packSize?'每'+it.packKind+it.packSize+it.unit:'',it.location||'未定位'].filter(Boolean).join(' · '));
    box.append(hero);
    line(box,'未过期库存 · '+([...totals].map(([u,n])=>Number(n.toPrecision(14))+u).join('、')||'0'));
    const tools=document.createElement('section');
    tools.className='product-actions';
    box.append(tools);
    action(tools,favorite(it)?'取消收藏':'☆ 收藏',async()=>{
      const personal=state.settings.personal,keys=new Set(personal.favorites||[]);
      if(keys.has(placeKey(it))) keys.delete(placeKey(it)); else keys.add(placeKey(it));
      try{
        const favorites=[...keys];
        await saveSetting('personal',{...personal,favorites});
        personal.favorites=favorites;
        renderItems();
        toast(favorite(it)?'已收藏，分类内优先显示':'已取消收藏');
      }catch{toast('收藏保存失败');}
    });
    action(tools,'复制添加',()=>openItemSheet(id,true));
    action(tools,'加入待购',()=>addToShopping(id));
    action(tools,'再次入库',()=>openItemSheet(id,true,true));
    const regular=state.settings.personal.regularProducts?.includes(key);
    action(tools,regular?'取消常购':'设为常购',async()=>{
      const personal=state.settings.personal,keys=new Set(personal.regularProducts||[]);
      if(regular)keys.delete(key);else keys.add(key);
      const regularProducts=[...keys];
      try{
        await saveSetting('personal',{...personal,regularProducts});
        personal.regularProducts=regularProducts;
        renderItems();
        toast(regular?'已取消常购':'已加入物品页「常购」');
      }catch{toast('常购保存失败');}
    });
    const active=rows.filter(r=>r.quantity>0).sort((a,b)=>Number(b.id===id)-Number(a.id===id));
    const others=document.createElement('details');
    others.className='batch-fold';
    others.innerHTML='<summary>其他批次 · '+active.filter(r=>r.id!==id).length+'</summary>';
    for(const row of active){
      const section=document.createElement('section'),s=statusOf(row);
      section.className='batch-brief';
      const type=KB.typeOf(row);
      const info=[row.id!==id?row.location||'未定位':'',active.length>1||s.expired?row.quantity+row.unit:'',
        row.member==='我'?'':row.member,s.opened?'已开封':'',s.eff?s.eff+(s.expired?' 已过期':' 到期'):'',
        row.price!==''&&row.price!=null?'¥'+row.price+'/'+row.unit:''].filter(Boolean);
      if(info.length)line(section,info.join(' · '));
      if(row.note)line(section,'备注 · '+row.note);
      assetDetail(row,section,line,action);
      const attrs=Object.entries(row.attributes||{}).filter(([k,v])=>attributeLabels[k]&&v).map(([k,v])=>attributeLabels[k]+' '+v);
      if(type!=='消耗品'||attrs.length)line(section,[type,...attrs].join(' · '));
      if(type==='收纳容器'){
        const contents=childrenOf(row.id);
        line(section,'容器内 · '+contents.length+' 批');
        const grid=document.createElement('div');
        grid.className='inside-grid';
        section.append(grid);
        for(const child of contents){
          action(grid,child.name+' × '+child.quantity+child.unit,()=>stockDetail(child.id));
          grid.lastChild.insertAdjacentHTML('afterbegin',itemThumbnail(child.name,child.category,child.art,true));
        }
        if(row.quantity===1)action(section,'＋ 放入新物品',()=>{
          openItemSheet(null);$('item-form').dataset.locationLocked='1';setLocation(KB.containerPath(row),row.id);
        });
      }
      if(row.containerId)action(section,'查看所属容器',()=>stockDetail(row.containerId));
      if(!s.expired&&type==='消耗品') action(section,'消耗',()=>quickUse(row.id));
      action(section,'编辑',()=>openItemSheet(row.id));
      if(row.location) action(section,'定位',()=>locateStock(row));
      action(section,'移动',()=>openMove(row.id));
      (row.id===id?box:others).append(section);
    }
    if(others.childElementCount>1)box.append(others);
    const roots=new Set(rows.map(i=>i.rootId||i.id));
    const events=state.events.filter(e=>e.type==='stock' && (roots.has(e.root) ||
      (!e.root && rows.some(row=>row.id===e.itemId)))).sort((a,b)=>b.ts-a.ts);
    const purchases=[...new Map(rows.map(r=>[r.rootId||r.id,r])).values()].sort((a,b)=>
      (b.purchaseDate||'').localeCompare(a.purchaseDate||'')||b.createdAt-a.createdAt);
    const prices=purchases.filter(r=>r.price!==''&&r.price!=null&&Number.isFinite(Number(r.price)));
    if(prices.some(r=>Number(r.price)!==Number(prices[0].price)))line(box,'最近单价 ¥'+prices[0].price+' · 最低 ¥'+prices.reduce((min,r)=>Math.min(min,Number(r.price)),Infinity)+' / '+it.unit);
    for(const [title,list] of [['采购与单价',purchases],['移动记录',events.filter(e=>e.routeTo||e.from&&e.to&&e.from!==e.to||e.action==='拆分移位'&&e.to&&!e.from)],['库存变动与消耗',events]]){
      if(!list.length)continue;
      const group=document.createElement('details');
      group.className='xm-panel product-log';
      group.innerHTML='<summary>'+title+' · '+list.length+(list===purchases?'':' · 近7天')+'</summary>';
      group.ontoggle=()=>{
        if(!group.open || group.childElementCount>1) return;
        for(const e of list) line(group,list===purchases?[e.purchaseDate||(e.createdAt&&localDate(new Date(e.createdAt))),
          e.purchaseSource,e.location,e.price!==''&&e.price!=null?'¥'+e.price+'/'+e.unit:'未填价格'].filter(Boolean).join(' · '):e.date+' · '+describeChange(e));
      };
      box.append(group);
    }
    dialog.showModal();
    dialog.scrollTop=0;
  }
  function showDistribution(it){
    const dialog=$('distribution'),box=dialog.querySelector('div');
    dialog.querySelector('h3').textContent=it.category+' · 在库分布';
    box.replaceChildren();
    const groups=new Map();
    for(const row of state.items){
      if(!(row.quantity>0) || row.category!==it.category) continue;
      const key=row.location||'';
      if(!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(row);
    }
    if(!groups.size) box.textContent='暂无库存';
    stockGroups(box,groups,it.name);
    dialog.showModal();
  }
  function openMappedSpace(value,keepSearch=false){
    jumpToSpace(value,keepSearch);
    const panel=value.startsWith('冰箱-')?$('fridge'):$('cabinet');
    if(!panel.hidden && (!Spaces.describe(value).level||keepSearch)){
      panel.open=true;
      panel.scrollIntoView({block:'start'});
    }
  }
  function spaceRecords(){
    return state.events.filter(e=>e.type==='space').sort((a,b)=>b.ts-a.ts);
  }
  function renderSpaceTools(path,rows,markers,query){
    const personal=state.settings.personal;
    const pins=Array.isArray(personal.spacePins)?personal.spacePins.filter(p=>typeof p==='string'&&p):[];
    function links(id,title,paths,keep){
      const root=$(id);
      root.replaceChildren();root.hidden=!paths.length;
      if(!paths.length)return;
      const head=document.createElement('strong');head.textContent=title;root.append(head);
      for(const [location,label] of paths){
        const b=document.createElement('button');
        b.className='mini';b.textContent=label;b.onclick=()=>openMappedSpace(location,keep);
        root.append(b);
      }
    }
    links('space-pins','收藏位置',pins.map(p=>[p,p]),false);
    const hits=new Map();
    if(query)for(const i of markers)if(i.location)hits.set(i.location,(hits.get(i.location)||0)+1);
    links('space-hits','匹配位置',[...hits].map(([p,n])=>[p,p+' · '+n+' 批']),true);
    for(const b of document.querySelectorAll('#fridge-map .fridge-tier,#cabinet-map .fridge-tier')){
      b.classList.toggle('search-tier',!!query && markers.some(i=>Spaces.matches(i.location,b.title)));
    }
    const panel=$('space-tools');
    panel.hidden=!path||path==='其他位置';
    if(panel.dataset.path!==path)panel.open=false;
    panel.dataset.path=path;
    if(panel.hidden)return;
    const saved=pins.includes(path);
    const here=p=>Object.hasOwn(Spaces.rooms,path)?Spaces.roomOf(p)===path:Spaces.matches(p,path);
    const stock=rows.filter(i=>here(i.location));
    panel.querySelector('summary').textContent=(saved?'★ ':'')+path+' · '+stock.length+' 批 · 位置管理';
    const tools=panel.querySelector('div');tools.replaceChildren();
    function button(label,fn){
      const b=document.createElement('button');b.className='mini';b.textContent=label;
      b.onclick=async()=>{
        b.disabled=true;
        try{await fn();}catch(err){toast(err.message);}finally{b.disabled=false;}
      };
      tools.append(b);
    }
    button(saved?'取消位置收藏':'☆ 收藏位置',async()=>{
      const next=saved?pins.filter(p=>p!==path):[path,...pins];
      await saveSetting('personal',{...personal,spacePins:next});
      personal.spacePins=next;
      renderItems();
    });
    button('标记已整理',async()=>{
      const ts=Date.now();
      const event={id:'tidy-'+ts,type:'space',action:'整理',date:todayStr(),ts,path};
      await DB.putEvent(event);
      state.events.push(event);renderItems();toast('已记录整理日期');
    });
    for(const i of stock.filter(i=>KB.typeOf(i)==='收纳容器')){
      button(KB.containerPath(i)+' · 内含 '+childrenOf(i.id).length+' 批',()=>stockDetail(i.id));
    }
    const records=spaceRecords();
    const tidy=records.find(e=>e.action==='整理'&&e.path===path);
    const audit=records.find(e=>e.action==='盘点'&&e.places.some(p=>here(p.path)));
    const latest=audit?.places.filter(p=>here(p.path))||[];
    const count=latest.reduce((n,p)=>n+p.checked,0);
    panel.querySelector('p').textContent='上次整理 · '+(tidy?.date||'暂无记录')+'　最近盘点 · '+
      (audit?audit.date+' 核对 '+count+' 批':'暂无记录');
  }
  function jumpToSpace(value,keepSearch=false,status="",missing=false) {
    if(!value) $('back-dish').hidden=true;
    const f=state.filter;
    f.cat=f.member=$('filter-cat').value=$('filter-member').value='全部';
    if (!keepSearch) f.q=$('search-q').value='';
    $('filter-location').value='';
    f.status=status;
    buildStatusChips();
    unassigned=missing;
    $('fridge').open=$('cabinet').open=false;
    spacePath=value;
    syncFilter(value==='其他位置'?'':value);
    $('space-map').open=false;
    renderItems();
    $('space-map').scrollIntoView({block:'start'});
  }
  function bindStockShortcuts(){
    const list=$('items-list');
    let timer,start;
    const cancel=()=>{clearTimeout(timer);start=null;};
    list.addEventListener('pointerdown',e=>{
      cancel();
      if(e.button!==0||!e.isPrimary||$('batch-tools').open||!e.target.closest('.card-body')||e.target.closest('button,input'))return;
      start=e;
      const id=e.target.closest('.card').querySelector('.stock-detail').dataset.id;
      timer=setTimeout(()=>{cancel();stockDetail(id);},550);
    });
    list.addEventListener('pointermove',e=>{
      if(start&&Math.hypot(e.clientX-start.clientX,e.clientY-start.clientY)>9)cancel();
    });
    for(const type of ['pointerup','pointercancel','pointerleave'])list.addEventListener(type,cancel);
    $('primary-act').onchange=async e=>{
      state.settings.personal.primaryAct=e.target.value;
      await persistPersonal();renderItems();
    };
    $('recent-stock').ontoggle=renderRecent;
    $('trash').ontoggle=renderTrash;
    $('verify-file').onchange=async e=>{
      const file=e.target.files[0];if(!file)return;
      e.target.value='';
      const out=$('verify-result');
      out.textContent='检查中…';
      try{
        const data=JSON.parse(await file.text());
        checkRecords(data);
        const missing=dataStores.filter(k=>!Array.isArray(data[k]));
        if(missing.length)throw Error('缺少数据表 · '+missing.join('、'));
        if(KB.cascade(data.items,[]).length)throw Error('容器与物品位置不一致');
        out.textContent='记录结构和容器关联通过检查 · '+data.items.length+' 批物品 · '+data.recipes.length+' 道菜谱 · '+data.nutrition.length+' 条饮食记录 · '+photoCount(data)+' 张不同图片'+(data.settings?'':' · 未含偏好设置');
      }catch(err){out.textContent='检查失败 · '+(err instanceof SyntaxError?'文件格式错误':err.message);}
    };
  }
  function renderRecent(){
    const panel=$('recent-stock');
    if(!panel.open)return;
    const box=panel.querySelector('div');
    box.replaceChildren();
    const rows=state.items.filter(i=>i.quantity>0).sort((a,b)=>(b.updatedAt||b.createdAt||0)-(a.updatedAt||a.createdAt||0));
    function group(label,key,items,limit,click){
      const seen=new Set(),section=document.createElement('section');
      for(const it of items){
        const text=key(it);
        if(!text||seen.has(text))continue;
        seen.add(text);
        const button=document.createElement('button');
        button.className='mini';button.textContent=text;button.onclick=()=>click(it);
        section.append(button);
        if(seen.size===limit)break;
      }
      if(seen.size)box.append(label,section);
    }
    group('最近变动',i=>i.name,rows,6,i=>stockDetail(i.id));
    group('最近位置',i=>i.location,rows,4,i=>{
      jumpToSpace('');$('filter-location').value=i.location;$('filter-location').onchange();
    });
    group('收藏',i=>i.name,rows.filter(favorite),Infinity,i=>stockDetail(i.id));
    if(!rows.length)box.textContent='暂无在库物品';
  }
  function renderItems() {
    renderAssetGallery();
    renderSpaceInsight();
    renderRecent();
    $('stock-brands').replaceChildren(...[...new Set(state.items.map(i=>i.brand).filter(Boolean))].map(b=>new Option(b,b)));
    const f = state.filter;
    const pick = $('filter-location'), place = pick.value;
    const places = [...new Set(state.items.map(i=>i.location).filter(Boolean))];
    pick.innerHTML = '<option value="">全部位置</option>'+places.map(l=>'<option>'+escapeHtml(l)+'</option>').join('');
    if (places.includes(place)) pick.value = place;
    const rooms=Object.keys(Spaces.rooms);
    const stock=state.items.filter(i=>i.quantity>0);
    const matchText=i=>[i.name,i.brand,i.location,Spaces.describe(i.location).search].join(' ').toLowerCase().includes(f.q.toLowerCase());
    const targets=f.q ? stock.filter(matchText) : stock;
    const selectTier=(value,status,missing)=>jumpToSpace(value,true,status,missing);
    const thumbnail=it=>itemThumbnail(it.name,it.category,it.art,true);
    Spaces.cabinet($('cabinet'),spacePath,targets,statusOf,selectTier,thumbnail);
    $('fridge').hidden=!/^冰箱(?:-|$)/.test(spacePath);
    if ($('fridge').hidden) $('fridge').open=false;
    else Spaces.fridge($('fridge'),targets,statusOf,selectTier,spacePath,thumbnail);
    $('fridge-filter').hidden=spacePath!=='冰箱';
    $('fridge-filter').textContent='当前范围 · 整台冰箱';
    $('fridge-help').textContent=(f.q?'搜索“'+f.q+'” · ':'')+'点层板查看批次 · 橙色临期，红色已过期';
    const markers=$('map-alert').checked?targets.filter(i=>rank(i)>=2):targets;
    renderSpaceTools(spacePath||place,stock,markers,f.q);
    const kinds=$('map-count').value==='kind';
    const mapped=Spaces.markMap($('home-map'),markers,f.q,statusOf,kinds);
    $('find-map').hidden=!f.q;
    $('find-map').textContent=$('map-alert').checked?'图上查找全部匹配物品':'图上查找 · '+mapped+' 批已定位';
    $('map-caption').textContent=(f.q?'“'+f.q+'” · ':'')+(kinds?'同名合计为一种':'按位置计批')+' · 橙色临期，红色已过期'+
      (markers.length>mapped?' · '+(markers.length-mapped)+' 批未标在图上':'');
    Spaces.shelves($('shelf-nav'),spacePath,targets,(value,missing)=>{
      unassigned=missing;
      syncFilter(value);
      spacePath=value;
      renderItems();
    },value=>{
      openItemSheet(null);
      $('item-form').dataset.locationLocked='1';
      setLocation(value);
    },unassigned);
    let activeRoom=Spaces.roomOf(spacePath)||spacePath;
    const other=stock.some(i=>!Spaces.roomOf(i.location))?['其他位置']:[];
    if (activeRoom==='其他位置' && !other.length) spacePath=activeRoom='';

    $('space-exit').hidden=!spacePath && !$('fridge').open && !$('cabinet').open;
    $('room-links').replaceChildren(...[...rooms,...other,''].map(room=>{
      const button=document.createElement('button');
      button.setAttribute('aria-pressed',String(activeRoom===room));
      const roomItems=markers.filter(i=>(Spaces.roomOf(i.location)||'其他位置')===room);
      button.textContent=room ? room+' '+(kinds?new Set(roomItems.map(i=>i.name.trim())).size:roomItems.length) : '全部空间';
      button.onclick=()=>jumpToSpace(room,!!room);
      return button;
    }));
    let list = state.items.filter(i=>!pick.value || i.location===pick.value);
    if (spacePath==='其他位置') list=list.filter(i=>!Spaces.roomOf(i.location));
    else if (spacePath) list=list.filter(i=>rooms.includes(spacePath)
      ? Spaces.roomOf(i.location)===spacePath
      : Spaces.matches(i.location,spacePath));
    if (unassigned) list=list.filter(i=>!Spaces.describe(i.location).level);
    if (f.cat !== '全部') list = list.filter(i => f.cat.startsWith('@group:') ? KB.groupOf(i.category)===f.cat.slice(7) : i.category===f.cat);
    if (f.member !== '全部') list = list.filter(i => (i.member || '我') === f.member);
    if (f.q) list = list.filter(matchText);
    const archived=list.filter(i=>Number(i.quantity)===0);
    const hit=$('archive-hit');
    hit.hidden=!f.q||!archived.length||f.status==='finished';
    hit.textContent='查看已用完记录 · '+archived.length+' 批 ›';
    hit.onclick=()=>$('status-chips').querySelector('[data-status=finished]').click();
    const regular=f.status==='regular';
    const history=f.status==='finished'||regular;
    const signature=JSON.stringify([f,spacePath,unassigned,pick.value]);
    if(archiveView.filter!==signature){
      archiveView.filter=signature;
      archiveView.limit=24;
      archiveView.selected.clear();
    }
    $('batch-tools').hidden=history;
    $('inside-tier').hidden=true;
    if(history){
      filteredIds=[];selectedIds.clear();updateCount();
      const keys=new Set(state.settings.personal.regularProducts||[]);
      renderArchive(regular?list.filter(i=>keys.has(productKey(i))):archived,regular);
      return;
    }
    if(f.status!=='low')list=list.filter(i=>i.quantity>0);
    if (f.status === 'expired') list = list.filter(i => statusOf(i).expired);
    else if (f.status === 'expiring') list = list.filter(i => statusOf(i).expiring);
    else if (f.status === 'low') list = list.filter(i => statusOf(i).stockLow);
    else if (f.status==='opened') list=list.filter(i=>i.quantity>0 && i.openDate);
    else if (f.status==='sealed') list=list.filter(i=>i.quantity>0 && !i.openDate);
    const priority=new Map(list.map(i=>{
      const s=statusOf(i);
      return [i,{rank:s.expired?3:s.expiring?2:s.stockLow?1:0,fav:Number(favorite(i)),days:s.expiryDays??Infinity}];
    }));
    list.sort((a,b)=>{
      const x=priority.get(a),y=priority.get(b);
      return y.rank-x.rank||y.fav-x.fav||x.days-y.days;
    });
    filteredIds=list.map(i=>i.id);selectedIds.clear();updateCount();showStockStyle();
    const tier=$('inside-tier');
    tier.replaceChildren();
    tier.hidden=!list.length||!Spaces.describe(spacePath).level;
    if(!tier.hidden){
      for(const it of list){
        const btn=document.createElement('button');
        btn.innerHTML=itemThumbnail(it.name,it.category,it.art,true);
        btn.append(it.name+' · '+it.quantity+it.unit);
        btn.title=it.location;
        btn.onclick=()=>stockDetail(it.id);
        tier.append(btn);
      }
    }
    const box = $('items-list');
    const preferred=state.settings.personal.primaryAct;
    box.dataset.primary=['move','locate','buy'].includes(preferred)?preferred:'use';
    if (!list.length) { box.onclick=null;visibleCount.clear();box.innerHTML = state.items.length ? '<p class="empty">没有符合条件的物品</p>' : '<p class="empty">点击 + 添加物品</p>'; return; }
    const groups = new Map();
    for (const item of list) {
      const key = priority.get(item).rank || item.category;
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(item);
    }
    // Keep all batch IDs selectable even before the next page is drawn.
    const changed=pageFilter!==signature;
    if(changed){visibleCount.clear();pageFilter=signature;}
    const pages=[];
    function paged(rows,render,group){
      function draw(from){
        const end=Math.min(from?from+24:visibleCount.get(group)||24,rows.length);
        visibleCount.set(group,end);
        let html=rows.slice(from,end).map(render).join('');
        if(end<rows.length){
          const id=pages.push(()=>draw(end))-1;
          html+='<button class="link-btn more-stock" data-page="'+id+'">再显示 '+Math.min(24,rows.length-end)+' 批 · 剩余 '+(rows.length-end)+'</button>';
        }
        return html;
      }
      return draw(0);
    }
    const renderStockGroup=([key,items])=>{
      const label = typeof key === 'number' ? ['','需要补货','临近到期','已过期'][key] : key;
      const batches = new Map();
      for (const it of items) {
        if (!batches.has(it.name)) batches.set(it.name, []);
        batches.get(it.name).push(it);
      }
      const renderCard=it=>cardHtml(it,typeof key!=="number");
      for(const rows of batches.values()) rows.sort(useOrder);
      const ordered=[...batches.values()].flat();
      const firstOfBatch=new Set([...batches.values()].filter(rows=>rows.length>1).map(rows=>rows[0]));
      const cards=key===2 && items.length>5 ? byCategory(items).map(([category,rows])=>
        '<details class="xm-panel"><summary>'+escapeHtml(category)+' · '+rows.length+' 批 · '+expiryHint(rows[0])+'</summary>'+
        paged(rows,renderCard,'expiry:'+category)+'</details>').join('') : ordered.length>24 ?
        paged(ordered,it=>(firstOfBatch.has(it)?'<strong>'+escapeHtml(it.name)+' · '+batches.get(it.name).length+' 个批次</strong>':'')+renderCard(it),key):
        [...batches].map(([name,rows])=>rows.length===1?renderCard(rows[0]):
          '<details class="xm-panel" open><summary>'+escapeHtml(name)+' · '+rows.length+' 个批次</summary>'+rows.map(renderCard).join('')+'</details>').join('');
      return '<details class="stock-group" open><summary class="stock-title level-'+rank(items[0])+'">'+escapeHtml(label)+'<small>'+items.length+' 批</small></summary><div class="list">'+cards+'</div></details>';
    };
    const sections=[...groups];
    const previous=new Map([...box.querySelectorAll('details[data-family]')].map(el=>[el.dataset.family,el.open]));
    const alerts=sections.filter(([key])=>typeof key==='number').map(renderStockGroup);
    const normal=sections.filter(([key])=>typeof key==='string');
    box.innerHTML=alerts.join('')+KB.groups.map(group=>{
      const rows=normal.filter(([key])=>KB.groupOf(key)===group);
      if(!rows.length)return '';
      const open=(!changed?previous.get(group):undefined)??(group!=='其他'||f.cat!=='全部'||f.q||spacePath);
      return '<details class="xm-panel" data-family="'+group+'" '+(open?'open':'')+'><summary>'+group+' · '+rows.reduce((sum,[,items])=>sum+items.length,0)+' 批</summary>'+rows.map(renderStockGroup).join('')+'</details>';
    }).join('');
    bindPhotos(box);
    box.onclick=e=>{
      const next=e.target.closest('[data-page]');
      if(next){
        const fragment=document.createElement('template');
        fragment.innerHTML=pages[Number(next.dataset.page)]();
        for(const c of fragment.content.querySelectorAll('.batch-check'))c.checked=selectedIds.has(c.value);
        bindPhotos(fragment.content);
        next.replaceWith(fragment.content);
        return;
      }
      const btn=e.target.closest('[data-act]');
      if(!btn)return;
      e.stopPropagation();
      const id = btn.dataset.id, act = btn.dataset.act;
      if (act === 'more') toggleActions(btn.closest('.card'),btn.getAttribute('aria-expanded')!=='true');
      if ((act === 'edit' || act === 'edit-more') && !$('batch-tools').open) openItemSheet(id);
      if (act === 'open') openMove(id,true);
      if (act === 'move') openMove(id);
      if (act === 'del') discardItem(id);
      if (act === 'use') quickUse(id);
      if (act === 'detail' && !$('batch-tools').open) stockDetail(id);
      if (act === 'locate') locateStock(state.items.find(it=>it.id===id));
      if (act === 'distribution') showDistribution(state.items.find(it=>it.id===id));
      if (act === 'used') finishItem(id);
      if (act === 'buy') addToShopping(id);
    };
  }
  function rank(it) { const s = statusOf(it); return { expired: 3, expiring: 2, low: 1, ok: 0 }[s.primary]; }
  function lazyPhoto(img,data){
    img.loading='lazy';
    const show=()=>DB.thumbnail(data).catch(()=>data).then(src=>{img.src=src;});
    if(!window.IntersectionObserver)return show();
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(e=>e.isIntersecting)){observer.disconnect();show();}
    },{rootMargin:'160px'});
    observer.observe(img);
  }
  function bindPhotos(root){
    const pending=root.querySelectorAll('img[data-photo-id]');
    if(!pending.length)return;
    const byId=new Map(state.items.map(i=>[i.id,i.photo]));
    for(const img of pending){
      const data=byId.get(img.dataset.photoId);
      if(data)lazyPhoto(img,data);
    }
  }
  function cardHtml(it,hideCategory) {
    const type=KB.typeOf(it),consumable=type==='消耗品';
    const s = statusOf(it);
    const cat = KB.categoryById(it.category);
    let badges = consumable?'':'<span class="badge gray">'+escapeHtml(it.attributes?.progress||it.attributes?.assetStatus||type)+'</span>';
    if(type==='收纳容器')badges='<button type="button" class="badge gray" data-act="detail" data-id="'+escapeHtml(it.id)+'">查看盒内 · '+childrenOf(it.id).length+' 批 ›</button>';
    if (s.expired) badges += '<span class="badge red">已过期</span>';
    if(it.borrower)badges+='<span class="badge orange">'+(it.returnDue&&it.returnDue<todayStr()?'归还逾期':'借出中')+'</span>';
    if(it.disposal)badges+='<span class="badge gray">'+escapeHtml(it.disposal)+'</span>';
    else if (s.expiring) badges += `<span class="badge orange">${s.expiryDays?s.expiryDays+'天后':'今天'}到期</span>`;
    if (s.stockLow && it.quantity>0) badges += '<span class="badge yellow">需要补货</span>';
    if (it.quantity <= 0) badges += '<span class="badge gray">已用完</span>';
    if (s.opened && it.quantity>0) badges += '<span class="badge gray">使用中 · '+escapeHtml(it.openDate.slice(5))+' 开封</span>';
    else if (consumable && it.quantity>0 && (it.expiryDate || it.shelfAfterOpen)) badges+='<span class="badge gray">未开封</span>';
    if(it.packSize && it.quantity>0){
      const full=Math.floor(it.quantity/it.packSize),loose=Number((it.quantity%it.packSize).toPrecision(12));
      badges+='<span class="badge gray">'+escapeHtml('折合 '+full+it.packKind+(loose?' + '+loose+it.unit:''))+'</span>';
    }
    const expLine = s.eff && it.quantity>0 && !s.expiring && !s.expired ? ' · '+escapeHtml(s.eff.slice(5))+' 到期' : '';
    const photo = it.photo && !it.art ? `<img loading="lazy" class="thumb" data-photo-id="${escapeHtml(it.id)}" alt="">` : itemThumbnail(it.name, cat.id, it.art,true);
    if (it.finishDate) badges += '<span class="badge gray">预计用完 '+escapeHtml(it.finishDate.slice(5))+'</span>';
    const price = it.price ? `<span class="price">¥${Number(it.price).toFixed(2)}</span>` : '';
    const member = it.member && it.member !== '我' ? `<span class="m">· ${escapeHtml(it.member)}</span>` : '';
    return `<div class="card pri-${s.primary}">
      <input class="batch-check" aria-label="选择批次" type="checkbox" value="${escapeHtml(it.id)}">
      <button class="stock-detail" data-act="detail" data-id="${escapeHtml(it.id)}" aria-label="查看${escapeHtml(it.name)}详情">${photo}${favorite(it)?"<b>★</b>":""}</button>
      <div class="card-body">
        <div class="card-top"><button type="button" class="name" data-act="detail" data-id="${escapeHtml(it.id)}">${escapeHtml(it.name)}</button><button type="button" class="stock-pencil" data-act="edit" data-id="${escapeHtml(it.id)}" aria-label="编辑${escapeHtml(it.name)}"><svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 16 16 4l4 4L8 20l-5 1zM13 7l4 4"/></svg></button>${price}</div>
        <div class="meta">${hideCategory?'':escapeHtml(it.category)+' · '}${escapeHtml(it.location || '未定位')}${member}</div>
        <div class="meta">${it.quantity}${escapeHtml(it.unit)}${expLine}</div>
        <div class="badges">${badges}</div>
      </div>
      <div class="card-acts"><button data-act="more" aria-expanded="false">更多</button>
        ${consumable && it.quantity>0 && !s.expired ? '<button data-act="use" data-id="'+escapeHtml(it.id)+'">消耗</button>' : ''}
        ${consumable && it.quantity>0 && !s.expired ? '<button data-act="used" data-id="'+escapeHtml(it.id)+'" title="用完" aria-label="用完">用完</button>' : ''}
        ${consumable && it.quantity>0 && !s.expired && !s.opened ? '<button data-act="open" data-id="'+escapeHtml(it.id)+'">开封</button>' : ''}
        ${it.quantity>0 ? '<button data-act="move" data-id="'+escapeHtml(it.id)+'">移动</button>' : ''}
        <button data-act="locate" data-id="${escapeHtml(it.id)}">定位</button><button data-act="distribution" data-id="${escapeHtml(it.id)}">分布</button><button data-act="buy" data-id="${it.id}" title="加入待购">待购</button>
        <button data-act="edit-more" data-id="${it.id}" title="编辑">编辑</button>
        <button data-act="del" data-id="${it.id}" title="丢弃/过期">丢弃</button>
      </div>
    </div>`;
  }
  function escapeHtml(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  // ---------- 渲染：首页仪表盘 ----------
  function renderHome() {
    layoutHome();
    renderPlan();
    const counts = { total: state.items.filter(i=>i.quantity>0).length, expired: 0, expiring: 0, low: 0, opened: 0 };

    state.items.forEach(it => {
      const s = statusOf(it);
      if (s.expired) counts.expired++;
      if (s.expiring) counts.expiring++;
      if (s.stockLow) counts.low++;
      if (s.opened&&it.quantity>0) counts.opened++;

    });


    // 封面日期与今日概览
    const d = new Date();
    const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
    $('hero-date').textContent = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${wd}`;
    const hour = d.getHours();
    $('hero-greeting').textContent = hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好';
    $('hero-summary').textContent = counts.total ? '家中有 '+counts.total+' 批物品，'+state.shopping.filter(s=>!s.done).length+' 件待购' : '从记录第一件物品开始';
    const today = dayProgress(todayStr());
    const todayNames=[...new Set(today.recs.flatMap(r=>r.entries?.map(e=>e.name)||r.foods||[]))];
    const absent=['谷薯','蔬菜','水果','肉蛋','奶类','豆类','坚果','水产'].filter(g=>!today.foods.some(f=>foodGroup(f)===g));
    $('home-diet').innerHTML = '<h2>今日饮食</h2>'+(today.recs.length?'<p class="tip">'+today.recs.length+' 条记录 · '+todayNames.length+' 种食物'+(absent.length?' · 暂未记录 '+absent.join('、'):'')+'</p>':'')+'<p>'+ (todayNames.length ? escapeHtml(todayNames.join('、')) : '今天还没有记录饮食') +
      '</p><button class="link-btn" id="go-week">'+'近七天 '+weekData(false).counts.size+' 种食物 ›</button>';
    $('go-week').onclick = () => {showView('nutrition');$('week-panel').open=true;$('week-panel').scrollIntoView({block:'start'});};
    // 日历同步卡片
    const calItems = state.items.filter(i => { const s = statusOf(i); return s.eff; });
    const hc = $('home-cal');
    if (calItems.length) {
      hc.style.display = 'block';
      if (state.settings.autoCal && calDirty) $('home-cal-info').textContent = '⚠️ 物品有变动，到期日历待更新，点下方按钮重新导出。';
      else if (state.settings.autoCal) $('home-cal-info').textContent = '✅ 自动同步已开启。物品变动后会在此提示重新导出；真正的系统日历实时订阅需后端（可选升级）。';
      else $('home-cal-info').textContent = '共 ' + calItems.length + ' 个物品带到期日。导出为日历文件，导入手机日历后到期前会自动提醒。开启「自动同步」可获变动提醒。';
    } else hc.style.display = 'none';

    // 首页待购提醒卡片（在提醒/物品页点 🛒 后，回到首页会出现）
    const pend = state.shopping.filter(s => !s.done);
    const hs = $('home-shopping');
    if (pend.length) {
      hs.style.display = 'block';
      $('home-shop-count').textContent = '（' + pend.length + ' 件待买）';
      $('home-shop-list').innerHTML = pend.slice(0, 5).map(s =>
        `<div class="shop-item"><label><span>${escapeHtml(s.name)} ×${s.qty}</span></label></div>`).join('')
        + (pend.length > 5 ? `<p class="tip">还有 ${pend.length - 5} 件…</p>` : '');
    } else {
      hs.style.display = 'none';
    }

    // 顶部预警条
    const alertBox = $('home-alerts');
    const soon=byCategory(state.items.filter(it=>statusOf(it).expiring));
    alertBox.innerHTML = '<div class="alert-counts">'+[['expired','已过期'],['expiring','临期'],['low','需补货']].map(([id,label]) =>
      '<button data-jump="'+id+'"><b>'+counts[id]+'</b>'+label+'</button>').join('')+'</div>' +
      (soon.length ? '<div class="soon-list">'+soon.slice(0,3).map(([category,rows],i)=>'<button data-soon="'+i+'">'+categoryArt(category,'thumb')+'<span>'+escapeHtml(category)+' · '+rows.length+'批</span><small>'+expiryHint(rows[0])+'</small></button>').join('')+'</div>' : '')+
      (soon.length>3?'<button class="mini" id="all-soon">查看全部 '+soon.length+' 个临期分类</button>':'');
    alertBox.querySelectorAll('[data-soon]').forEach(b=>b.onclick=()=>{
      showView('reminders');
      const panel=document.querySelectorAll('#reminders-list .orange-group details')[b.dataset.soon];
      panel.open=true;
      panel.scrollIntoView({block:'center'});
    });
    if ($('all-soon')) $('all-soon').onclick=()=>showView('reminders');
  }

  // ---------- 冰箱 → 菜谱匹配辅助 ----------
  function fridgeHas(name) {
    const n = (name || '').toLowerCase().trim();
    if (!n) return false;
    return state.items.some(it => canUse(it, n));
  }
  // 菜谱需要的食材名列表（内置=needs；收藏=从食材行提取名称）
  function recipeIngredientNames(r) {
    if (r.needs) {
      // 内置菜谱的 needs 含同义词和可选项。按实际需要列出，避免重复采购。
      const essentials = {
        tomato_egg:['鸡蛋','番茄'], egg_rice:['鸡蛋','米饭'], veg_stir:['青菜'],
        tomato_beef:['番茄','牛肉'], noodle_scallion:['面条','葱'], yogurt_cup:['酸奶','水果'],
        chicken_pan:['鸡胸'], garlic_shrimp:['虾','蒜']
      };
      return (essentials[r.id.replace(/^rc-bi-/,'')] || r.needs).slice();
    }
    if (Array.isArray(r.ingredients)) return r.ingredients.map(extractIngredientName).filter(Boolean);
    return [];
  }
  function extractIngredientName(line) {
    return line.replace(/[\d\.\/×xX]+/g, '')
      .replace(/(ml|g|克|个|片|根|勺|匙|杯|瓶|袋|盒|斤|两|把|颗|粒|张|块|只|尾|瓣|毫升|大匙|小勺)+/gi, '')
      .trim().split(/\s+/)[0] || line.trim();
  }
  // 菜谱按食材归类（用于「我的收藏」分类切换）。基于食材名关键词推断「食材大类」，
  // 关键词顺序即优先级：先匹配更具体的组，避免「鸡蛋」被「鸡」误归入肉荤等。
  const RECIPE_GROUPS = {
    '🥗 凉菜沙拉': ['凉拌','沙拉','冷盘','拍黄瓜'],
    '🥐 烘焙': ['吐司','面包','贝果','可颂','欧包','佛卡夏'],
    '🥣 酱料蘸料': ['蘸料','蘸水','拌饭酱','辣椒酱','蒜蓉酱'],
    '🍲 汤羹': ['汤', '羹', '煲', '炖'],
    '🍰 甜品': ['蛋糕', '布丁', '糖水', '冰淇淋', '饼干', '甜品', '甜点', '红豆汤', '绿豆汤', '汤圆', '巧克力慕斯', '甜汤', '甜羹', '蛋挞', '双皮奶', '提拉米苏', '慕斯', '奶冻', '雪媚娘', '千层酥', '西米露', '杨枝甘露', '冰粉', '桃胶', '银耳羹', '红豆沙', '麻薯', '曲奇', '布朗尼', '舒芙蕾', '芋圆', '雪花酥'],
    '🍚 主食': ['饭', '面', '粉', '饼', '馒头', '包子', '饺子', '面包', '意面', '吐司', '粥', '米'],
    '🥚 蛋奶': ['鸡蛋', '蛋', '牛奶', '奶酪', '芝士', '奶油', '酸奶'],
    '🐟 水产': ['鱼', '虾', '蟹', '贝', '鱿鱼', '带鱼', '三文鱼', '鳕鱼', '海带', '紫菜', '虾皮'],
    '🍗 鸡肉类': ['鸡肉', '鸡翅', '鸡腿', '鸡胸', '鸡丁', '鸡', '烤鸡', '炸鸡', '鸡爪', '鸡胗'],
    '🐂 牛肉类': ['牛肉', '牛腩', '牛排', '牛柳', '肥牛', '卤牛', '牛', '牛肚', '牛筋'],
    '🐑 羊肉类': ['羊肉', '羊排', '羊腿', '烤羊', '羊', '羊蝎子'],
    '🐷 猪肉类': ['猪肉', '排骨', '里脊', '培根', '火腿', '香肠', '猪蹄', '五花肉', '叉烧', '肉', '肉丝', '肉末', '肉沫', '猪', '肘子'],
    '🥩 其他肉荤': ['鸭', '鹅', '兔', '鹌鹑', '鸽子', '驴'],
    '🥤 饮品': ['饮', '汁', '奶昔', '咖啡', '茶'],
    '🥬 蔬菜': ['菜', '青菜', '西兰花', '菠菜', '白菜', '番茄', '土豆', '茄子', '黄瓜', '胡萝卜', '萝卜', '冬瓜', '南瓜', '玉米', '青椒', '洋葱', '韭菜', '芹菜', '生菜', '芦笋', '藕', '山药', '香菇', '豆腐', '豆', '豆芽']
  };
  // 图集每一格的中心和取景边长，按原图 1254 × 1254 标注。
  const artFrames = {
    零食:[133,132,238], 饮料:[380,132,234], 蔬菜肉类:[620,132,240],
    水果:[869,132,244], 粮油:[1121,132,246],
    调料:[135,387,242], 蛋奶:[380,387,224], 冷冻食品:[620,387,242],
    日用品:[869,387,246], 母婴:[1125,387,242],
    医药:[132,636,234], 美妆:[380,636,220], 其他:[616,636,241],
    汤羹:[870,634,258,238], 甜品:[1123,638,234],
    主食:[122,872,242,232], 水产:[378,877,260,210], 鸡肉类:[628,879,228],
    牛肉类:[870,879,246], 羊肉类:[1124,879,250,238],
    猪肉类:[126,1119,250], 其他肉荤:[388,1119,264,228], 饮品:[626,1119,190,240],
    蔬菜:[859,1119,268,246], 菜肴:[1123,1119,252]
  };
  const illustrations = [...KB.gallery, ...Object.keys(artFrames).map(label =>
    ({ label, group: '分类图', id: 'cat-' + label }))];
  const artById = new Map(illustrations.map(art => [art.id, art]));

  function itemThumbnail(name, category, id, lazy=false) {
    const art = artById.get(id) || KB.itemIllustration(name);
    const custom = state.settings.personal?.categories.find(c=>c.id===category);
    if (!art && custom) return '<span class="thumb icon">'+escapeHtml(custom.icon)+'</span>';
    const file = art?.recipeSheet ? 'recipes/dish-'+art.recipeSheet+'.webp' : 'items/'+art?.sheet+'.'+(art?.ext||'webp');
    if (art?.single) return '<img loading="'+(lazy?'lazy':'eager')+'" class="thumb" src="./assets/items/'+art.sheet+'.'+(art.ext||'webp')+'" alt="'+escapeHtml(art.label)+'">';
    if (!art?.sheet && !art?.recipeSheet) return categoryArt(art?.label || category, 'thumb');
    const grid=art.grid||5;
    const row = Math.floor(art.index / grid);
    const offset = {
      veg: [3,28,53,76,100], fruit: [2,27,52,76,100], care: [2,29,54,78,100],
      tools: [3,29,54,78,100], protein: [0,25,50,75,100], wardrobe: [0,26,52,76,100]
    };
    const x = (art.index % grid) * 100;
    const y = grid!==5 ? row*100 : 4*(offset[art.sheet] || [1.4,26.4,51,75.8,100])[row];
    return '<span class="category-art thumb"><span class="sprite-window" data-label="'+escapeHtml(art.label)+'"><img class="item-sprite" loading="'+(lazy?'lazy':'eager')+'" alt="'+escapeHtml(art.label)+'" src="./assets/'+file+'" data-grid="'+grid+'" style="width:'+grid*100+'%;height:'+grid*100+'%;left:-'+x+'%;top:-'+y+'%"></span></span>';
  }

  function pictureKey(kind, name) {
    return kind + ':' + (name || '').trim().toLowerCase();
  }
  function remembered(kind, name) {
    return state.settings?.personal?.pictures?.[pictureKey(kind, name)];
  }
  async function rememberPicture(kind, name, value) {
    const pictures = state.settings.personal.pictures ||= {};
    const key = pictureKey(kind, name);
    if (value && value !== 'auto') pictures[key] = value;
    else delete pictures[key];
    await persistPersonal();
  }

  function previewArt() {
    const { photo, art } = $('item-form').dataset;
    const usePhoto = photo && !art;
    const name = $('item-name').value;
    const category = $('item-cat').value;
    $('art-photo').hidden = !photo;
    $('item-photo-preview').style.display = usePhoto ? 'block' : 'none';
    if (usePhoto && $('item-photo-preview').getAttribute('src') !== photo) $('item-photo-preview').src = photo;
    $('art-preview').innerHTML = usePhoto ? '' : itemThumbnail(name, category, art);
    $('art-label').textContent = usePhoto ? '使用照片' : artById.has(art)
      ? '已选 · ' + artById.get(art).label : '自动 · ' + (KB.itemIllustration(name)?.label || category);
  }

  const artCategories=new Map();
  function renderGallery() {
    const q = $('art-search').value.toLowerCase().replace(/\s+/g,'');
    const matched = q && KB.itemIllustration(q);
    let html = '', group = '';
    for (const art of illustrations) {
      if (q && matched!==art) {
        if(!artCategories.has(art.id))artCategories.set(art.id,KB.classifyByName(art.label));
        const id=artCategories.get(art.id);
        if(![art.label,art.group,id,KB.groupOf(id),art.category||'',art.pattern?.source||''].some(t=>t.toLowerCase().includes(q)))continue;
      }
      if (group !== art.group) {
        group = art.group;
        html += '<strong>' + group + '</strong>';
      }
      html += `<button type="button" data-art="${art.id}" aria-pressed="${$('item-form').dataset.art === art.id}">${itemThumbnail('', '', art.id,true)}${art.label}</button>`;
    }
    $('art-grid').innerHTML = html || '<strong>没找到插画，试试其他名称</strong>';
    $('art-grid').scrollTop = 0;
  }

  function categoryArt(name, cls) {
    name=KB.legacyIds?.[name]||name;
    const [x,y,w,h=w] = Object.hasOwn(artFrames,name) ? artFrames[name] : artFrames.其他;
    const side = Math.max(w,h);
    const style = 'width:' + 90*w/side + '%;height:' + 90*h/side +
      '%;background-size:' + 125400/w + '% auto;background-position:' +
      100*(x-w/2)/(1254-w) + '% ' + 100*(y-h/2)/(1254-h) + '%';
    return '<span aria-hidden="true" class="category-art ' + cls + '"><span style="' + style + '"></span></span>';
  }
  function groupLabel(group) {
    return group.replace(/^\S+\s+/, '');
  }
  function recipeArt(group, cls) {
    const symbol = {'🥗 凉菜沙拉':'🥗','🥐 烘焙':'🥐','🥣 酱料蘸料':'🥣'}[group];
    if (typeof symbol === 'string') return '<span class="category-art '+cls+'" aria-hidden="true">'+symbol+'</span>';
    const label = groupLabel(group);
    return categoryArt(label === '其他' ? '菜肴' : label, cls);
  }

  // dishes.webp 每行五格。每条规则中的关键词组需要同时出现，顺序不限。
  const beef = /牛肉|肥牛|牛腩|牛柳|牛里脊|牛小排/;
  const dishRules = [
    ['烧烤牛肉', beef, /烧烤|炭烤|炭火|烤肉|烤牛|烤肥牛|烤箱|烤盘|BBQ/i],
    ['牛肉串', /牛肉串|牛串|牛肉.{0,4}串串|串烤牛肉/],
    ['番茄牛腩', beef, /番茄|西红柿/],
    ['土豆烧牛肉', beef, /土豆|马铃薯|洋芋/],
    ['青椒牛肉', beef, /青椒|尖椒|青辣椒/],
    ['煎牛排', /牛排|牛扒/],
    ['黑椒牛肉', beef, /黑椒|黑胡椒/],
    ['牛肉面', /牛肉面|牛腩面|牛肉拉面|牛肉汤面|牛肉拌面|牛肉粉丝面/],
    ['水煮牛肉', beef, /水煮|麻辣烫/],
    ['肥牛饭', /肥牛饭|牛肉饭|牛丼|肥牛盖饭|牛肉盖饭/],
    ['烤鸡翅', /鸡翅|翅中|翅根/, /烤|空气炸锅|奥尔良/],
    ['香煎鸡胸', /鸡胸|鸡脯/, /煎|烤|空气炸锅/],
    ['宫保鸡丁', /宫保鸡|宫爆鸡/],
    ['白切鸡', /白切鸡|白斩鸡/],
    ['香菇炖鸡', /香菇|蘑菇/, /炖鸡|焖鸡|烧鸡|鸡肉|鸡块|鸡腿/],
    ['红烧肉', /红烧肉|红烧五花肉|东坡肉/],
    ['糖醋排骨', /糖醋|酸甜/, /排骨|小排|肋排/],
    ['竹笋炒肉', /竹笋|春笋|冬笋|笋片|笋丝|鲜笋/, /炒肉|肉丝|肉片|瘦肉|猪肉/],
    ['清蒸鱼', /清蒸|豉油蒸/, /鱼/],
    ['蒜蓉虾', /蒜蓉|蒜香|蒜泥/, /虾/],
    ['番茄炒蛋', /番茄|西红柿/, /炒蛋|炒鸡蛋|鸡蛋炒/],
    ['蛋炒饭', /蛋炒饭|鸡蛋炒米饭|黄金炒饭/],
    ['麻婆豆腐', /麻婆豆腐/],
    ['西兰花炒虾仁', /西兰花|西蓝花/, /虾/],
    ['蒸蛋羹', /蒸蛋|蒸水蛋|蒸鸡蛋|鸡蛋羹|水蛋/]
  ];
  // 具体菜名优先，例如“烧烤牛肉串”应选串而非烤肉片。
  const dishOrder = [1,7,9,8,5,0,6,2,3,4,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24];
  const dishPages = [
    dishRules.map(row => row[0]).join(' '),
    '红烧牛肉 红烧排骨 可乐鸡翅 辣子鸡 口水鸡 葱油鸡 黄焖鸡 咖喱鸡 土豆炖鸡 大盘鸡 鱼香肉丝 回锅肉 锅包肉 糖醋里脊 京酱肉丝 梅菜扣肉 粉蒸肉 肉末茄子 冬瓜排骨汤 玉米排骨汤 孜然羊肉 烤羊肉串 葱爆羊肉 烤鸭 啤酒鸭',
    '清炒时蔬 蒜蓉西兰花 手撕包菜 酸辣土豆丝 地三鲜 干煸四季豆 蚝油生菜 蒜蓉空心菜 香菇青菜 虎皮青椒 清炒莴笋 油焖竹笋 凉拌黄瓜 凉拌木耳 凉拌藕片 家常豆腐 红烧豆腐 皮蛋豆腐 小葱拌豆腐 番茄豆腐汤 番茄蛋汤 紫菜蛋花汤 冬瓜汤 南瓜汤 菌菇汤',
    '红烧鱼 酸菜鱼 水煮鱼 烤鱼 糖醋鱼 鲫鱼豆腐汤 清蒸鲈鱼 剁椒鱼头 香煎三文鱼 三文鱼刺身 白灼虾 油焖大虾 椒盐虾 虾仁炒蛋 虾仁豆腐 香辣蟹 清蒸螃蟹 蒜蓉扇贝 辣炒花甲 铁板鱿鱼 麻辣小龙虾 海鲜粥 海鲜炒饭 海鲜意面 鳕鱼',
    '扬州炒饭 酱油炒饭 咖喱饭 黄焖鸡米饭 煲仔饭 寿司 饭团 紫菜包饭 蛋包饭 韩式拌饭 葱油拌面 炸酱面 担担面 热干面 凉面 番茄鸡蛋面 酸辣粉 螺蛳粉 炒河粉 过桥米线 肉酱意面 奶油意面 披萨 汉堡 炸鸡',
    '小米粥 皮蛋瘦肉粥 燕麦粥 南瓜粥 八宝粥 小笼包 生煎包 馒头 花卷 烧麦 煎饺 水饺 馄饨 肠粉 煎饼果子 葱油饼 鸡蛋饼 油条 豆浆 茶叶蛋 吐司 三明治 贝果 可颂 松饼',
    '鸡胸肉沙拉 牛油果沙拉 水果沙拉 凯撒沙拉 金枪鱼沙拉 蔬菜沙拉 藜麦沙拉 虾仁沙拉 荞麦面 鸡肉卷 煎蛋 水煮蛋 厚蛋烧 牛油果吐司 酸奶水果杯 烤红薯 蒸玉米 烤南瓜 烤蔬菜 土豆泥 凉拌鸡丝 凉拌豆腐丝 西葫芦炒蛋 韭菜炒蛋 青椒炒蛋',
    '草莓蛋糕 巧克力蛋糕 芝士蛋糕 提拉米苏 蛋挞 曲奇 布丁 冰淇淋 芒果西米露 杨枝甘露 银耳羹 红豆汤 绿豆汤 汤圆 芋圆 香蕉奶昔 草莓奶昔 柠檬茶 珍珠奶茶 抹茶拿铁 拿铁 美式咖啡 橙汁 西瓜汁 热可可'
  ];
  const dishes = dishPages.flatMap((page, sheet) => page.split(' ').map((label,index) => ({label,index,sheet})));
  const exactDishes = [...dishes].sort((a,b) => b.label.length - a.label.length);
  function recipeTags(text) {
    return ['减脂','早餐','午餐','晚餐','下饭菜','快手菜','空气炸锅','烤箱','低脂','高蛋白','甜品','夜宵','烧烤','凉拌','家常菜','便当'].filter(t => text.includes(t));
  }
  function conciseTitle(text) {
    const dish = exactDishes.find(d => text.includes(d.label));
    return dish && /大揭秘|同款|教程|做法|教你|必学|[！!]|收藏/.test(text) ? dish.label : text;
  }
  function matchDish(recipe) {
    const manual = dishes.find(d => d.label === (recipe.cover || (!recipe.ignoreMemory && remembered('dish', recipe.name))));
    if (manual) return manual;
    const name = (recipe.name || '').replace(/\s+/g, '');
    if (RECIPE_GROUPS['🍰 甜品'].some(k=>name.includes(k))) {
      return exactDishes.find(d=>name.includes(d.label)) || (/双皮奶|奶冻/.test(name) ? dishes.find(d=>d.label==='布丁') : null);
    }
    const texts = [name, recipe.shareTitle, [name, ...recipeIngredientNames(recipe)].join(' ')];
    for (const text of texts) {
      if (!text) continue;
      const exact = exactDishes.find(d => text.includes(d.label));
      if (exact && !(exact.label === '烧烤牛肉' && text.includes('牛肉串'))) return exact;
      for (const index of dishOrder) {
        const [label, ...patterns] = dishRules[index];
        if (patterns.every(pattern => pattern.test(text))) return { label, index };
      }
    }
    return null;
  }
  function dishArt(recipe, cls, dish = matchDish(recipe)) {
    if (!dish) return recipeArt(recipeGroup(recipe), cls);
    const image = dish.sheet ? 'dish-' + dish.sheet + '.webp' : 'dishes.webp';
    const x = (dish.index % 5) * 25;
    const y = [1.5,26.5,50.5,74.5,98.5][Math.floor(dish.index / 5)];
    return `<span class="category-art ${cls}" role="img" aria-label="${dish.label}插画"><span style="background-image:url(./assets/recipes/${image});background-position:${x}% ${y}%" class="dish-art"></span></span>`;
  }

  function recipeGroup(r) {
    if (r && r.category) return r.category; // 手动指定的分类优先
    for (const group of ['🍰 甜品','🥗 凉菜沙拉','🥐 烘焙','🥣 酱料蘸料']) {
      if (RECIPE_GROUPS[group].some(k=>(r.name || '').includes(k))) return group;
    }
    if (/奶茶|咖啡|奶昔|果茶|柠檬茶/.test(r.name)) return '🥤 饮品';
    const names = recipeIngredientNames(r);
    if (!names.length && r.name) names.push(r.name);
    for (const g in RECIPE_GROUPS) {
      if (names.some(n => RECIPE_GROUPS[g].some(k => n.includes(k)))) return g;
    }
    return '📦 其他';
  }
  let recMineCat = '全部'; // 「我的收藏」当前选中的食材分类
  async function addRecipeToShopping(r) {
    const ing = recipeIngredientNames(r);
    const miss = ing.filter(n => !fridgeHas(n));
    const toAdd = miss.length ? miss : ing;
    if (!toAdd.length) { toast('没有可加入的食材'); return; }
    for (const name of toAdd) {
      const exists = state.shopping.find(s => s.name === name);
      if (exists) { exists.qty = (Number(exists.qty) || 1) + 1; await DB.putShopping(exists); }
      else await DB.putShopping({ id: 'sh-' + Date.now() + Math.random().toString(36).slice(2, 5), name, qty: 1, done: false });
    }
    state.shopping = await DB.getAllShopping();
    toast(miss.length ? ('已加入 ' + miss.length + ' 种缺少食材到待购') : '已加入全部食材到待购');
  }

  // 推荐页的一行菜谱卡片
  let dishMode='all',dishOffset=0;
  function cleanFridge(){
    dishMode='fridge';
    dishOffset=0;
    document.querySelector('[data-seg="recommend"]').click();
    showView('recipes');
  }
  function batchOfThree(list,offset){
    if(list.length<=3) return list;
    return [0,1,2].map(i=>list[(offset+i)%list.length]);
  }
  function renderDishPicks(){
    const cold=dishMode==='fridge';
    const ranked=rankRecipes(cold).filter(x=>dishMode!=='ready'||x.complete);
    const key=JSON.stringify(ranked.map(x=>x.r.id));
    if($('dish-picks').dataset.order!==key) dishOffset=0;
    $('dish-picks').dataset.order=key;
    if(dishOffset>=ranked.length) dishOffset=0;
    for(const b of $('dish-modes').children){
      b.classList.toggle('active',b.dataset.mode===dishMode);
      b.setAttribute('aria-pressed',String(b.dataset.mode===dishMode));
    }
    const stock=state.items.filter(i=>inFridge(i) && i.quantity>0 && !statusOf(i).expired);
    $('dish-hint').textContent=cold?'冰箱可用 '+stock.length+' 批 · 临期 '+stock.filter(i=>statusOf(i).expiring).length+' 批 · 已开封 '+stock.filter(i=>i.openDate).length+' 批':
      '按食材种类匹配，优先使用临期库存。用量请在下厨前核对。';
    const picks=batchOfThree(ranked,dishOffset);
    $('shuffle').disabled=!ranked.length;
    $('dish-picks').innerHTML=picks.map(({r,reason})=>
      '<button class="recipe" data-recipe="'+escapeHtml(r.id)+'">'+dishArt(r,'recipe-ico')+
      '<span class="recipe-body"><b>'+escapeHtml(r.name)+'</b><span class="recipe-meta">'+escapeHtml(reason)+'</span></span><span class="recipe-go">›</span></button>'
    ).join('')||'<p class="empty">'+(cold?(stock.length?'目前没有匹配冰箱食材的菜谱':'冰箱暂无可用库存'):dishMode==='ready'?'暂时没有备齐食材的菜谱':'先收藏一道菜谱吧')+'</p>';
    $('dish-next').hidden=ranked.length<=3;
  }
  let recipeLimit=24,recipeSignature='';
  function renderRecipes() {
    renderDishPicks();
    // 我的收藏段 = 全部菜谱（可搜索 / 分类切换 / 增删改）
    // 先统计搜索、状态和频次筛选后的各类数量
    const q = (state.recFilter || '').trim().toLowerCase();
    const frequency = $('cook-filter').value;
    let list = state.recipes.filter(r => {
      const n = cookHabit(r)!=="还没做";
      if ((frequency==='never' && n) || (frequency==='done' && !n) || (frequency==='often' && cookHabit(r)!=='常做')) return false;
      if ($('stage-filter').value && recipeStage(r)!==$('stage-filter').value) return false;
      if (!q) return true;
      if ([r.name, r.shareTitle, ...(r.tags || [])].join(' ').toLowerCase().includes(q)) return true;
      return recipeIngredientNames(r).some(n => n.toLowerCase().includes(q));
    });
    // 1) 动态分类条：按食材归类，统计每类数量
    const counts = {};
    list.forEach(r => { const g = recipeGroup(r); counts[g] = (counts[g] || 0) + 1; });
    const groups = [...new Set(['🍰 甜品', ...Object.keys(counts).sort(), ...Object.keys(RECIPE_GROUPS), '📦 其他'])];
    const cats = ['全部', ...groups];
    if (!cats.includes(recMineCat)) recMineCat = '全部';
    const picker = $('recipe-category');
    picker.innerHTML = cats.map(c =>
      '<option value="'+escapeHtml(c)+'">'+(c==='全部'?'全部分类':escapeHtml(groupLabel(c)))+'</option>'
    ).join('');
    picker.value = recMineCat;
    const segBar = $('rec-mine-cat');
    if (segBar) {
      segBar.innerHTML = cats.map(c =>
        `<button class="seg-btn${c === recMineCat ? ' active' : ''}" data-cat="${escapeHtml(c)}">${c === '全部' ? c : recipeArt(c, 'group-icon') + escapeHtml(groupLabel(c))}<span class="seg-count">${c === '全部' ? list.length : counts[c] || 0}</span></button>`
      ).join('');
      const selected=segBar.querySelector('.active');
      if(selected && segBar.clientWidth){
        const dx=selected.getBoundingClientRect().left-segBar.getBoundingClientRect().left;
        if(dx<0 || dx+selected.offsetWidth>segBar.clientWidth)
          segBar.scrollLeft+=dx-(segBar.clientWidth-selected.offsetWidth)/2;
      }
    }
    if (recMineCat !== '全部') list = list.filter(r=>recipeGroup(r)===recMineCat);
    const order = $('cook-sort').value;
    if (order==='recent') list.sort((a,b)=>(b.cookedAt||0)-(a.cookedAt||0));
    else if (order==='rated') list.sort((a,b)=>(b.rating||0)-(a.rating||0));
    else if (order) list.sort((a,b)=>(cookCount(b)-cookCount(a))*(order==='most'?1:-1));
    const grid = $('rec-mine-grid');
    const signature=JSON.stringify([q,frequency,$('stage-filter').value,recMineCat,order]);
    if(signature!==recipeSignature){recipeLimit=24;recipeSignature=signature;}
    const more=$('more-recipes');
    more.hidden=list.length<=recipeLimit;
    more.textContent=more.hidden?'':'再显示 '+Math.min(24,list.length-recipeLimit)+' 道 · 剩余 '+(list.length-recipeLimit)+' 道';
    list=list.slice(0,recipeLimit);
    if (list.length) {
      grid.innerHTML = list.map(r => {
        const cover = (!r.cover && r.images && r.images.length) ? `<img data-recipe-photo alt="">` : dishArt(r, 'rec-cover');
        return `<div class="rec-card" data-recipe="${r.id}">${cover}<div class="rec-card-name">${escapeHtml(r.name)}</div><div class="rec-card-cat">${escapeHtml(groupLabel(recipeGroup(r)))} · ${cookHabit(r)}${r.rating?' · ★'+Number(r.rating):''}${r.level?' · '+escapeHtml(r.level):''}</div></div>`;
      }).join('');
      // 历史收藏的外链可能过期，封面加载失败时也使用菜品插画。
      grid.querySelectorAll('.rec-card').forEach((card, i) => {
        const image = card.querySelector('img');
        if (!image) return;
        const fallback = () => { image.outerHTML = dishArt(list[i], 'rec-cover'); };
        if(image.hasAttribute('data-recipe-photo')){
          image.addEventListener('error',fallback,{once:true});
          lazyPhoto(image,list[i].images[0]);
        }else if (image.complete && !image.naturalWidth) fallback();
        else image.addEventListener('error', fallback, { once: true });
      });
    } else grid.innerHTML = '<p class="empty">这个分类下还没有菜谱</p>';
  }

  // ---------- 菜谱详情（统一从收藏读取，均可编辑/删除）----------
  let currentRecipe = null;
  function openRecipe(id) {
    const r = state.recipes.find(x => x.id === id);
    if (!r) return;
    currentRecipe = r;
    $('recipe-title').innerHTML = (r.ico ? escapeHtml(r.ico) : dishArt(r, 'group-icon')) + ' ' + escapeHtml(r.name);
    let html = '';
    if (r.images && r.images.length) {
      html += '<div class="rec-imgs">' + r.images.map((src, i) => `<img src="${src}" alt="" data-img-idx="${i}">`).join('') + '</div>';
      html += `<p class="tip iv-hint">💡 点图片可放大浏览（共 ${r.images.length} 张）</p>`;
    }
    const ingNames=recipeIngredientNames(r);
    const matches=ingredientMatches(ingNames,state.items,dishMode==='fridge' && $('view-recipes').classList.contains('active'));
    const miss=[...matches].filter(([,items])=>!items.length).map(([name])=>name);
    const links=[];
    const locationRow=(it,name)=>{
      const label=[it.name===name?'':'（'+it.name+'）',it.quantity+(it.unit||''),it.openDate?'已开封':'',expiryHint(it)].filter(Boolean).join(' · ');
      const text='<b>'+escapeHtml(name)+'</b> '+escapeHtml(label)+'<small>'+escapeHtml(it.location||'未填写位置')+(it.location?' ›':'')+'</small>';
      return it.location?'<button class="dish-location" data-locate="'+(links.push(it)-1)+'">'+text+'</button>':'<div class="dish-location">'+text+'</div>';
    };
    if (r.source) {
      let su = parseRecipeShare(String(r.source)).url || String(r.source).trim();
      if (!/^https?:\/\//i.test(su)) su = 'https://' + su;
      html += `<p class="tip">🔗 <a class="recipe-src-link" href="${escapeHtml(su)}" target="_blank" rel="noopener noreferrer">查看来源</a></p>`;
    }
    if(matches.size){
      html+='<p class="tip">所需食材 · 点位置查看库存</p>';
      for(const [name,items] of matches){
        if(!items.length) continue;
        html+=locationRow(items[0],name);
        if(items.length>1) html+='<details class="other-stock"><summary>另有 '+(items.length-1)+' 批</summary>'+
          items.slice(1).map(it=>locationRow(it,name)).join('')+'</details>';
      }
      if(miss.length) html+='<p class="tip">还缺 · '+escapeHtml(miss.join('、'))+'</p>';
    }
    const steps = r.steps || [];
    html += '<ol class="recipe-steps">' + (steps.map(s => `<li>${escapeHtml(s)}</li>`).join('') || '<li>—</li>') + '</ol>';
    html += `<button id="rd-buy" class="block-btn primary">${miss.length ? '🛒 补全缺少食材（' + miss.length + '）' : '🛒 加入待购'}</button>`;
    html += '<button id="rd-eat" class="block-btn outline">🍽️ 记录吃了这道菜</button>';
    html += '<button id="rd-edit" class="block-btn outline">✏️ 编辑菜谱</button>';
    html += '<button id="rd-del" class="block-btn danger">🗑️ 删除菜谱</button>';
    if (r.note) html += '<p class="xm-panel">心得 · '+escapeHtml(r.note)+'</p>';
    if (r.tags?.length) html = '<div class="xm-chips">'+r.tags.map(t=>'<span class="chip">'+escapeHtml(t)+'</span>').join('')+'</div>'+html;
    html = '<span id="cook-stage" class="chip">'+escapeHtml(recipeStage(r))+'</span>'+html;
    if(r.cookedAt) html='<p class="tip">上次下厨 · '+localDate(new Date(r.cookedAt))+'</p>'+html;
    const previous = lastCooked(r);
    if (previous) html = '<p class="tip">上次记餐 · ' + escapeHtml(previous) + '</p>' + html;
    html = '<div class="cook-counter"><strong id="cook-total">'+cookHabit(r)+'</strong><button id="cook-minus" aria-label="撤销上次下厨">撤销</button><button id="cook-plus">今天做了</button></div><p class="tip">仅记录下厨，记餐独立。可在编辑中指定常做。</p>'+html;
    $('recipe-body').innerHTML = html;
    $('recipe-body').scrollTop=0;
    $('recipe-body').querySelectorAll('[data-locate]').forEach(button=>button.onclick=()=>{
      const it=links[button.dataset.locate],origin=document.querySelector('.view.active').id.slice(5);
      showSheet('sheet-recipe',false);
      showView('items');
      state.filter.q=$('search-q').value=it.name;
      $('map-alert').checked=false;
      jumpToSpace(it.location,true);
      const back=$('back-dish');
      back.textContent='← 返回「'+r.name+'」';
      back.hidden=false;
      back.onclick=()=>{back.hidden=true; jumpToSpace(''); showView(origin,true);openRecipe(r.id);};
      const panel=inFridge(it)?$('fridge'):$('cabinet');
      if(!panel.hidden) panel.open=true;
      else back.scrollIntoView({block:'center'});
    });
    $('cook-minus').disabled = !cookCount(r);
    async function adjustCount(delta) {
      $('cook-plus').disabled = $('cook-minus').disabled = true;
      const cookLog=[...(r.cookLog||[])];
      if(delta>0) cookLog.push(Date.now()); else cookLog.pop();
      const updated = {...r,cookLog,cookedAt:cookLog.at(-1)||0,cookCount:Math.max(0,cookCount(r)+delta),updatedAt:Date.now()};
      try {
        await DB.putRecipe(updated);
        Object.assign(r,updated);
        renderRecipes();
        if ($('cook-total') === total) {
          total.textContent = cookHabit(r);
          $('cook-stage').textContent = recipeStage(r);
          $('cook-stage').hidden=recipeStage(r)==='做过';
        }
      } catch { toast('未能保存下厨记录，请重试'); }
      finally {
        if ($('cook-total') === total) {
          $('cook-plus').disabled = false;
          $('cook-minus').disabled = !cookCount(r);
        }
      }
    }
    const total = $('cook-total');
    $('cook-stage').hidden=recipeStage(r)==='做过';
    $('cook-plus').onclick = ()=>adjustCount(1);
    $('cook-minus').onclick = ()=>adjustCount(-1);
    $('recipe-body').querySelectorAll('.rec-imgs img').forEach(img => {
      img.addEventListener('click', () => openImageViewer(r.images, Number(img.dataset.imgIdx)));
    });
    $('rd-buy').onclick = () => addRecipeToShopping(r);
    $('rd-eat').onclick = () => { showSheet('sheet-recipe', false); openNutriSheet(null, mealText(r), r); };
    $('rd-edit').onclick = () => { showSheet('sheet-recipe', false); openRecipeEdit(r.id); };
    $('rd-del').onclick = () => deleteRecipe(r.id);
    showSheet('sheet-recipe', true);
  }

  // ---------- 图片大图浏览（灯箱）----------
  let viewerImgs = [], viewerIdx = 0;
  function openImageViewer(imgs, idx) {
    if (!imgs || !imgs.length) return;
    viewerImgs = imgs; viewerIdx = idx || 0;
    renderImageViewer();
    showSheet('img-viewer', true);
  }
  function renderImageViewer() {
    const v = $('img-viewer');
    v.querySelector('.iv-img').src = viewerImgs[viewerIdx];
    v.querySelector('.iv-count').textContent = (viewerIdx + 1) + ' / ' + viewerImgs.length;
    const multi = viewerImgs.length > 1;
    v.querySelector('.iv-prev').style.display = multi ? '' : 'none';
    v.querySelector('.iv-next').style.display = multi ? '' : 'none';
  }
  function viewerStep(d) {
    if (!viewerImgs.length) return;
    viewerIdx = (viewerIdx + d + viewerImgs.length) % viewerImgs.length;
    renderImageViewer();
  }

  // ---------- 保存 / 编辑菜谱（图片存 IndexedDB）----------
  let editImages = [];
  function openRecipeEdit(id) {
    const f = $('recipe-edit-form');
    $('r-import-note').hidden = true;
    f.dataset.shareTitle = '';
    f.dataset.cover = '';
    delete f.dataset.coverChosen;
    $('dish-library').open = false;
    f.reset();
    editImages = [];
    $('r-img-preview').innerHTML = '';
    if (id) {
      const r = state.recipes.find(x => x.id === id);
      if (!r) return;
      $('recipe-edit-title').textContent = '编辑菜谱';
      $('r-name').value = r.name;
      f.dataset.shareTitle = r.shareTitle || '';
      f.dataset.cover = r.cover || '';
      $('r-source').value = r.source || '';
      $('r-ing').value = (r.builtin ? recipeIngredientNames(r) : r.ingredients || []).join('\n');
      $('r-steps').value = (r.steps || []).join('\n');
      $('r-rating').value = r.rating||0; $('r-level').value = r.level||'';
      $('r-habit').value = r.habit||'';
      $('r-stage').value = r.stage || '';
      $('r-note').value = r.note || '';
      $('r-tags').value = (r.tags || []).join(',');
      $('r-cat').value = r.category || 'auto';
      editImages = (r.images || []).slice();
      renderEditImages();
      $('recipe-edit-del').style.display = 'block';
      $('recipe-edit-del').onclick = () => deleteRecipe(r.id);
    } else {
      $('recipe-edit-title').textContent = '保存菜谱';
      $('recipe-edit-del').style.display = 'none';
    }
    f.dataset.id = id || '';
    renderRecipeFallback();
    showSheet('sheet-recipe-edit', true);
  }
  async function onRecipeImages(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    await appendRecipeImages(files);
  }
  async function appendRecipeImages(files) {
    const target = editImages;
    $('recipe-edit-form').dataset.cover = '';
    for (const file of files) {
      try { target.push(await compressImageFile(file)); }
      catch { toast('图片读取失败，请换一张'); }
    }
    if (target === editImages) renderEditImages();
  }
  function renderRecipeFallback() {
    const cat = $('r-cat').value;
    const form = $('recipe-edit-form');
    const original = form.dataset.shareTitle || '';
    $('original-title').hidden = !original || original === $('r-name').value;
    $('original-title').textContent = '恢复原标题 · ' + original;
    const recipe = { ignoreMemory: !!form.dataset.coverChosen, cover: form.dataset.cover, name: $('r-name').value, category: cat === 'auto' ? '' : cat,
      shareTitle: $('recipe-edit-form').dataset.shareTitle, ingredients: $('r-ing').value.split('\n') };
    const dish = matchDish(recipe);
    const label = dish?.label || groupLabel(recipeGroup(recipe));
    $('r-fallback').innerHTML = editImages.length && !recipe.cover ? '' : dishArt(recipe, 'thumb', dish) + ' ' + escapeHtml(label) + ' · 插画封面';
  }
  function renderEditImages() {
    renderRecipeFallback();
    $('r-img-preview').innerHTML = editImages.map((src, i) =>
      `<div class="img-thumb"><img src="${src}" alt=""><button type="button" class="x" data-idx="${i}">✕</button></div>`).join('');
    $('r-img-preview').querySelectorAll('.x').forEach(b => b.addEventListener('click', () => {
      editImages.splice(Number(b.dataset.idx), 1); renderEditImages();
    }));
  }
  async function onRecipeEditSubmit(e) {
    e.preventDefault();
    const name = $('r-name').value.trim();
    if (!name) { toast('请填写菜名'); return; }
    const ingredients = $('r-ing').value.split('\n').map(s => s.trim()).filter(Boolean);
    const steps = $('r-steps').value.split('\n').map(s => s.trim()).filter(Boolean);
    const tags = ($('r-tags').value || recipeTags(name).join(',')).split(/[,，]/).map(s => s.trim()).filter(Boolean);
    const rawSource = $('r-source').value.trim();
    const source = parseRecipeShare(rawSource).url || rawSource;
    const cat = $('r-cat').value;
    const id = $('recipe-edit-form').dataset.id;
    if (source && state.recipes.some(r => r.id !== id && r.source && sameSource(r.source, source)) &&
        !confirm('已经收藏过这个链接，仍要保存另一份吗？')) return;
    const original=state.recipes.find(r=>r.id===id);
    const cookLog=original?.cookLog||[];
    const rec = {
      rating:Number($('r-rating').value)||0,level:$('r-level').value,cookLog,cookedAt:cookLog.at(-1)||0,
      id: id || ('rc-' + Date.now() + Math.random().toString(36).slice(2, 6)),
      cover: $('recipe-edit-form').dataset.cover || '',
      cookCount:cookCount(original||{}),habit:$('r-habit').value, stage:$('r-stage').value, note:$('r-note').value.trim(),
      name, source, ingredients, steps, tags, images: editImages.slice(),
      shareTitle: $('recipe-edit-form').dataset.shareTitle || '',
      category: cat && cat !== 'auto' ? cat : '',
      createdAt: Date.now(), updatedAt: Date.now()
    };
    await DB.putRecipe(rec);
    if ($('recipe-edit-form').dataset.coverChosen) await rememberPicture('dish', rec.name, rec.cover);
    state.recipes = await DB.getAllRecipes();
    showSheet('sheet-recipe-edit', false);
    toast('已保存菜谱');
    renderRecipes();
  }
  async function deleteRecipe(id) {
    if (!confirm('确定删除该菜谱？')) return;
    await removeRecords('recipes',[id]);
    state.recipes = await DB.getAllRecipes();
    showSheet('sheet-recipe', false);
    toast('已删除');
    renderRecipes();
  }

  // ---------- 从链接保存（小红书等）----------
  // 分享口令和推广尾巴只在本地处理，代理只接收提取出来的 URL。
  function parseRecipeShare(raw) {
    const text = raw.replace(/\\([:/~])/g, '$1').trim();
    const match = text.split(/复制后前往|复制后打开/)[0].match(/https?:\/\/[^\s<>"，。！？、【】“”]+/i);
    if (!match) return { url: '', title: '' };
    const url = match[0].replace(/[.,;!）)\]】；\\]+$/, '');
    try {
      const parsed = new URL(url);
      if (!parsed.hostname || parsed.username || parsed.password) throw Error();
    } catch { return { url: '', title: '' }; }
    const before = text.slice(0, match.index).trim();
    const after = text.slice(match.index + match[0].length).trim();
    const title = (before || after).split(/复制后|复制此|打开【?小红书|点击链接|好内容不容错过|[\r\n]/)[0]
      .replace(/^\s*(?:\d+\s+)?[^！\n]*?发布了(?:一篇)?(?:笔记|视频)[，,:：]?\s*/, '')
      .replace(/(?:快来看看吧|快来看|点击查看)[！!~～]*$/, '').trim();
    return { url, title };
  }
  let linkVersion = 0, shareFiles = [];
  function sameSource(a,b) {
    function key(s) {
      try {
        const u = new URL(parseRecipeShare(s).url || s);
        u.hash = '';
        if (/(^|\.)(xiaohongshu\.com|xhslink\.com)$/.test(u.hostname)) u.search = '';
        return u.href.replace(/\/$/,'');
      } catch { return s.trim(); }
    }
    return key(a) === key(b);
  }
  function bindRecipeTools() {
    const picker = $('dish-library');
    function choices() {
      const query = $('dish-query').value.trim();
      $('dish-choices').innerHTML = '<button type="button" data-cover="">恢复自动<br>照片优先</button>' +
        dishes.filter(d => d.label.includes(query)).map(d =>
          '<button type="button" data-cover="'+ d.label +'">'+ dishArt({}, 'thumb', d) + d.label + '</button>').join('');
    }
    picker.ontoggle = () => { if (picker.open) choices(); };
    $('dish-query').oninput = choices;
    $('dish-query').onkeydown = e => { if (e.key === 'Enter') e.preventDefault(); };
    $('dish-choices').onclick = e => {
      const choice = e.target.closest('[data-cover]');
      if (!choice) return;
      $('recipe-edit-form').dataset.cover = choice.dataset.cover;
      $('recipe-edit-form').dataset.coverChosen = '1';
      picker.open = false;
      renderRecipeFallback();
    };
    $('original-title').onclick = () => {
      $('r-name').value = $('recipe-edit-form').dataset.shareTitle;
      renderRecipeFallback();
    };
    $('read-screenshot').onclick = readScreenshots;
  }

  async function readScreenshots() {
    if (!shareFiles.length) return toast('请先选择或粘贴截图');
    const version = linkVersion;
    const files = shareFiles.slice();
    const button = $('read-screenshot');
    const status = $('ocr-state');
    button.disabled = true;
    status.textContent = '正在加载中文识别组件…';
    let worker;
    try {
      if (!window.Tesseract) await new Promise((resolve,reject) => {
        const script = document.createElement('script');
        script.src = './ocr/tesseract.min.js';
        script.onload = resolve; script.onerror = reject;
        document.head.append(script);
      });
      const base = new URL('./ocr/', location.href).href;
      worker = await window.Tesseract.createWorker('chi_sim', 1, {
        workerPath: base + 'worker.min.js', corePath: base + 'tesseract-core-lstm.wasm.js',
        langPath: base.slice(0,-1), workerBlobURL:false
      });
      const lines = [];
      for (const file of files) {
        if (version !== linkVersion) return;
        status.textContent = '正在识别第 ' + (lines.length + 1) + ' / ' + files.length + ' 张';
        let result = await worker.recognize(file);
        if (result.data.confidence < 75 && window.createImageBitmap) {
          const bitmap = await createImageBitmap(file);
          const small = document.createElement('canvas');
          small.width = Math.max(1,Math.round(bitmap.width*0.7));
          small.height = Math.max(1,Math.round(bitmap.height*0.7));
          small.getContext('2d').drawImage(bitmap,0,0,small.width,small.height);
          bitmap.close();
          const retry = await worker.recognize(small);
          if (retry.data.confidence > result.data.confidence) result = retry;
        }
        lines.push(result.data.text.replace(/([\u4e00-\u9fff]) +(?=[\u4e00-\u9fff])/g,'$1').trim());
      }
      if (version !== linkVersion) return;
      $('r-paste').value = [$('r-paste').value,...lines].filter(Boolean).join('\n');
      status.textContent = lines.some(Boolean) ? '已填入笔记正文，请核对食材和步骤。' : '未读到文字，请换清晰的截图。';
    } catch {
      if (version === linkVersion) status.textContent = '识别未完成，请检查网络或粘贴文字。';
    } finally {
      button.disabled = false;
      if (worker) await worker.terminate();
    }
  }

  function openRecipeLink() {
    shareFiles = [];
    $('ocr-state').textContent = '';
    linkVersion++;
    $('recipe-link-form').reset();
    $('r-share-count').textContent = '';
    $('r-link-result').textContent = '';
    $('r-fetch').disabled = false;
    showSheet('sheet-recipe-link', true);
  }
  function previewShare() {
    linkVersion++;
    $('r-fetch').disabled = false;
    $('r-share-count').textContent = shareFiles.length ? '已选 ' + shareFiles.length + ' 张，第一张将作为封面' : '';
    const { title, url } = parseRecipeShare($('r-link').value);
    $('r-link-result').textContent = url ? [title, url].filter(Boolean).join('\n') : '';
  }
  async function onRecipeLinkSubmit(e) {
    e.preventDefault();
    await importRecipe(false);
  }
  async function importRecipe(textOnly) {
    const { url, title } = parseRecipeShare($('r-link').value);
    const body = [!url && $('r-link').value.trim(),$('r-paste').value.trim()].filter(Boolean).join('\n');
    const rows = splitShares($('r-link').value);
    if (!textOnly && rows.length > 1) {
      if (body || shareFiles.length) return toast('多条链接请单独导入，正文和截图适用于单条');
      return saveShares(rows);
    }
    if (!url && !body && !shareFiles.length) {
      showSheet('sheet-recipe-link',false);
      openRecipeEdit(null);
      return;
    }
    if (textOnly && !body) { toast('请先粘贴笔记正文'); return; }
    const version = ++linkVersion;
    const proxy = state.settings.recipeProxy;
    let data = {}, images = [], message = '';
    if (url && proxy && !textOnly) {
      $('r-fetch').disabled = true;
      $('r-link-result').textContent = '正在读取公开内容…';
      try {
        data = await fetchFromProxy(proxy, url);
        if (version !== linkVersion) return;
        if (!shareFiles.length) images = await loadProxyImages(data.images);
        if (!images.length) message = '没有可用的公开图片';
      } catch {
        message = '未能读取公开页面，已保留分享信息';
      } finally {
        if (version === linkVersion) $('r-fetch').disabled = false;
      }
    } else if (url && !textOnly) message = '未配置抓取代理，已在本地解析分享文案';
    if (version !== linkVersion) return;
    if (shareFiles.length) {
      $('r-fetch').disabled = true;
      $('r-link-result').textContent = '正在压缩图片…';
      for (const file of shareFiles) {
        try { images.push(await compressImageFile(file)); }
        catch { message = '部分图片无法读取，请重新选择'; }
        if (version !== linkVersion) return;
      }
      if(!images.length){
        $('r-fetch').disabled=false;
        $('r-link-result').textContent='图片读取失败，请重新选择图片。';
        return;
      }
      shareFiles = [];
      $('r-share-files').value = '';
    }
    const lines = body.split('\n');
    const first = lines[0].trim();
    const headline = first.length <= 40 && !/^(食材|用料|材料|做法|步骤|原料|配料|\d)/.test(first) &&
      (first === title || first === data.title || (!url && lines.length===1 && first.length<=16 && !/[，。！？；]/.test(first)) ||
       (first.length<=18 && !/[，。！？；]/.test(first) && matchDish({name:first})) || /^(食材|用料|材料|做法|步骤)/.test(lines[1]?.trim() || ''));
    const parsed = parseRecipeText(body ? (headline ? lines.slice(1).join('\n') : body) : data.text || '');
    showSheet('sheet-recipe-link', false);
    openRecipeEdit(null);
    const original = data.title || title || (headline ? first : '');
    $('r-name').value = conciseTitle(original);
    if(!url && !original){
      $('r-name').value=(body?'文字菜谱':'图片菜谱')+' · '+todayStr();
      $('r-stage').value='待整理';
    }
    $('r-tags').value = recipeTags([original,title,body].join(' ')).join(',');
    $('recipe-edit-form').dataset.shareTitle = title || original;
    $('r-source').value = url;
    $('r-ing').value = (!body && data.ingredients?.length ? data.ingredients : parsed.ing).join('\n');
    $('r-steps').value = (!body && data.steps?.length ? data.steps : parsed.steps).join('\n');
    editImages = images;
    renderEditImages();
    $('r-import-note').textContent = images.length ? '已导入 ' + images.length + ' 张图片' + (message.includes('部分图片') ? '，' + message : '') :
      [message, '已自动匹配插画，可粘贴截图或从相册补图。'].filter(Boolean).join('。');
    $('r-import-note').hidden = false;
  }
  async function fetchFromProxy(proxy, url) {
    const endpoint = new URL(proxy, location.href);
    endpoint.searchParams.set('url', url);
    const resp = await fetch(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const data = await resp.json();
    const title = String(data.title || data.name || '').trim().replace(/\s*[-_]\s*小红书$/, '');
    if (/^(小红书(?:\s*[-_].*)?|登录|安全验证|访问受限|验证码)$/.test(title)) return { images: [] };
    return {
      title,
      images: Array.isArray(data.images) ? data.images : [data.image],
      ingredients: Array.isArray(data.ingredients) ? data.ingredients : [],
      steps: Array.isArray(data.steps) ? data.steps : [],
      text: [data.ingredientsText, data.text].filter(Boolean).join('\n')
    };
  }
  async function loadProxyImages(urls) {
    const images = await Promise.all([...new Set(urls)].filter(u => typeof u === 'string' &&
      /^(https?:\/\/|data:image\/(?:png|jpeg|webp|gif);base64,)/i.test(u)).slice(0, 6).map(async u => {
      try {
        const r = await fetch(u, { referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) });
        if (!r.ok || !/^image\/(png|jpe?g|webp|gif|avif)/i.test(r.headers.get('content-type'))) return;
        const blob = await r.blob();
        if (blob.size && blob.size <= 10000000) return await compressImageFile(blob);
      } catch { /* 不把无法读取的临时地址存成封面 */ }
    }));
    return images.filter(Boolean);
  }
  function parseRecipeText(text) {
    const ing = [], steps = [];
    let section = '';
    for (let line of text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)) {
      const header = line.match(/^[^\p{L}\d]*(食材|用料|原料|材料|配料|步骤|做法|制作流程|制作方法|教程)(?:[：:\s]+|$)/u);
      if (header) {
        section = /食材|用料|原料|材料|配料/.test(header[1]) ? 'ing' : 'steps';
        line = line.slice(header[0].length).trim();
      }
      if (!line || /^#/.test(line)) continue;
      const number = /^(?:步骤\s*)?(?:\d+|[一二三四五六七八九十]+)[.、:：)）]\s*/;
      if (number.test(line)) {
        section = 'steps';
        line = line.replace(number, '');
      }
      if (section === 'ing' || (!section && /\d+\s*(克|斤|个|勺|g|ml|毫升|片|根|瓣)/i.test(line))) {
        ing.push(...line.split(/[，,、；;]/).map(x => x.trim()).filter(Boolean));
      } else if (!section && line.length < 12 && !/[炒煎焖煮烤蒸切加放拌，。]/.test(line)) ing.push(line);
      else steps.push(line);
    }
    return { ing, steps };
  }

  async function compressImageFile(file,max=1000,q=.65,limit=180*1024){
    const url=URL.createObjectURL(file),img=new Image(),canvas=document.createElement('canvas');
    try{
      img.src=url;
      await img.decode();
      const ctx=canvas.getContext('2d');
      let scale=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));
      for(;;){
        canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
        canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
        ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(img,0,0,canvas.width,canvas.height);
        const result=canvas.toDataURL('image/jpeg',q);
        if(result.length<=limit*4/3||Math.max(canvas.width,canvas.height)<=240)return result;
        scale*=.8;
      }
    }finally{
      URL.revokeObjectURL(url);
      canvas.width=canvas.height=0;
    }
  }

  // 示例菜谱（首次打开即有内容，演示图片/文字收藏）
  async function seedRecipes() {
    // 把内置菜谱库写入可编辑收藏（带 id 前缀，幂等）
    for (const r of (window.RECIPES || [])) {
      const id = 'rc-bi-' + r.id;
      if (state.recipes.some(x => x.id === id)) continue;
      await DB.putRecipe({
        id, name: r.name, ico: r.ico,
        needs: (r.needs || []).slice(),
        ingredients: (r.needs || []).slice(),
        steps: (r.steps || []).slice(),
        tags: [], images: [], builtin: true,
        createdAt: Date.now(), updatedAt: Date.now()
      });
    }
  }
  // ---------- 营养：记录 / 识别 / 分析 ----------
  let editingNutriId = null;
  function kcalEstimate(foods) {
    let lo = 0, hi = 0;
    (foods || []).forEach(f => { const e = Nutri.DB[f]; if (e) { lo += e.k[0]; hi += e.k[1]; } });
    return [lo, hi];
  }
  // DRIs 维度分类顺序（营养参考标准作为底层逻辑，不直接呈现整表）
  const DRI_CATS = ['维生素', '矿物质', '宏量'];
  let nutriProgCat = '维生素'; // 今日营养进度当前展示的维度
  let nutriWarnCat = '维生素'; // 还该补充什么当前展示的维度
  // 用原文重新识别旧记录，保留照片、原文和没有原文的导入数据。
  async function loadNutrition() {
    const records = await DB.getAllNutrition();
    return records.map(r => {
      if (r.entries?.length || !r.raw?.trim() || r.raw.startsWith('智能识别 ·')) return r;
      const foods = Nutri.parseFoods(r.raw);
      return { ...r, foods, kcal: kcalEstimate(foods) };
    });
  }
  function dayProgress(date) {
    const recs = state.nutrition.filter(r => r.date === date);
    const foods = [];
    recs.forEach(r => (r.foods || []).forEach(f => { if (foods.indexOf(f) < 0) foods.push(f); }));
    // 每个营养素 → 提供它的食物来源列表（去重，按显示名）
    const cover = {};
    foods.forEach(f => { const e = Nutri.DB[f]; if (e) e.n.forEach(nu => { (cover[nu] = cover[nu] || []).push(f); }); });
    Object.keys(cover).forEach(k => { cover[k] = Array.from(new Set(cover[k].map(foodLabel))); });
    return { foods, cover, recs };
  }
  // 从 DRIs 食物来源字符串里抽取简短食物建议（去括号、按中英文顿号/逗号切分、去重）
  function foodSuggestions(items) {
    const set = new Set();
    items.forEach(d => String(d.src || '').split(/[、；，,]/).forEach(s => {
      s = s.replace(/[（(][^）)]*[)）]/g, '').trim();
      if (s.length >= 2) set.add(s);
    }));
    return Array.from(set).slice(0, 14).join('、');
  }
  // 食材显示名（拆解来源时更自然，如「鸡翅」→「鸡肉」）
  function foodLabel(f) { return (Nutri.NAME && Nutri.NAME[f]) || f; }
  function drawNutrition(cover=dayProgress(todayStr()).cover){
    renderNutriProgress(cover);
    renderNutriWarn(cover);
  }
  function renderNutrition() {
    renderWeek();
    const date = todayStr();
    const prog = dayProgress(date);
    const meals=$('today-meals');
    meals.replaceChildren();
    for(const label of ['早餐','午餐','晚餐','加餐']){
      const rows=prog.recs.filter(r=>(r.meal||'加餐')===label);
      const btn=document.createElement('button');
      btn.innerHTML='<b>'+label+'</b><span></span><strong>'+(rows.length?'›':'＋')+'</strong>';
      btn.querySelector('span').textContent=rows.length?rows.map(r=>r.raw||(r.foods||[]).join('、')||'饮食记录').join('、'):'未记录';
      btn.onclick=()=>{
        if(rows.length===1) return openNutriSheet(rows[0].id);
        if(rows.length>1){openNutriDayDetail(todayStr());showSheet('sheet-nutri-manage',true);return;}
        openNutriSheet(null);
        $('nutri-meal').value=label;
      };
      meals.append(btn);
    }
    if($('calendar-panel').open)renderMealMonth();
    const covered = prog.cover; // 营养素 key -> [来源显示名]
    const pct = nutriScore(covered);
    $('nutri-score').textContent = prog.foods.length ? pct + '%' : '—';
    const label = '营养来源覆盖率';
    $('nutri-score-label').textContent = label;
    $('nutri-kcal').textContent=mealSummary(prog.recs);
    if($('today-analysis').open)drawNutrition(covered);
  }
  // 仅渲染「还该补充什么」中当前选中维度（nutriWarnCat）的一项，配合分段切换
  function renderNutriWarn(covered) {
    const cat = nutriWarnCat;
    const items = (Nutri.DRIS[cat] || []).filter(d => !covered[d.name]);
    const wb = $('nutri-warn');
    if (!items.length) {
      wb.innerHTML = '<p class="empty">该维度今日已全覆盖，太棒了！🎉</p>';
      return;
    }
    const chips = items.map(d => {
      const ico = (Nutri.NUTRIENTS[d.name] && Nutri.NUTRIENTS[d.name].ico) || '💧';
      return `<span class="nutri-miss">${ico} ${escapeHtml(d.name)}</span>`;
    }).join('');
    const tip = foodSuggestions(items);
    wb.innerHTML = `<div class="dri-group"><div class="dri-group-h warn">${cat} · 未记录来源 ${items.length}</div><div class="chips">${chips}</div>${tip ? `<div class="dri-src-tip">常见来源：${escapeHtml(tip)}</div>` : ''}</div>`;
  }
  // 营养维度评分：已覆盖维度 / DRIs 全量维度
  function nutriScore(covered) {
    const total = DRI_CATS.reduce((s, c) => s + (Nutri.DRIS[c] ? Nutri.DRIS[c].length : 0), 0);
    const coveredCount = DRI_CATS.reduce((s, c) => s + (Nutri.DRIS[c] || []).filter(d => covered[d.name]).length, 0);
    return total ? Math.round(coveredCount / total * 100) : 0;
  }
  // 渲染「营养进度」HTML（给定已覆盖维度 + 当前维度），供主页与「按日详情」复用
  function progressHTML(covered, cat) {
    const items = (Nutri.DRIS[cat] || []);
    if (!items.length) return '<p class="empty">该分类暂无数据</p>';
    const done = items.filter(d => covered[d.name]).length;
    const rows = items.map(d => {
      const ico = (Nutri.NUTRIENTS[d.name] && Nutri.NUTRIENTS[d.name].ico) || '•';
      const srcs = covered[d.name];
      if (srcs) {
        const src = srcs.map(s => `<span class="nutri-src-chip">${escapeHtml(s)}</span>`).join('');
        return `<div class="nutri-dim ok"><span class="nutri-ico">${ico}</span><span class="nutri-name">${escapeHtml(d.name)}</span><div class="nutri-src">来源：${src}</div></div>`;
      }
      return `<div class="nutri-dim miss"><span class="nutri-ico">${ico}</span><span class="nutri-name">${escapeHtml(d.name)}</span><div class="nutri-src">暂无记录</div></div>`;
    }).join('');
    return `<div class="dri-group"><div class="dri-group-h">${cat} · 已记录来源 ${done}/${items.length}</div>${rows}</div>`;
  }
  // 仅渲染「今日营养进度」中当前选中维度（nutriProgCat）的一项，配合分段切换
  function renderNutriProgress(covered) {
    $('nutri-progress').innerHTML = progressHTML(covered, nutriProgCat);
  }
  // 日期格式化：YYYY-MM-DD → M月D日 · 周X
  function fmtDate(d) {
    const dt = new Date(d + 'T00:00:00');
    const wd = ['日', '一', '二', '三', '四', '五', '六'][dt.getDay()];
    return `${dt.getMonth() + 1}月${dt.getDate()}日 · 周${wd}`;
  }
  // 渲染「管理饮食记录」弹层：按「月 → 日」分组（不按餐展开）
  async function renderNutriManage() {
    const list = $('nutri-manage-list');
    if (!list) return;
    const recs = state.nutrition.slice();
    if (!recs.length) { list.innerHTML = '<p class="empty">还没有任何饮食记录</p>'; return; }
    // 按日聚合
    const byDay = {};
    recs.forEach(r => { (byDay[r.date] = byDay[r.date] || []).push(r); });
    const days = Object.keys(byDay).sort((a, b) => b.localeCompare(a));
    // 按「月」归集日
    const months = {};
    days.forEach(d => { const m = d.slice(0, 7); (months[m] = months[m] || []).push(d); });
    const monthKeys = Object.keys(months).sort((a, b) => b.localeCompare(a));
    let html = '';
    monthKeys.forEach(m => {
      const [yy, mm] = m.split('-');
      html += `<div class="manage-month"><div class="manage-month-h">${yy}年${Number(mm)}月</div>`;
      months[m].forEach(d => {
        const dayRecs = byDay[d].slice().sort((a, b) => (b.ts || 0) - (a.ts || 0));
        const prog = dayProgress(d);
        const pct = nutriScore(prog.cover);
        html += `<button class="manage-day" data-day="${d}">
          <div class="manage-day-main"><b>${fmtDate(d)}</b> <span class="muted">${dayRecs.length} 餐</span></div>
          <div class="manage-day-score">${prog.foods.length ? pct + '%' : '—'}</div>
        </button>`;
      });
      html += `</div>`;
    });
    list.innerHTML = html;
    list.querySelectorAll('[data-day]').forEach(b => b.addEventListener('click', () => openNutriDayDetail(b.dataset.day)));
  }
  // 点进「某日」：展示当日营养进度（维生素/矿物质/宏量 分段）+ 当日各餐（可编辑/删除）
  function openNutriDayDetail(date) {
    const list = $('nutri-manage-list');
    const recs = state.nutrition.filter(r => r.date === date).slice().sort((a, b) => (b.ts || 0) - (a.ts || 0));
    const prog = dayProgress(date);
    const covered = prog.cover;
    const pct = nutriScore(covered);
    const range = mealSummary(recs);
    let html = `<button class="manage-back" id="nutri-day-back">← 返回</button>`;
    html += `<div class="manage-day-title">${fmtDate(date)} 的营养进度</div>
      <div class="tip">${range}</div>`;
    html += `<div class="manage-day-score-big">${prog.foods.length ? pct + '%' : '—'}</div>`;
    html += `<div class="seg small" id="nutri-day-seg">
      <button class="seg-btn active" data-cat="维生素">维生素</button>
      <button class="seg-btn" data-cat="矿物质">矿物质</button>
      <button class="seg-btn" data-cat="宏量">宏量</button>
    </div>`;
    html += `<div id="nutri-day-progress"></div>`;
    html += `<div class="manage-day-meals"><h3>当日记录（${recs.length} 餐）</h3>`;
    if (!recs.length) html += '<p class="empty">这一天还没有记录</p>';
    recs.forEach(r => {
      const mealIco = { 早餐: '🌅', 午餐: '☀️', 晚餐: '🌙', 加餐: '🍎' }[r.meal] || '🍽️';
      const time = r.ts ? new Date(r.ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : '';
      const nFoods = (r.foods || []).length;
      html += `<div class="manage-row">
        <div class="manage-info"><b>${mealIco} ${escapeHtml(r.meal)}</b> <span class="muted">${time}</span><div class="muted small">${escapeHtml(r.raw)} · 含 ${nFoods} 类食材</div></div>
        <div class="manage-acts">
          <button data-nutri-edit="${r.id}" title="编辑">✏️</button>
          <button data-nutri-del2="${r.id}" title="删除">🗑️</button>
        </div>
      </div>`;
    });
    html += `</div>`;
    list.innerHTML = html;
    // 当日营养进度：分段切换
    let dayCat = '维生素';
    const seg = $('nutri-day-seg');
    const renderDayProg = () => { $('nutri-day-progress').innerHTML = progressHTML(covered, dayCat); };
    renderDayProg();
    seg.querySelectorAll('.seg-btn').forEach(b => b.addEventListener('click', () => {
      seg.querySelectorAll('.seg-btn').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      dayCat = b.dataset.cat;
      renderDayProg();
    }));
    $('nutri-day-back').addEventListener('click', renderNutriManage);
    list.querySelectorAll('[data-nutri-edit]').forEach(b => b.addEventListener('click', () => {
      showSheet('sheet-nutri-manage', false);
      openNutriSheet(b.dataset.nutriEdit);
    }));
    list.querySelectorAll('[data-nutri-del2]').forEach(b => b.addEventListener('click', async () => {
      if (!confirm('删除这条饮食记录？')) return;
      await removeRecords('nutrition',[b.dataset.nutriDel2]);
      state.nutrition = await loadNutrition();
      openNutriDayDetail(date); // 刷新当日视图
    }));
  }
  const mealSamples=[
    '午餐和晚餐是西红柿炒鸡蛋和米饭',
    '早餐：水煮蛋、AD钙奶\n午餐：米饭、番茄炒蛋\n晚餐：鸡胸肉、黄瓜\n加餐：王老吉',
    '早餐和午餐是三明治和牛奶，晚餐是鸡胸肉和西兰花，加餐是阿萨姆奶茶',
    '今天早上喝了娃哈哈AD钙奶，吃了水煮蛋。中午吃了米饭和番茄炒蛋。下午喝了王老吉，晚上吃了鸡胸肉和黄瓜。'
  ];
  function foodKey(name){
    const s=name.trim().toLowerCase().replace(/\s/g,'');
    if(/^(娃哈哈)?ad钙(奶)?$/.test(s))return '娃哈哈AD钙奶';
    if(/^(统一)?阿萨姆(奶茶)?$/.test(s))return '阿萨姆奶茶';
    if(/^王老吉(凉茶)?$/.test(s))return '王老吉';
    return s==='饭'?'米饭':s;
  }
  function readPortion(raw){
    const text=raw.trim().replace(/^(?:我|又|还|再|然后|吃了?|喝了?|一点点?|少量|一些|大约|\s)+/,'').replace(/\s+/g,'');
    const amount='(?:\\d+(?:\\.\\d+)?|[半一二两三四五六七八九十]+)(?:毫升|千克|公斤|小碟|大碗|小碗|ml|kg|g|克|斤|两|个|只|杯|碗|碟|根|瓶|盒|份|片|块|袋|包|罐|颗|条|勺|盘)半?';
    let name=text.replace(new RegExp('^'+amount+'|'+amount+'$','ig'),'')||text||raw.trim();
    const key=foodKey(name);
    if(['娃哈哈AD钙奶','阿萨姆奶茶','王老吉','米饭'].includes(key))name=key;
    return {name};
  }
  function mealParts(text,meal){
    const single=editingNutriId||mealRecipeId;
    const labelOf=word=>/^早/.test(word)?'早餐':/午餐|午饭|中午/.test(word)?'午餐':
      /^晚/.test(word)?'晚餐':'加餐';
    const marker=/早餐|早饭|早上|早晨|午餐|午饭|中午|晚餐|晚饭|晚上|夜宵|下午茶?|加餐/g;
    const labels=['早餐','午餐','晚餐','加餐'];
    if(!single){
      const reference=new RegExp('('+marker.source+')\\s*(?:跟|和|同|与)\\s*('+marker.source+')\\s*(?:吃的)?(?:完全)?(?:一模一样|一样|相同)?(?=[，,；;。\\n！!]|$)','g');
      text=text.replace(reference,(_,a,b)=>a+'同第'+labels.indexOf(labelOf(b))+'餐');
    }
    const parts=single?[]:[...text.matchAll(marker)];
    if(parts.length && text.slice(0,parts[0].index).replace(/今天|今日|昨天|我|的|[\s，,：:]/g,''))parts.length=0;
    const rows=[],pending=[];
    const add=(label,raw)=>{
      const body=raw.replace(/^[：:\s]*([一二三四五六七八九十\d]+点半?)?\s*(?:都|均|分别)?(?:吃的)?(?:是|为)?\s*/,'').trim();
      const ref=body.match(/^同第([0-3])餐[。！!，,；;]*$/);
      const source=ref?[...rows].reverse().find(r=>r.meal===labels[+ref[1]]):/^同上[。！!，,；;]*$/.test(body)?rows.at(-1):null;
      if(ref && !source)return;
      const entries=source?source.entries:body.split(/[，,；;、。\n]|以及|还有|和|(?=喝了|吃了)/)
        .map(s=>s.trim()).filter(s=>s&&!/^(我|又|还|然后|再)$/.test(s)).map(readPortion);
      if(entries.length)for(const name of [...pending,label])rows.push({meal:name,entries:entries.map(e=>({...e}))});
      pending.length=0;
    };
    if(!parts.length)add(meal,text.replace(/^(今天|今日|昨天|昨晚)/,''));
    parts.forEach(([word],i)=>{
      const label=labelOf(word);
      const raw=text.slice(parts[i].index+word.length,parts[i+1]?.index);
      if(parts[i+1] && /^(和|与|及|还有|以及|跟|、|，|,|\/)?$/.test(raw.trim()))pending.push(label);
      else add(label,raw);
    });
    return rows;
  }
  function lineFoods(entry){
    if(['娃哈哈AD钙奶','阿萨姆奶茶','王老吉','凉茶'].includes(foodKey(entry.name)))return [];
    return Nutri.parseFoods(entry.name.replace(/^水煮蛋$/,'鸡蛋'));
  }
  function mealSummary(records){
    const names=new Set(records.flatMap(r=>r.entries?.map(e=>e.name)||r.foods||[]));
    return records.length?new Set(records.map(r=>r.meal)).size+' 餐 · '+names.size+' 种食物':'—';
  }
  function renderPortions(rows){
    const box=$('meal-split'),single=$('nutri-meal');
    box.replaceChildren();
    single.disabled=rows.length>1;
    if(rows.length===1)single.value=rows[0].meal;
    for(const row of rows){
      const group=document.createElement('section');
      group.innerHTML='<p><select aria-label="所属餐次">'+single.innerHTML+'</select><button type="button" class="link-btn">＋ 食物</button></p>';
      const select=group.querySelector('select');
      select.value=row.meal;
      select.onchange=()=>{if(rows.length===1)single.value=select.value;};
      const add=entry=>{
        const line=document.createElement('div');
        line.className='portion';
        line.innerHTML='<input aria-label="食物名称" placeholder="食物名称" required><button type="button" aria-label="移除食物">×</button>';
        const input=line.querySelector('input');
        input.value=entry.name||'';
        line.querySelector('button').onclick=()=>{line.remove();refreshPortions();};
        input.oninput=refreshPortions;
        group.append(line);
        return input;
      };
      group.querySelector('button').onclick=()=>{add({}).focus();refreshPortions();};
      row.entries.forEach(add);
      box.append(group);
    }
    single.onchange=()=>{if(rows.length===1)box.querySelector('select').value=single.value;};
    refreshPortions();
  }
  function readMeals(){
    const groups=new Map();
    for(const group of $('meal-split').children){
      const meal=group.querySelector('select').value;
      for(const line of group.querySelectorAll('.portion')){
        const entry={name:line.querySelector('input').value.trim()};
        if(!groups.has(meal))groups.set(meal,[]);
        groups.get(meal).push(entry);
      }
    }
    return [...groups].map(([meal,entries])=>({meal,entries,raw:entries.map(e=>e.name).join('、'),
      foods:entries.flatMap(lineFoods)}));
  }
  function refreshPortions(){
    const rows=readMeals();
    $('meal-total').textContent=rows.length?rows.length+' 餐 · '+rows.flatMap(r=>r.entries).length+' 项':'';
    renderFoodSources(rows.map(r=>r.entries.map(e=>e.name).join('、')).join('、'));
    if(mealRecipeId||editingNutriId)return;
    const box=$('meal-stock');
    box.replaceChildren();
    const entries=rows.flatMap(r=>r.entries);
    const matches=state.items.filter(it=>it.quantity>0&&!statusOf(it).expired&&entries.some(e=>e.name&&foodKey(e.name)===foodKey(it.name))).sort(useOrder);
    if(!matches.length)return;
    const panel=document.createElement('details');
    panel.className='xm-panel';
    panel.innerHTML='<summary>同步库存 · 可选 '+matches.length+' 批</summary><small>只记餐无需勾选。扣减库存请另填实际用量，修改食物后需重新勾选。</small>';
    for(const it of matches){
      const line=document.createElement('div');
      line.className='use-stock';
      line.innerHTML='<label><input type="checkbox" data-use="'+escapeHtml(it.id)+'"><span>'+escapeHtml(it.name+' · '+it.location+' · 剩 '+it.quantity+it.unit)+'</span></label><input disabled type="number" aria-label="扣减数量" step="any" placeholder="用量">'+escapeHtml(it.unit);
      const [check,qty]=line.querySelectorAll('input');
      check.onchange=()=>{qty.disabled=!check.checked;};
      panel.append(line);
    }
    box.append(panel);
  }
  async function onNutriSubmit(e){
    e.preventDefault();
    if(savingMeal)return;
    const rows=readMeals();
    if(!rows.length || rows.some(r=>r.entries.some(i=>!i.name)))return toast('请填写食物名称');
    const date=$('nutri-date').value||todayStr(),ts=Date.now();
    const records=rows.map((row,i)=>({...row,date,ts:ts+i,id:editingNutriId||'nt-'+ts+'-'+i,
      photo:i===0?$('nutri-form').dataset.photo||'':''}));
    if(!await saveMeal(records[0],records.slice(1)))return;
    state.nutrition=await loadNutrition();
    showSheet('sheet-nutri',false);
    toast('已记录 '+records.length+' 餐');
    refreshAfterMeal();
  }
  function cookCount(r) {
    return Number.isSafeInteger(r.cookCount) && r.cookCount>0 ? r.cookCount : 0;
  }
  function cookHabit(r){
    if(r.habit==='often') return '常做';
    if(r.habit==='done') return '做过';
    const monday=new Date(todayStr()+'T00:00:00');
    monday.setDate(monday.getDate()-(monday.getDay()+6)%7);
    const start=localDate(monday),weeks=new Set();
    for(const ts of r.cookLog||[]){
      if(!Number.isFinite(ts)||ts>Date.now()) continue;
      const week=Math.ceil((Date.parse(start)-Date.parse(localDate(new Date(ts))))/604800000);
      if(week>=0 && week<8) weeks.add(week);
    }
    if(weeks.size>=3) return '常做';
    return cookCount(r)||r.stage==='做过'?'做过':'还没做';
  }
  function recipeStage(r) {
    if (r.stage) return r.stage;
    if (cookHabit(r)!=='还没做') return '做过';
    return (r.steps || []).length ? '想做' : '待整理';
  }
  function splitShares(text) {
    return text.split(/\r?\n/).map(parseRecipeShare).filter(x=>x.url);
  }
  async function saveShares(rows) {
    const fresh = [];
    for (const {title,url} of rows) {
      if (state.recipes.some(r=>r.source && sameSource(r.source,url)) || fresh.some(r=>sameSource(r.source,url))) continue;
      fresh.push({id:'rc-batch-'+Date.now()+'-'+fresh.length,source:url,shareTitle:title,
        name:conciseTitle(title) || '待整理 · '+new URL(url).hostname,stage:'待整理',
        createdAt:Date.now(),updatedAt:Date.now(),ingredients:[],steps:[],tags:recipeTags(title),images:[]});
    }
    if (!fresh.length) return toast('这些链接都已收藏');
    if (!confirm('将 '+fresh.length+' 条链接加入「待整理」，跳过 '+(rows.length-fresh.length)+' 条重复链接。\n'+fresh.map(r=>r.name).join('\n'))) return;
    await DB.commit(fresh.map(add=>({store:'recipes',add})));
    state.recipes = await DB.getAllRecipes();
    showSheet('sheet-recipe-link',false);
    recMineCat = '全部'; state.recFilter = $('rec-search').value = '';
    $('cook-filter').value = '';
    $('stage-filter').value = '待整理';
    showView('recipes');
    document.querySelector('[data-seg="mine"]').click();
  }

  function openNutriSheet(id, prefill, recipe) {
    editingNutriId = id;
    $('meal-total').textContent='';
    $('nutri-meal').disabled=false;
    $('nutri-meal').onchange=null;
    $('meal-examples').hidden=!!(id||recipe);
    const f = $('nutri-form');
    f.reset(); f.dataset.photo = '';
    $('nutri-photo-preview').style.display = 'none';
    $('nutri-preview').innerHTML = '';
    $('meal-split').innerHTML = '';
    $('nutri-date').value = todayStr();
    prepareMeal(recipe, id);
    renderAliases();
    if (id) {
      const r = state.nutrition.find(x => x.id === id);
      if (!r) return;
      $('nutri-title').textContent = '编辑记录';
      $('nutri-meal').value = r.meal;
      $('nutri-date').value = r.date;
      $('nutri-text').value = r.raw;
      if (r.photo) { $('nutri-photo-preview').src = r.photo; $('nutri-photo-preview').style.display = 'block'; f.dataset.photo = r.photo; }
      $('nutri-del').style.display = 'block';
      if(r.entries?.length)renderPortions([r]);else previewNutriFoods();
    } else {
      $('nutri-title').textContent = '记录一餐';
      $('nutri-del').style.display = 'none';
      if (prefill) { $('nutri-text').value = prefill; previewNutriFoods(); }
    }
    showSheet('sheet-nutri', true);
  }
  function previewNutriFoods(){
    const text=$('nutri-text').value.trim();
    if(!$('meal-split'))return renderFoodSources(text);
    if(!editingNutriId&&!mealRecipeId){
      if(/^昨[天晚]/.test(text))$('nutri-date').value=addDays(todayStr(),-1);
      else if(/^今[天日]/.test(text))$('nutri-date').value=todayStr();
      if(/^昨晚/.test(text))$('nutri-meal').value='晚餐';
    }
    renderPortions(mealParts(text,$('nutri-meal').value));
  }
  function renderFoodSources(text){
    const { foods, unmatched } = Nutri.analyzeFoods(text);
    const box = $('nutri-preview');
    if (!foods.length) {
      box.innerHTML = text.trim() ? '<p class="tip">未识别到已知食材，没关系，也能保存；或把菜名写具体些（如：西兰花炒虾仁、猪肝菠菜汤）。</p>' : '';
      return;
    }
    // 按营养素分组，展示「谁提供了什么」（覆盖 DB 中的全部营养素，对应 DRIs 2023 食物来源）
    const byNutri = {};
    foods.forEach(f => { const e = Nutri.DB[f]; if (e) e.n.forEach(nu => { (byNutri[nu] = byNutri[nu] || []).push(f); }); });
    Object.keys(byNutri).forEach(k => { byNutri[k] = Array.from(new Set(byNutri[k].map(foodLabel))); });
    // 排序：按分类（宏量→维生素→矿物质），同分类按营养素名
    const keys = Object.keys(byNutri).sort((a, b) => {
      const ca = (Nutri.NUTRIENTS[a] && Nutri.NUTRIENTS[a].cat) || '';
      const cb = (Nutri.NUTRIENTS[b] && Nutri.NUTRIENTS[b].cat) || '';
      if (ca !== cb) return ca.localeCompare(cb);
      return a.localeCompare(b);
    });
    const lines = keys.map(k => {
      const ico = (Nutri.NUTRIENTS[k] && Nutri.NUTRIENTS[k].ico) || '•';
      return `<div class="nutri-src"><b>${ico} ${k}</b> ← ${byNutri[k].map(s => `<span class="nutri-src-chip">${escapeHtml(s)}</span>`).join('')}</div>`;
    });
    const names = foods.map(f => escapeHtml(f)).join('、');
    const missing = unmatched.length
      ? '<p class="tip">未匹配到食材的片段：' + unmatched.map(escapeHtml).join('、') + '。可换成主要原料。</p>' : '';
    box.innerHTML = '<p class="tip">已识别 ' + foods.length + ' 种：' + names + '</p>' + missing + lines.join('');
  }
  async function onNutriPhoto(e) {
    const file = e.target.files[0]; if (!file) return;
    try {
      const data = await compressImageFile(file);
      $('nutri-photo-preview').src = data;
      $('nutri-photo-preview').style.display = 'block';
      $('nutri-form').dataset.photo = data;
    } catch (_) { toast('图片处理失败'); }
    e.target.value = '';
  }
  function nutriVoice() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast('当前浏览器不支持语音，请手动输入'); return; }
    const r = new SR(); r.lang = 'zh-CN'; r.interimResults = false;
    toast('请说吃了什么…（如「西兰花炒虾仁」）');
    r.onresult = (e) => { const t = e.results[0][0].transcript; $('nutri-text').value = t; previewNutriFoods(); toast('已识别：' + t); };
    r.onerror = () => toast('语音识别失败，请手动输入');
    r.start();
  }
  async function deleteNutri() {
    if (!editingNutriId) return;
    if (!confirm('删除这条饮食记录？')) return;
    await removeRecords('nutrition',[editingNutriId]);
    state.nutrition = await loadNutrition();
    showSheet('sheet-nutri', false);
    toast('已删除');
    renderNutrition();
  }
  // 营养目标（用于「我的」页展示粗略热量建议）
  function renderNutriProfile() {
    const p = state.nutritionProfile;
    const bmr = p.gender === '男'
      ? 10 * p.weight + 6.25 * p.height - 5 * p.age + 5
      : 10 * p.weight + 6.25 * p.height - 5 * p.age - 161;
    let kcal = Math.round(bmr * 1.375);
    if (p.goal === '减脂') kcal -= 400;
    if (p.goal === '增肌') kcal += 300;
    const tip = $('nutri-target-tip');
    if (tip) tip.textContent = `按${p.gender}、${p.age}岁、${p.height}cm、${p.weight}kg、目标「${p.goal}」，建议每日约 ${kcal} kcal（粗略估算）。营养进度按「不同食物种类次数」评估，无需精确称重。`;
  }
  async function saveNutriProfile() {
    const p = state.nutritionProfile;
    p.gender = $('nutri-gender').value;
    p.age = Number($('nutri-age').value) || 30;
    p.height = Number($('nutri-height').value) || 165;
    p.weight = Number($('nutri-weight').value) || 55;
    p.goal = $('nutri-goal').value;
    await saveSetting('nutritionProfile', p);
    renderNutriProfile();
    if ($('view-nutrition').classList.contains('active')) renderNutrition();
  }

  // ---------- 导出到期日到日历(.ics) ----------
  function exportCalendar() {
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//小满//ZH', 'CALSCALE:GREGORIAN'];
    let n = 0;
    state.items.forEach(it => {
      const s = statusOf(it);
      const d = s.eff; if (!d) return;
      const ds = d.replace(/-/g, '');
      const next = addDays(d, 1).replace(/-/g, '');
      lines.push('BEGIN:VEVENT', 'UID:' + it.id + '@item-keeper',
        'DTSTART;VALUE=DATE:' + ds, 'DTEND;VALUE=DATE:' + next,
        'SUMMARY:' + (s.expired ? '已过期' : '即将到期') + '：' + it.name,
        'DESCRIPTION:' + '存放：' + (it.location || '未定位') + '\\n分类：' + it.category,
        'END:VEVENT');
      n++;
    });
    lines.push('END:VCALENDAR');
    if (!n) { toast('没有带到期日的物品'); return; }
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = '小满-到期日.ics'; a.click();
    URL.revokeObjectURL(a.href);
    toast('已导出 ' + n + ' 条到期日到日历文件');
  }

  // ---------- 渲染：提醒 ----------
  function cycleHints() {
    const dates = new Map();
    for (const event of state.events) {
      if (!event.finished || event.type !== 'consume' || !event.date) continue;
      if (!dates.has(event.itemName)) dates.set(event.itemName, new Set());
      dates.get(event.itemName).add(event.date);
    }
    const hints = [];
    for (const [name, set] of dates) {
      if (set.size < 3 || !state.items.some(i => i.name === name && i.quantity > 0 && needsRestock(i))) continue;
      const [a,b,c] = [...set].sort().slice(-3).map(daysLeft);
      const period = Math.round((c-a)/2);
      if (Math.abs((b-a)-(c-b)) > period/2 || c+period > 7 || c+period < -7) continue;
      hints.push('<p>'+escapeHtml(name)+' · 近三次用完平均间隔 '+period+' 天，预计 '+addDays(todayStr(),c+period)+' 左右用完</p>');
    }
    return hints.length ? '<div class="card-block"><h3>近期用量提醒</h3>'+hints.join('')+'</div>' : '';
  }

  function byCategory(items) {
    const groups=new Map();
    for(const it of [...items].sort((a,b)=>(statusOf(a).expiryDays??Infinity)-(statusOf(b).expiryDays??Infinity))){
      if(!groups.has(it.category)) groups.set(it.category,[]);
      groups.get(it.category).push(it);
    }
    return [...groups];
  }
  function expiryHint(it) {
    const d=statusOf(it).expiryDays;
    return d==null?'':d<0?'已过期 '+(-d)+' 天':d===0?'今天到期':d+' 天后到期';
  }
  function renderReminders() {
    renderCare();
    const expired=[],expiring=[],low=[],idle=[];
    const now=Date.now();
    let opened=0,sealed=0;
    for(const it of state.items) {
      const s=statusOf(it);
      if(s.expired) expired.push(it);
      else if(s.expiring) expiring.push(it);
      if(s.stockLow) low.push(it);
      if(it.quantity>0) s.opened?opened++:sealed++;
      const days=(KB.groupOf(it.category)==='食品饮食'||['蛋奶','粮油','蔬菜肉类','冷冻食品'].includes(it.category))?30:90;
      if(it.quantity>0 && !s.expired && !s.expiring && now-(it.updatedAt||it.createdAt)>=days*86400000) idle.push(it);
    }
    const panel=$('idle-stock');
    panel.hidden=!idle.length;
    panel.querySelector('summary').textContent='长期未更新 · '+idle.length+' 批待核对';
    const body=panel.querySelector('div');
    body.innerHTML='<p class="tip">食品 30 天、其他物品 90 天无库存更新。临期和过期批次另列。</p>';
    stockGroups(body,byCategory(idle));
    $('open-stock').textContent='使用中 '+opened;
    $('sealed-stock').textContent='未开封 '+sealed;
    const batches=[];
    const sec=(title,cls,items)=>{
      if(!items.length) return '';
      return '<div class="rem-group '+cls+'-group"><h3 class="'+cls+'">'+title+' · '+items.length+' 批</h3>'+
        byCategory(items).map(([cat,rows])=>{
          const index=batches.push(rows)-1;
          const today=rows.filter(i=>statusOf(i).expiryDays===0).length;
          const hint=cls==='yellow'?'':today?today+' 批今天到期':expiryHint(rows[0]);
          return '<details class="xm-panel rem-category" data-group="'+index+'"><summary>'+
            escapeHtml(cat)+' · '+rows.length+' 批<small>'+hint+'</small></summary><div></div></details>';
        }).join('')+'</div>';
    };
    const warranty=state.items.filter(i=>i.quantity>0 && i.warranty && daysLeft(i.warranty)>=0 && daysLeft(i.warranty)<=30);
    const notice=warranty.length?'<div class="card-block"><h3>30 天内保修到期</h3>'+warranty.map(i=>'<p>'+escapeHtml(i.name)+' · '+escapeHtml(i.warranty)+'</p>').join('')+'</div>':'';
    const html = notice + cycleHints() + sec('🔴 已过期', 'red', expired) + sec('🟠 临近过期', 'orange', expiring) + sec('🟡 需要补货', 'yellow', low);
    $('reminders-list').innerHTML = html || '<p class="empty">暂无提醒，棒极了！</p>';
    for (const panel of $('reminders-list').querySelectorAll('.rem-category')) {
      const rows=batches[panel.dataset.group],body=panel.querySelector('div');
      let shown=0;
      function more(){
        body.querySelector('.more-batches')?.remove();
        for(const it of rows.slice(shown,shown+5)){
          const s=statusOf(it);
          const row=document.createElement('div');
          row.className='rem-item '+(s.expired?'red':s.expiring?'orange':'yellow');
          const info=[it.location,it.quantity+(it.unit||''),it.openDate?'已开封':'',s.eff && it.quantity>0?fmtDate(s.eff)+' · '+expiryHint(it):''].filter(Boolean);
          row.innerHTML='<div><b>'+escapeHtml(it.name)+'</b><br><small>'+escapeHtml(info.join(' · '))+'</small></div><button class="mini">待购</button>';
          row.querySelector('button').onclick=()=>addToShopping(it.id);
          body.append(row);
          shown++;
        }
        if(shown<rows.length){
          const button=document.createElement('button');
          button.className='mini more-batches';
          button.textContent='再看 '+Math.min(5,rows.length-shown)+' 批 · 还剩 '+(rows.length-shown)+' 批';
          button.onclick=more;
          body.append(button);
        }
      }
      panel.ontoggle=()=>{
        if(panel.open && !shown) more();
        if(!panel.open){body.replaceChildren();shown=0;}
      };
    }
  }

  function productKey(i){
    return JSON.stringify([i.category,i.name,i.brand,i.unit,i.packSize||'',i.packSize?i.packKind:'',
      i.attributes?.model,i.barcode,i.color,i.season].map(x=>String(x||'').normalize('NFKC').trim().toLowerCase()));
  }
  function shoppingMatch(i){
    const key=productKey(i);
    return state.shopping.find(s=>s.productKey===key)||state.shopping.find(s=>
      !s.productKey && s.name===i.name && (!s.cat||s.cat===i.category)&&(!s.unit||s.unit===i.unit));
  }
  function renderArchive(items,regular){
    const box=$('items-list'),groups=new Map(),available=new Map();
    box.onclick=null;box.replaceChildren();
    for(const i of state.items)if(i.quantity>0&&!statusOf(i).expired){
      const key=productKey(i);
      available.set(key,(available.get(key)||0)+Number(i.quantity));
    }
    for(const i of items.sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0))){
      const key=productKey(i);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(i);
    }
    if(!groups.size){archiveView.selected.clear();box.innerHTML=regular?'<p class="empty">这里还没有常购物品。点击物品名称或图片，选择「设为常购」。</p>':'<p class="empty">没有符合条件的用完记录</p>';return;}
    const entries=[...groups],more=document.createElement('button');
    more.className='block-btn outline';
    const summary=document.createElement('small');
    summary.textContent=regular?'常购 · '+groups.size+' 种':groups.size+' 种 · '+items.length+' 批已用完';
    const selected=archiveView.selected,batch=document.createElement('button'),bar=document.createElement('div');
    for(const key of selected)if(!groups.has(key)||shoppingMatch(groups.get(key)[0]))selected.delete(key);
    bar.className='rebuy-toolbar';
    bar.style.top=document.querySelector('.appbar').offsetHeight+'px';
    batch.className='mini';
    const count=()=>{batch.disabled=!selected.size;batch.textContent=selected.size?'加入待购 · '+selected.size:'勾选批量复购';};
    count();
    batch.onclick=async()=>{
      batch.disabled=true;
      await addProducts([...selected].map(key=>groups.get(key)[0]));
      renderItems();
    };
    bar.append(summary,batch);box.append(bar);
    let offset=0;
    function draw(){
      more.remove();
      const end=offset?offset+24:archiveView.limit;
      for(const [key,rows] of entries.slice(offset,end)){
        const i=rows[0],el=document.createElement('article'),qty=available.get(key);
        el.className='archive-row xm-panel';
        const label=[i.name,i.brand,i.attributes?.model,i.color,i.season,i.packSize?'每'+i.packKind+i.packSize+i.unit:''].filter(Boolean).join(' · ');
        const price=r=>r.price!==''&&r.price!=null?'¥'+r.price+'/'+r.unit:'';
        const info=[price(i),i.purchaseSource,qty?'仍有 '+Number(qty.toPrecision(12))+i.unit:''].filter(Boolean);
        el.innerHTML='<header>'+itemThumbnail(i.name,i.category,i.art,true)+'<div><b>'+escapeHtml(label)+'</b><br><small>'+
          escapeHtml(info.join(' · '))+'</small></div></header><details><summary>历史 '+rows.length+' 批 · '+escapeHtml(i.location||'未定位')+'</summary></details>';
        if(i.photo&&!i.art){
          const img=new Image();img.className='thumb';img.alt='';lazyPhoto(img,i.photo);
          el.querySelector('header').firstElementChild.replaceWith(img);
        }
        const history=el.querySelector('details');
        history.ontoggle=()=>{
          if(!history.open||history.childElementCount>1)return;
          for(const r of rows){
            const p=document.createElement('p');
            p.textContent=[r.updatedAt&&localDate(new Date(r.updatedAt)),r.location,r.member,price(r),r.purchaseSource,r.note].filter(Boolean).join(' · ');
            history.append(p);
          }
        };
        const buy=document.createElement('button'),again=document.createElement('button');
        const pick=document.createElement('input');
        pick.type='checkbox';pick.setAttribute('aria-label','复购'+label);
        pick.disabled=!!shoppingMatch(i);
        pick.checked=selected.has(key);
        pick.onchange=()=>{if(pick.checked)selected.add(key);else selected.delete(key);count();};
        el.querySelector('header').prepend(pick);
        const detail=document.createElement('button');
        detail.className='archive-product';
        detail.setAttribute('aria-label','查看'+label+'详情');
        const header=el.querySelector('header');
        detail.append(...[...header.children].slice(1));
        header.append(detail);
        detail.onclick=()=>stockDetail(i.id);
        buy.className=again.className='mini';
        const pending=shoppingMatch(i);
        buy.disabled=!!pending;buy.textContent=pending?(pending.done?'已购待入库':'已待购'):'加入待购';
        buy.onclick=async()=>{
          await addToShopping(i.id,buy);
          if(buy.disabled){pick.checked=false;pick.disabled=true;selected.delete(key);count();}
        };
        again.textContent='再次入库';again.onclick=()=>openItemSheet(i.id,true,true);
        el.append(buy,again);box.append(el);
      }
      archiveView.limit=offset=end;
      if(entries.length>offset){more.textContent='查看更多 · 剩余 '+(entries.length-offset)+' 种';box.append(more);}
    }
    more.onclick=draw;draw();
  }
  const addingProducts=new Set();
  async function addToShopping(id,button) {
    const it = state.items.find(x => x.id === id);
    if (!it) return;
    await addProducts([it],button);
  }
  async function addProducts(items,button){
    const products=new Map(items.map(i=>[productKey(i),i]));
    if([...products.keys()].some(key=>addingProducts.has(key)))return;
    products.forEach((_,key)=>addingProducts.add(key));
    try{
      state.shopping=await DB.getAllShopping();
      const added=[];
      for(const [key,it] of products){
        if(shoppingMatch(it))continue;
        added.push({id:'sh-'+Date.now()+'-'+Math.random().toString(36).slice(2),name:it.name,
          unit:it.unit,qty:1,cat:it.category,done:false,productKey:key,fromItem:it.id,brand:it.brand||''});
      }
      if(added.length){
        await DB.commit(added.map(add=>({store:'shopping',add})),false);
        state.shopping=await DB.getAllShopping();
      }
      if(button){button.disabled=true;button.textContent=shoppingMatch(items[0])?.done?'已购待入库':'已待购';}
      if(!added.length)return toast('已在购物清单中');
      if(button===$('undo-buy'))return toast('已加入待购清单');
      const undo=$('undo-delete');
      clearTimeout(undoTimer);
      $('undo-buy').hidden=true;
      undo.hidden=false;
      undo.textContent='已加入待购 '+added.length+' 种 · 撤销';
      undo.onclick=async()=>{
        undo.hidden=true;
        try{
          await DB.commit(added.map(expect=>({store:'shopping',remove:expect.id,expect})),false);
          state.shopping=await DB.getAllShopping();
          renderItems();
          if($('view-stats').classList.contains('active'))renderStats();
          if($('view-home').classList.contains('active'))renderHome();
          toast('已撤销加入待购');
        }catch{toast('购物清单有变动，未撤销');}
      };
      undoTimer=setTimeout(()=>{undo.hidden=true;undo.onclick=null;},10000);
    }catch{toast('加入待购失败，请重试');}
    finally{products.forEach((_,key)=>addingProducts.delete(key));}
  }

  // ---------- 渲染：统计 ----------
  function renderWasteList() {
    const box = $('waste-list');
    const rows = state.events.filter(r=>r.type==='waste').sort((a,b)=>b.date.localeCompare(a.date));
    box.innerHTML = rows.length ? '' : '<p class="empty">暂无丢弃记录</p>';
    for (const row of rows) {
      const panel = document.createElement('details');
      panel.className = 'xm-panel';
      const categories = new Set([...KB.categories.map(c=>c.id),row.category || '其他']);
      panel.innerHTML = '<summary>'+escapeHtml(row.itemName)+' · '+(row.priceMissing?'待补金额':'¥'+Number(row.value||0).toFixed(2))+'<br><small>'+escapeHtml(row.date)+' · '+escapeHtml(row.category||'其他')+(row.expiredAtDiscard?' · 丢弃时已过期':'')+'　编辑</small></summary>'+
        '<form><label>物品名称<input name="itemName" required></label>'+
        '<label>分类<select name="category">'+[...categories].map(c=>'<option>'+escapeHtml(c)+'</option>').join('')+'</select></label>'+
        '<label>丢弃日期<input type="date" required name="date" max="'+todayStr()+'"></label>'+
        '<label>浪费金额（元）<input name="value" type="number" min="0" step="0.01" required></label>'+
        '<div class="sheet-actions"><button class="block-btn danger" type="button">删除明细</button><button class="block-btn primary">保存修改</button></div></form>';
      const form = panel.querySelector('form');
      for (const key of ['itemName','category','date','value']) form.elements[key].value = key==='value' ? Number(row.value||0).toFixed(2) : row[key] || '其他';
      if(row.priceMissing)form.elements.value.value='';
      async function save(remove) {
        if (form.dataset.busy) return;
        const data = Object.fromEntries(new FormData(form));
        if (!remove && !data.itemName.trim()) return toast('请填写名称');
        if (remove && !confirm('删除这条浪费明细？库存不会恢复。')) return;
        form.dataset.busy='1';
        try {
          if (remove) await removeRecords('events',[row.id]);
          else await DB.putEvent({...row,...data,itemName:data.itemName.trim(),value:Number(data.value),priceMissing:false});
          state.events = await DB.getAllEvents();
          renderStats();
          toast(remove?'明细已删除':'浪费记录已更新');
        } catch { toast('修改失败，请重试'); }
        finally { delete form.dataset.busy; }
      }
      form.onsubmit = e=>{e.preventDefault();save(false);};
      form.querySelector('[type=button]').onclick = ()=>save(true);
      box.append(panel);
    }
  }
  const hasPrice=p=>p!=='' && p!=null && Number.isFinite(Number(p)) && Number(p)>=0;
  const costOf=r=>hasPrice(r.price)&&r.quantity>0?Math.round(Math.round(Number(r.price)*100)*Number(r.quantity)):0;
  const money=cents=>'¥'+(cents/100).toFixed(2);
  const sumCosts=rows=>rows.reduce((total,r)=>total+costOf(r),0);
  function assetReport(items,events,now=Date.now()){
    const stock=items.filter(r=>r.quantity>0);
    const idle=stock.filter(r=>r.attributes?.assetStatus==='闲置');
    const stale=stock.filter(r=>KB.typeOf(r)!=='消耗品'&&!r.attributes?.assetStatus &&
      now-(r.updatedAt||r.createdAt)>=90*86400000);
    const roots=new Map(),first=new Map(),latest=new Map(),byId=new Map();
    for(const row of items){
      if(row.demo)continue;
      byId.set(row.id,row);
      const key=row.rootId||row.id;
      if(!roots.has(key)||row.updatedAt>roots.get(key).updatedAt)roots.set(key,row);
    }
    for(const e of events){
      if(e.type!=='stock'&&e.type!=='purchase')continue;
      const key=e.root||e.itemId;
      if(['入库','采购入库'].includes(e.action)&&e.itemId===key&&!first.has(key))first.set(key,e);
      if(e.purchase&&(!latest.has(key)||e.ts>=latest.get(key).ts))latest.set(key,e);
    }
    const purchases=[];
    for(const key of new Set([...roots.keys(),...latest.keys()])){
      const start=first.get(key),edit=latest.get(key),snap=edit?.purchase;
      const row=byId.get(edit?.itemId)||roots.get(key);
      const name=edit?.itemName||row?.name,category=KB.resolveCategory(edit?.category||row?.category,name);
      const price=snap?.price??row?.price;
      const source=String(snap?.source??row?.purchaseSource??'').trim();
      const date=String((snap?.date??row?.purchaseDate)||(start?.action==='采购入库'?start.date:'')||'');
      const entered=snap?.quantity??row?.purchaseQty;
      const quantity=Number(entered||start?.qty||0);
      if(!date&&!source&&!hasPrice(price)&&!row?.purchaseQty)continue;
      const unit=snap?.unit||row?.unit||'';
      const known=quantity>0&&(!start?.unit||start.unit===unit||Number(entered)>0);
      purchases.push({id:row?.id,name,category,price,source,date,unit,quantity:known?quantity:null,
        complete:!!date&&known&&hasPrice(price)});
    }
    purchases.sort((a,b)=>String(b.date).localeCompare(String(a.date)));
    return {stock,idle,stale,purchases};
  }
  function renderAssets(report){
    const {stock,idle,stale,purchases}=report;
    const groupBy=(rows,key)=>{
      const map=new Map();
      for(const row of rows){
        const value=key(row);
        if(!map.has(value))map.set(value,[]);
        map.get(value).push(row);
      }
      return [...map];
    };
    const line=(a,b)=>'<div class="report-line"><span>'+escapeHtml(a)+'</span><strong>'+escapeHtml(b)+'</strong></div>';
    const tip=s=>'<p class="tip">'+escapeHtml(s)+'</p>';
    const panel=(title,body)=>'<details class="xm-panel"><summary>'+escapeHtml(title)+'</summary>'+body+'</details>';
    const edit=r=>r.id?'<button class="link-btn" data-cost-id="'+escapeHtml(r.id)+'">编辑批次</button>':'';
    const pending=purchases.filter(p=>!p.complete);
    $('asset-note').textContent='在库原值按剩余数量 × 单价计算，含过期未丢弃库存。'+stock.filter(i=>!hasPrice(i.price)).length+' 批未填单价，不计入金额。';
    $('asset-groups').innerHTML=groupBy(stock,i=>KB.groupOf(i.category)).sort((a,b)=>sumCosts(b[1])-sumCosts(a[1])).map(([g,rows])=>
      panel(g+' · '+rows.length+' 批 · '+money(sumCosts(rows)),groupBy(rows,i=>i.category).map(([c,rs])=>line(c+' · '+rs.length+' 批',money(sumCosts(rs)))).join(''))).join('')||tip('暂无在库物品');
    $('idle-title').textContent='闲置资产 · '+idle.length+' 批 · '+money(sumCosts(idle));
    const assetLines=rows=>rows.map(r=>line(r.name,hasPrice(r.price)?money(costOf(r)):'未填单价')+tip(r.location||'未填位置')+edit(r)).join('');
    $('idle-assets').innerHTML=tip('只汇总使用状态为「闲置」的物品。')+assetLines(idle)+
      (stale.length?panel('90 天未更新 · '+stale.length+' 批待核对',tip('未设置使用状态，未计入闲置金额。')+assetLines(stale)):'');
    const month=$('report-month'),selected=month.value;
    const losses=state.events.filter(e=>e.type==='waste');
    const months=new Set([...purchases,...losses].filter(e=>e.date).map(e=>e.date.slice(0,7)));
    for(let n=0;n<6;n++){const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-n);months.add(localDate(d).slice(0,7));}
    month.replaceChildren(...[...months].sort().reverse().map(m=>new Option(m,m)));
    month.value=months.has(selected)?selected:todayStr().slice(0,7);
    const unitPrice=r=>hasPrice(r.price)?money(Math.round(r.price*100))+'/'+(r.unit||'件'):'未填单价';
    const info=r=>tip([r.date||'缺购买日期',r.source||'未填来源',r.quantity?r.quantity+r.unit:'缺原购数量',unitPrice(r)].join(' · '));
    month.onchange=()=>{
      const rows=purchases.filter(p=>p.date.startsWith(month.value));
      const complete=rows.filter(p=>p.complete);
      const discarded=losses.filter(e=>e.date?.startsWith(month.value));
      const lossTotal=records=>records.reduce((v,e)=>v+Math.round(Number(e.value||0)*100),0);
      const loss=lossTotal(discarded);
      $('month-total').textContent='已记录采购 '+money(sumCosts(complete));
      $('month-loss').textContent='丢弃损耗 '+money(loss);
      $('month-note').textContent=complete.length+' 笔已计入，'+(rows.length-complete.length)+' 笔缺价格或原购数量。按购买日期统计，待购入库默认当天。';
      if(discarded.length){
        const expired=discarded.filter(e=>e.expiredAtDiscard);
        const missing=discarded.filter(e=>e.priceMissing).length;
        $('month-note').textContent+='当月丢弃 '+discarded.length+' 笔，其中已标记过期 '+expired.length+' 笔（'+money(lossTotal(expired))+'）。'+(missing?missing+' 笔待补损耗金额。':'');
      }
      $('month-lines').innerHTML=groupBy(rows,r=>r.category).map(([c,rs])=>
        panel(c+' · '+rs.length+' 笔 · '+money(sumCosts(rs.filter(r=>r.complete))),rs.map(r=>
          line(r.name,r.complete?money(costOf(r)):'待补')+info(r)+edit(r)).join(''))).join('')||tip('当月暂无采购记录');
    };
    month.onchange();
    $('missing-title').textContent='待补采购信息 · '+pending.length+' 笔';
    $('missing-costs').innerHTML=groupBy(pending,r=>r.category).map(([c,rs])=>panel(c+' · '+rs.length+' 笔',
      rs.map(r=>line(r.name,r.id?'':'历史批次')+info(r)+edit(r)).join(''))).join('')||tip('暂无待补记录');
    const search=$('price-search');
    const priced=groupBy(purchases.filter(r=>hasPrice(r.price)),r=>JSON.stringify([r.name.trim().toLowerCase(),r.unit]));
    search.oninput=()=>{
      const q=search.value.trim().toLowerCase();
      const found=priced.filter(([,rs])=>rs.some(r=>(r.name+' '+r.source).toLowerCase().includes(q)));
      let limit=12;
      const paint=()=>{
        $('price-lines').innerHTML=tip('按同名、同单位比较。各渠道展示最低记录单价，请核对包装规格。')+
          (found.slice(0,limit).map(([,rs])=>panel(rs[0].name+' · '+rs.length+' 笔 · 最低 '+unitPrice(rs.reduce((a,b)=>+a.price<=+b.price?a:b)),
            groupBy(rs,r=>r.source||'未填来源').map(([s,group])=>line(s,unitPrice(group.reduce((a,b)=>+a.price<=+b.price?a:b)))).join('')+
            rs.map(r=>info(r)).join(''))).join('')||tip('暂无匹配的价格记录'));
        if(limit<found.length){
          const button=document.createElement('button');button.className='link-btn';button.textContent='显示更多';
          button.onclick=()=>{limit+=12;paint();};$('price-lines').append(button);
        }
      };
      paint();
    };
    search.oninput();
    $('asset-report').onclick=e=>{
      const id=e.target.closest('[data-cost-id]')?.dataset.costId;
      if(!id)return;
      openItemSheet(id);
      $('item-price').closest('details').open=true;
      $('type-details').closest('details').open=true;
      $('type-details').scrollIntoView({block:'center'});
    };
  }
  function renderStats() {
    renderWasteList();
    const report=assetReport(state.items,state.events);
    renderAssets(report);
    $('stat-total').textContent = report.stock.length;
    $('stat-value').textContent = money(sumCosts(report.stock));
    $('stat-waste').textContent = '¥'+state.events.filter(e=>e.type==='waste').reduce((v,e)=>v+Number(e.value||0),0).toFixed(2);
    const byCat = Object.create(null);
    report.stock.forEach(it => { byCat[it.category] = (byCat[it.category] || 0) + 1; });
    const segs = KB.categories.filter(c => byCat[c.id]).map(c => ({ label: c.id, value: byCat[c.id], color: catColor(c.id) }));
    drawDoughnut($('chart-cat2'), segs);

    // 浪费趋势（最近6个月）
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i);
      months.push(localDate(d).slice(0, 7));
    }
    const wasteByM = months.map(m => state.events.filter(e => e.type === 'waste' && (e.date || '').slice(0, 7) === m)
      .reduce((s, e) => s + (Number(e.value) || 0), 0));
    drawBar($('chart-waste'), months.map((m, i) => ({ label: m.slice(2), value: wasteByM[i] })));

    const totalWaste = state.events.filter(e => e.type === 'waste').reduce((s, e) => s + (Number(e.value) || 0), 0);
    $('stats-waste-total').textContent = '¥' + totalWaste.toFixed(2);
    $('stats-waste-count').textContent = state.events.filter(e => e.type === 'waste').length;

    // 浪费分类
    const byCatWaste = Object.create(null);
    state.events.filter(e => e.type === 'waste').forEach(e => { byCatWaste[e.category] = (byCatWaste[e.category] || 0) + (Number(e.value) || 0); });
    const wasteSegs = Object.keys(byCatWaste).map(c => ({ label: c, value: byCatWaste[c], color: catColor(c) }));
    drawDoughnut($('chart-waste-cat'), wasteSegs);

    // 待购清单
    renderShopping();
  }

  function renderShopping() {
    const box = $('shopping-list');
    const prices=new Map([...box.querySelectorAll('[data-buy-price]')].map(el=>[el.dataset.buyPrice,el.value]));
    $('purchase-tools').hidden=!state.shopping.length;
    const done=state.shopping.filter(s=>s.done);
    const all=$('stock-done');
    all.hidden=!done.length;
    all.textContent='已购一键入库 · '+done.length+' 项';
    all.onclick=()=>stockPurchase(all,true);
    if (!state.shopping.length) { box.innerHTML = '<p class="empty">待购清单为空</p>'; $('shopping-clear').style.display = 'none'; return; }
    $('shopping-clear').style.display = 'block';
    box.innerHTML = state.shopping.map(s => `<div class="shop-item ${s.done ? 'done' : ''}">
      <label><input type="checkbox" data-sh="${s.id}" ${s.done ? 'checked' : ''}> <span>${escapeHtml([s.name,s.brand].filter(Boolean).join(' · '))} ×${s.qty}${escapeHtml(s.unit||'')}</span></label>
      <input type="number" inputmode="decimal" min="0" step="0.01" placeholder="单价 ¥" aria-label="${escapeHtml(s.name)}单价（元）" data-buy-price="${escapeHtml(s.id)}">
      <button class="link-btn" data-stock="${escapeHtml(s.id)}">入库</button><button class="mini del" data-shdel="${s.id}">✕</button></div>`).join('');
    box.querySelectorAll('[data-buy-price]').forEach(el=>{el.value=prices.get(el.dataset.buyPrice)||'';});
    box.querySelectorAll('[data-sh]').forEach(c => c.addEventListener('change', async () => {
      const s = state.shopping.find(x => x.id === c.dataset.sh); s.done = c.checked; await DB.putShopping(s); renderShopping();
    }));
    box.querySelectorAll('[data-stock]').forEach(b => b.onclick = () => stockPurchase(b));
    box.querySelectorAll('[data-shdel]').forEach(b => b.addEventListener('click', async () => {
      await removeRecords('shopping',[b.dataset.shdel]); state.shopping = await DB.getAllShopping(); renderShopping();
    }));
    $('shopping-clear').onclick = async () => { if (confirm('清空待购清单？')) { await removeRecords('shopping',state.shopping.map(s=>s.id)); state.shopping = []; renderShopping(); } };
  }

  // ---------- 渲染：我的/设置 ----------
  function bindInventoryBook(){
    const input=$('xlsx-in'),out=$('xlsx-out'),message=$('xlsx-message'),box=$('xlsx-preview');
    let loading;
    function codec(){
      if(window.fflate)return;
      return loading||=new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src='./js/fflate.js?v=61';
        script.onload=()=>resolve();
        script.onerror=()=>{loading=null;reject(Error('请联网更新后重试'));};
        document.head.append(script);
      });
    }
    out.onclick=async()=>{
      out.disabled=true;
      try{
        await codec();
        const bytes=StockBook.exportBytes(await DB.getAllItems());
        const link=document.createElement('a');
        link.download='小满全品类库存清单-'+todayStr()+'.xlsx';
        link.href=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
        document.body.append(link);link.click();link.remove();
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      }catch(err){message.textContent='导出失败 · '+err.message;}
      finally{out.disabled=false;}
    };
    input.onchange=async()=>{
      const file=input.files[0];if(!file)return;
      input.disabled=true;input.value='';box.replaceChildren();message.textContent='正在本机核对…';
      try{
        if(file.size>32*1024*1024)throw Error('文件超过 32 MB');
        await codec();
        const lines=StockBook.read(new Uint8Array(await file.arrayBuffer()));
        const inventory=await DB.getAllItems();
        const rows=StockBook.plan(lines,inventory,makeItem,artById);
        message.textContent=rows.length?'默认只勾选新增批次。可更新和疑似重复请展开逐条核对，空白字段保留原值。':'没有填写库存，图库示例已跳过。';
        if(!rows.length)return;
        const submit=document.createElement('button'),cancel=document.createElement('button');
        submit.className='mini';cancel.className='link-btn';cancel.textContent='取消预览';
        cancel.onclick=()=>{box.replaceChildren();message.textContent='';};
        const selected=()=>rows.filter(r=>r.checked);
        function count(){
          const n=selected().length;
          submit.textContent='确认入库 '+n+' 批';submit.disabled=!n;
        }
        for(const status of ['新增','可更新','已有','疑似重复','待确认']){
          const group=rows.filter(r=>r.status===status);
          if(!group.length)continue;
          const part=document.createElement('details');
          part.className='xm-panel';
          part.innerHTML='<summary>'+status+' · '+group.length+' 行</summary>';
          box.append(part);
          for(const row of group)row.checked=status==='新增';
          part.ontoggle=()=>{
            if(!part.open||part.childElementCount>1)return;
            const list=document.createElement('div');
            for(const row of group){
              const i=row.item,label=document.createElement('label');
              if(['新增','疑似重复','可更新'].includes(status)){
                const c=document.createElement('input');
                c.type='checkbox';c.checked=row.checked;
                c.onchange=()=>{row.checked=c.checked;count();};
                label.append(c);
              }
              label.append([row.source,i.name,row.old?.id,i.category,i.location,i.quantity+i.unit,i.expiryDate,row.reason].filter(Boolean).join(' · '));
              list.append(label);
            }
            part.append(list);
          };
        }
        box.append(submit,cancel);count();
        submit.onclick=async()=>{
          const choice=selected();
          const edits=choice.filter(r=>r.old).length;
          const totals='新增 '+(choice.length-edits)+' 批，更新 '+edits+' 批';
          if(!choice.length||!confirm(totals+'。将保留本次 Excel 导入前的恢复点，替换上一次 Excel 恢复点。确认继续？'))return;
          input.disabled=submit.disabled=cancel.disabled=true;
          try{
            const latest=await DB.getAllItems();
            if(JSON.stringify(latest)!==JSON.stringify(inventory))throw Error('库存已变动，请重新选择文件核对');
            const changes=choice.map(r=>r.old?{store:'items',expect:r.old,put:{...r.item,updatedAt:Date.now()}}:{store:'items',add:r.item});
            KB.cascade(latest,changes);
            await DB.snapshot('excel');
            await DB.snapshot('excel',false,true);
            await DB.commit(changes);
            box.replaceChildren();
            state.items=await DB.getAllItems();markCalDirty();renderItems();renderMe();
            message.textContent='已'+totals+'，其余 '+(rows.length-choice.length)+' 行未导入。可在本机自动备份中恢复。';
          }catch(e){message.textContent='请核对勾选的容器和批次 · '+e.message;count();}
          finally{input.disabled=cancel.disabled=false;}
        };
      }catch(err){message.textContent='无法读取 · '+err.message;}
      finally{input.disabled=false;}
    };
  }

  function renderSpaceInsight(){
    const panel=$('space-insight'),box=panel.querySelector('div');
    box.replaceChildren();
    if(!panel.open)return;
    const rows=state.items.filter(i=>i.quantity>0),places=Spaces.positions();
    function fold(root,title){
      const part=document.createElement('details'),h=document.createElement('summary');
      h.textContent=title;part.append(h);root.append(part);return part;
    }
    function link(root,text,fn){
      const b=document.createElement('button');b.className='link-btn';b.textContent=text;b.onclick=fn;root.append(b);
    }
    function open(p){panel.open=false;openMappedSpace(p);}
    function totals(items){
      const q=new Map();
      for(const i of items)q.set(i.unit,(q.get(i.unit)||0)+Number(i.quantity));
      return new Set(items.map(i=>i.name)).size+' 种 · '+items.length+' 批'+(items.length?' · '+[...q].map(([u,n])=>+n.toFixed(4)+u).join('、'):'');
    }
    const pending=rows.filter(i=>!i.location?.trim()||i.category==='待分类'||(!Spaces.describe(i.location).level&&Spaces.describe(i.location).levels.length));
    const todo=fold(box,'待整理 · '+pending.length+' 批');
    for(const i of pending)link(todo,i.name+' · '+(i.location||'未填位置')+' · '+i.category,()=>openItemSheet(i.id));
    const empty=places.filter(p=>!rows.some(i=>Spaces.matches(i.location,p)));
    const free=fold(box,'未登记库存的位置 · '+empty.length);
    free.append('仅按登记记录统计，点击位置查看或添加。');
    for(const room of Object.keys(Spaces.rooms)){
      const paths=empty.filter(p=>Spaces.roomOf(p)===room);
      if(!paths.length)continue;
      const group=fold(free,room+' · '+paths.length+' 处');
      for(const p of paths)link(group,p,()=>open(p));
    }
    const records=spaceRecords();
    const journal=fold(box,'整理与盘点记录 · '+records.length+' 次');
    for(const e of records.slice(0,20)){
      if(e.action==='整理')link(journal,e.date+' 整理 · '+e.path,()=>open(e.path));
      else if(e.action==='盘点'){
        const part=fold(journal,e.date+' 盘点 · '+e.places.length+' 处');
        for(const p of e.places)link(part,(p.path||'未定位')+' · 核对 '+p.checked+'/'+p.total+' 批',()=>open(p.path));
      }
    }
    const containers=rows.filter(i=>KB.typeOf(i)==='收纳容器');
    const inside=fold(box,'收纳容器 · '+containers.length+' 个');
    for(const i of containers)link(inside,KB.containerPath(i)+' · '+childrenOf(i.id).length+' 批',()=>stockDetail(i.id));
    const moves=state.events.filter(e=>e.type==='stock'&&(e.routeTo||e.from&&e.to&&e.from!==e.to)).sort((a,b)=>b.ts-a.ts);
    const history=fold(box,'最近移动 · '+Math.min(20,moves.length)+' 条');
    for(const e of moves.slice(0,20)){
      const p=document.createElement('p');p.textContent=e.date+' '+e.itemName+' · '+describeChange(e);history.append(p);
    }
    for(const room of [...Object.keys(Spaces.rooms),'其他位置']){
      const batch=rows.filter(i=>(Spaces.roomOf(i.location)||'其他位置')===room);
      const part=fold(box,room+' · '+totals(batch));
      const groups=new Map();
      for(const i of batch){
        const d=Spaces.describe(i.location),p=d.unit?d.base:i.location||'';
        if(!groups.has(p))groups.set(p,[]);
        groups.get(p).push(i);
      }
      for(const [p,items] of groups)link(part,(p||'未填位置')+' · '+totals(items),()=>p?open(p):openItemSheet(items[0].id));
    }
  }
  async function inspectData(){
    const report=$('data-report'),clean=$('clean-temp'),check=$('inspect-data');
    if(check.disabled)return;
    check.disabled=true;
    clean.hidden=true;
    report.replaceChildren();
    const note=text=>{
      const p=document.createElement('p');
      p.textContent=text;
      report.append(p);
    };
    const issues=new Map(),seen=new Map(),similar=new Map(),photos=new Map();
    const flag=(label,item)=>{
      if(!issues.has(label))issues.set(label,new Set());
      issues.get(label).add(item);
    };
    try{
      for(const it of state.items){
        if(it.quantity==null || it.quantity==='' || !Number.isFinite(Number(it.quantity)) || it.quantity<0)flag('数量异常',it);
        if(!(it.quantity>0))continue;
        if(it.photo){
          const same=photos.get(it.photo);
          if(same){flag('照片相同',same);flag('照片相同',it);}
          else photos.set(it.photo,it);
        }
        if(!String(it.location||'').trim())flag('未填位置',it);
        if(!it.category||it.category==='待分类')flag('待分类',it);
        if(!it.photo&&!artById.has(it.art)&&!KB.itemIllustration(it.name))flag('待补插画',it);
        if(it.art && !artById.has(it.art))flag('插画引用失效',it);
        if(it.openDate && it.expiryDate && it.openDate>it.expiryDate)flag('开封晚于到期',it);
        const normalized=it.name.normalize('NFKC').toLowerCase().replace(/[\s·._-]/g,'');
        const near=JSON.stringify([normalized,it.location]);
        const prev=similar.get(near);
        if(prev&&prev.name!==it.name){
          flag('同位置近似名称',prev);flag('同位置近似名称',it);
        }
        similar.set(near,it);
        const key=JSON.stringify([placeKey(it),it.unit,it.quantity,it.member,it.location,it.purchaseDate,it.price,it.expiryDate,it.openDate,it.purchaseSource]);
        if(seen.has(key)){
          flag('疑似重复',seen.get(key));
          flag('疑似重复',it);
        }else seen.set(key,it);
      }
      note('已检查 '+state.items.length+' 批库存'+(issues.size?'':' · 未发现上述异常'));
      for(const [label,rows] of issues){
        const part=document.createElement('details');
        part.className='xm-panel';
        part.innerHTML='<summary>'+label+' · '+rows.size+' 批</summary>';
        part.ontoggle=()=>{
          if(!part.open || part.childElementCount>1)return;
          for(const it of rows){
            const btn=document.createElement('button');
            btn.className='link-btn';
            btn.textContent=[it.name,it.location,it.quantity+it.unit].filter(Boolean).join(' · ')+' ›';
            btn.onclick=()=>openItemSheet(it.id);
            part.append(btn);
          }
        };
        report.append(part);
      }
      const estimate=await navigator.storage?.estimate?.().catch(()=>null);
      note(estimate?.usage!=null?'本站占用约 '+(estimate.usage/1048576).toFixed(1)+' MB（含同源数据）':'浏览器未提供空间估算');
      if(!window.caches)return;
      const base=new URL('./ocr/',location.href).href,files=[];
      for(const key of await caches.keys()){
        if(!/^item-keeper-v[0-9]+$/.test(key))continue;
        const cache=await caches.open(key);
        for(const req of await cache.keys())if(req.url.startsWith(base))files.push([cache,req]);
      }
      note('文字识别缓存 · '+files.length+' 个文件');
      clean.hidden=!files.length;
      clean.onclick=async()=>{
        if(!confirm('清理 '+files.length+' 个文字识别缓存文件？下次识别需联网下载。库存、备份、图库和照片都会保留。'))return;
        clean.disabled=true;
        try{
          for(const [cache,req] of files)await cache.delete(req);
          toast('已清理文字识别缓存');
        }catch{toast('部分缓存未清理，请重新检查');}
        finally{clean.disabled=false;inspectData();}
      };
    }catch{note('部分数据无法读取，请稍后重新检查。');}
    finally{check.disabled=false;}
  }
  async function inspectStorage(){
    const b=$('check-storage'),out=$('storage-report');
    b.disabled=true;out.textContent='正在本机核验…';
    try{
      const report=await DB.storageReport(),messages=[];
      const size=n=>(n/1048576).toFixed(2)+' MB';
      for(const [key,label] of [['media','共享图片'],['thumbs','缩略图'],['snapshots','快照记录']])
        messages.push(label+'约 '+size(report[key].bytes));
      const points=await DB.snapshots();
      let valid=0;
      for(const m of points){
        try{await DB.snapshot(m.key,false,true,m.ts);valid++;}
        catch{messages.push('需复核 · '+new Date(m.ts).toLocaleString());}
      }
      messages.push('本机备份核验通过 '+valid+' / '+points.length);
      if(window.caches){
        let art=0,other=0,unknown=0;
        for(const key of await caches.keys()){
          if(!/^item-keeper-v[0-9]+$/.test(key))continue;
          const cache=await caches.open(key);
          for(const req of await cache.keys()){
            const res=await cache.match(req);
            const length=Number(res?.headers.get('content-length'));
            if(!length){unknown++;continue;}
            if(/\/assets\//.test(req.url))art+=length;else other+=length;
          }
        }
        messages.push('图库及图标缓存 '+size(art),'其他缓存 '+size(other));
        if(unknown)messages.push(unknown+' 个缓存文件未提供大小，未计入');
      }
      out.textContent=messages.join('\n');
    }catch{out.textContent='部分数据无法读取，请稍后重试。';}
    finally{b.disabled=false;}
  }
  function renderMe() {
    $('primary-act').value=state.settings.personal.primaryAct||'use';
    renderTrash();
    if($('data-check').open)inspectData();
    layoutHome();renderHistory();listSnapshots();
    renderBackupHint();
    DB.hasSetting('beforeImport').then(data=>{$('rollback-import').hidden=!data;});
    $('set-advance').value = state.settings.advanceDays;
    renderWindows();
    $('set-theme').value = state.settings.theme;
    $('set-notify').checked = state.settings.notify;
    $('set-autocal').checked = !!state.settings.autoCal;
    $('set-proxy').value = state.settings.recipeProxy || '';
    $('set-member').value = state.settings.member;
    $('members-list').innerHTML = state.settings.members.map(m => `<span class="chip">${m}</span>`).join('') || '<span class="empty">暂无</span>';
    $('me-count').textContent = state.items.length + ' 件物品';
    // 营养目标
    $('nutri-gender').value = state.nutritionProfile.gender;
    $('nutri-age').value = state.nutritionProfile.age;
    $('nutri-height').value = state.nutritionProfile.height;
    $('nutri-weight').value = state.nutritionProfile.weight;
    $('nutri-goal').value = state.nutritionProfile.goal;
    renderNutriProfile();
  }
  async function addMember() {
    const name = prompt('添加家庭成员/使用者名称：');
    if (!name) return;
    const n = name.trim();
    if (!n || state.settings.members.includes(n)) return;
    state.settings.members.push(n);
    await saveSetting('members', state.settings.members);
    buildMemberSelect(); buildMemberFilter(); renderMe();
    toast('已添加 ' + n);
  }

  // ---------- 通知 ----------
  function askNotify() {
    if (!('Notification' in window)) return;
    if (Notification.permission === 'default') Notification.requestPermission();
  }
  async function maybeNotify() {
    if (!state.settings.notify) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    let expired = 0, expiring = 0, low = 0;
    state.items.forEach(it => { const s = statusOf(it); if (s.expired) expired++; else if (s.expiring) expiring++; if (s.stockLow) low++; });
    if (!expired && !expiring && !low) return;
    const body = `已过期 ${expired} · 临期 ${expiring} · 需要补货 ${low}`;
    try {
      const reg = await navigator.serviceWorker.ready;
      reg.showNotification('小满 · 今日提醒', { body, icon: './assets/app/icon.svg', tag: 'ik-daily', renotify: true });
    } catch (e) {
      new Notification('小满 · 今日提醒', { body });
    }
  }
  function testNotify() {
    if (!('Notification' in window)) { toast('浏览器不支持通知'); return; }
    if (Notification.permission === 'default') {
      Notification.requestPermission().then(p => { if (p === 'granted') fireTest(); else toast('通知权限被拒绝'); });
    } else if (Notification.permission === 'granted') fireTest();
    else toast('通知权限被拒绝，请在浏览器设置中开启');
  }
  function fireTest() {
    const reg = navigator.serviceWorker.ready;
    reg.then(r => r.showNotification('小满 · 测试通知', { body: '这是一条测试提醒，到期/低库存会自动推送', icon: './assets/app/icon.svg' }))
      .catch(() => new Notification('小满 · 测试通知', { body: '测试' }));
  }

  // ---------- 导出/导入/清空 ----------
  function exportTable() {
    const tabs = [
      ['物品',['名称','分类','位置','数量','单位','价格','购买日期','开封日期','到期日期','备注'],state.items.map(i=>[i.name,i.category,i.location,i.quantity,i.unit,i.price,i.purchaseDate,i.openDate,i.expiryDate,i.note])],
      ['菜谱',['名称','类别','下厨习惯','评分','难度','配料','步骤','来源','心得'],state.recipes.map(r=>[r.name,groupLabel(recipeGroup(r)),cookHabit(r),r.rating||'',r.level,(r.ingredients||[]).join('、'),(r.steps||[]).join(' / '),r.source,r.note])],
      ['饮食',['日期','餐次','原文','食物','热量估算下限 kcal','热量估算上限 kcal'],state.nutrition.map(n=>[n.date,n.meal,n.raw,(n.foods||[]).join('、'),...(n.entries?['','']:n.foods?.length?kcalEstimate(n.foods):['',''])])],
      ['浪费',['日期','物品','分类','金额'],state.events.filter(e=>e.type==='waste').map(e=>[e.date,e.itemName,e.category,e.value])]
    ];
    const xml='<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'+
      tabs.map(([name,header,rows])=>'<Worksheet ss:Name="'+name+'"><Table><Column ss:Width="112" ss:Span="'+(header.length-1)+'"/>'+
        [header,...rows].map(row=>'<Row>'+row.map(v=>'<Cell><Data ss:Type="'+(Number.isFinite(v)?'Number':'String')+'">'+escapeHtml(v??'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'')+'</Data></Cell>').join('')+'</Row>').join('')+'</Table></Worksheet>').join('')+'</Workbook>';
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([xml],{type:'application/xml'}));
    a.download='小满记录-'+todayStr()+'.xml';
    a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  }
  async function checkGallery() {
    const button=$('gallery-check'),result=$('gallery-result');
    if(!navigator.serviceWorker?.controller || !window.MessageChannel) {
      button.disabled=true;
      const files=new Set(['app/basket.webp','app/categories.webp','recipes/dishes.webp']);
      for(const art of KB.gallery) files.add(art.recipeSheet?'recipes/dish-'+art.recipeSheet+'.webp':'items/'+art.sheet+'.'+(art.ext||'webp'));
      for(let i=1;i<=7;i++) files.add('recipes/dish-'+i+'.webp');
      let count=0,failed=0;
      try {
        for(const path of files) {
          result.textContent='在线检查 '+(++count)+' / '+files.size;
          const ok=await new Promise(resolve=>{
            const img=new Image();
            const timeout=setTimeout(()=>resolve(false),7000);
            img.onload=()=>{clearTimeout(timeout);resolve(img.naturalWidth>0);};
            img.onerror=()=>{clearTimeout(timeout);resolve(false);};
            img.src='./assets/'+path;
          });
          if(!ok) failed++;
        }
        document.querySelectorAll('.unavailable img').forEach(img=>{img.src=img.src.split('?')[0]+'?retry='+Date.now();});
        result.textContent='在线可显示 '+(count-failed)+' / '+count+' 张图集。当前未启用离线缓存。';
      } finally {button.disabled=false;}
      return;
    }
    const channel=new MessageChannel();
    let timer;
    function end(message) {
      clearTimeout(timer);channel.port1.close();button.disabled=false;result.textContent=message;
    }
    function watch() {
      clearTimeout(timer);
      timer=setTimeout(()=>end('检查超时，请联网刷新后重试。'),20000);
    }
    button.disabled=true;result.textContent='正在检查本机图库…';watch();
    channel.port1.onmessage=({data})=>{
      if(data.error) return end('无法读取缓存，请检查存储空间。');
      watch();
      const {checked,total,failed,repaired}=data;
      result.textContent='已检查 '+checked+' / '+total;
      if(checked!==total) return;
      end('共 '+total+' 个文件，已修复 '+repaired+' 个。'+(failed?'还有 '+failed+' 个无法下载，请联网后重试。':'图库完整。'));
      document.querySelectorAll('.unavailable img').forEach(img=>img.src=img.src);
    };
    navigator.serviceWorker.controller.postMessage({type:'repair-gallery'},[channel.port2]);
  }

  const dataStores=['items','recipes','shopping','nutrition','events'];
  async function restoreImport() {
    const snapshot=await DB.getSetting('beforeImport');
    if(!snapshot || !confirm('恢复到 '+snapshot.date+' 导入前？导入后新增和修改的记录也会被覆盖，请先导出当前备份。')) return;
    try {
      const ops=[];
      for(const store of [...dataStores,'settings']) {
        ops.push({store,clear:true});
        snapshot[store].forEach(put=>ops.push({store,put}));
      }
      await DB.commit(ops,false);
      location.reload();
    } catch {toast('恢复失败，当前数据已保留');}
  }
  function backupBlob() {
    const data = { app: 'item-keeper', version: 2, nutritionProfile: state.nutritionProfile, exportedAt: new Date().toISOString(),
      items: state.items, shopping: state.shopping, events: state.events, recipes: state.recipes, nutrition: state.nutrition, settings: state.settings };
    return new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  }
  async function saveBackupAs() {
    try {
      const handle = await window.showSaveFilePicker({suggestedName:'小满备份-'+todayStr()+'.json'});
      const file = await handle.createWritable();
      await file.write(backupBlob());
      await file.close();
      state.settings.personal.backup = todayStr();
      await persistPersonal();
      renderBackupHint();
      toast('备份已保存');
    } catch (e) {
      if (e.name !== 'AbortError') toast('保存失败，可使用导出备份');
    }
  }
  function exportData() {
    const blob = backupBlob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '小满备份-' + todayStr() + '.json';
    a.click();
    URL.revokeObjectURL(a.href);
    state.settings.personal.backup = todayStr();
    persistPersonal(); renderBackupHint();
    toast('备份已导出');
  }
  function photoCount(data){
    const photos=new Set();
    for(const row of [...data.items,...(data.recipes||[]),...(data.nutrition||[])]){
      for(const src of [row.photo,row.receipt,...(Array.isArray(row.images)?row.images:[])])
        if(typeof src==='string'&&src.startsWith('data:image/'))photos.add(src);
    }
    return photos.size;
  }
  function checkRecords(data){
    if (data.app !== 'item-keeper' || !Array.isArray(data.items)) throw Error('格式错误');

    const changes = [];
    for (const store of dataStores) {
      if(data[store]!=null && !Array.isArray(data[store])) throw Error(store+' 记录格式错误');
      const ids=new Set();
      for (const record of data[store] || []) {
        if (!record.id || ids.has(record.id)) throw Error('编号无效');
        ids.add(record.id);
        if(['items','recipes','shopping'].includes(store) && typeof record.name!=='string') throw Error(store+' 记录格式错误');
        if(store==='items' && (record.quantity==null || String(record.quantity).trim()==='' || !Number.isFinite(Number(record.quantity)) || record.quantity<0)) throw Error(store+' 记录格式错误');
        if(store==='recipes' && ['ingredients','steps','tags','images'].some(k=>record[k]!=null && !Array.isArray(record[k]))) throw Error(store+' 记录格式错误');
        if(['events','nutrition'].includes(store) && typeof record.date!=='string') throw Error(store+' 记录格式错误');
        changes.push({store,put:record});
      }
    }
    const settings = {...state.settings};
    for (const key of Object.keys(settings)) {
      if (!Object.hasOwn(data.settings || {},key)) continue;
      settings[key] = data.settings[key];
      changes.push({store:'settings',put:{key,value:settings[key]}});
    }
    if (!settings.categoryDays || typeof settings.categoryDays!=='object' || Array.isArray(settings.categoryDays)) throw Error('分类提醒无效');
    const p = settings.personal;
    if (!p || (p.favorites!=null&&!Array.isArray(p.favorites)) || ![p.aliases,p.categories,p.locations].every(Array.isArray) ||
        !p.aliases.every(a=>Array.isArray(a) && a.length===2) ||
        !p.categories.every(c=>typeof c.id==='string')) throw Error('设置无效');
    const profile = {...state.nutritionProfile,...data.nutritionProfile};
    changes.push({store:'settings',put:{key:'nutritionProfile',value:profile}});
    if(!Array.isArray(settings.members) || !settings.members.every(m=>typeof m==='string')) throw Error();
    return {changes,settings,profile};
  }
  function importData(e) {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const data = JSON.parse(reader.result,(key,value)=>{
          if(key==='__xmPhoto')throw Error('请使用完整 JSON 备份');
          return value;
        });
        const {changes,settings,profile}=checkRecords(data);
        if(!confirm('导入 '+data.items.length+' 批物品、'+(data.recipes?.length||0)+' 道菜谱、'+(data.nutrition?.length||0)+' 条饮食记录、'+photoCount(data)+' 张不同图片。相同编号会被覆盖，本机会保留最近一次导入前的快照，继续吗？')) return;
        const db=await DB.open();
        const stores=[...dataStores,'settings'];
        const tx=db.transaction(stores,'readonly');
        const snapshot={date:new Date().toLocaleString()};
        await Promise.all(stores.map(store=>new Promise((resolve,reject)=>{
          const req=tx.objectStore(store).getAll();
          req.onsuccess=()=>{snapshot[store]=store==='settings'?req.result.filter(r=>r.key!=='beforeImport'):req.result;resolve();};
          req.onerror=()=>reject(req.error);
        })));
        changes.push({store:'settings',put:{key:'beforeImport',value:snapshot}});
        await DB.commit(changes,false);
        clearTimeout(undoTimer); $('undo-delete').hidden=true; $('undo-delete').onclick=null;
        state.settings = settings; state.nutritionProfile = profile;
        migrateReminderDays(settings.categoryDays);
        updateChoices(); applyTheme(); buildMemberSelect(); buildMemberFilter();
        state.items = await DB.getAllItems(); markCalDirty();
        state.shopping = await DB.getAllShopping();
        state.events = await DB.getAllEvents();
        state.recipes = await DB.getAllRecipes();
        state.nutrition = await loadNutrition();
        renderMe(); toast('导入完成');
        renderItems();
      } catch (err) { toast(err.name==='QuotaExceededError'?'空间不足，无法保存导入前快照':'导入失败，请检查文件格式和存储空间'); }
    };
    reader.readAsText(file);
    e.target.value = '';
  }
  async function clearAll() {
    if (!confirm('确定清空全部物品、待购、统计和饮食记录？此操作不可恢复（请先导出备份）')) return;
    await DB.commit([...['items','shopping','events','nutrition'].map(store=>({store,clear:true})),{store:'settings',remove:'beforeImport'},{store:'settings',remove:'stockTrash'}]);
    $('undo-delete').hidden=true;renderTrash();
    $('rollback-import').hidden=true;
    state.items = []; state.shopping = []; state.events = []; state.nutrition = [];
    toast('已清空'); renderItems(); renderHome();
  }

  // ---------- 主题 ----------
  function applyTheme() {
    document.body.classList.toggle('dark', state.settings.theme === 'dark');
  }

  // ---------- Canvas 图表 ----------
  function catColor(cat) {
    const map = { '零食': '#f4a259', '饮料': '#5b8e7d', '蔬菜肉类': '#e07a5f', '水果': '#ef8354', '粮油': '#c9a227',
      '调料': '#9c6644', '蛋奶': '#f2cc8f', '冷冻食品': '#6096ba', '日用品': '#577590', '母婴': '#c98bb9',
      '医药': '#e63946', '美妆': '#d670a3', '其他': '#8d99ae' };
    return map[KB.legacyIds[cat]||cat] || '#8d99ae';
  }
  function setupCanvas(c) {
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth || 280, h = c.clientHeight || 160;
    c.width = w * dpr; c.height = h * dpr;
    const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }
  function drawDoughnut(c, segs) {
    if (!c) return;
    const { ctx, w, h } = setupCanvas(c);
    ctx.clearRect(0, 0, w, h);
    const total = segs.reduce((s, x) => s + x.value, 0);
    if (!total) { ctx.fillStyle = '#999'; ctx.font = '13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('暂无数据', w / 2, h / 2); return; }
    const cx = w / 2, cy = h / 2, r = Math.min(w, h) / 2 - 6, ir = r * 0.6;
    let a = -Math.PI / 2;
    segs.forEach(s => {
      const ang = s.value / total * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, a, a + ang); ctx.closePath();
      ctx.fillStyle = s.color; ctx.fill();
      a += ang;
    });
    ctx.beginPath(); ctx.arc(cx, cy, ir, 0, Math.PI * 2); ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--card').trim() || '#fff'; ctx.fill();
    ctx.fillStyle = '#333'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(total, cx, cy - 6); ctx.font = '11px sans-serif'; ctx.fillStyle = '#888'; ctx.fillText('件', cx, cy + 10);
    // 图例
    let ly = 8; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.font = '11px sans-serif';
    segs.forEach(s => { ctx.fillStyle = s.color; ctx.fillRect(4, ly, 9, 9); ctx.fillStyle = '#555'; ctx.fillText(`${s.label} ${s.value}`, 17, ly); ly += 15; });
  }
  function drawBar(c, bars) {
    if (!c) return;
    const { ctx, w, h } = setupCanvas(c);
    ctx.clearRect(0, 0, w, h);
    if (!bars.length || bars.every(b => !b.value)) { ctx.fillStyle = '#999'; ctx.font = '13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('暂无数据', w / 2, h / 2); return; }
    const max = Math.max(...bars.map(b => b.value), 1);
    const pad = 24, bw = (w - pad) / bars.length * 0.6, gap = (w - pad) / bars.length;
    bars.forEach((b, i) => {
      const bh = b.value / max * (h - 36);
      const x = pad / 2 + i * gap + (gap - bw) / 2, y = h - 22 - bh;
      ctx.fillStyle = '#e07a5f'; ctx.fillRect(x, y, bw, bh);
      ctx.fillStyle = '#333'; ctx.font = '10px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('¥' + b.value.toFixed(0), x + bw / 2, y - 4);
      ctx.fillStyle = '#888'; ctx.fillText(b.label, x + bw / 2, y + bh + 14);
    });
  }

  // ---------- Toast ----------
  let toastTimer = null;
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }

  // ---------- 示例数据与日历同步辅助 ----------
  function sampleRows(t) {
    return [
      { name: '纯牛奶', category: '蛋奶', location: '冰箱-冷藏室', quantity: 1, unit: '盒', openDate: addDays(t, -2), shelfAfterOpen: 5, price: 8, note: '开封后尽快喝' },
      { name: '鸡蛋', category: '蛋奶', location: '冰箱-冷藏室', quantity: 10, unit: '个', expiryDate: addDays(t, 2), price: 15 },
      { name: '西红柿', category: '蔬菜肉类', location: '冰箱-冷藏室', quantity: 4, unit: '个', expiryDate: addDays(t, 1), price: 5 },
      { name: '土豆', category: '蔬菜肉类', location: '阳台储物', quantity: 2, unit: '斤', expiryDate: addDays(t, 20), price: 4 },
      { name: '生抽酱油', category: '调料', location: '厨房橱柜', quantity: 1, unit: '瓶', expiryDate: addDays(t, -3), price: 12 },
      { name: '洗衣液', category: '日用品', location: '卫生间', quantity: 1, unit: '瓶', lowThreshold: 1, price: 39 },
      { name: '抽纸', category: '日用品', location: '客厅储物', quantity: 1, unit: '提', lowThreshold: 2, price: 25 },
      { name: '饼干', category: '零食', location: '零食柜', quantity: 2, unit: '袋', expiryDate: addDays(t, 10), price: 9 },
      { name: '苹果', category: '水果', location: '果篮', quantity: 5, unit: '个', expiryDate: addDays(t, 5), price: 10 },
      { name: '矿泉水', category: '饮料', location: '储物间', quantity: 1, unit: '箱', lowThreshold: 1, price: 30 }
    ].map(KB.normalize);
  }
  async function clearSamples() {
    const items = state.items.filter(it => {
      if (it.updatedAt !== it.createdAt || it.photo || it.art || it.barcode) return false;
      if (it.demo) return true;
      const day = new Date(it.createdAt);
      if (!Number.isFinite(day.getTime())) return false;
      // 旧版示例没有专用 ID，仅列出字段和原始日期都吻合的未编辑记录。
      const utc = day.toISOString().slice(0,10);
      const shift = day.getTimezoneOffset() < 0 ? -1 : 0;
      return [utc,addDays(utc,shift),localDate(day)].some(t => sampleRows(t).some(o =>
        Object.entries(o).every(([k,v]) => it[k] === v)));
    });
    const meals = state.nutrition.filter(n=>String(n.id).startsWith('nt-seed-') &&
      !n.photo && ['一杯牛奶 + 一个煮鸡蛋','西兰花炒虾仁、一碗米饭'].includes(n.raw));
    if (!items.length && !meals.length) return toast('没有匹配的示例记录');
    if (!confirm('将移除以下疑似示例记录，请核对：\n'+[...items.map(i=>i.name+' '+i.quantity+i.unit),...meals.map(n=>n.raw)].join('\n')+'\n建议先导出备份，确定移除吗？')) return;
    await DB.commit([...items.map(i=>({store:'items',remove:i.id})),...meals.map(n=>({store:'nutrition',remove:n.id}))]);
    state.items = await DB.getAllItems(); state.nutrition = await loadNutrition();
    markCalDirty(); toast('已移除示例记录');
  }
  async function seedSample() {
    for (const o of sampleRows(todayStr())) {
      if (state.items.some(x => x.name === o.name && x.category === o.category)) continue;
      await DB.putItem(makeItem(Object.assign({ demo:true, member: state.settings.member }, o)));
    }
  }
  async function loadSample() {
    await seedSample();
    state.items = await DB.getAllItems();
    toast('已加载示例数据');
    renderHome(); renderItems();
  }
  function markCalDirty() { if (state.settings.autoCal) calDirty = true; }

  // 近七天以设备本地日历为准。仅统计记录中出现的来源，不换算重量。
  function foodGroup(f) {
    if (/鱼|虾|蟹|蛤|贝|牡蛎|生蚝|水产/.test(f)) return '水产';
    if (/豆浆|豆腐|豆皮|腐竹|千张|豆苗/.test(f)) return '豆类';
    if (/奶酪|牛奶|酸奶|奶粉/.test(f)) return '奶类';
    const group = Nutri.DB[f]?.g;
    return ({ 主食:'谷薯', 薯类:'谷薯', 蔬菜:'蔬菜', 水果:'水果', 肉蛋:'肉蛋', 坚果:'坚果',
      豆奶:'豆类', 豆类:'豆类', 水产:'水产' })[group];
  }
  function weekData(full=true) {
    const dates = Array.from({length:7}, (_,i) => addDays(todayStr(),i-6));
    const rows = state.nutrition.filter(r => dates.includes(r.date));
    const counts = new Map(), groups = new Map(), sources = new Map();
    for (const row of rows) for (const food of row.foods || []) {
      const group = foodGroup(food);
      if (group) {
        counts.set(food, (counts.get(food)||0)+1);
        if (!groups.has(group)) groups.set(group,new Set());
        groups.get(group).add(row.date);
      }
      if(!full)continue;
      for (const nutrient of Nutri.DB[food]?.n || []) {
        if (!sources.has(nutrient)) sources.set(nutrient,new Set());
        sources.get(nutrient).add(food);
      }
    }
    return {dates,rows,counts,groups,sources};
  }
  function renderMealMonth(month = todayStr().slice(0,7)) {
    const root = $('meal-month');
    if (!root) return;
    const first = month+'-01';
    const start = new Date(first+'T00:00:00');
    const next = localDate(new Date(start.getFullYear(), start.getMonth()+1, 1));
    const rows=state.nutrition.filter(r=>r.date.startsWith(month+'-'));
    const recorded = new Set(rows.map(r=>r.date));
    const foods = new Set(rows.flatMap(r=>r.foods||[]));
    let cells = [...'一二三四五六日'].map(d => '<span>'+d+'</span>').join('');
    cells += '<span></span>'.repeat((start.getDay()+6)%7);
    for (let d=first; d<next; d=addDays(d,1)) {
      cells += '<button data-date="'+d+'" '+(recorded.has(d)?'':'disabled')+'>'+Number(d.slice(-2))+'</button>';
    }
    root.innerHTML = '<div class="month-nav"><button class="chip" data-prev>上月</button><b>'+month+'</b><button class="chip" data-next '+(month>=todayStr().slice(0,7)?'disabled':'')+'>下月</button></div><p class="tip">本月已记录 '+recorded.size+' 天 · '+rows.length+' 条 · '+foods.size+' 种食物</p><div class="month-days">'+cells+'</div>';
    root.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.date) {
        openNutriDayDetail(b.dataset.date);
        showSheet('sheet-nutri-manage',true);
      } else renderMealMonth((b.hasAttribute('data-prev') ? addDays(first,-1) : next).slice(0,7));
    };
  }
  function renderWeek() {
    const {dates,rows,counts,groups,sources} = weekData($('week-panel').open);
    $('week-count').textContent=new Set(rows.map(r=>r.date)).size+' 天有记录';
    quickFoods(counts);
    if(!$('week-panel').open)return;
    const list = ['谷薯','蔬菜','水果','肉蛋','奶类','豆类','坚果','水产'];
    const days = dates.map(date => {
      const foods = [...new Set(rows.filter(r => r.date === date).flatMap(r => r.foods || []))];
      return '<details><summary>' + date.slice(5) + ' · ' + (foods.length ? foods.length + ' 种记录' : '暂无食材') +
        '</summary>' + escapeHtml(foods.join('、')) + '</details>';
    });
    $('week').innerHTML = '<h2>近七天 · ' + counts.size + ' 种主要食物</h2><p class="tip">已记录 ' + new Set(rows.map(r=>r.date)).size + ' 天 · ' + rows.length + ' 条饮食记录</p><div class="xm-chips">' +
      list.map(g => '<span class="chip">' + g + ' ' + (groups.get(g)?.size || 0) + ' 天</span>').join('') +
      '</div><details class="xm-panel"><summary>按天查看</summary>' + days.reverse().join('') + '</details>' +
      '<details class="xm-panel"><summary>查看营养素来源</summary>' +
      ([...sources].map(([key,set]) => '<details><summary>'+escapeHtml(key)+'</summary>'+escapeHtml([...set].join('、'))+'</details>').join('') || '本周暂无记录')+'</details>';
  }
  function quickFoods(counts){
    const frequent = [...counts].sort((a,b) => b[1]-a[1]).slice(0,3);
    $('quick-foods').innerHTML = frequent.map(([name]) => '<button type="button" class="chip">'+escapeHtml(name)+'</button>').join('');
    $('quick-foods').onclick = e => { if (e.target.matches('button')) openNutriSheet(null,e.target.textContent); };
  }
  function canUse(it,name) {
    if (!name || !(it.quantity > 0) || statusOf(it).expired || (KB.groupOf(it.category)!=='食品饮食'&&!['蛋奶','粮油','蔬菜肉类','冷冻食品'].includes(it.category))) return false;
    const item = it.name.trim().toLowerCase();
    if (item === name) return true;
    const a = Nutri.parseFoods(item), b = Nutri.parseFoods(name);
    if (name === '水果') return a.some(f => foodGroup(f) === '水果');
    if (name === '青菜') return /青菜|生菜|白菜|菠菜|油麦菜|菜心/.test(item);
    if (name === '鱼') return /鱼/.test(item) && !/鱼丸|鱼露|鱼油|鱿鱼/.test(item);
    if (name === '虾') return /虾/.test(item) && !/虾皮|虾酱/.test(item);
    if (name === '肉') return /猪肉|牛肉|鸡肉|羊肉|里脊|肉丝|瘦肉|五花肉/.test(item);
    if (name === '葱') return /葱/.test(item) && !/洋葱/.test(item);
    if (name === '蒜') return /蒜/.test(item) && !/蒜薹|蒜苔/.test(item);
    if (a.length && b.length) return a.some(f => b.includes(f));
    return name.length > 1 && item.includes(name);
  }
  function mealText(r) {
    const names = recipeIngredientNames(r);
    if (!names.length) return r.name;
    // 内置食谱中有用于模糊查找的同义关键词，避免重复记录。
    return names.join('、');
  }
  function lastCooked(r) {
    return state.nutrition.filter(n => (n.recipeId === r.id || n.raw === r.name) && n.date <= todayStr())
      .map(n => n.date).sort().pop();
  }
  const inFridge=it=>/^冰箱(?:-|$)/.test(it.location||'');
  function ingredientMatches(names,stock,cold=false){
    const matches=new Map();
    for(const name of new Set(names)){
      const items=stock.filter(it=>canUse(it,name.toLowerCase())).sort((a,b)=>
        (cold?Number(inFridge(b))-Number(inFridge(a)):0) ||
        (statusOf(a).expiryDays??Infinity)-(statusOf(b).expiryDays??Infinity) ||
        Number(!!b.openDate)-Number(!!a.openDate));
      matches.set(name,items);
    }
    return matches;
  }
  function rankRecipes(cold=false) {
    const week=weekData(),stock=state.items.filter(it=>it.quantity>0 && !statusOf(it).expired);
    const cache=new Map();
    return state.recipes.filter(r=>r.stage!=='不再做' && r.stage!=='待整理').map(r=>{
      const names=recipeIngredientNames(r);
      const inferred=!names.length;
      if(inferred) names.push(...Nutri.parseFoods(r.name).filter(foodGroup));
      const missing=[],matched=new Set();
      for(const name of new Set(names)){
        if(!cache.has(name)) cache.set(name,stock.filter(it=>canUse(it,name.toLowerCase())));
        const rows=cache.get(name);
        if(!rows.length) missing.push(name);
        for(const it of rows) if(!cold || inFridge(it)) matched.add(it);
      }
      const count=new Set(names).size,coverage=count?1-missing.length/count:0;
      const complete=!inferred && coverage===1;
      const sorted=[...matched].sort((a,b)=>(statusOf(a).expiryDays??Infinity)-(statusOf(b).expiryDays??Infinity));
      const soon=sorted.filter(it=>statusOf(it).expiring);
      const opened=sorted.find(it=>it.openDate);
      const previous=lastCooked(r);
      const rare=week.rows.length && Nutri.parseFoods(mealText(r)).map(foodGroup).some(g=>g && (week.groups.get(g)?.size||0)<2);
      const recent=previous && previous>=addDays(todayStr(),-2);
      const score=(soon.length?40+16/(1+statusOf(soon[0]).expiryDays)+Math.min(soon.length,4):0)+
        coverage*36+(complete?15:0)+(opened?5:0)+(rare?2:0)-(recent?3:0)-(inferred?5:0);
      const reason=[
        soon.length?soon[0].name+' '+expiryHint(soon[0]):opened?opened.name+'已开封':cold && sorted.length?'用到 '+sorted[0].name:'',
        inferred?'按菜名推测，需核对食材':complete?'食材齐全':'缺 '+missing.slice(0,2).join('、')+(missing.length>2?' 等 '+missing.length+' 种':'')
      ].filter(Boolean).join(' · ');
      return {r,score,reason,previous,complete,matched:matched.size};
    }).filter(x=>!cold||x.matched).sort((a,b)=>Number(!!b.matched)-Number(!!a.matched)||b.score-a.score);
  }
  let planOffset=0;
  function renderPlan() {
    const ranked=rankRecipes();
    const key=JSON.stringify(ranked.map(x=>x.r.id));
    if(planOffset>=ranked.length || $('home-plan').dataset.order!==key) planOffset=0;
    $('home-plan').dataset.order=key;
    const picks=batchOfThree(ranked,planOffset);
    const panel=$('home-plan');
    panel.innerHTML='<div class="card-block"><h2>今天吃什么 <button class="link-btn" id="home-clean">清冰箱</button>'+
      (ranked.length>3?'<button class="link-btn" id="pick-another">换一批 ↻</button>':'')+'</h2>'+
      (picks.map(({r,reason},i)=>'<button class="xm-pick" data-pick="'+i+'"><span><b>'+escapeHtml(r.name)+
        '</b><small>'+escapeHtml(reason)+'</small></span></button>').join('')||'<p>收藏菜谱后，这里会推荐下一餐。</p>')+'</div>';
    panel.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>openRecipe(picks[b.dataset.pick].r.id));
    $('home-clean').onclick=cleanFridge;
    if($('pick-another')) $('pick-another').onclick=()=>{planOffset+=3;renderPlan();};
    const stock = new Map();
    for (const item of state.items) {
      if (!statusOf(item).expired && item.quantity > 0) stock.set(item.name,true);
    }
    const buy = [...new Set(state.events.filter(e=>e.type==='consume' && e.date>=addDays(todayStr(),-30))
      .map(e=>e.itemName))].filter(name=>state.items.some(it=>it.name===name && needsRestock(it)) && !stock.has(name) && !state.shopping.some(s=>s.name===name)).slice(0,5);
    if (buy.length) {
      const section = document.createElement('div');
      section.className = 'card-block';
      section.innerHTML = '<h2>最近用完 · 点击加入待购</h2><div class="xm-chips">'+buy.map(name=>'<button class="chip">'+escapeHtml(name)+'</button>').join('')+'</div>';
      section.querySelectorAll('button').forEach((button,i)=>button.onclick = async () => {
        button.disabled = true;
        await DB.putShopping({id:'sh-'+Date.now(),name:buy[i],qty:1,done:false});
        state.shopping = await DB.getAllShopping(); renderHome();
      });
      panel.append(section);
    }
    renderBackupHint();
  }
  let previousPick = '';
  function randomRecipe() {
    const all = rankRecipes(dishMode==='fridge').filter(x=>dishMode!=='ready'||x.complete);
    if (!all.length) return toast('当前没有匹配的菜谱');
    const pool = all.filter(x => x.r.id !== previousPick && (!x.previous || x.previous < addDays(todayStr(),-2)));
    const choices = pool.length ? pool : all;
    const picked = choices[Math.floor(Math.random()*Math.min(5,choices.length))].r;
    previousPick = picked.id;
    openRecipe(picked.id);
  }
  let mealRecipeId = '', savingMeal = false;
  function consumption(it,amount,date,eventId){
    if(!it || statusOf(it).expired || !Number.isFinite(amount) || amount<=0 || amount>it.quantity) return null;
    const updated={...it,quantity:Number((it.quantity-amount).toPrecision(14)),updatedAt:Date.now()};
    if(updated.quantity===it.quantity) return null;
    const event={id:eventId,itemId:it.id,type:'consume',finished:updated.quantity===0,date,itemName:it.name,category:it.category,amount,unit:it.unit};
    return [{store:'items',put:updated,expect:it},{store:'events',add:event}];
  }
  function useOrder(a,b){
    const x=statusOf(a),y=statusOf(b);
    return Number(y.expiring)-Number(x.expiring) ||
      (x.expiring ? x.expiryDays-y.expiryDays : 0) ||
      Number(y.opened)-Number(x.opened) ||
      (a.createdAt||0)-(b.createdAt||0);
  }
  function quickUse(id){
    const it=state.items.find(i=>i.id===id);
    if(!it || !(it.quantity>0) || statusOf(it).expired) return;
    const first=state.items.filter(i=>i.name===it.name && i.unit===it.unit && i.category===it.category &&
      i.member===it.member && i.quantity>0 && !statusOf(i).expired).sort(useOrder)[0];
    const hint=$('use-priority');
    hint.hidden=!first || first.id===id;
    if(!hint.hidden){
      const s=statusOf(first);
      hint.innerHTML='<button type="button" class="link-btn"></button>';
      const btn=hint.firstElementChild;
      btn.textContent='建议改用'+(s.expiring?'临期':s.opened?'已开封':'先入库')+'批次 · '+(first.location||'未定位')+' · '+first.quantity+first.unit+(s.eff?' · '+s.eff+' 到期':'')+' ›';
      btn.onclick=()=>quickUse(first.id);
    }
    const form=$('use-form'),qty=$('use-qty'),button=form.querySelector('[type=submit]');
    form.reset();
    $('use-info').innerHTML=itemThumbnail(it.name,it.category,it.art,true)+'<div><b>'+escapeHtml(it.name)+'</b><br>'+escapeHtml((it.location||'未定位')+' · '+it.quantity+it.unit)+'</div>';
    const food=(KB.groupOf(it.category)==='食品饮食'||['蛋奶','粮油','蔬菜肉类','冷冻食品'].includes(it.category));
    $('use-meal-label').hidden=!food;
    qty.max=it.quantity;
    qty.value=Math.min(1,it.quantity);
    qty.oninput=()=>{
      const n=qty.valueAsNumber;
      $('use-left').textContent=n>0 && n<=it.quantity?'消耗后剩余 '+Number((it.quantity-n).toPrecision(14))+it.unit:'请输入大于 0 且不超过库存的数量';
    };
    qty.oninput();
    form.onsubmit=async e=>{
      e.preventDefault();
      if(button.disabled) return;
      const amount=qty.valueAsNumber,date=todayStr(),ts=Date.now(),eventId='use-'+ts;
      const changes=consumption(it,amount,date,eventId);
      if(!changes) return toast('请检查库存和本次用量');
      let meal;
      if(food && $('use-meal').checked){
        const foods=Nutri.parseFoods(it.name);
        meal={id:'nt-'+ts,date,ts,meal:'加餐',raw:it.name+' '+amount+it.unit,foods,kcal:kcalEstimate(foods),photo:''};
        changes.push({store:'nutrition',add:meal});
      }
      button.disabled=true;
      try{
        await DB.commit(changes,'快捷消耗');
        offerItemUndo(it,changes[0].put,eventId,null,meal);
        state.items=await DB.getAllItems();state.events=await DB.getAllEvents();
        if(meal) state.nutrition=await loadNutrition();
        showSheet('sheet-use',false);markCalDirty();renderItems();
      }catch(error){toast(error.message);}
      finally{button.disabled=false;}
    };
    showSheet('sheet-use',true);
  }
  function prepareMeal(recipe, id) {
    mealRecipeId = recipe?.id || state.nutrition.find(n => n.id === id)?.recipeId || '';
    const box = $('meal-stock');
    box.innerHTML = '';
    if (!recipe) return;
    const names = recipeIngredientNames(recipe);
    const matches = state.items.filter(it => names.some(n => canUse(it,n)))
      .sort(useOrder);
    if (!matches.length) return;
    box.innerHTML='<p class="tip">临期优先，其次已开封、先入库。勾选实际使用的批次，填写整道菜的用量。仅扣所选库存。</p>'+
      matches.map(it=>'<div class="use-stock"><label><input type="checkbox" data-use="'+escapeHtml(it.id)+'"><span>'+
        escapeHtml([it.name,it.openDate?'已开封':'','剩 '+it.quantity+it.unit,it.location,statusOf(it).eff].filter(Boolean).join(' · '))+
        '</span></label><input aria-label="'+escapeHtml(it.name)+'用量" type="number" step="any" inputmode="decimal" value="'+Math.min(it.quantity,1)+'">'+escapeHtml(it.unit)+'</div>').join('');
    box.querySelectorAll('input[type=number]').forEach(input=>input.oninput=()=>input.parentElement.querySelector('[data-use]').checked=true);
  }
  async function saveMeal(rec,others=[]) {
    if (savingMeal) return false;
    savingMeal = true;
    try {
      rec.recipeId = mealRecipeId;
      const changes = [{store:'nutrition',put:rec},...others.map(add=>({store:'nutrition',add}))];
      for (const input of $('meal-stock').querySelectorAll('[data-use]:checked')) {
        const it = state.items.find(i => i.id === input.dataset.use);
        const amount=input.closest('.use-stock').querySelector('input[type=number]').valueAsNumber;
        const ops=consumption(it,amount,rec.date,rec.id+'-'+input.dataset.use);
        if(!ops){toast('请检查所选批次和用量，不能超过库存');return false;}
        changes.push(...ops);
      }
      await DB.commit(changes,'做饭扣减');
      $('meal-stock').innerHTML = '';
      if (changes.length > 1+others.length) {
        state.items = await DB.getAllItems();
        state.events = await DB.getAllEvents();
        markCalDirty();
      }
      return true;
    } catch { toast('保存失败，请检查存储空间'); return false; }
    finally { savingMeal = false; }
  }

  // 用户词典、分类与位置跟随备份迁移，内置配置始终保留。
  function migrateReminderDays(days) {
    for(const [id,old] of Object.entries(KB.legacyIds)){
      if(!Object.hasOwn(days,id)&&Object.hasOwn(days,old))days[id]=days[old];
    }
    for(const old of new Set(Object.values(KB.legacyIds)))delete days[old];
  }
  let builtins;
  function applyPersonal() {
    builtins ||= {categories:[...KB.categories],locations:[...KB.locations]};
    const p = state.settings.personal;
    // Keep location memory, favorites and limits usable after classification changes.
    const migrateKey=key=>{
      try {
        const [id,name]=JSON.parse(key);
        return JSON.stringify([KB.resolveCategory(id,name),name]);
      } catch { return key; }
    };
    const migrateLimit=key=>{
      try {const [inner,unit]=JSON.parse(key);return JSON.stringify([migrateKey(inner),unit]);}
      catch {return key;}
    };
    for(const [field,convert] of [['lastPlaces',migrateKey],['limits',migrateLimit]]){
      const entries=Object.entries(p[field]||{});
      for(const [key,value] of entries){
        const next=convert(key);
        if(next!==key){p[field][next]??=value;delete p[field][key];}
      }
    }
    if(Array.isArray(p.favorites))p.favorites=[...new Set(p.favorites.map(migrateKey))];
    Nutri.setAliases(p.aliases);
    KB.categories.splice(0,KB.categories.length,...builtins.categories);
    for (const c of p.categories) {
      if (!KB.categories.some(x=>x.id===c.id)) KB.categories.splice(KB.categories.length-2,0,{...c,group:KB.groups.includes(c.group)?c.group:'其他'});
    }
    KB.locations.splice(0,KB.locations.length,...new Set([...builtins.locations,...p.locations]));
  }
  function persistPersonal() { return saveSetting('personal',state.settings.personal); }
  function updateChoices() {
    applyPersonal();
    buildCategoryFilter(); buildCatSelect(); buildLocationSelect();
    $('filter-cat').value = state.filter.cat;
    $('batch-category').innerHTML = '<option value="">不修改分类</option>' + $('item-cat').innerHTML;
    const p = state.settings.personal;
    $('custom-list').textContent = [...p.categories.map(c=>c.icon+c.id),...p.locations].join(' · ');
  }
  function renderAliases() {
    const aliases = state.settings.personal.aliases;
    $('alias-list').innerHTML = aliases.map(([from,to],i) =>
      '<button class="link-btn" type="button" data-forget="'+i+'">'+escapeHtml(from+' → '+to)+' ×</button>').join('');
    $('alias-list').onclick = async e => {
      const i = e.target.dataset.forget;
      if (i == null) return;
      aliases.splice(Number(i),1);
      await updateAliases();
    };
  }
  async function updateAliases() {
    await persistPersonal();
    applyPersonal();
    state.nutrition = await loadNutrition();
    renderAliases(); renderNutrition(); refreshPortions();
  }
  function refreshAfterMeal() {
    const view = document.querySelector('.view.active')?.id;
    if (view === 'view-home') renderHome();
    else if (view === 'view-recipes') renderRecipes();
    else renderNutrition();
  }
  function offerItemUndo(old,updated,eventId,before,meal) {
    const button=$('undo-delete');
    const buy=$('undo-buy');
    buy.hidden=true;
    clearTimeout(undoTimer);
    button.hidden=false;
    button.textContent=(eventId?(meal?'已消耗并记餐':updated.quantity?'已消耗':'已用完'):'已修改')+' · 撤销';
    if(updated.quantity===0&&old.quantity>0){
      const remaining=state.items.filter(i=>i.id!==old.id&&i.name===old.name&&i.category===old.category&&i.quantity>0&&!statusOf(i).expired);
      const same=remaining.filter(i=>i.unit===old.unit);
      const left=same.length===remaining.length?Number(same.reduce((n,i)=>n+Number(i.quantity),0).toPrecision(12))+old.unit:remaining.length+' 批';
      button.textContent=old.name+'已用完'+(remaining.length?'，另有 '+left:'')+(meal?' · 已记餐':'')+' · 撤销';
      if(!remaining.length&&KB.typeOf(old)==='消耗品'&&old.category!=='会员与权益'){
        const pending=shoppingMatch(old);
        buy.hidden=false;buy.disabled=!!pending;
        buy.textContent=pending?(pending.done?'已购待入库':'已待购'):'加入待购';
        buy.onclick=()=>addToShopping(old.id,buy);
      }
    }
    button.onclick=async()=>{
      button.hidden=true;
      const current=(await DB.getAllItems()).find(i=>i.id===old.id);
      const expected=updated.quantity===0&&updated.containerId?{...updated,containerId:''}:updated;
      if(!current || JSON.stringify(current)!==JSON.stringify(expected)) return toast('该物品已再次变动，无法撤销');
      const changes=[{store:'items',put:old,expect:expected}];
      if(meal) changes.push({store:'nutrition',remove:meal.id,expect:meal});
      if (eventId) changes.push({store:'events',remove:eventId});
      if (!eventId && state.settings.personal.lastPlaces?.[placeKey(updated)]===(updated.location||undefined)) {
        await commitLocation(changes,{...updated,location:before},'撤销修改');
      } else {
        try{await DB.commit(changes,'撤销');}catch{return toast('库存或记餐已变动，无法撤销');}
      }
      if(meal) state.nutrition=await loadNutrition();
      state.items=await DB.getAllItems();state.events=await DB.getAllEvents();
      markCalDirty();showView(document.querySelector('.view.active').id.slice(5));
      if(updated.quantity===0&&old.quantity>0){
        const card=[...$('items-list').querySelectorAll('.stock-detail')].find(el=>el.dataset.id===old.id);
        for(let parent=card?.parentElement;parent&&parent!==$('items-list');parent=parent.parentElement)
          if(parent.tagName==='DETAILS')parent.open=true;
      }
      toast('已恢复');
    };
    undoTimer=setTimeout(()=>{button.hidden=true;button.onclick=null;},10000);
  }
  async function finishItem(id) {
    const it = state.items.find(x=>x.id===id);
    if (!it || !confirm('将这一批「'+it.name+'」记为用完？')) return;
    const updated={...it,quantity:0,updatedAt:Date.now()},eventId='use-'+Date.now();
    await DB.commit([{store:'items',put:updated,expect:it},
      {store:'events',put:{id:eventId,type:'consume',finished:true,date:todayStr(),itemName:it.name,category:it.category,itemId:it.id}}],'用完');
    offerItemUndo(it,updated,eventId);
    state.items = await DB.getAllItems(); state.events = await DB.getAllEvents();
    markCalDirty(); renderItems();
  }

  function renderBackupHint() {
    const button = $('backup-hint');
    const last = state.settings.personal.backup;
    $('backup-date').textContent=last?'最近一次备份导出 · '+last:'尚未导出备份';
    button.hidden = !!last && daysLeft(last) > -30 || !(state.items.length || state.nutrition.length || state.recipes.some(r=>!r.builtin));
    button.textContent = last ? '上次备份 '+last+' · 导出最新备份' : '将记录和照片备份到本机 ›';
  }
  const homeModules={'home-hero':'问候与库存概览','home-quick':'快捷入口','home-alerts':'库存提醒','home-shopping':'待购清单','home-plan':'今天吃什么','home-diet':'营养概览','home-cal':'日历同步'};
  function layoutHome(){
    const config=state.settings.personal.home||{};
    const order=[...new Set([...['home-hero','home-quick'].filter(id=>!Array.isArray(config.order)||!config.order.includes(id)),...(Array.isArray(config.order)?config.order:[]),...Object.keys(homeModules)])].filter(id=>Object.hasOwn(homeModules,id));
    const hidden=new Set(Array.isArray(config.hidden)?config.hidden:[]);
    const panel=$('home-order');
    panel.replaceChildren();
    function save(){
      state.settings.personal.home={order,hidden:[...hidden]};
      persistPersonal();
      layoutHome();
    }
    order.forEach((id,i)=>{
      $('view-home').insertBefore($(id),$('stats-home'));
      $(id).hidden=hidden.has(id);
      const row=document.createElement('div');
      row.innerHTML='<label><input type="checkbox"> '+homeModules[id]+'</label>';
      const check=row.querySelector('input');
      check.checked=!hidden.has(id);
      check.onchange=()=>{if(check.checked) hidden.delete(id);else hidden.add(id);save();};
      for(const delta of [-1,1]){
        const btn=document.createElement('button');
        btn.textContent=delta===1?'下移':'上移';
        btn.setAttribute('aria-label',btn.textContent+homeModules[id]);
        btn.className='mini';
        btn.disabled=!order[i+delta];
        btn.onclick=()=>{order.splice(i,1);order.splice(i+delta,0,id);save();};
        row.append(btn);
      }
      panel.append(row);
    });
  }
  function describeChange(e){
    if(e.routeTo) return e.action+' · '+e.routeQty+e.unit+' · '+(e.routeFrom||'未定位')+' → '+e.routeTo;
    const place=e.from && e.to && e.from!==e.to?e.from+' → '+e.to:e.to||e.from;
    return [e.action,e.oldQty+(e.oldUnit||'')+' → '+e.qty+(e.unit||''),place].filter(Boolean).join(' · ');
  }
  function renderHistory(){
    if(!$('stock-history').open) return;
    const q=$('history-query').value.trim().toLowerCase();
    const rows=state.events.filter(e=>e.type==='stock' && [e.itemName,e.from,e.to,e.action].join(' ').toLowerCase().includes(q)).sort((a,b)=>b.ts-a.ts);
    const box=$('history-list');
    box.innerHTML=rows.length?'':'<p>暂无变动记录</p>';
    let offset=0;
    function more(){
      box.querySelector('button')?.remove();
      for(const e of rows.slice(offset,offset+20)){
        const p=document.createElement('p');
        p.textContent=e.itemName+' · '+describeChange(e);
        const date=document.createElement('small');
        date.textContent=new Date(e.ts).toLocaleString();
        p.append(date);box.append(p);
      }
      offset+=20;
      if(offset<rows.length){
        const b=document.createElement('button');
        b.className='mini';b.textContent='查看更多';b.onclick=more;box.append(b);
      }
    }
    more();
  }
  let backupTimer,restoring=false;
  async function listSnapshots(){
    try{
      const rows=await DB.snapshots();
      const box=$('snapshot-list');
      box.replaceChildren();
      for(const meta of rows){
        const row=document.createElement('div'),text=document.createElement('span'),b=document.createElement('button');
        text.textContent=(meta.key==='undo'?'恢复前 · ':meta.key==='excel'?'Excel 导入前 · ':'')+new Date(meta.ts).toLocaleString()+' · '+meta.count+' 批';
        b.className='mini';b.textContent='恢复';
        b.onclick=async()=>{
          if(restoring)return;
          b.disabled=true;
          let info;
          try{info=await DB.snapshot(meta.key,false,true,meta.ts);}
          catch{toast('备份已变动或不完整，请重新检查');return;}
          finally{b.disabled=false;}
          if(restoring||!confirm('恢复到 '+text.textContent+'？包含 '+info.recipes+' 道菜谱、'+info.nutrition+' 条饮食记录、'+info.photos+' 张不同图片。将替换库存、饮食、菜谱、待购、记录和设置。'))return;
          restoring=true;clearTimeout(backupTimer);
          try{
            if(meta.key!=='undo') await DB.snapshot('undo');
            await DB.snapshot(meta.key,true,false,meta.ts);
            location.reload();
          }catch{restoring=false;toast('恢复失败，原数据已保留');}
        };
        row.append(text,b);box.append(row);
      }
    }catch{$('snapshot-status').textContent='无法读取本机快照，请导出文件备份';}
  }
  async function autoSave(){
    clearTimeout(backupTimer);backupTimer=null;
    if(restoring) return;
    const button=$('snapshot-now');
    button.disabled=true;
    try{
      await DB.snapshot(todayStr());
      $('snapshot-status').textContent='本机备份完成';
      await listSnapshots();
    }catch{$('snapshot-status').textContent='备份失败，请检查本机空间并导出文件';}
    finally{button.disabled=false;}
  }
  function bindStockTools(){
    $('home-reset').onclick=()=>{delete state.settings.personal.home;persistPersonal();layoutHome();};
    $('stock-history').ontoggle=$('history-query').oninput=renderHistory;
    $('snapshot-now').onclick=autoSave;
    DB.onchange=events=>{
      state.events.push(...events);
      clearTimeout(backupTimer);
      backupTimer=setTimeout(autoSave,1800);
    };
    document.addEventListener('visibilitychange',()=>{if(document.hidden && backupTimer) autoSave();});
    setInterval(async()=>{
      if(state.events.some(e=>e.type==='stock'&&e.ts<Date.now()-7*86400000)){
        state.events=await DB.getAllEvents();
        renderHistory();
      }
    },3600000);
    DB.snapshots().then(rows=>{if(!rows.some(m=>m.key===todayStr())) autoSave();}).catch(()=>{});
    $('pack-panel').oninput=e=>{
      if(e.target.id==='pack-size' && !e.target.value){
        $('pack-full').value=$('pack-loose').value='';
      }
      updatePack(true);
    };
    $('item-qty').oninput=()=>updatePack(false);
    $('item-unit').addEventListener('change',()=>updatePack(false));
    $('item-name').addEventListener('input',()=>{
      if(state.editingId || $('pack-panel').open) return;
      const prev=lastItem($('item-name').value);
      $('pack-size').value=prev?.packSize||'';
      $('pack-kind').value=prev?.packKind||'箱';
      $('pack-full').value=$('pack-loose').value='';
      updatePack(true);
    });
    $('use-close').onclick=()=>showSheet('sheet-use',false);
  }
  function updatePack(fromPack){
    const size=$('pack-size').valueAsNumber,qty=$('item-qty'),full=$('pack-full'),loose=$('pack-loose');
    if(!(size>=2 && Number.isInteger(size))){
      $('pack-total').textContent='';return;
    }
    if(fromPack && !full.value && !loose.value){
      $('pack-total').textContent='填写整包和散件数量，或直接修改上方单件数量';
      return;
    }
    if(fromPack && (full.value || loose.value)){
      qty.value=Number(full.value)*size+Number(loose.value);
    }else{
      full.value=Math.floor(qty.value/size);loose.value=qty.value%size;
    }
    $('pack-total').textContent='合计 '+qty.value+$('item-unit').value+' · 每'+$('pack-kind').value+size+$('item-unit').value;
  }
  function bindHousehold() {
    updateChoices();
    $('backup-hint').onclick = exportData;
    $('shuffle').onclick = randomRecipe;
    $('food-options').innerHTML = Object.keys(Nutri.DB).map(f => '<option value="'+escapeHtml(f)+'"></option>').join('');
    $('alias-save').onclick = async () => {
      const from = $('alias-input').value.trim(), to = $('alias-target').value.trim();
      if (!from || /[、，,；;\s]/.test(from) || !Object.hasOwn(Nutri.DB,to)) return toast('填写一个名称，并选择营养库中的食物');
      const p = state.settings.personal;
      p.aliases = p.aliases.filter(([x]) => x !== from);
      p.aliases.push([from,to]);
      await updateAliases();
      $('alias-input').value = $('alias-target').value = '';
      toast('已记住该名称');
    };
    $('custom-save').onclick = async () => {
      const p = state.settings.personal;
      const id = $('custom-name').value.trim(), loc = $('custom-location').value.trim();
      if (!id && !loc) return toast('请填写分类或位置');
      if (id && (id === '全部' || id.startsWith('@group:') || KB.resolveCategory(id,'')!==id || KB.categories.some(c => c.id === id))) return toast('分类已经存在');
      if (id) p.categories.push({id, group:$('custom-group').value, icon:$('custom-icon').value.trim() || '📦',loc,shelf:null});
      if (loc && !KB.locations.includes(loc)) p.locations.push(loc);
      await persistPersonal(); updateChoices();
      $('custom-name').value = $('custom-location').value = $('custom-icon').value = '';
      toast('已添加');
    };
    $('batch-all').onclick = () => {
      selectedIds=selectedIds.size===filteredIds.length?new Set():new Set(filteredIds);
      for(const c of $('items-list').querySelectorAll('.batch-check'))c.checked=selectedIds.has(c.value);
      updateCount();
    };
    $('audit-start').onclick=async()=>{
      const button=$('audit-start');
      button.disabled=true;
      try{
        state.items=await DB.getAllItems();
        startAudit();
      }catch{ toast('读取库存失败，请重试'); }
      finally{button.disabled=false;}
    };
    $('batch-update').onclick = () => changeBatch(false);
    $('batch-delete').onclick = () => changeBatch(true);
  }
  function startAudit() {
    const places=new Map();
    for(const item of state.items){
      if(!(item.quantity>0)) continue;
      const location=item.location||'';
      const {room,unit,level,levels,base}=Spaces.describe(location);
      const address=location==='冰箱-变温室'?base+'-第1层':location;
      if(!places.has(address)){
        const cabinet=unit||'自定义及未分柜';
        const tier=level || (unit && location===base ? (levels.length?'未分层':'整处') : location||'未定位');
        places.set(address,{room:room||'其他位置',cabinet,tier,address,items:[]});
      }
      places.get(address).items.push(item);
    }
    if(!places.size) return toast('暂无在库物品可盘点');
    const order=(p)=>[Object.keys(Spaces.rooms).indexOf(p.room),
      Object.keys(Spaces.rooms[p.room]||{}).indexOf(p.cabinet),
      Spaces.describe(p.address).levels.indexOf(p.tier)];
    const all=[...places.values()].sort((a,b)=>{
      const x=order(a),y=order(b);
      return x[0]-y[0]||x[1]-y[1]||x[2]-y[2]||a.address.localeCompare(b.address,'zh');
    });
    const scope=$('audit-scope'),place=$('audit-place'),rows=$('audit-rows'),submit=$('audit-submit');
    const prev=$('audit-prev'),next=$('audit-next'),close=$('audit-close');
    const focus=spacePath||$('filter-location').value;
    const info=Spaces.describe(focus);
    const exact=focus?places.get(focus):undefined;
    const selectedTier=unassigned?'未分层':info.level || (exact && !info.unit?exact.tier:'');
    const selection=[exact?.room||info.room||focus,focus==='冰箱'?'整台冰箱':exact?.cabinet||info.unit||'',selectedTier];
    const counts=new Map();
    let route=[],index=0,review=false,busy=false;
    function differences(){
      return route.flatMap(p=>p.items).filter(it=>counts.has(it) && counts.get(it)!==Number(it.quantity));
    }
    function progress(){
      const total=route.reduce((n,p)=>n+p.items.length,0);
      $('audit-progress').textContent='已核对 '+counts.size+' / '+total+' 批 · 差异 '+differences().length+' 批';
      $('audit-bar').max=total;
      $('audit-bar').value=counts.size;
      submit.disabled=!counts.size || busy;
      place.options[index].textContent=placeLabel(route[index],index);
    }
    function placeLabel(p,i){
      const checked=p.items.filter(it=>counts.has(it)).length;
      return (i+1)+' / '+route.length+' · '+[p.room,p.cabinet,p.tier].join(' › ')+' ('+checked+'/'+p.items.length+')';
    }
    function chooseScope(){
      route=all;
      scope.replaceChildren();
      ['room','cabinet','tier'].forEach((key,i)=>{
        const options=[...new Set(route.map(p=>p[key]))];
        if(i===1 && options.some(v=>v.startsWith('冰箱-'))) options.unshift('整台冰箱');
        const select=document.createElement('select');
        const title=['全屋','全部柜体','全部层位'][i];
        select.setAttribute('aria-label',title);
        select.add(new Option(title,''));
        for(const opt of options) select.add(new Option(opt,opt));
        select.disabled=i>0 && !selection[i-1] || (i===2 && selection[1]==='整台冰箱');
        if(select.disabled || !options.includes(selection[i])) selection[i]='';
        select.value=selection[i];
        if(select.value) route=route.filter(p=>i===1 && select.value==='整台冰箱'?p.cabinet.startsWith('冰箱-'):p[key]===select.value);
        select.onchange=()=>{
          if(counts.size && !confirm('更换盘点范围将清除本次未保存的核对记录，继续吗？')){
            select.value=selection[i];return;
          }
          counts.clear();
          selection[i]=select.value;
          selection.fill('',i+1);
          chooseScope();
        };
        scope.append(select);
      });
      index=0;
      place.replaceChildren(...route.map((p,i)=>new Option(placeLabel(p,i),i)));
      draw();
    }
    function draw(){
      $('audit-body').scrollTop=0;
      $('audit-step').hidden=scope.hidden=$('audit-tip').hidden=review;
      $('audit-review').hidden=!review;
      prev.disabled=!review && index===0;
      prev.textContent=review?'返回核对':'上一处';
      next.hidden=review;
      next.disabled=index===route.length-1;
      place.value=index;
      progress();
      const changes=differences();
      submit.textContent=review?(changes.length?'确认修正':'完成盘点'):'复核差异';
      if(review){
        const skipped=$('audit-bar').max-counts.size;
        $('audit-review').innerHTML='<p>未核对 '+skipped+' 批保持原样。仅修正数量，不计为消耗或浪费。</p>'+
          (changes.length?changes.map(it=>'<div class="audit-row"><b>'+escapeHtml(it.name)+'</b> · '+
            escapeHtml(it.quantity+' → '+counts.get(it)+it.unit)+'<small>'+escapeHtml(it.location||'未定位')+
            ' · '+escapeHtml(effectiveExpiry(it)||'无到期日')+'</small></div>').join(''):'<p>已核对的批次数量全部相符。</p>');
        return;
      }
      rows.replaceChildren();
      for(const it of route[index].items){
        const row=document.createElement('div');
        row.className='audit-row';
        const details=[it.member,it.openDate?'已开封':'',effectiveExpiry(it)?effectiveExpiry(it)+' 到期':'',it.note].filter(Boolean);
        row.innerHTML='<header>'+itemThumbnail(it.name,it.category,it.art,true)+'<div><b>'+escapeHtml(it.name)+'</b> · 账面 '+
          escapeHtml(it.quantity+it.unit)+'<small>'+escapeHtml(details.join(' · '))+'</small></div></header>'+
          '<div class="audit-controls"><input type="number" min="0" step="any" inputmode="decimal" placeholder="实盘数量"><button class="mini">相符</button><output></output></div>';
        const input=row.querySelector('input');
        input.setAttribute('aria-label',it.name+'实盘数量');
        input.value=counts.get(it)??'';
        function update(){
          const number=input.valueAsNumber;
          const valid=input.value!=='' && input.validity.valid && Number.isFinite(number);
          if(valid) counts.set(it,number);
          else counts.delete(it);
          const diff=Number((number-Number(it.quantity)).toPrecision(12));
          row.classList.toggle('changed',valid && diff!==0);
          row.querySelector('output').textContent=!input.validity.valid?'数量无效':!valid?'待核对':diff===0?'✓ 已核对':(diff>0?'+':'')+diff;
        }
        input.oninput=()=>{update();progress();};
        row.querySelector('button').onclick=()=>{input.value=it.quantity;input.oninput();};
        update();
        rows.append(row);
      }
    }
    function navigate(to){
      const invalid=rows.querySelector('input:invalid');
      if(invalid){invalid.reportValidity();return;}
      index=to;
      draw();
    }
    place.onchange=()=>{const to=place.selectedIndex;place.value=index;navigate(to);};
    prev.onclick=()=>{if(review){review=false;draw();}else navigate(index-1);};
    next.onclick=()=>navigate(index+1);
    close.onclick=()=>{
      if(!busy && (!counts.size || confirm('退出并放弃本次未保存的盘点记录？'))) showSheet('sheet-audit',false);
    };
    submit.onclick=async()=>{
      if(busy) return;
      if(!review){
        const invalid=rows.querySelector('input:invalid');
        if(invalid){invalid.reportValidity();return;}
        review=true;draw();return;
      }
      const updatedAt=Date.now();
      const entries=differences().map(before=>({before,after:{...before,quantity:counts.get(before),updatedAt}}));
      busy=true;
      prev.disabled=submit.disabled=close.disabled=true;
      try{
        const record={id:'audit-'+updatedAt,type:'space',action:'盘点',date:todayStr(),ts:updatedAt,
          places:route.map(p=>({path:p.address,total:p.items.length,checked:p.items.filter(it=>counts.has(it)).length})).filter(p=>p.checked)};
        await DB.commit([...entries.map(({before,after})=>({store:'items',expect:before,put:after})),
          {store:'events',add:record}],'盘点修正');
        state.events.push(record);
        if(entries.length) {
          offerAuditUndo(entries,record);
          markCalDirty();
        }
        showSheet('sheet-audit',false);
        state.items=await DB.getAllItems();
        renderItems();
        toast('盘点完成 · 已核对 '+counts.size+' 批，修正 '+entries.length+' 批');
      }catch(error){toast(error.message);}
      finally{busy=false;prev.disabled=submit.disabled=close.disabled=false;}
    };
    chooseScope();
    showSheet('sheet-audit',true);
  }

  function offerAuditUndo(entries,record){
    $('undo-buy').hidden=true;
    const button=$('undo-delete');
    clearTimeout(undoTimer);
    button.hidden=false;
    button.textContent='已修正 '+entries.length+' 批 · 撤销';
    button.onclick=async()=>{
      button.hidden=true;
      try{
        await DB.commit([...entries.map(({before,after})=>({store:'items',expect:after,put:before})),
          {store:'events',remove:record.id,expect:record}],'撤销盘点');
        state.events=state.events.filter(e=>e.id!==record.id);
        state.items=await DB.getAllItems();
        markCalDirty();
        showView(document.querySelector('.view.active').id.slice(5));
        toast('已撤销盘点修正');
      }catch{toast('库存已变动，未撤销盘点');}
    };
    undoTimer=setTimeout(()=>{button.hidden=true;button.onclick=null;},10000);
  }

  async function changeBatch(remove) {
    const ids = [...selectedIds];
    if (!ids.length) return toast('请先选择批次');
    if (remove) {
      if(blockedRemoval(ids))return;
      if (!confirm('删除选中的 '+ids.length+' 个批次？')) return;
      await removeRecords('items',ids);
    } else {
      const loc = $('batch-location').value.trim(), cat = $('batch-category').value;
      const extra={};
      for(const [key,id] of [['brand','batch-brand'],['purchaseSource','batch-source'],['member','batch-member']]){
        const value=$(id).value.trim();
        if(value)extra[key]=value;
      }
      if (!loc && !cat && !Object.keys(extra).length) return toast('请填写要修改的内容');
      try{
        await DB.commit(state.items.filter(it=>ids.includes(it.id)).map(it=>({store:'items',expect:it,put:{
          ...it,...extra,...(loc&&!ids.includes(it.containerId)?{location:loc,containerId:''}:{}),category:cat || it.category,updatedAt:Date.now()}})));
      }catch(err){return toast(err.message);}
      $('batch-location').value = $('batch-category').value = '';
      $('batch-brand').value=$('batch-source').value=$('batch-member').value='';
    }
    state.items = await DB.getAllItems(); markCalDirty(); renderItems();
  }
  let stocking=false;
  async function stockPurchase(button,batch=false) {
    const rows=state.shopping.filter(s=>batch?s.done:s.id===button.dataset.stock);
    if(!rows.length || stocking) return;
    const purchaseSource=$('purchase-source').value.trim();
    const prices=new Map([...$('shopping-list').querySelectorAll('[data-buy-price]')].map(el=>[el.dataset.buyPrice,el]));
    const changes=[];
    for(const row of rows){
      const input=prices.get(row.id);
      if(input&&!input.reportValidity())return;
      const price=input?.value?input.valueAsNumber:'';
      const source=state.items.find(i=>i.id===row.fromItem&&productKey(i)===row.productKey)||
        (row.productKey&&state.items.find(i=>productKey(i)===row.productKey));
      const prev=source||(!row.productKey&&lastItem(row.name));
      const category=(row.cat&&KB.resolveCategory(row.cat,row.name))||prev?.category||KB.classifyByName(row.name);
      const same=prev?.category===category?prev:null;
      const location=source?.location||state.settings.personal.lastPlaces?.[placeKey({name:row.name,category})] || same?.location || KB.categoryById(category).loc;
      const item=makeItem({name:row.name,quantity:Number(row.qty)||1,category,location,purchaseSource:purchaseSource||source?.purchaseSource||'',price,purchaseDate:todayStr(),
        unit:row.unit||same?.unit||'个',art:remembered('item',row.name)||same?.art||''});
      if(source){
        for(const field of ['brand','barcode','photo','art','packSize','packKind','member','color','season','itemType','lowThreshold','restock','shelfAfterOpen'])
          if(source[field]!=null)item[field]=source[field];
        if(source.containerId&&state.items.some(i=>i.id===source.containerId&&i.quantity>0))item.containerId=source.containerId;
        if(source.attributes?.model)item.attributes={model:source.attributes.model};
      }
      changes.push({store:'items',add:item},{store:'shopping',remove:row.id,expect:row});
    }
    stocking=true;
    button.disabled=true;
    try {
      await DB.commit(changes,'采购入库');
      markCalDirty();
      if(batch || rows.length===state.shopping.length) $('purchase-source').value='';
      toast('已入库 '+rows.length+' 批'+(changes.some(c=>c.add?.price==='')?'，可在统计页补单价':''));
    } catch { toast('入库失败，请核对待购清单'); }
    finally { stocking=false; button.disabled=false; }
    state.items=await DB.getAllItems();
    state.shopping=await DB.getAllShopping();
    renderStats();
  }
  let undoTimer;
  function trashChange(previous,value){
    const key='stockTrash';
    return previous?{store:'settings',expect:{key,value:previous},put:{key,value}}:
      {store:'settings',add:{key,value}};
  }
  async function finishTrash(id,restore){
    const previous=await DB.getSetting('stockTrash');
    const entry=previous?.find(r=>r.id===id);
    if(!entry)throw Error('记录已移除');
    const changes=[trashChange(previous,previous.filter(r=>r.id!==id))];
    if(restore){
      for(const add of entry.rows)changes.push({store:'items',add});
      if(entry.wasteId)changes.push({store:'events',remove:entry.wasteId});
    }
    await DB.commit(changes,'撤销删除');
    if($('undo-delete').dataset.trash===id)$('undo-delete').hidden=true;
    if(restore){
      state.items=await DB.getAllItems();
      state.events=await DB.getAllEvents();
      markCalDirty();
    }
    await renderTrash();
  }
  async function renderTrash(){
    const box=$('trash').querySelector('div');
    if(!$('trash').open){box.replaceChildren();return;}
    const entries=await DB.getSetting('stockTrash')||[];
    if(!$('trash').open)return;
    box.textContent=entries.length?'':'回收站为空';
    for(const entry of entries){
      const section=document.createElement('section');
      section.textContent=new Date(entry.ts).toLocaleString()+' · '+entry.rows.length+' 批';
      const info=document.createElement('p');
      info.textContent=entry.rows.map(i=>i.name+' × '+i.quantity+(i.unit||'')+' · '+(i.location||'未定位')).join('、');
      section.append(info);
      for(const restore of [true,false]){
        const btn=document.createElement('button');
        btn.className='link-btn';btn.textContent=restore?'恢复':'永久删除';
        btn.onclick=async()=>{
          if(!restore&&!confirm('永久移除这组回收记录？'))return;
          try{
            await finishTrash(entry.id,restore);
            renderMe();toast(restore?'已恢复':'已永久移除');
          }catch{toast('操作失败，请检查原容器和重复编号');}
        };
        section.append(btn);
      }
      box.append(section);
    }
  }
  async function removeRecords(store,ids,waste) {
    const old = state[store].filter(r=>ids.includes(r.id));
    const changes = ids.map(remove=>({store,remove}));
    let entry;
    if(store==='items'){
      if(!old.length)return;
      const previous=await DB.getSetting('stockTrash');
      entry={id:Date.now()+'-'+Math.random(),ts:Date.now(),rows:old,wasteId:waste?.id};
      const byId=new Map(old.map(i=>[i.id,i]));
      for(const c of changes)c.expect=byId.get(c.remove);
      changes.push(trashChange(previous,[entry,...(previous||[])].slice(0,20)));
    }
    if (waste) changes.push({store:'events',put:waste});
    await DB.commit(changes,waste?'丢弃':'删除');
    const button = $('undo-delete');
    $('undo-buy').hidden=true;
    button.dataset.trash=entry?.id||'';
    clearTimeout(undoTimer);
    button.hidden = false;
    button.textContent = '已删除 '+old.length+' 条 · 撤销';
    button.onclick = async () => {
      button.hidden = true;
      try {
        const restore = old.map(add=>({store,add}));
        if (waste) restore.push({store:'events',remove:waste.id});
        if(entry)await finishTrash(entry.id,true);
        else await DB.commit(restore,'撤销删除');
        if (waste) state.events = await DB.getAllEvents();
        state[store] = await ({items:DB.getAllItems,recipes:DB.getAllRecipes,nutrition:loadNutrition,shopping:DB.getAllShopping,events:DB.getAllEvents})[store]();
        if (store === 'items') markCalDirty();
        showView(document.querySelector('.view.active').id.slice(5));
        if ($('sheet-nutri-manage').classList.contains('show')) renderNutriManage();
        toast('已恢复');
      } catch { toast('无法恢复，请检查是否已存在'); }
    };
    undoTimer = setTimeout(()=>{ button.hidden = true; button.onclick = null; },10000);
  }

  // ---------- 启动 ----------
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
