import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join} from 'node:path';
const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../site/',import.meta.url).pathname;
let server, browser, origin;
before(async()=>{
  origin='https://demo.invalid';
  browser=await chromium.launch({headless:true,...(process.env.CHROME_CHANNEL?{channel:process.env.CHROME_CHANNEL}:{})});
});
after(async()=>{await browser?.close();});
const person={id:'22222222-2222-4222-8222-222222222222',slug:'test-person',name:'Test Person',initials:'TP',color:'#123d2c',raised:0,goal:406};
const session={user:{id:'11111111-1111-4111-8111-111111111111'},access_token:'test-token',refresh_token:'test-refresh',expires_at:9999999999};
async function fixture({account=false,admin=false,open=true,people=[person],delay=0}={}){
  const context=await browser.newContext();const page=await context.newPage();const errors=[];const writes=[];let days=[];
  await context.route(origin+'/**', async route=>{
    const file=new URL(route.request().url()).pathname.slice(1)||'index.html';
    if(!/^[a-zA-Z0-9.-]+$/.test(file)) return route.abort();
    if(file==='core.mjs' && open){
      const code=await readFile(join(root,file),'utf8');
      return route.fulfill({contentType:'text/javascript',body:code.replace('DONATIONS_OPEN = false','DONATIONS_OPEN = true')});
    }
    await route.fulfill({path:join(root,file),contentType:file.endsWith('mjs')?'text/javascript':undefined});
  });
  page.setDefaultTimeout(4000);
  page.on('pageerror',e=>errors.push(e.message));
  if(account) await page.addInitScript(session=>localStorage.setItem('crhs-fundraiser-session',JSON.stringify(session)),session);
  await context.route('https://crhstheatre.ludus.com/**',r=>r.fulfill({status:200,body:'Payment test destination'}));
  await context.route('https://onejynhbuesebccwssuz.supabase.co/**',async r=>{
    const req=r.request();const path=new URL(req.url()).pathname;
    if(delay) await new Promise(resolve=>setTimeout(resolve,delay));
    if(req.method()==='POST' && path.endsWith('/sponsored_days')){
      const day=req.postDataJSON();writes.push(day);days.push({...day,id:days.length+1});
      return r.fulfill({status:201,body:''});
    }
    if(path.endsWith('/signup')){writes.push('signup');return r.fulfill({json:session});}
    if(path.includes('/token'))return r.fulfill({json:session});
    if(path.endsWith('/calendar_admins')) return r.fulfill({json:admin?[{user_id:session.user.id}]:[]});
    if(path.endsWith('/participants'))return r.fulfill({json:people});
    if(path.endsWith('/sponsored_days'))return r.fulfill({json:days});
    return r.fulfill({json:[]});
  });
  return {context,page,errors,writes};
}
test('public reservation updates immediately, keeps calendar open, opens Ludus separately',async()=>{
  const f=await fixture();try {
    await f.page.goto(`${origin}/#/calendar/test-person`);
    const popup=f.page.waitForEvent('popup');
    await f.page.getByRole('button',{name:'February 5, $5 donation',exact:true}).click();
    assert.equal(f.writes.length,0);
    await f.page.getByRole('button',{name:'Confirm student and reserve'}).click();
    const payment=await popup;await payment.waitForURL('https://crhstheatre.ludus.com/fundraisers/8073');
    await f.page.getByRole('button',{name:'February 5, reserved',exact:true}).waitFor();
    assert.equal(await f.page.getByRole('button',{name:'February 5, reserved',exact:true}).isDisabled(),true);
    assert.equal(f.writes.length,1);assert.match(f.page.url(),/#\/calendar\/test-person/);
    assert.match(await f.page.locator('.total').innerText(),/\$5 reserved of \$406/);
    assert.deepEqual(f.errors,[]);
  } finally{await f.context.close();}
});
test('stored markup cannot run in public or admin names',async()=>{
  const injected={...person,name:'<img src=x onerror="window.pwned=1">',initials:'<svg/onload=alert(1)>',color:'red; background:url(https://example.com)'};
  const f=await fixture({account:true,admin:true,people:[injected]});try {
    await f.page.goto(origin);await f.page.locator('.person').waitFor();
    assert.equal(await f.page.locator('#cards img,#cards svg').count(),0);
    await f.page.goto(`${origin}/#/admin`);await f.page.locator('.admin-person').waitFor();
    assert.equal(await f.page.locator('#app img').count(),0);
    assert.equal(await f.page.evaluate(()=>window.pwned),undefined);
    assert.deepEqual(f.errors,[]);
  } finally {await f.context.close();}
});
test('normal dashboard has no payment-edit controls; admin route denies normal account',async()=>{
  const f=await fixture({account:true});try {
    await f.page.goto(`${origin}/#/dashboard`);await f.page.locator('#share-calendar').waitFor();
    assert.equal(await f.page.locator('.days button:not(:disabled)').count(),0);
    assert.equal(await f.page.getByRole('link',{name:'Admin controls'}).count(),0);
    await f.page.goto(`${origin}/#/admin`);
    await f.page.getByText('This account does not have administrator access.').waitFor();
    assert.equal(await f.page.locator('.delete-calendar').count(),0);
    assert.deepEqual(f.errors,[]);
  }finally{await f.context.close();}
});
test('slow page loads cannot overwrite a newer route',async()=>{
  const f=await fixture({delay:180});try {
    await f.page.goto(origin);await f.page.getByRole('link',{name:'Create a calendar',exact:true}).click();
    await f.page.locator('#auth-form').waitFor();await new Promise(r=>setTimeout(r,600));
    assert.equal(await f.page.locator('#auth-form').count(),1);assert.deepEqual(f.errors,[]);
  }finally{await f.context.close();}
});
test('mobile layout fits and honors reduced motion',async()=>{
  const f=await fixture();try {
    await f.page.setViewportSize({width:375,height:812});await f.page.emulateMedia({reducedMotion:'reduce'});
    await f.page.goto(`${origin}/#/calendar/test-person`);await f.page.locator('.calendar').waitFor();
    assert.equal(await f.page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
    assert.equal(await f.page.locator('.days button').first().evaluate(e=>getComputedStyle(e).transitionDuration),'0s');
    if(process.env.SCREENSHOT_PATH) await f.page.screenshot({path:process.env.SCREENSHOT_PATH,fullPage:true});
    assert.deepEqual(f.errors,[]);
  }finally{await f.context.close();}
});
test('login and registration are separate and password visibility is optional',async()=>{
 const f=await fixture();try{
  await f.page.goto(origin);
  await f.page.getByRole('link',{name:'Sign in',exact:true}).click();
  await f.page.getByRole('button',{name:'Sign in securely'}).waitFor();
  await f.page.getByLabel('Show password').check();
  assert.equal(await f.page.locator('#password').getAttribute('type'),'text');
  await f.page.goto(origin);
  await f.page.getByRole('link',{name:'Create a calendar',exact:true}).click();
  await f.page.getByRole('button',{name:'Create my account'}).waitFor();
  assert.equal(await f.page.locator('#password').getAttribute('autocomplete'),'new-password');
  assert.deepEqual(f.writes,[]);
 }finally{await f.context.close()}
});

test('private Ludus campaign accepts student reservations without opening payment',async()=>{
 const f=await fixture({open:false});try{
  await f.page.goto(origin+'/#/calendar/test-person');
  await f.page.locator('.calendar').waitFor();
  assert.equal(await f.page.locator('.days button:enabled').count(),28);
  await f.page.locator('[data-day="6"]').click();
  await f.page.getByRole('button',{name:'Cancel'}).click();
  assert.equal(f.writes.length,0);
  await f.page.locator('[data-day="6"]').click();
  await f.page.getByRole('button',{name:'Confirm student and reserve'}).click();
  await f.page.getByText(/No payment has been taken/).waitFor();
  assert.equal(f.context.pages().length,1);
  assert.equal(f.writes[0].participant_id,person.id);
  assert.equal(await f.page.locator('a[href*="ludus.com"]').count(),0);
  assert.equal(f.writes.length,1);
 }finally{await f.context.close()}
});

test('share, email and copy link point to the public calendar from both views',async()=>{
 const f=await fixture({account:true,people:[{...person,name:"Jo & Pat"}]});
 try{
  await f.page.addInitScript(()=>{
   Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{window.shareData=data}});
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copied=text}}});
  });
  const url=origin+'/#/calendar/test-person';
  for(const path of ['/#/dashboard','/#/calendar/test-person']){
   await f.page.goto(origin+path);
   await f.page.locator('[data-share]').click();
   const message=await f.page.evaluate(()=>window.shareData.text);
   assert(message.endsWith('\n'+url));
   const mail=new URL(await f.page.locator('a[href^="mailto:"]').getAttribute('href'));
   assert.equal(mail.searchParams.get('body').replaceAll('\r',''),message);
   await f.page.locator('[data-copy]').click();
   assert.equal(await f.page.evaluate(()=>window.copied),url);
   await f.page.evaluate(()=>{delete navigator.share});
   await f.page.locator('[data-share]').click();
   assert.equal(await f.page.evaluate(()=>window.copied),message);
   await f.page.goto(origin+'/?reset=share');
  }
  assert.deepEqual(f.errors,[]);
 }finally{await f.context.close()}
});
test('phone, Duo, tablet and desktop layouts survive rotation and fit all seven columns',async()=>{
 const f=await fixture({account:true,admin:true});
 try{
  const sizes=[[320,568],[375,667],[390,844],[430,932],[540,720],[720,1114],[768,1024],[820,1180],[1024,1366],[1440,900]];
  for(const [path,selector] of [['/','#cards .person'],['/#/calendar/test-person','.personal .calendar'],['/#/dashboard','#dashboard-content .calendar'],['/#/admin','.admin-person']]){
   await f.page.goto(origin+path);
   await f.page.locator(selector).first().waitFor();
   for(const pair of sizes)for(const [width,height] of [pair,[...pair].reverse()]){
    await f.page.setViewportSize({width,height});
    const check=await f.page.evaluate(()=>{
      const days=Array.from(document.querySelectorAll('.days button'));
      return {overflow:document.documentElement.scrollWidth-innerWidth,columns:days.length?new Set(days.map(d=>Math.round(d.getBoundingClientRect().left))).size:7,small:days.some(d=>d.getBoundingClientRect().height<40)};
    });
    assert(check.overflow<=1 && check.columns===7&&!check.small,JSON.stringify({path,width,height,check}));
   }
  }
  assert.deepEqual(f.errors,[]);
 }finally{await f.context.close()}
});
test('single-page Letter and A4 calendar printouts from student and donor views',async()=>{
 const f=await fixture({account:true});
 try{
  for(const path of ['/#/dashboard','/#/calendar/test-person']){
   await f.page.goto(origin+path);
   await f.page.locator('.calendar').waitFor();
   await f.page.emulateMedia({media:'print'});
   assert.equal(await f.page.locator('.print-intro:visible').count(),1);
   assert.equal(await f.page.locator('.days button:visible').count(),28);
   assert.equal(await f.page.locator('.sharebar:visible').count(),0);
   for(const format of ['Letter','A4'])for(const landscape of [false,true]){
    const pdf=await f.page.pdf({format,landscape});
    assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,1,path+' '+format+' '+landscape);
   }
   await f.page.emulateMedia({media:'screen'});
  }
 }finally{await f.context.close()}
});
