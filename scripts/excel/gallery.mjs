import fs from 'node:fs/promises'
import {createRequire} from 'node:module'
const {chromium}=createRequire(import.meta.url)('../../node_modules/browser-tests/node_modules/playwright-core')
export async function galleryRows(arts){
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try {
  const page=await browser.newPage()
  const files={}
  const data=[]
  for(const a of arts){
   const path=a.recipeSheet?'recipes/dish-'+a.recipeSheet+'.webp':'items/'+a.sheet+'.'+(a.ext||'webp')
   if(!files[path])files[path]='data:image/'+(path.endsWith('.svg')?'svg+xml':'webp')+';base64,'+(await fs.readFile('assets/'+path)).toString('base64')
   data.push({path,grid:a.single?1:a.grid||5,index:a.index||0,sheet:a.sheet})
  }
  return await page.evaluate(async ({files,data})=>{
   const offset={veg:[3,28,53,76,100],fruit:[2,27,52,76,100],care:[2,29,54,78,100],tools:[3,29,54,78,100],protein:[0,25,50,75,100],wardrobe:[0,26,52,76,100]}
   const images={},result=[]
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
   canvas.width=60;canvas.height=60
   for(const {path,grid,index,sheet} of data){
    if(!images[path]){
     const img=new Image();img.src=files[path];await img.decode();images[path]=img
    }
    const im=images[path],w=im.naturalWidth/grid,h=im.naturalHeight/grid
    const r=Math.floor(index/grid),y=grid===5?(offset[sheet]||[1.4,26.4,51,75.8,100])[r]/25:r
    const scale=56/Math.max(w,h)
    ctx.fillStyle='white';ctx.fillRect(0,0,60,60);ctx.imageSmoothingQuality='high'
    ctx.drawImage(im,index%grid*w,y*h,w,h,30-w*scale/2,30-h*scale/2,w*scale,h*scale)
    result.push(canvas.toDataURL('image/jpeg',.78))
   }
   return result
  },{files,data})
 }finally{await browser.close()}
}
