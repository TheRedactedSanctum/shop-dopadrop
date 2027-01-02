const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.resolve(__dirname,'../src/public/rabbitNativeTracker.js'),'utf8').replace(/^export /gm,'');
const bind=new Function(source+'\nreturn bindNativeTracker;')();
function fixture(){
 const classes=new Set,posts=[],pending=[],storage=new Map();let legacy=true,route='/';
 const frame={customClassList:{add:v=>classes.add(v),remove:v=>classes.delete(v)},onMessage(fn){this.receive=fn;},postMessage(m){posts.push(m);}};
 const host=bind(frame,{positioner:{customClassList:frame.customClassList},surface:'native',storage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},boundingRect:()=>Promise.resolve({window:{width:390,height:750}}),onAction:(event,reply)=>pending.push({event,reply}),restoreLegacy:()=>legacy=true,hideLegacy:()=>legacy=false,route:()=>route});
 const send=(type,extra={},cycle=posts.at(-1)?.cycle)=>frame.receive({data:{type,cycle,...extra}});
 return {send,posts,pending,classes,storage,host,get legacy(){return legacy},setRoute:r=>route=r};
}
const ready=f=>{f.send('RABBIT_NATIVE_READY');const cycle=f.posts.at(-1).cycle;f.send('rabbit-hole-action',{action:'dashboard'});return cycle;};
const ack=f=>{f.send('RABBIT_NATIVE_RENDERED',{signedIn:true});f.send('RABBIT_NATIVE_LAYOUT_READY',{width:360,height:410});};
const dashboard={type:'RABBIT_WIDGET_RESULT',action:'dashboard',ok:true,payload:{progress:{found:50,required:50}}};
test('real render acknowledgement, not frame readiness, enables the single bound tracker; stale replies discarded',()=>{
 const f=fixture(),a=ready(f);assert.ok(f.classes.has('dopa-tracker-y7'));assert.equal(f.legacy,true);assert.ok(f.classes.has('dopa-tracker-pending'));
 f.send('RABBIT_NATIVE_RENDERED',{signedIn:true});assert.equal(f.legacy,true);
 f.pending[0].reply(dashboard);f.send('RABBIT_NATIVE_RENDERED',{signedIn:false});assert.equal(f.legacy,true);
 f.send('RABBIT_NATIVE_RENDERED',{signedIn:true});assert.equal(f.legacy,true);assert.ok(f.classes.has('dopa-tracker-open'));f.send('RABBIT_NATIVE_LAYOUT_READY',{width:60,height:60});assert.equal(f.legacy,true);f.send('RABBIT_NATIVE_LAYOUT_READY',{width:360,height:410});assert.equal(f.legacy,false);assert.ok(!f.classes.has('dopa-tracker-pending'));
 f.send('RABBIT_NATIVE_OPEN');assert.ok(f.classes.has('dopa-tracker-open'));f.send('rabbit-hole-action',{action:'dashboard'});const old=f.pending.at(-1);
 f.send('RABBIT_NATIVE_CLOSE');assert.equal(f.legacy,true);assert.ok(!f.classes.has('dopa-tracker-open'));assert.notEqual(f.posts.at(-1).cycle,a);
 const count=f.posts.length;old.reply(dashboard);f.send('RABBIT_NATIVE_RENDERED',{signedIn:true},a);assert.equal(f.posts.length,count);assert.equal(f.legacy,true);
 f.send('rabbit-hole-action',{action:'dashboard'});f.pending.at(-1).reply(dashboard);ack(f);assert.equal(f.legacy,false);
 f.send('rabbit-hole-action',{action:'dashboard'});const latest=f.pending.at(-1);f.host.reset();const after=f.posts.length;latest.reply(dashboard);assert.equal(after,f.posts.length);
});
test('drag clamped position only and persist on release; never move open dashboard or store personal data',async()=>{
 const f=fixture();ready(f);f.pending[0].reply(dashboard);ack(f);
 f.send('RABBIT_NATIVE_DRAG_START');assert.ok(f.classes.has('dopa-tracker-drag-active'));await Promise.resolve();await Promise.resolve();
 f.send('RABBIT_NATIVE_DRAG',{dx:-2000,dy:-2000});f.send('RABBIT_NATIVE_DRAG_END');assert.ok(!f.classes.has('dopa-tracker-drag-active'));assert.ok(f.classes.has('dopa-tracker-x0'));assert.ok(f.classes.has('dopa-tracker-y0'));
 assert.deepEqual([...f.storage.values()],['{"x":0,"y":0}']);
 f.send('RABBIT_NATIVE_NUDGE',{dx:1,dy:0});assert.ok(f.classes.has('dopa-tracker-x1'));assert.deepEqual([...f.storage.values()],['{"x":1,"y":0}']);
 f.send('RABBIT_NATIVE_NUDGE',{dx:-1,dy:0});assert.ok(f.classes.has('dopa-tracker-x0'));
 f.send('RABBIT_NATIVE_NUDGE',{dx:1,dy:1});assert.ok(f.classes.has('dopa-tracker-x0'));
 f.send('RABBIT_NATIVE_OPEN');f.send('RABBIT_NATIVE_DRAG_START');f.send('RABBIT_NATIVE_DRAG',{dx:2000,dy:2000});f.send('RABBIT_NATIVE_DRAG_END');assert.ok(f.classes.has('dopa-tracker-x0'));
 f.setRoute('/contact');const count=f.posts.length;f.send('rabbit-hole-action',{action:'dashboard'});assert.equal(count,f.posts.length);
});
test('sign-out authority can enable login affordance without false member state and unknown failures preserve fallback',()=>{
 const f=fixture();ready(f);f.pending[0].reply({type:'RABBIT_WIDGET_RESULT',action:'dashboard',ok:false,error:'unavailable'});f.send('RABBIT_NATIVE_RENDERED',{signedIn:false});assert.equal(f.legacy,true);
 f.send('rabbit-hole-action',{action:'dashboard'});f.pending.at(-1).reply({type:'RABBIT_WIDGET_RESULT',action:'dashboard',ok:false,error:'MEMBER_LOGIN_REQUIRED'});f.send('RABBIT_NATIVE_RENDERED',{signedIn:false});assert.equal(f.legacy,true);f.send('RABBIT_NATIVE_LAYOUT_READY',{width:360,height:410});assert.equal(f.legacy,false);
});
test('native frame bounds and mirroring protect host interactions',()=>{
 const child=fs.readFileSync(path.resolve(__dirname,'../src/public/rabbit-native-tracker.html'),'utf8');assert.equal(child,fs.readFileSync(path.resolve(__dirname,'../docs/rabbit-native-tracker.html'),'utf8'));
 assert.match(child,/e\.source===parent/);assert.match(child,/touch-action:none/);assert.match(child,/setPointerCapture/);assert.match(child,/window.addEventListener\('pointermove',trackPointer,true\)/);assert.match(child,/RABBIT_NATIVE_NUDGE/);assert.match(child,/RABBIT_NATIVE_RENDERED/);assert.match(child,/if\(!shellCycle\|\|message.cycle!==shellCycle\)return/);
 const css=fs.readFileSync(path.resolve(__dirname,'../src/styles/global.css'),'utf8');assert.match(css,/dopa-native-tracker-host[^\n]+width:60px!important;height:60px!important/);assert.match(css,/div\[id\]:has\(> wix-iframe > div > iframe\[src\*="rabbit-native-tracker.html"\]\)/);assert.match(child,/RABBIT_NATIVE_LAYOUT_READY/);assert.match(css,/div:has\(> main > section:is\(\.dopa-native-tracker-host/);assert.match(css,/dopa-tracker-pending[^\n]+pointer-events:none!important/);assert.match(css,/dopa-tracker-open[^\n]+width:min\(360px,calc\(100vw - 24px\)\)/);assert.match(css,/dopa-tracker-drag-active[^\n]+width:100vw!important;height:100dvh!important/);
 for(const match of child.matchAll(/<script(?: [^>]*)?>([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>new Function(match[1]));
});
test('pointer surface is bounded to an active gesture and times out after missing release',async()=>{const f=fixture();ready(f);f.pending[0].reply(dashboard);ack(f);assert.ok(!f.classes.has('dopa-tracker-drag-active'));f.send('RABBIT_NATIVE_DRAG_START');assert.ok(f.classes.has('dopa-tracker-drag-active'));await new Promise(resolve=>setTimeout(resolve,1550));assert.ok(!f.classes.has('dopa-tracker-drag-active'));assert.equal(f.posts.at(-1).phase,'timeout');f.send('RABBIT_NATIVE_OPEN');assert.ok(f.classes.has('dopa-tracker-open'));assert.ok(!f.classes.has('dopa-tracker-drag-active'));});
test('native dashboard secret achievement is hidden until a positive current signed-in dashboard and clears on reset',()=>{
 const read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
 const html=read('docs/rabbit-native-tracker.html');
 assert.equal(html,read('src/public/rabbit-native-tracker.html'));
 assert.match(html,/<p id="secretAchievement" class="reward" hidden><span aria-hidden="true">🏆<\/span> Secret achievement<\/p>/);
 assert.match(html,/secretAchievement'\)\.hidden=!\(view\.signedIn&&snapshot\?\.secretAchievement===true\)/);
 assert.match(html,/renderDashboard\(null\)/);
});

test('the actual native dashboard render only reveals trophy for literal true and clears between members',()=>{
 const html=fs.readFileSync(path.resolve(__dirname,'../src/public/rabbit-native-tracker.html'),'utf8');
 const start=html.indexOf('const renderDashboard=snapshot=>'),end=html.indexOf(';g.onclick=',start);
 assert.ok(start>=0&&end>start);
 const renderSource=html.slice(start,end);
 const node=()=>({hidden:false,disabled:false,style:{},classList:{add(){},remove(){}},setAttribute(){},parentElement:{setAttribute(){}}});
 const nodes=Object.fromEntries(['secretAchievement','login','badges','dashboard','rank','identity','statusNode','xp','count','forest','daily','reward','n','bar','c'].map(id=>[id,node()]));
 const view={signedIn:true,primary:{label:'Continue'},percent:100};
 const args={...nodes,RabbitDashboardView:{buildDashboardView:s=>s&&typeof s==='object'?view:{signedIn:false}},
  document:{getElementById:id=>nodes[id]},text:(n,v)=>{n.textContent=String(v||'')},clearDashboard:()=>{}};
 const render=new Function(...Object.keys(args),renderSource+';return renderDashboard')(...Object.values(args));
 render({secretAchievement:true});assert.equal(nodes.secretAchievement.hidden,false);
 render(null);assert.equal(nodes.secretAchievement.hidden,true);
 render({});assert.equal(nodes.secretAchievement.hidden,true);
 render({secretAchievement:'true'});assert.equal(nodes.secretAchievement.hidden,true);
 render({secretAchievement:false});assert.equal(nodes.secretAchievement.hidden,true);
});
