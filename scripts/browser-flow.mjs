import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

export async function exercise({origin,username,password}) {
  const browser=await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
  const errors=[];
  try {
    const context=await browser.newContext({reducedMotion:'reduce',timezoneId:'Europe/London'});
    const admin=await context.newPage();
    const visitor=await context.newPage();
    for(const page of [admin,visitor]){
      page.setDefaultTimeout(10000);
      page.on('pageerror',err=>errors.push(err.message));
      page.on('console',msg=>{if(msg.type()==='error' && !msg.text().includes('WebGL')) errors.push(msg.text().slice(0,150));});
    }
    await visitor.setViewportSize({width:390,height:844});
    await admin.goto(origin+'/api/studio');
    await admin.fill('#login [name="username"]',username);
    await admin.fill('#login [name="password"]',password);
    await admin.click('#login button');
    await admin.waitForSelector('#entries > *');
    const entry=async(type,title) => {
      await admin.click('#create');
      await admin.selectOption('#edit [name=type]',type);
      await admin.fill('#edit [name=title]',title);
      await admin.fill('#edit [name=summary]','Test summary');
      await admin.fill('#edit [name=body]','First paragraph.\n\n## Details\n\nHow to get started.');
    };
    await entry('report','Research notebook');
    await admin.fill('#edit [name=link]','https://example.org/report');
    await admin.click('#preview');
    assert.equal(await admin.textContent('#sample h2'),'Details');
    await admin.click('#proof button');
    await admin.click('#draft');
    await admin.waitForSelector('#entries .fc-item');
    await visitor.goto(origin+'/club.html?type=report');
    await visitor.waitForSelector('#loading',{state:'hidden'});
    assert.equal(await visitor.locator('#feed .fc-card').count(),0);
    await admin.click('#entries button:has-text("Edit")');
    await admin.click('#publish');
    await admin.waitForSelector('#entries a');
    await visitor.reload();
    await visitor.click('#feed a');
    await visitor.waitForSelector('#reader h1');
    assert.equal(await visitor.textContent('#reader h1'),'Research notebook');
    assert.equal(await visitor.getAttribute('#reader a','href'),'https://example.org/report');
    console.log('✓ Draft, preview, visibility, publication, report link');
    await entry('event','Quant workshop');
    await admin.fill('#edit [name=startsAt]','2035-01-12T14:45');
    await admin.fill('#edit [name=capacity]','1');
    await admin.fill('#edit [name=venue]','Lecture hall');
    await admin.check('#edit [name=registrationOpen]');
    await admin.click('#publish');
    await admin.waitForSelector('#entries button:has-text("Attendance")');
    await visitor.goto(origin+'/club.html?type=event');
    await visitor.click('#feed a');
    await visitor.waitForSelector('#join:visible');
    assert.match(await visitor.textContent('#where'),/2:45\s?pm IST/i);
    await visitor.fill('#join [name=name]','Test Student');
    await visitor.fill('#join [name=email]','student@example.org');
    await visitor.click('#join button');
    await visitor.waitForSelector('#status:has-text("registered")');
    await visitor.reload();
    await visitor.waitForSelector('#status:has-text("Fully booked")');
    assert.equal(await visitor.isVisible('#join'),false);
    assert.ok(await visitor.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await admin.click('#entries button:has-text("Attendance")');
    await admin.click('#guests button');
    await admin.waitForSelector('#guests button:has-text("Undo")');
    await admin.click('#done');
    await admin.click('#entries button:has-text("Attendance")');
    await admin.waitForSelector('#guests button:has-text("Undo")');
    await admin.click('#guests button');
    await admin.waitForSelector('#guests button:has-text("Check in")');
    await admin.click('#done');
    await admin.click('#logout');
    await admin.waitForSelector('#gate');
    console.log('✓ IST conversion, mobile registration, full capacity, check-in, undo, logout');
    await visitor.goto(origin+'/');
    await visitor.waitForSelector('#club-latest a.fc-card');
    assert.equal(await visitor.locator('#club-latest a.fc-card').count(),2);
    console.log('✓ Published cards visible on the landing page');
    assert.deepEqual(errors,[]);
  } catch(err) {
    console.error('Browser errors',errors);
    for (const page of browser.contexts()[0]?.pages()??[]) {
      console.error(page.url(),await page.locator('#notice,#result,#api-message').allTextContents());
    }
    throw err;
  } finally { await browser.close(); }
}
