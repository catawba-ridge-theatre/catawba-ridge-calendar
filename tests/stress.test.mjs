import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {activeRound,createApi} from '../site/core.mjs';
const source=readFileSync(new URL('../site/app.js',import.meta.url),'utf8');
const groupDays=Function(source.slice(source.indexOf('function groupDays'),source.indexOf('function sharing'))+';return groupDays')();
test('10,000 students with 280,000 reservations',()=>{
 const data=Array.from({length:280000},(_,i)=>({participant_id:i%10000,round:1,day:1+Math.floor(i/10000)}));
 const groups=groupDays(data);
 assert.equal(groups.size,10000);
 for(const days of groups.values()){
  const p=activeRound({},days);
  assert.equal(p.round,2);assert.equal(p.raised,406);assert.equal(p.goal,812);
 }
});
test('1,000 simultaneous simulated clients handle a single winner and conflicts without resubmitting',async()=>{
 let calls=0;
 const api=createApi({fetcher:async()=>{const n=++calls;await new Promise(r=>setTimeout(r,n%15));return n===1?new Response('',{status:201}):new Response('{"code":"23505"}',{status:409})}});
 const res=await Promise.allSettled(Array.from({length:1000},()=>api.request('rest/v1/sponsored_days',{method:'POST'})));
 assert.equal(calls,1000);assert.equal(res.filter(x=>x.status==='fulfilled').length,1);assert.equal(res.filter(x=>x.reason?.status===409).length,999);
});
test('February alignment and read-only view',()=>{
 const grid=Function(source.slice(source.indexOf('const weekdays'),source.indexOf('let viewId'))+source.slice(source.indexOf('function calendarGrid'),source.indexOf('async function home'))+';return calendarGrid')();
 const html=grid(activeRound({},[]),true);
 assert.equal(html.match(/data-day=/g).length,28);assert.match(html,/days"><span><\/span><button/);assert.equal(html.match(/disabled/g).length,28);
});
