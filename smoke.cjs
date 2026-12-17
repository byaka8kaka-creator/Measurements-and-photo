const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
 const page=await browser.newPage();
 await page.route('http://localhost/',r=>r.fulfill({path:'Camera.html',contentType:'text/html'})); await page.goto('http://localhost/');
 await page.evaluate(()=>{
   navigator.mediaDevices.getDisplayMedia=async()=>{
     const c=document.createElement('canvas');c.width=640;c.height=400;
     const ctx=c.getContext('2d');
     setInterval(()=>{ctx.fillStyle=window.black?'black':'rgb(200,20,'+Math.floor(Math.random()*80)+')';ctx.fillRect(0,0,640,400)},30);
     const s=c.captureStream(30);
     s.getVideoTracks()[0].getSettings=()=>({displaySurface:'window'});
     return s;
   }
 });
 await page.click('#choose');
 await page.waitForSelector('#shoot:enabled');
 const {x,y,width,height}=await page.locator('video').boundingBox();
 await page.mouse.move(x+width/4,y+height/4);
 await page.mouse.down();await page.mouse.move(x+width*.75,y+height*.75);await page.mouse.up();
 await page.fill('#timer','1');await page.fill('#delay','0,4');
 const start=Date.now();
 const [download]=await Promise.all([page.waitForEvent('download',{timeout:5000}),page.click('#shoot')]);
 assert(Date.now()-start>=1390);
 assert.match(download.suggestedFilename(),/\.jpg$/);
 const img=page.locator('img');
 await img.waitFor();
 assert.deepEqual(await img.evaluate(i=>[i.naturalWidth,i.naturalHeight]),[320,200]);
 await page.click('#shoot');await page.click('#shoot');
 assert.match(await page.innerText('#status'),/отменена/);
 await page.evaluate(()=>window.black=true);
 await page.click('#shoot');
 await page.getByText('Чёрный кадр',{exact:false}).waitFor({timeout:4000});
 console.log('PASS');
 }finally{await browser.close()}
})();
