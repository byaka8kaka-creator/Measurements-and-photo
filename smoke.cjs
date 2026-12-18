const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
 const page=await browser.newPage();
 await page.route('http://localhost/vendor/*.js',r=>r.fulfill({path:new URL(r.request().url()).pathname.slice(1),contentType:'application/javascript'}));
 await page.route('http://localhost/vendor/xlsx.full.min.js',r=>r.fulfill({path:'vendor/xlsx.full.min.js',contentType:'application/javascript'}));
 await page.route('http://localhost/',r=>r.fulfill({path:'Camera.html',contentType:'text/html'})); await page.goto('http://localhost/');
 await page.addInitScript(()=>{
   window.tones=[];const original=OscillatorNode.prototype.start;OscillatorNode.prototype.start=function(...args){window.tones.push(this.frequency.value);return original.apply(this,args)};
   navigator.mediaDevices.getDisplayMedia=async()=>{
     const c=document.createElement('canvas');c.width=640;c.height=400;
     const ctx=c.getContext('2d');
     setInterval(()=>{ctx.fillStyle=window.black?'black':window.color||'rgb(200,20,'+Math.floor(Math.random()*80)+')';ctx.fillRect(0,0,640,400)},30);
     const s=c.captureStream(30);
     s.getVideoTracks()[0].getSettings=()=>({displaySurface:'window'});
     return s;
   }
 });
 await page.click('#settings');await page.fill('#editdelay','31');await page.click('#apply');
 assert.match(await page.innerText('#error'),/Таймер/);
 await page.fill('#editdelay','2,5');await page.selectOption('#unit','см');await page.uncheck('#tick');await page.click('#apply');
 await page.reload();assert.match(await page.innerText('#summary'),/2,5 с.*см.*3.4/);
 async function enter(text,invalid=false){
   assert(await page.evaluate(()=>document.activeElement.id==='value'));
   await page.keyboard.type(text);
   await page.keyboard.press('Enter');
   assert.equal(Boolean(await page.innerText('#invalid')),invalid,text);
 }
 await page.click('#practice');
 for(const code of ['123456789012','12345678901234','123456789012A','123456789012 '])await enter(code,true);
 await enter('0001234567890');
 await page.waitForSelector('#entry:not([inert])');
 assert.match(await page.innerText('#progress'),/0001234567890/);
 for(const size of ['0','-2','1.235','1,2,3','0001234567890'])await enter(size,true);
 await enter('12,05');await enter('0.01');await enter('30');
 assert.deepEqual(await page.locator('#values strong').allTextContents(),['12,05 см','0,01 см','30 см']);
 await page.click('#prev');await enter('31');
 assert.match(await page.innerText('#values'),/31 см/);
 await page.click('#next');assert.equal(await page.inputValue('#value'),'');
 await page.click('#quit');
 await page.click('#settings');await page.selectOption('#unit','мм');await page.click('#apply');
 await page.click('#practice');await enter('1234567890123');
 await enter('1,5',true);await enter('0',true);
 await enter('10');await enter('20');await enter('30');
 assert.deepEqual(await page.locator('#values strong').allTextContents(),['10 мм','20 мм','30 мм']);
 await page.click('#quit');
 await page.evaluate(()=>window.tones=[]);
 await page.click('#open');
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
 const img=page.locator('#result img');
 await img.waitFor();
 assert.deepEqual(await img.evaluate(i=>[i.naturalWidth,i.naturalHeight]),[320,200]);
 await page.waitForFunction(()=>window.tones.includes(1400));
 await page.click('#shoot');await page.click('#shoot');
 assert.match(await page.innerText('#status'),/отменена/);
 await page.evaluate(()=>window.black=true);
 await page.click('#shoot');
 await page.getByText('Чёрный кадр',{exact:false}).waitFor({timeout:4000});
 const tones=await page.evaluate(()=>window.tones);assert(tones.includes(880)&&tones.includes(260)&&!tones.includes(480));
 await page.click('#back');await page.click('#scan');
 await enter('0001234567890');
 await page.waitForSelector('#entry:not([inert])');
 await enter('10');
 await page.waitForSelector('#value:enabled',{timeout:3500});
 assert.match(await page.innerText('#invalid'),/Чёрный/);
 await page.evaluate(()=>{window.black=false;window.color='red'});
 await page.fill('#value','10');await page.click('#next');await page.click('#quit');
 assert.match(await page.innerText('#invalid'),/отменена/);
 for(const size of ['10','20','30']){
   await page.fill('#value',size);
   await page.keyboard.press('Enter');
   await page.waitForSelector('#next:enabled',{timeout:4000});
 }
 const images=()=>page.locator('#values img').evaluateAll(nodes=>nodes.map(i=>i.src));
 const before=await images();assert.equal(before.length,3);
 await page.locator('#values button').nth(1).click();
 await page.evaluate(()=>window.color='blue');
 await enter('25');
 await page.waitForSelector('.review',{timeout:4000});
 const after=await images();
 assert.notEqual(before[1],after[1]);
 assert.equal(before[0],after[0]);assert.equal(before[2],after[2]);
 assert.match(await page.innerText('#values'),/25 мм/);
 await page.locator('#values img').first().click();await page.click('#zoom button');
 const [file]=await Promise.all([page.waitForEvent('download'),page.locator('#values a').nth(1).click()]);
 assert.match(file.suggestedFilename(),/^0001234567890_Высота_/);
 const code='0001234567890';
 const stored=()=>page.evaluate(code=>productTransaction(code),code);
 await page.click('#next');
 await page.getByText('Сохранено · '+code).waitFor({timeout:4000});
 await page.reload();
 await page.click('#lookup');await page.fill('#lookupCode',code);await page.click('#find');
 await page.waitForSelector('#found img',{timeout:3000});
 assert.deepEqual(await page.locator('#found img').evaluateAll(nodes=>nodes.map(i=>i.src)),after);
 const old=await stored();
 assert.deepEqual(old.sizes,['10','25','30']);
 await page.click('#archive button:text("Закрыть")');
 await page.click('#settings');await page.check('#auto');await page.click('#apply');
 await page.click('#open');await page.click('#choose');await page.waitForSelector('#shoot:enabled');
 await page.click('#back');await page.click('#scan');
 async function duplicate(answer){
   await page.fill('#value',code);await page.keyboard.press('Enter');
   await page.click('#duplicate button[value="'+answer+'"]');
   await page.waitForSelector('#entry:not([inert])');
 }
 await duplicate('no');assert.equal(await page.inputValue('#value'),'');
 await duplicate('yes');await page.fill('#value','50');await page.click('#next');
 await page.waitForSelector('#next:enabled');await page.click('#quit');
 assert.equal((await stored()).revision,old.revision);
 await page.click('#scan');await duplicate('yes');
 await page.evaluate(()=>{
   const put=IDBObjectStore.prototype.put;
   IDBObjectStore.prototype.put=function(...args){
     IDBObjectStore.prototype.put=put;
     const req=put.apply(this,args);this.transaction.abort();return req;
   };
 });
 for(const size of ['40','50','60']){
   await page.fill('#value',size);await page.keyboard.press('Enter');
   await page.waitForSelector('#next:enabled',{timeout:4000});
 }
 await page.getByText(/Товар не сохранён/).waitFor({timeout:3000});
 assert.deepEqual(await stored(),old);
 await page.click('#next');await page.getByText('Сохранено · '+code).waitFor({timeout:3000});
 assert.deepEqual((await stored()).sizes,['40','50','60']);
 const firstRevision=(await stored()).revision;
 await duplicate('yes');
 for(const size of ['70','80','90']){
   await page.fill('#value',size);await page.keyboard.press('Enter');
   await page.waitForSelector('#next:enabled',{timeout:4000});
 }
 await page.getByText('Сохранено · '+code).waitFor({timeout:3000});
 const latest=await stored();
 assert.deepEqual(latest.sizes,['70','80','90']);
 assert.notEqual(latest.revision,firstRevision);
 const stale=await page.evaluate(async ({code,firstRevision})=>{
   try{await productTransaction(code,{barcode:code},firstRevision);return false}
   catch(e){return e.message.includes('другой вкладке')}
 },{code,firstRevision});
 assert(stale);
 assert.deepEqual(await stored(),latest);
 console.log('PASS');
 }finally{await browser.close()}
})();
