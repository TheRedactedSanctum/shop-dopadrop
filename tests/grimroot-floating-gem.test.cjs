const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const shell=read('src/public/custom-elements/grimroot-floating-gem.js');
const master=read('src/pages/masterPage.js');
const widget=read('src/public/rabbit-widget.html');
const context={module:{exports:{}}};vm.runInNewContext(shell,context);
const {bound,parse}=context.module.exports;

test('floating gem remains inside tested mobile and desktop viewports',()=>{
 for(const width of [240,320,390,485,768,1024,1440]) for(const height of [320,640,900]) for(const point of [{x:-100,y:-100},{x:10000,y:10000},{x:90,y:90}]){
  const p=bound(point,width,height);assert.ok(p.x>=12&&p.y>=12&&p.x+44<=width-12&&p.y+44<=height-12);
 }
});
test('stored location handles corruption without preserving identity or game state',()=>{
 for(const raw of [null,'bad','{"x":"bad"}','{"x":85,"y":100,"role":"admin"}']){
  const p=parse(raw,390,650);assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y));assert.deepEqual(Object.keys(p).sort(),['x','y']);
 }
 assert.match(shell,/localStorage\.setItem\(KEY,JSON\.stringify\(this\.position\)\)/);
});

test('shell uses direct physical click and no nested frame, member state or arbitrary origin relay',()=>{
 for(const marker of ['pointerdown','pointermove','pointerup','pointercancel','ArrowLeft','this.button.focus()','rabbit-shell-open','rabbit-panel','addWindowListeners'])assert.ok(shell.includes(marker),marker);
 assert.doesNotMatch(shell,/iframe|postMessage|memberId|rabbit-result/);
 assert.equal(widget,read('docs/rabbit-widget.html'));assert.equal(shell,read('docs/grimroot-floating-gem.js'));
 for(const marker of ['RABBIT_WIDGET_SHELL_OPEN','RABBIT_WIDGET_SHELL_CLOSE','RABBIT_WIDGET_SHELL_READY','RABBIT_WIDGET_SHELL_RENDERED','RABBIT_WIDGET_SHELL_RESET'])assert.ok(widget.includes(marker));
 assert.match(master,/if \(!\(await authentication.loggedIn\(\)\) \|\| !snapshot.member\) throw new Error\('MEMBER_LOGIN_REQUIRED'\)/);
 assert.match(master,/panel\.onMessage\(/);assert.match(master,/panel\.postMessage\(/);assert.match(master,/actions\.has\(data.action\)/);
});
test('component fixture exercises actual pointer and final release, keyboard, direct open, fresh close',()=>{
 const listeners=new Map(),registry=new Map(),storage=new Map();
 class FakeElement{
  constructor(){this.attrs=new Map();this.handlers={};this.style={};this.hidden=false;this.captures=new Set()}
  addEventListener(name,fn){this.handlers[name]=fn}
  setAttribute(name,val){this.attrs.set(name,String(val))}
  getAttribute(name){return this.attrs.get(name)||null}
  focus(){this.focused=true}
  setPointerCapture(id){this.captures.add(id)}
  hasPointerCapture(id){return this.captures.has(id)}
  releasePointerCapture(id){this.captures.delete(id)}
  attachShadow(){this.shadowRoot={querySelector:()=>btn};return this.shadowRoot}
  dispatchEvent(event){this.lastEvent=event}
 }
 const btn=new FakeElement(),win={addEventListener(n,fn){listeners.set(n,fn)},removeEventListener(n){listeners.delete(n)}};
 const ctx={module:{exports:{}},window:win,HTMLElement:FakeElement,CustomEvent:class{constructor(type,data){this.type=type;Object.assign(this,data)}},customElements:{get:t=>registry.get(t),define:(t,c)=>registry.set(t,c)},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},innerWidth:390,innerHeight:640};
 vm.runInNewContext(shell,ctx);
 const Gem=registry.get('grimroot-floating-gem'),gem=new Gem();gem.connectedCallback();
 gem.setAttribute('rabbit-bind','ready');gem.attributeChangedCallback('rabbit-bind',null,'ready');
 assert.equal(gem.lastEvent.type,'rabbit-shell-ready');
 btn.handlers.pointerdown({button:0,pointerId:1,clientX:330,clientY:580});
 listeners.get('pointerup')({type:'pointerup',pointerId:1,clientX:200,clientY:300});
 btn.handlers.click({detail:1});assert.equal(gem.opened,false);assert.equal(btn.style.left,'196px');
 assert.ok(storage.size===1);btn.handlers.keydown({key:'ArrowLeft',preventDefault(){}});assert.equal(btn.style.left,'180px');
 btn.handlers.click({detail:0});assert.equal(gem.opened,true);assert.equal(btn.hidden,true);assert.equal(gem.lastEvent.type,'rabbit-shell-open');
 gem.attributeChangedCallback('rabbit-panel',null,'closed:2');assert.equal(gem.opened,false);assert.equal(btn.hidden,false);assert.equal(btn.focused,true);
 gem.disconnectedCallback();assert.equal(listeners.size,0);
});
test('native panel roundtrip gates legacy replacement on authoritative readback and rendered ACK; closes without stale data',async()=>{
 const ready=[],handlers={},attrs={},posted=[],panelPosted=[],status=[],legacy={src:'',collapsed:false,expand(){this.collapsed=false},show(){},collapse(){this.collapsed=true},onMessage(fn){this.listener=fn},postMessage(m){posted.push(m)}};
 const panel={src:'',collapsed:false,expand(){this.collapsed=false},show(){},collapse(){this.collapsed=true},hide(){},onMessage(fn){this.listener=fn},postMessage(m){panelPosted.push(m)}};
 const gem={on(n,fn){handlers[n]=fn},setAttribute(n,v){attrs[n]=v},customClassList:{add(){}}};
 let loggedIn=true,calls=0,logout;
 const $w=id=>id==='Text'||id==='Section'?[]:id==='#html2'?legacy:id==='#grimrootFloatingGemHome'?gem:id==='#grimrootPanelHome'?panel:{collapse(){},onMessage(){}};
 $w.onReady=fn=>ready.push(fn);
 const ctx={$w,console:{...console,info:(prefix,value)=>status.push(value)},currentRoute:()=> '/',bindRabbitDiscovery:()=>{},wixLocationFrontend:{baseUrl:'https://www.shop--dopadrop.com.au',to(){}},authentication:{loggedIn:()=>loggedIn,onLogout(fn){logout=fn}},currentMember:{getMember:async()=>loggedIn?{_id:'fixture-A'}:null},getMyRabbitDashboard:async()=>{calls++;return {progress:{found:50,required:50}}}};
 vm.runInNewContext(master.replace(/^import .*;\r?\n/gm,''),ctx);for(const cb of ready)await cb();
 assert.equal(panel.collapsed,true);assert.match(panel.src,/^https:\/\/theredactedsanctum\.github\.io\/shop-dopadrop\/rabbit-widget\.html\?.*shell=1/);
 handlers['rabbit-shell-ready']();assert.equal(legacy.collapsed,false);assert.equal(status.at(-1),'bridge-ready');
 await panel.listener({data:{type:'RABBIT_WIDGET_SHELL_RENDERED'}});assert.equal(legacy.collapsed,false);
 await panel.listener({data:{type:'RABBIT_WIDGET_SHELL_READY'}});
 const sendPanel = data => panel.listener({data:{...data,cycle:new URL(panel.src).searchParams.get('cycle')}});
 handlers['rabbit-shell-open']();assert.equal(panel.collapsed,false);assert.match(panel.src,/open=1&cycle=/);assert.equal(panelPosted.length,0);
 await sendPanel({type:'RABBIT_WIDGET_SHELL_READY'});assert.equal(panelPosted.at(-1).type,'RABBIT_WIDGET_SHELL_OPEN');
 await sendPanel({type:'rabbit-hole-action',action:'claimReward'});assert.equal(calls,0);
 await sendPanel({type:'rabbit-hole-action',action:'dashboard'});assert.equal(calls,1);assert.equal(legacy.collapsed,false);assert.equal(panelPosted.at(-1).payload.progress.found,50);
 await sendPanel({type:'RABBIT_WIDGET_SHELL_RENDERED'});assert.equal(legacy.collapsed,true);assert.equal(status.at(-1),'dashboard-rendered');
 await sendPanel({type:'RABBIT_WIDGET_SHELL_CLOSE'});assert.equal(panel.collapsed,true);assert.equal(panelPosted.at(-1).type,'RABBIT_WIDGET_SHELL_RESET');assert.doesNotMatch(panel.src,/open=1/);assert.match(attrs['rabbit-panel'],/^closed:/);
 loggedIn=false;logout();assert.equal(legacy.collapsed,false);assert.equal(posted.at(-1).error,'MEMBER_LOGIN_REQUIRED');
 handlers['rabbit-shell-open']();await sendPanel({type:'RABBIT_WIDGET_SHELL_READY'});await sendPanel({type:'rabbit-hole-action',action:'dashboard'});assert.equal(calls,1);assert.equal(panelPosted.at(-1).ok,false);
 await panel.listener({data:{type:'RABBIT_WIDGET_SHELL_RENDERED'}});assert.equal(legacy.collapsed,false);
});
test('native launcher wrappers are elevated without transparent interception and panel is viewport bounded',()=>{
 const css=read('src/styles/global.css');
 assert.match(css,/\[data-testid="custom-element"\]:has\(grimroot-floating-gem\)\{pointer-events:none!important;overflow:visible!important\}/);
 assert.match(shell,/:host\{[^}]*pointer-events:none\}/);assert.match(shell,/\.gem\{pointer-events:auto\}/);
 assert.match(css,/\.dopa-grimroot-panel,\.wixui-dopa-grimroot-panel\)\{position:fixed!important;[^}]*width:min\(360px,calc\(100vw - 24px\)\)!important/);
 assert.match(css,/div:has\(>wix-iframe iframe\[src\*="theredactedsanctum\.github\.io\/shop-dopadrop\/rabbit-widget\.html"\]\[src\*="shell=1"\]\)\{position:fixed!important/);
});

