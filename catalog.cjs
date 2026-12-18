const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
  const page=await browser.newPage();
 await page.route('http://localhost/vendor/*.js',r=>r.fulfill({path:new URL(r.request().url()).pathname.slice(1),contentType:'application/javascript'}));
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
  await page.click('#browse');
  await page.waitForSelector('#rows input');
  await page.locator('#rows input').first().check();
  await page.click('#later');await page.locator('#rows input').last().check();
  await page.click('#export');
  await page.locator('#fields8 input').nth(9).check();
  await page.getByLabel('Миниатюры').check();
  await page.getByLabel('Имена файлов').check();
  await page.selectOption('#naming','custom');
  await page.fill('#pattern','Тест: /{Параметр}');
  async function download(){
    const [file]=await Promise.all([page.waitForEvent('download'),page.click('#runExport')]);
    return require('fs').readFileSync(await file.path());
  }
  const {unzipSync}=require('./vendor/fflate.js');
  const files=unzipSync(await download());
  assert.equal(Object.keys(files).length,7);
  const bytes=files['Measurements.xlsx'];
  const parts=unzipSync(bytes);
  assert.equal(Object.keys(parts).filter(k=>k.startsWith('xl/media/')&&!k.endsWith('/')).length,6);
  const sheet=XLSX.read(bytes).Sheets['Замеры'];
  assert.equal(sheet.A3.v,code);
  assert.equal(sheet.D3.v,123.5);
  assert.equal(sheet.J3.v,74.1);
  for(const row of [2,3])for(const col of ['N','O','P']){
    const name=decodeURIComponent(sheet[col+row].l.Target);
    assert(files[name],name);
  }
  await page.uncheck('#pictures');await page.uncheck('#bundle');
  await page.uncheck('#fields8 label:last-child input');
  await page.selectOption('#scope','filter');
  const excel=XLSX.read(await download()).Sheets['Замеры'];
  assert.equal(excel.A28.v,code);
  assert(await page.evaluate(()=>productTransaction('0000000000001').then(p=>dateKey(p.savedAt)==='2020-01-01')));
  await page.click('#leaveExport');
  await page.check('#unlinked');
  assert.match(await page.innerText('#matches'),/26/);
  await page.click('#catalog summary');
  await page.selectOption('#listKey','Артикул');
  await page.setInputFiles('#listFile','Example.xlsx');
  await page.selectOption('#listKey','ШК');
  await page.click('#markList');
  await page.waitForFunction(()=>document.querySelector('#listResult').textContent.includes('Не найдено'));
  assert.match(await page.innerText('#listResult'),/Не найдено значений · 2/);
  const list=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(list,XLSX.utils.aoa_to_sheet([['Артикул'],['ax-01']]),'Лист');
  await page.selectOption('#listKey','Артикул');
  await page.setInputFiles('#listFile',{name:'sku.xlsx',mimeType:'application/octet-stream',buffer:Buffer.from(XLSX.write(list,{type:'buffer',bookType:'xlsx'}))});
  await page.click('#markList');
  await page.waitForFunction(()=>document.querySelector('#listResult').textContent.includes('Отмечено товаров · 1'));
  await page.click('#export');await page.uncheck('#book');await page.check('#pictures');
  assert.equal(Object.keys(unzipSync(await download())).length,3);
  console.log('PASS catalog');
 }finally{await browser.close()}
})();
