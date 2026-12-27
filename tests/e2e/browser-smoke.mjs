import assert from 'node:assert/strict';
import { chromium } from 'playwright';

// Intentionally requires an isolated, empty dev registry. Never target production.
const target = new URL(process.env.GLASSES_BROWSER_URL || 'http://127.0.0.1:5173');
if (target.protocol !== 'http:' || target.hostname !== '127.0.0.1' || target.username || target.password) {
  throw new Error('Browser smoke only targets isolated localhost development.');
}
const browser = await chromium.launch({
  headless: true,
  ...(process.env.BROWSER_EXE ? { executablePath: process.env.BROWSER_EXE } : {}),
  args: ['--no-sandbox','--disable-dev-shm-usage'],
});
const pageErrors = [];
try {
  const page = await browser.newPage({ viewport: {width: 1440, height: 900} });
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(target.href);
  await page.getByRole('heading',{name:'應用程式'}).waitFor();
  await page.getByRole('link',{name:/新增應用/}).click();
  await page.getByLabel(/應用 ID/).fill('knowledge');
  await page.getByLabel(/應用名稱/).fill('Knowledge smoke');
  await page.getByLabel(/應用入口/).fill('https://apps.example.com/knowledge');
  await page.getByLabel('文字顯示').check();
  await page.getByRole('button',{name:'建立草稿'}).click();
  await page.getByRole('heading',{name:'Knowledge smoke'}).waitFor();
  if (process.env.GLASSES_SCREENSHOT_DIR) await page.screenshot({path:`${process.env.GLASSES_SCREENSHOT_DIR}/desktop-detail.png`,fullPage:true});
  await page.getByRole('button',{name:'上架應用'}).click();
  await page.getByRole('button',{name:'確認上架'}).click();
  await page.getByText('已上架應用。',{exact:true}).waitFor();
  assert(await page.getByLabel(/應用入口/).isDisabled());
  await page.getByLabel(/應用名稱/).fill('Renamed smoke');
  assert(await page.getByRole('button',{name:'下架應用'}).isDisabled());
  await page.getByRole('button',{name:'儲存變更'}).click();
  await page.getByRole('heading',{name:'Renamed smoke'}).waitFor();
  await page.getByLabel(/應用名稱/).fill('  Renamed smoke  ');
  await page.getByRole('button',{name:'儲存變更'}).click();
  await page.waitForFunction(()=>document.querySelector('input[maxlength="100"]').value==='Renamed smoke');
  assert(!(await page.getByRole('button',{name:'下架應用'}).isDisabled()));
  await page.getByRole('button',{name:'下架應用'}).click();
  await page.getByRole('button',{name:'確認下架'}).click();
  await page.getByText('已下架應用。',{exact:true}).waitFor();
  assert(!(await page.getByLabel(/應用入口/).isDisabled()));
  await page.getByRole('link',{name:'應用程式',exact:true}).first().click();
  await page.getByRole('heading',{name:'應用程式'}).waitFor();
  await page.getByText('Renamed smoke',{exact:true}).waitFor();
  await page.getByLabel('搜尋應用').fill('renamed');
  await page.getByRole('button',{name:'搜尋',exact:true}).click();
  await page.getByText('共 1 筆',{exact:true}).waitFor();
  if (process.env.GLASSES_SCREENSHOT_DIR) {
    await page.screenshot({path:`${process.env.GLASSES_SCREENSHOT_DIR}/desktop-apps.png`,fullPage:true});
  }
  await page.setViewportSize({width:390,height:844});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'mobile document should not overflow outside table scroller');
  if (process.env.GLASSES_SCREENSHOT_DIR) {
    await page.screenshot({path:`${process.env.GLASSES_SCREENSHOT_DIR}/mobile-apps.png`,fullPage:true});
  }
  assert.deepEqual(pageErrors,[]);
  console.log('PASS: Chromium create draft, publish, edit, unsaved guard, unpublish, list/search, mobile width, zero page errors');
} finally { await browser.close(); }