test('delayed dashboard replies cannot cross panel cycles, route changes or different signed-in member identities',async()=>{
 const ready=[],handlers={},attrs={},sent=[],legacySent=[],pending=[];
 const legacy={expand(){},show(){},collapse(){this.collapsed=true},onMessage(fn){this.listener=fn},postMessage(m){legacySent.push(m)}};
 const panel={src:'',expand(){},show(){},collapse(){},hide(){},onMessage(fn){this.listener=fn},postMessage(m){sent.push(m)}};
 const gem={on(n,fn){handlers[n]=fn},setAttribute(n,v){attrs[n]=v}};
 let identity='synthetic-A',route='/',logout,login;
 const $w=id=>id==='Text'||id==='Section'?[]:id==='#html2'?legacy:id==='#grimrootFloatingGemHome'?gem:id==='#grimrootPanelHome'?panel:{collapse(){},onMessage(){}};
 $w.onReady=fn=>ready.push(fn);
 const ctx={$w,console:{info(){}},currentRoute:()=>route,bindRabbitDiscovery(){},wixLocationFrontend:{baseUrl:'https://www.shop--dopadrop.com.au',to(){}},
 authentication:{loggedIn:()=>Boolean(identity),onLogout(fn){logout=fn},onLogin(fn){login=fn}},currentMember:{getMember:async()=>identity?{_id:identity}:null},
 getMyRabbitDashboard:()=>new Promise(resolve=>pending.push(resolve))};
 vm.runInNewContext(master.replace(/^import .*;\r?\n/gm,''),ctx);for(const cb of ready)await cb();
 handlers['rabbit-shell-ready']();
 const cycle=()=>new URL(panel.src).searchParams.get('cycle');
 const emit=(data,c=cycle())=>panel.listener({data:{...data,cycle:c}});
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 const open=async()=>{handlers['rabbit-shell-open']();await emit({type:'RABBIT_WIDGET_SHELL_READY'});};
 const dashboard={type:'rabbit-hole-action',action:'dashboard'};
 const oldPayload={progress:{found:11,required:50}},newPayload={progress:{found:22,required:50}};
 await open();const oldCycle=cycle();const delayed=emit(dashboard);await tick();assert.equal(pending.length,1);
 await emit({type:'RABBIT_WIDGET_SHELL_CLOSE'});await open();assert.notEqual(cycle(),oldCycle);
 await emit({type:'RABBIT_WIDGET_SHELL_RENDERED'},oldCycle);assert.notEqual(legacy.collapsed,true);
 pending.shift()(oldPayload);await delayed;assert.equal(sent.filter(m=>m.payload?.progress?.found===11).length,0);
 const inFlight=emit(dashboard);await tick();assert.equal(pending.length,1);
 identity=null;logout();identity='synthetic-B';login();await open();pending.shift()(oldPayload);await inFlight;
 assert.equal(sent.filter(m=>m.payload?.progress?.found===11).length,0);
 const fresh=emit(dashboard);await tick();pending.shift()(newPayload);await fresh;
 assert.equal(sent.at(-1).payload.progress.found,22);assert.equal(sent.at(-1).cycle,cycle());assert.notEqual(legacy.collapsed,true);
 await emit({type:'RABBIT_WIDGET_SHELL_RENDERED'});assert.equal(legacy.collapsed,true);
 const routePending=emit(dashboard);await tick();route='/category/all-products';pending.shift()(oldPayload);await routePending;assert.equal(sent.filter(m=>m.payload?.progress?.found===11).length,0);
});