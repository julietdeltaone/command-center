const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage();
await p.setContent('<html><body><div id=m></div></body></html>');
await p.addScriptTag({path:require('path').join(__dirname,'..','cc-leads.js')});
const r=await p.evaluate(()=>{const now=Date.parse('2026-12-05T17:00:00Z');
const it=(id,mod,text)=>({id,tab:'Business',module:mod,text,time:'2026-12-05T10:00:00Z'});
const run=items=>{const l=CC.leads.list({data:{items},nowMs:()=>now});return l.map(x=>({n:x.name,t:x.lastTouch||x.last||x.firstReply||x.received,w:x.who}))};
const days=t=>t==null?null:Math.floor((now-t)/864e5);
const a=run([it('n1','Nurturing','Ann | Stage: Talking | Last contact: 2026-11-23 | Last touch: 2026-12-05T10:30:00-05:00 | Waiting: Client')]);
const b=run([it('n2','Nurturing','Bo | Stage: Talking | Last touch: 2026-12-01T10:00:00-05:00'),it('i2','Inquiry','Bo | Stage: Inquiry | Last touch: 2026-12-03T10:00:00-05:00')]);
const c=run([it('n3','Nurturing','Cy | Stage: Talking | Waiting: You | Last contact: 2026-11-20'),it('i3','Inquiry','Cy | Stage: Closed')]);
const d=run([it('n4','Nurturing','Di | Stage: Talking | Last touch: garbage | Last contact: 2026-12-02')]);
const e=run([it('n5','Nurturing','Ed | Stage: Talking')]);
return {a:days(a[0].t),b:days(b[0].t),c:c.length,d:days(d[0].t),e:e[0].t}});
const ok=r.a===0&&r.b===2&&r.c===0&&r.d===3&&r.e===null;console.log(JSON.stringify(r),ok?'PASS':'FAIL');process.exitCode=ok?0:1;await b.close()})()
