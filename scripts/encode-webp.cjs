// 仅转码，不改变原图尺寸。PNG 源文件保留在原始提交中。
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('../node_modules/browser-tests/node_modules/playwright-core');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true});
 try{
 const tab=await browser.newPage();
 let before=0,after=0,count=0;
 for(const folder of ['app','items','recipes']){
 const dir=path.resolve(__dirname,'../assets',folder);
 for(const file of fs.readdirSync(dir).filter(n=>n.endsWith('.png')&&!n.startsWith('icon-'))){
 const src=fs.readFileSync(path.join(dir,file));
 const result=await tab.evaluate(async data=>{
 const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
 const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
 canvas.getContext('2d').drawImage(img,0,0);
 const url=canvas.toDataURL('image/webp',0.86);
 const check=new Image();check.src=url;await check.decode();
 if(!url.startsWith('data:image/webp;')||img.width!==check.width||img.height!==check.height)throw Error('编码校验失败');
 return url.split(',')[1];
 },src.toString('base64'));
 const out=Buffer.from(result,'base64');
 fs.writeFileSync(path.join(dir,file.slice(0,-4)+'.webp'),out,{flag:'wx'});
 before+=src.length;after+=out.length;count++;
 }}
 console.log({before,after,count});
 }finally{await browser.close()}
})();