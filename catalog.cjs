const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
  const page=await browser.newPage();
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
