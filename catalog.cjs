const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
  const page=await browser.newPage();
 await page.route('http://localhost/vendor/xlsx.full.min.js',r=>r.fulfill({path:'vendor/xlsx.full.min.js',contentType:'application/javascript'}));
  page.setDefaultTimeout(5000);
  await page.route('http://localhost/',r=>r.fulfill({path:'Camera.html',contentType:'text/html'}));
  await page.route('http://localhost/old',r=>r.fulfill({contentType:'text/html',body:'<title>0.5</title>'}));
  await page.goto('http://localhost/old');
  await page.evaluate(()=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('MeasurementsAndPhoto',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('products',{keyPath:'barcode'});
    req.onsuccess=()=>{
      const db=req.result;
      const tx=db.transaction('products','readwrite');
      const url=document.createElement('canvas').toDataURL('image/jpeg');
      for(let i=1;i<=27;i++){
        const savedAt=i===27?new Date():new Date(2020,0,i,23,59);
        tx.objectStore('products').put({barcode:String(i).padStart(13,'0'),unit:i===1?'см':'мм',sizes:['1','2','3'],savedAt,revision:'old',photos:[1,2,3].map(stamp=>({url,stamp}))});
      }
      tx.oncomplete=()=>{db.close();resolve()};
      tx.onabort=()=>reject(tx.error);
    };
  }));
  await page.goto('http://localhost/');
  await page.waitForFunction(()=>document.querySelector('#stats').innerText.includes('27'));
  assert.match(await page.innerText('#stats'),/· 1 .*27/);
  const code='0000000000001';
  const original=await page.evaluate(code=>productTransaction(code),code);
  const XLSX=require('./vendor/xlsx.full.min.js');
  async function load(type,rows){
    const book=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(rows),'Товары');
    const buffer=XLSX.write(book,{type:'buffer',bookType:type});
    await page.setInputFiles('#excel',{name:'Test.'+type,mimeType:'application/octet-stream',buffer:Buffer.from(buffer)});
    await page.waitForSelector('#preview tr');
  }
  await page.click('#importLinks');
  await load('xls',[['Артикул','Наименование','ШК'],['AX-01','Крем',code],['AX-01','Крем',code],['XX','Ошибка','123'],['AA','','1234567890123'],['BB','','1234567890123']]);
  assert.match(await page.innerText('#report'),/Дубликат 1.*Ошибка ШК 1.*Конфликт в файле 2/);
  assert.equal(await page.evaluate(()=>links.size),0);
  await page.click('#commitLinks');
  await page.waitForFunction(()=>links.size===1);
  await load('xlsx',[['ШК','Артикул'],[code,'AX-01'],[4601234567893,'AX-01']]);
  assert.match(await page.innerText('#report'),/Без изменений 1/);
  await page.click('#commitLinks');
  await page.waitForFunction(()=>links.size===2);
  await load('xlsx',[['ШК','Артикул'],['4601234567893','B']]);
  assert(await page.isDisabled('#commitLinks'));
  await page.check('#replaceSku');await page.click('#commitLinks');
  await page.waitForFunction(()=>links.get('4601234567893').sku==='B');
  await page.reload();
  await page.click('#browse');
  await page.waitForSelector('#rows button');
  for(const term of ['ax-01','КРЕМ']){
    await page.fill('#query',term);
    assert.equal(await page.locator('#rows tr').count(),1);
    assert.match(await page.innerText('#rows'),/Крем/);
  }
  assert.deepEqual(await page.evaluate(code=>productTransaction(code),code),original);
  await page.click('#catalog button:text("Закрыть")');
  await page.click('#browse');
  await page.waitForSelector('#rows button');
  assert.equal(await page.locator('#rows tr').count(),25);
  await page.click('#later');assert.equal(await page.locator('#rows tr').count(),2);
  await page.fill('#query','0000000000001');
  assert.equal(await page.locator('#rows tr').count(),1);
  await page.click('#clearFilters');
  await page.fill('#since','2020-01-01');await page.fill('#until','2020-01-01');
  assert.equal(await page.locator('#rows tr').count(),1);
  await page.click('#rows button');
  const originals=await page.evaluate(()=>productTransaction('0000000000001').then(p=>p.photos));
  await page.click('#edit');
  const first=page.locator('#fields input').first();
  await first.fill('1.234');await page.click('#correction .primary');
  assert.match(await page.innerText('#editError'),/сотых/);
  await first.fill('12.35');await page.click('#correction .primary');
  await page.waitForSelector('#editor',{state:'hidden'});
  assert.match(await page.innerText('#rows'),/12,35/);
  await page.reload();
  const record=await page.evaluate(()=>productTransaction('0000000000001'));
  assert.deepEqual(record.sizes,['12,35','2','3']);
  assert.deepEqual(record.photos,originals);
  assert(await page.evaluate(()=>productTransaction('0000000000001').then(p=>dateKey(p.savedAt)==='2020-01-01')));
  console.log('PASS catalog');
 }finally{await browser.close()}
})();
