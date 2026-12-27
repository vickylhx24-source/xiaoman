const {chromium}=require('../node_modules/browser-tests/node_modules/playwright-core');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const p=await browser.newPage({viewport:{width:360,height:760},isMobile:true,hasTouch:true,serviceWorkers:'block'});
    const errors=[];
    p.on('pageerror',err=>errors.push(err.message));
    p.setDefaultTimeout(10000);
    await p.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
    await p.waitForSelector('#home-plan button');
    const loc='卧室-储物架-第3层-白色大收纳盒-透明整理袋-左边夹层-最里面的小盒子';
    await p.evaluate(async location=>{
      const photo='data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
      await DB.commit(Array.from({length:1000},(_,i)=>({store:'items',add:{
        id:'sample-'+i,name:'测试苹果'+i,quantity:1,category:'水果',unit:'个',location,photo:i<2?photo:''}})),false);
    },loc);
    await p.reload(); await p.waitForSelector('#home-plan button');
    await p.waitForSelector('#home-plan button');
    await p.click('.nav-btn[data-view=items]');
    const cards=p.locator('#items-list .card');
    assert.equal(await cards.count(),24);
    await p.click('[data-style=compact]');
    assert(await cards.first().getByText(loc,{exact:true}).isVisible());
    assert(await cards.first().evaluate(c=>c.scrollWidth<=c.clientWidth+1));
    await p.click('#batch-tools summary');
    await p.click('#batch-all');
    assert.match(await p.textContent('#batch-count'),/1000 \/ 1000/);
    await p.click('.more-stock');
    assert.equal(await cards.count(),48);
    assert.equal(await p.locator('.batch-check:checked').count(),48);
    await p.locator('.batch-check').last().uncheck();
    await p.fill('#batch-brand','抽检');
    await p.click('#batch-update');
    await p.waitForFunction(async()=>(await DB.getAllItems()).filter(i=>i.brand==='抽检').length===999);
    await p.waitForSelector('#batch-count:has-text("已选 0 / 1000")');
    assert.equal(await cards.count(),48);
    await p.click('#batch-tools summary');
    await cards.last().locator('button.name').click();
    await p.click('#item-form [type=submit]');
    await p.waitForSelector('#sheet-item',{state:'hidden'});
    assert.equal(await cards.count(),48);
    await p.reload(); await p.waitForSelector('#home-plan button');
    await p.click('.nav-btn[data-view=items]');
    await p.waitForSelector('#items-list[data-style=compact]');
    await p.fill('#search-q','测试苹果999');
    assert.equal(await cards.count(),1);
    await p.click('.nav-btn[data-view=me]');
    await p.click('#data-check summary');
    await p.waitForSelector('#data-report summary:has-text("照片相同")');
    await p.click('#fab-add');
    await p.fill('#item-name','优酷会员卡');
    assert(await p.isHidden('#pack-panel'));
    await p.click('#show-item-options');
    assert(await p.isVisible('#pack-panel'));
    await p.keyboard.press('Escape');
    await p.waitForSelector('#sheet-item',{state:'hidden'});
    await p.evaluate(async()=>{
      const c=document.createElement('canvas');c.width=2400;c.height=1800;
      const ctx=c.getContext('2d'),im=ctx.createImageData(c.width,c.height);
      for(let i=0;i<im.data.length;i+=4){im.data[i]=Math.random()*255;im.data[i+3]=255;}
      ctx.putImageData(im,0,0);
      const dt=new DataTransfer();
      dt.items.add(new File([await new Promise(resolve=>c.toBlob(resolve))],'sample.png',{type:'image/png'}));
      const input=document.querySelector('#file-photo');input.files=dt.files;input.dispatchEvent(new Event('change'));
    });
    await p.waitForSelector('#sheet-item.show');
    const size=await p.evaluate(()=>atob(document.querySelector('#item-form').dataset.photo.split(',')[1]).length);
    assert(size<=102400&&size>0);
    assert.deepEqual(errors,[]);
    console.log('1000 批、全选与取消、长位置、搜索、动态表单、重复图片、照片压缩通过',size);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
