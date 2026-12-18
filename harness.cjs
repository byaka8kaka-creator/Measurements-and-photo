const {spawn}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {once}=require('node:events');
module.exports=async function start(page){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'Замеры '));
  const child=spawn(process.env.APP||'./measurements',['-dir',dir],{stdio:['ignore','pipe','inherit']});
  process.on('exit',()=>child.kill());
  const [url]=await once(child.stdout,'data');
  await page.goto(url.toString().trim());
  await page.waitForSelector('main:not([inert])');
  return dir;
};
