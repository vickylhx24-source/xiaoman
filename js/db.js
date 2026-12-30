/* IndexedDB 数据层：物品 / 待购清单 / 设置 / 事件(浪费统计) */
window.DB = (function () {
  const DB_NAME = 'item-keeper';
  const DB_VERSION = 5;
  const S = { items: 'items', shopping: 'shopping', settings: 'settings', events: 'events', recipes: 'recipes', nutrition: 'nutrition' };

  function mediaKey(data){
    let a=2166136261,b=5381;
    for(let i=0;i<data.length;i++){
      const c=data.charCodeAt(i);
      a=Math.imul(a^c,16777619);b=Math.imul(b,33)^c;
    }
    return [data.length,a,b].join(':');
  }
  function walk(v,visit){
    if(!v||typeof v!=='object'||v instanceof Date||typeof v.__xmPhoto==='string')return visit(v);
    if(Array.isArray(v))return v.map(x=>walk(x,visit));
    return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,walk(x,visit)]));
  }
  // Compare actual bytes on key reuse. Abort the entire write on collision.
  function encoder(tx){
    const media=tx.objectStore('media'),seen=new Map();
    return row=>walk(row,x=>{
      if(typeof x!=='string'||!/^data:image\/[^,]+;base64,/i.test(x))return x;
      const id=mediaKey(x);
      if(seen.has(id)){
        if(seen.get(id)!==x)tx.abort();
      }else{
        seen.set(id,x);
        const req=media.get(id);
        req.onsuccess=()=>{
          if(req.result===undefined)media.put(x,id);
          else if(req.result!==x)tx.abort();
        };
      }
      return {__xmPhoto:id};
    });
  }
  async function load(name,key){
    const db=await open(),tx=db.transaction([name,'media']),s=tx.objectStore(name);
    const req=key===undefined?s.getAll():s.get(key),media=tx.objectStore('media');
    return new Promise((resolve,reject)=>{
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const refs=new Map();
        walk(req.result,x=>{
          if(x?.__xmPhoto&&!refs.has(x.__xmPhoto))refs.set(x.__xmPhoto,done(media.get(x.__xmPhoto)));
        });
        Promise.all([...refs].map(async ([id,p])=>{
          const data=await p;
          if(!data)throw Error('图片缺失，未能完整读取');
          refs.set(id,data);
        })).then(()=>resolve(refs.size?walk(req.result,x=>x?.__xmPhoto?refs.get(x.__xmPhoto):x):req.result),reject);
      };
    });
  }
  async function reclaim(){
    const db=await open(),names=[...Object.values(S),'snapshots'];
    const tx=db.transaction([...names,'media','thumbs'],'readwrite'),used=new Set();
    let remaining=names.length;
    for(const name of names){
      const scan=tx.objectStore(name).openCursor();
      scan.onsuccess=()=>{
        const c=scan.result;
        if(c){walk(c.value,x=>{if(x?.__xmPhoto)used.add(x.__xmPhoto);});c.continue();}
        else if(!--remaining){
          for(const table of ['media','thumbs']){
            const target=tx.objectStore(table),keys=target.openKeyCursor();
            keys.onsuccess=()=>{
              const k=keys.result;
              if(k){if(!used.has(k.key))target.delete(k.key);k.continue();}
            };
          }
        }
      };
    }
  }
  async function thumbnail(data){
    if(!data.startsWith('data:image/'))return data;
    const db=await open(),id=mediaKey(data);
    const cached=await done(db.transaction('thumbs').objectStore('thumbs').get(id));
    if(cached)return cached;
    const image=new Image();
    image.src=data;
    await image.decode();
    const ratio=144/Math.max(image.width,image.height);
    if(ratio>=1)return data;
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.width*ratio));
    canvas.height=Math.max(1,Math.round(image.height*ratio));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    const small=canvas.toDataURL('image/webp',0.75);
    if(small.length>=data.length)return data;
    db.transaction('thumbs','readwrite').objectStore('thumbs').put(small,id);
    return small;
  }

  let _db = null;
  function open() {
    if (_db) return Promise.resolve(_db);
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('snapshots')) db.createObjectStore('snapshots');
        if (!db.objectStoreNames.contains(S.items)) {
          const s = db.createObjectStore(S.items, { keyPath: 'id' });
          s.createIndex('category', 'category');
          s.createIndex('location', 'location');
          s.createIndex('updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains(S.shopping)) db.createObjectStore(S.shopping, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(S.settings)) db.createObjectStore(S.settings, { keyPath: 'key' });
        if (!db.objectStoreNames.contains(S.events)) {
          const s = db.createObjectStore(S.events, { keyPath: 'id' });
          s.createIndex('type', 'type');
          s.createIndex('date', 'date');
        }
        if (!db.objectStoreNames.contains(S.recipes)) {
          const s = db.createObjectStore(S.recipes, { keyPath: 'id' });
          s.createIndex('createdAt', 'createdAt');
        }
        if (!db.objectStoreNames.contains(S.nutrition)) {
          const s = db.createObjectStore(S.nutrition, { keyPath: 'id' });
          s.createIndex('date', 'date');
        }
        db.createObjectStore('media');
        db.createObjectStore('thumbs');
        const tx=req.transaction,encode=encoder(tx);
        for(const name of [...Object.values(S),'snapshots']){
          const scan=tx.objectStore(name).openCursor();
          scan.onsuccess=()=>{
            const c=scan.result;
            if(!c)return;
            if(JSON.stringify(c.value).includes('data:image/'))c.update(encode(c.value));
            c.continue();
          };
        }
      };
      req.onsuccess = (e) => { _db = e.target.result; _db.onversionchange=()=>{_db.close();_db=null;}; resolve(_db); };
      req.onerror = (e) => reject(e.target.error);
    });
  }
  function store(name, mode) { return open().then(db=>{
    const tx=db.transaction(name,mode);
    if(mode==='readwrite') tx.oncomplete=()=>DB.onchange?.([]);
    return tx.objectStore(name);
  }); }
  function done(req) { return new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); }); }

  // ---- items ----
  function putItem(it) { return commit([{store:'items',put:it}],false); }
  function getAllItems() {
    return load(S.items).then(arr =>
      (arr || []).map(window.KB.normalize).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)));
  }
  function deleteItem(id) { return store(S.items, 'readwrite').then(s => done(s.delete(id))); }
  function clearItems() { return store(S.items, 'readwrite').then(s => done(s.clear())); }

  // ---- shopping ----
  function putShopping(it) { return commit([{store:'shopping',put:it}],false); }
  function getAllShopping() { return load(S.shopping); }
  function deleteShopping(id) { return store(S.shopping, 'readwrite').then(s => done(s.delete(id))); }
  function clearShopping() { return store(S.shopping, 'readwrite').then(s => done(s.clear())); }

  // ---- settings ----
  function putSetting(key, value) { return commit([{store:'settings',put:{ key, value }}],false); }
  async function hasSetting(key){
    const db=await open();
    return !!(await done(db.transaction('settings').objectStore('settings').count(key)));
  }
  function getSetting(key) {
    return load(S.settings,key)
      .then(r => (r ? r.value : undefined));
  }

  // ---- events (浪费/消耗记录，用于统计) ----
  function putEvent(ev) { return commit([{store:'events',put:ev}],false); }
  async function getAllEvents(retry=true) {
    const rows=await load(S.events),cutoff=Date.now()-7*86400000;
    const changes=[],kept=[];
    for(const e of rows){
      if(e.type!=='stock'||!((e.ts??Date.parse(e.date))<cutoff)){kept.push(e);continue;}
      // Preserve purchasing data independently of the movement log.
      const initial=e.itemId===(e.root||e.itemId)&&['入库','采购入库'].includes(e.action);
      if(initial||e.purchase){
        const {id,itemId,root,itemName,category,date,ts,purchase}=e;
        const put={id,type:'purchase',itemId,root,itemName,category,date,ts,purchase};
        if(initial)Object.assign(put,{action:e.action,qty:e.qty,unit:e.unit});
        changes.push({store:'events',put,expect:e});
        kept.push(put);
      }else changes.push({store:'events',remove:e.id,expect:e});
    }
    if(changes.length){
      try{await commit(changes,false);}
      catch(err){if(retry)return getAllEvents(false);throw err;}
    }
    return kept;
  }
  function clearEvents() { return store(S.events, 'readwrite').then(s => done(s.clear())); }

  // ---- recipes（菜谱收藏：图片以 base64 存于 IndexedDB，本机离线可用）----
  function putRecipe(r) { return commit([{store:'recipes',put:r}],false); }
  function getAllRecipes() {
    return load(S.recipes)
      .then(arr => (arr || []).sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)));
  }
  function getRecipe(id) { return load(S.recipes,id); }
  function deleteRecipe(id) { return store(S.recipes, 'readwrite').then(s => done(s.delete(id))); }
  function clearRecipes() { return store(S.recipes, 'readwrite').then(s => done(s.clear())); }

  // ---- nutrition（饮食记录）----
  function putNutrition(r) { return commit([{store:'nutrition',put:r}],false); }
  function getAllNutrition() {
    return load(S.nutrition)
      .then(arr => (arr || []).sort((a, b) => (b.ts || 0) - (a.ts || 0)));
  }
  function deleteNutrition(id) { return store(S.nutrition, 'readwrite').then(s => done(s.delete(id))); }
  function clearNutrition() { return store(S.nutrition, 'readwrite').then(s => done(s.clear())); }

  // 跨表修改在同一事务中提交，避免只记餐却未扣库存，或购物入库一半。
  async function commit(changes,action='') {
    if(!changes.length) return;
    const db=await open(), stores=new Set(changes.map(c=>S[c.store]));
    const log=action!==false && stores.has(S.items) && !changes.some(c=>c.clear);
    if(log) stores.add(S.events);
    return new Promise((resolve,reject)=>{
      const tx=db.transaction([...stores,'media'],'readwrite'),events=[];
      changes=encoder(tx)(changes);
      let conflict=false;
      tx.oncomplete=()=>{resolve();DB.onchange?.(events);};
      tx.onabort=()=>reject(new Error(conflict?'库存已变动，请刷新后重试':'写入失败'));
      function write(c,target,before){
        const comparable=row=>row && c.store==='items' ? window.KB.normalize(row) : row;
        if(c.expect && JSON.stringify(comparable(before))!==JSON.stringify(comparable(c.expect))){
          conflict=true;tx.abort();return;
        }
        const after=c.put||c.add;
        if(c.clear) target.clear();
        else if(c.put) target.put(c.put);
        else if(c.add) target.add(c.add);
        else target.delete(c.remove);
        if(!log || c.store!=='items' || (!before && !after)) return;
        const it=after||before, now=new Date();
        const kind=action || (!after?'删除':!before?'入库':before.location!==after.location?'移位':
          before.openDate!==after.openDate?(after.openDate?'开封':'取消开封'):'修改');
        const ev={id:'log-'+Date.now()+'-'+Math.random().toString(36).slice(2),type:'stock',action:kind,
          date:new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10),ts:+now,
          itemId:it.id,root:it.rootId||it.id,itemName:it.name,category:it.category,
          from:before?.location||'',to:after?.location||'',oldQty:before?.quantity??0,qty:after?.quantity??0,
          oldUnit:before?.unit||it.unit,unit:it.unit};
        if(c.routeTo) Object.assign(ev,{routeFrom:c.routeFrom,routeTo:c.routeTo,routeQty:c.routeQty});
        // One cost history per original batch. Quantity corrections on the shelf
        // are independent of what was originally bought.
        if(after && !after.demo && (
          (!before && !after.rootId && ['入库','采购入库'].includes(kind)) ||
          (before && ['purchaseDate','purchaseSource','price','purchaseQty','unit','name','category']
            .some(key=>(before[key]??'')!==(after[key]??''))))) {
          ev.purchase={date:after.purchaseDate||'',source:after.purchaseSource||'',
            price:after.price??'',quantity:after.purchaseQty??'',unit:after.unit||''};
        }
        tx.objectStore(S.events).add(ev); events.push(ev);
      }
      function apply(batch){
        for(const c of batch){
          const target=tx.objectStore(S[c.store]);
          if((log && c.store==='items' && !c.add) || c.expect){
            const read=target.get(c.store==='settings'?c.put?.key??c.remove:c.put?.id??c.remove);
            read.onsuccess=()=>{if(!conflict) write(c,target,read.result);};
          }else write(c,target);
        }
      }
      function fail(err){tx.abort();reject(err);}
      try{
        // Ordinary standalone quantity edits do not affect containment.
        const linked=row=>row && (row.containerId||window.KB.typeOf(row)==='收纳容器');
        const checkLinks=changes.some(c=>c.store==='items'&&
          (c.remove||c.clear||linked(c.add)||linked(c.put)||linked(c.expect)||(c.put&&!c.expect)));
        if(checkLinks){
          const read=tx.objectStore(S.items).getAll();
          read.onsuccess=()=>{
            try {apply(window.KB.cascade(read.result,changes));}
            catch(err){fail(err);}
          };
        }else apply(changes);
      }catch(err){fail(err);}
    });
  }
  function adjustStock(entries,action='盘点修正'){
    return commit(entries.map(({before,after})=>({store:'items',expect:before,put:after})),action);
  }

  // 按记录复制，不把整个照片库加载到内存。快照与业务表在同一事务中读写。
  async function snapshots(){
    const rows=await store('snapshots','readonly').then(s=>done(s.getAll(IDBKeyRange.bound('meta:', 'meta:~'))));
    return rows.sort((a,b)=>b.ts-a.ts);
  }
  async function storageReport(){
    const db=await open(),names=['media','thumbs','snapshots'];
    const tx=db.transaction(names),result={};
    await Promise.all(names.map(name=>new Promise((resolve,reject)=>{
      const scan=tx.objectStore(name).openCursor();
      let bytes=0,count=0;
      scan.onerror=()=>reject(scan.error);
      scan.onsuccess=()=>{
        const c=scan.result;
        if(!c){result[name]={count,bytes};resolve();return;}
        count++;
        bytes+=typeof c.value==='string'?c.value.length:new Blob([JSON.stringify(c.value)]).size;
        c.continue();
      };
    })));
    return result;
  }
  async function snapshot(key,restore=false,verifyOnly=false,expectedTime){
    const db=await open(), names=Object.values(S);
    return new Promise((resolve,reject)=>{
      const tx=db.transaction([...names,'snapshots','media'],verifyOnly?'readonly':'readwrite'), dest=tx.objectStore('snapshots');
      let prune=false,summary;
      tx.oncomplete=()=>{resolve(summary);if(prune)reclaim().catch(()=>{});};
      tx.onabort=()=>reject(new Error('快照操作失败'));
      const range=k=>IDBKeyRange.bound([k],[k,[]]);
      if(restore||verifyOnly){
        const check=dest.get('meta:'+key);
        check.onsuccess=()=>{
          const meta=check.result;
          if(!meta||expectedTime!=null&&meta.ts!==expectedTime){tx.abort();return;}
          if(!verifyOnly)for(const name of names)tx.objectStore(name).clear();
          const counts=Object.fromEntries(names.map(name=>[name,0])),refs=new Set();
          const req=dest.openCursor(range(key));
          req.onsuccess=()=>{
            const c=req.result;
            if(!c){
              if(counts.items!==meta.count||meta.counts&&names.some(n=>counts[n]!==meta.counts[n])){tx.abort();return;}
              summary={...counts,photos:refs.size};
              return;
            }
            const name=c.key[1],row=c.value;
            if(!names.includes(name)||row[name==='settings'?'key':'id']!==c.key[2]){tx.abort();return;}
            counts[name]++;
            walk(row,x=>{
              if(!x?.__xmPhoto||refs.has(x.__xmPhoto))return;
              refs.add(x.__xmPhoto);
              const image=tx.objectStore('media').get(x.__xmPhoto);
              image.onsuccess=()=>{if(!image.result||mediaKey(image.result)!==x.__xmPhoto)tx.abort();};
            });
            if(!verifyOnly)tx.objectStore(name).put(row);
            c.continue();
          };
        };
        return;
      }
      dest.delete(range(key));
      const meta={key,ts:Date.now(),count:0,counts:Object.fromEntries(names.map(n=>[n,0]))};
      let pending=names.length;
      for(const name of names){
        const req=tx.objectStore(name).openCursor();
        req.onsuccess=()=>{
          const c=req.result;
          if(c){
            if(name==='items') meta.count++;
            if(name!=='settings'||c.key!=='beforeImport'){
              meta.counts[name]++;
              dest.put(c.value,[key,name,c.key]);
            }
            c.continue();
          }else if(!--pending){
            dest.put(meta,'meta:'+key);
            const list=dest.getAll(IDBKeyRange.bound('meta:', 'meta:~'));
            list.onsuccess=()=>list.result.filter(x=>!['undo','excel'].includes(x.key)).sort((a,b)=>b.ts-a.ts).slice(3).forEach(x=>{
              prune=true;dest.delete(range(x.key));dest.delete('meta:'+x.key);
            });
          }
        };
      }
    });
  }

  return { storageReport, hasSetting, thumbnail, snapshots, snapshot, adjustStock, commit, open, putItem, getAllItems, deleteItem, clearItems,
    putShopping, getAllShopping, deleteShopping, clearShopping,
    putSetting, getSetting, putEvent, getAllEvents, clearEvents,
    putRecipe, getAllRecipes, getRecipe, deleteRecipe, clearRecipes,
    putNutrition, getAllNutrition, deleteNutrition, clearNutrition, S };
})();
