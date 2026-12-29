const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const read=file=>fs.readFileSync(file,'utf8');
const makeText=(id,text)=>({id,text,html:'<p>'+text+'</p>'});
const helper=read('src/public/publicPolicyRepair.js').replace(/export function /g,'function ');
const ctx=vm.createContext({});vm.runInContext(helper+'\nthis.helpers={applyPolicyText,paintPolicyRepeater,repairPublicIdentity};',ctx);
function runPage(path,texts,repeater){const callbacks=[];const $w=selector=>selector==='Text'?texts:selector==='Repeater'?[repeater]:repeater;$w.onReady=fn=>callbacks.push(fn);
 const source=read(path).replace(/^import .*;$/gm,'');
 const sandbox=vm.createContext({$w,bindRabbitDiscovery:()=>{},...ctx.helpers,console});
 vm.runInContext(source,sandbox);callbacks.forEach(fn=>fn());}
test('terms replace the observed native body, not other controls; registered name, no ACL cut-off, statutory rights and no-sale survive',()=>{
 const body=makeText('terms','Shop-DopaDrop is a trading name of Alchemise Collective Pty Ltd (ABN old).'), unrelated=makeText('quest','Mystery discovery');runPage('src/pages/Terms & Conditions.szacx.js',[body,unrelated]);
 assert.match(body.html,/ALCHEMISE! COLLECTIVE/);assert.match(body.html,/ABN 87 347 622 791/);assert.match(body.html,/do not impose a fixed 14-day claim cut-off/i);assert.match(body.html,/compensation for reasonably foreseeable/);assert.match(body.html,/never sell, rent or trade/);assert.doesNotMatch(body.html,/Pty Ltd/);assert.equal(unrelated.html,'<p>Mystery discovery</p>');
});
test('privacy uses same repeater flow as proven refund, only guide rows; user-approved support and no-sale commitment',()=>{
 const title=makeText('title',"We'll keep this simple."),body=makeText('body','Shop-DopaDrop is a brand of Alchemise Collective Pty Ltd (ABN available on request).'), painted=[];
 const repeater={onItemReady(fn){this.paint=fn},set data(rows){this.rows=rows},forEachItem(fn){for(const row of this.rows){const cells={};fn(id=>cells[id]??=( {html:''}),row);painted.push(cells);}}};
 runPage('src/pages/Privacy Policy.wcw8y.js',[title,body],repeater);
 assert.equal(painted.length,3);const html=painted.map(x=>x['#body'].html).join('');
 assert.match(html,/never sell, rent, trade or monetise/);assert.match(html,/dropusaline.shopdopadrop@gmail.com/);assert.match(html,/five business days/);assert.match(html,/OAIC/);assert.doesNotMatch(html,/Pty Ltd|anonymised site traffic/);
});
test('accessibility uses truthful target, removes placeholder contact, and leaves discovery unchanged',()=>{
 const samples=['Accessibility Statement','This statement was last updated on [enter relevant date].','An accessible site allows visitors','We have adapted this site in accordance with WCAG','Declaration of partial compliance with the standard due to third-party content [only add if relevant]','The accessibility of certain pages','Accessibility arrangements in the organization [only add if relevant]','[Enter a description of the accessibility arrangements','If you find an accessibility issue','Mystery discovery'];
 const items=samples.map((x,i)=>makeText('a'+i,x));runPage('src/pages/Accessibility Statement.ymbtc.js',items);
 const rendered=items.map(x=>x.html).join('');assert.match(rendered,/work toward WCAG 2.2 Level AA/);assert.match(rendered,/do not currently claim verified full conformance/);assert.match(rendered,/dropusaline.shopdopadrop@gmail.com/);assert.doesNotMatch(rendered,/\[enter|\[only add/i);assert.equal(items.at(-1).html,'<p>Mystery discovery</p>');
});
test('footer changes exact company label and old support inbox; does not rewrite unrelated account data',()=>{
 const el=makeText('footer','Alchemise Collective Pty Ltd Australia');ctx.helpers.repairPublicIdentity(el);assert.match(el.html,/ALCHEMISE! COLLECTIVE Australia/);assert.doesNotMatch(el.html,/Pty Ltd/);
 const contact=makeText('contact','dylan.thorne@alchemisecollectiveptyltd.com');ctx.helpers.repairPublicIdentity(contact);assert.match(contact.html,/mailto:dropusaline.shopdopadrop@gmail.com/);
 const untouched=makeText('account','Private member data');ctx.helpers.repairPublicIdentity(untouched);assert.equal(untouched.html,'<p>Private member data</p>');
});
test('refund and shipping preserve discovery binding and reasonable ACL remedies, remove hard claim window and old contacts',()=>{
 for(const name of ['Refund Policy.pf6as.js','Shipping policy.rrbon.js']){
  const s=read('src/pages/'+name);assert.match(s,/bindRabbitDiscovery/);assert.match(s,/ALCHEMISE! COLLECTIVE/);assert.match(s,/ABN 87 347 622 791/);assert.match(s,/dropusaline.shopdopadrop@gmail.com/);assert.match(s,/no fixed 14-day cut-off/);assert.doesNotMatch(s,/Email us within 14 days|Alchemise Collective Pty Ltd|dylan\.thorne@/);
 }
});
