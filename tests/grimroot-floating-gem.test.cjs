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
test('shell retains click, drag, keyboard, close and trusted widget origin',()=>{
 for(const marker of ['pointerdown','pointermove','pointerup','pointercancel','ArrowLeft','this.button.focus()','this.frame.hidden=true','e.source!==this.frame.contentWindow','e.origin!==WIDGET_ORIGIN','ACTIONS.has(d.action)','RABBIT_WIDGET_SHELL_READY'])assert.ok(shell.includes(marker),marker);
});
test('served widget stays byte-identical and existing member authorization remains',()=>{
 assert.equal(widget,read('docs/rabbit-widget.html'));
 assert.equal(shell,read('docs/grimroot-floating-gem.js'));
 for(const marker of ['RABBIT_WIDGET_SHELL_OPEN','RABBIT_WIDGET_SHELL_CLOSE','RABBIT_WIDGET_SHELL_READY'])assert.ok(widget.includes(marker));
 assert.ok(master.includes("if (!(await authentication.loggedIn())) throw new Error('MEMBER_LOGIN_REQUIRED')"));
 assert.ok(master.includes('getMyRabbitDashboard()'));assert.ok(master.includes('legacy?.collapse?.()'));assert.ok(master.includes("shell.on('rabbit-shell-ready'"));
 assert.ok(master.includes("authentication.onLogout?.("));assert.ok(!shell.includes('memberId'));
});

test('component fixture exercises pointer drag, keyboard, trusted open and fresh dashboard close',()=>{
 const listeners=new Map(), elements=new Map(), registry=new Map(), messages=[];
 class FakeElement{
  constructor(){this.attrs=new Map();this.handlers={};this.style={};this.hidden=false;this.captures=new Set()}
  addEventListener(name,fn){this.handlers[name]=fn}
  setAttribute(name,val){this.attrs.set(name,String(val))}
  getAttribute(name){return this.attrs.get(name)||null}
  removeAttribute(name){this.attrs.delete(name)}
  set src(val){this.attrs.set('src',val)}
  get src(){return this.attrs.get('src')}
  focus(){this.focused=true}
  setPointerCapture(id){this.captures.add(id)}
  hasPointerCapture(id){return this.captures.has(id)}
  releasePointerCapture(id){this.captures.delete(id)}
  attachShadow(){this.shadowRoot={querySelector:tag=>elements.get(tag)};return this.shadowRoot}
  dispatchEvent(event){this.lastEvent=event}
 }
 const btn=new FakeElement(),frame=new FakeElement();
 frame.hidden=true;frame.contentWindow={postMessage(m,o){messages.push([m,o])}};
 elements.set('button',btn);elements.set('iframe',frame);
 const storage=new Map();
 const win={addEventListener(n,fn){listeners.set(n,fn)},removeEventListener(n){listeners.delete(n)}};
 const ctx={module:{exports:{}},window:win,HTMLElement:FakeElement,CustomEvent:class{constructor(type,data){this.type=type;Object.assign(this,data)}},customElements:{get:t=>registry.get(t),define:(t,c)=>registry.set(t,c)},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},innerWidth:390,innerHeight:640};
 vm.runInNewContext(shell,ctx);
 const Gem=registry.get('grimroot-floating-gem'),gem=new Gem();
 gem.connectedCallback();
 gem.setAttribute('rabbit-bind','ready');gem.attributeChangedCallback('rabbit-bind',null,'ready');
 assert.equal(gem.lastEvent.type,'rabbit-shell-ready');gem.lastEvent=undefined;
 assert.equal(btn.style.left,'326px');
 btn.handlers.pointerdown({button:0,pointerId:1,clientX:330,clientY:580});
 btn.handlers.pointermove({pointerId:1,clientX:200,clientY:300});
 btn.handlers.pointerup({pointerId:1});
 btn.handlers.click({detail:1});
 assert.equal(gem.opened,false);assert.equal(btn.style.left,'196px');
 assert.ok(storage.size===1);
 btn.handlers.keydown({key:'ArrowLeft',preventDefault(){}});
 assert.equal(btn.style.left,'180px');
 btn.handlers.click({detail:0});assert.equal(gem.opened,true);assert.equal(frame.hidden,false);
 assert.match(frame.src,/shell=1/);
 const receive=listeners.get('message'),origin='https://theredactedsanctum.github.io';
 receive({source:frame.contentWindow,origin:'https://evil.invalid',data:{type:'RABBIT_WIDGET_SHELL_READY'}});
 assert.equal(messages.length,0);
 receive({source:frame.contentWindow,origin,data:{type:'RABBIT_WIDGET_SHELL_READY'}});
 assert.equal(messages[0][0].type,'RABBIT_WIDGET_SHELL_OPEN');assert.equal(gem.lastEvent.type,'rabbit-shell-open');gem.lastEvent=undefined;
 receive({source:frame.contentWindow,origin,data:{type:'rabbit-hole-action',action:'claimReward'}});
 assert.equal(gem.lastEvent,undefined);
 receive({source:frame.contentWindow,origin,data:{type:'rabbit-hole-action',action:'dashboard'}});
 assert.equal(gem.lastEvent.type,'rabbit-action');assert.equal(JSON.parse(gem.lastEvent.detail).action,'dashboard');gem.lastEvent=undefined;
 receive({source:frame.contentWindow,origin,data:{type:'RABBIT_WIDGET_SHELL_RENDERED'}});assert.equal(gem.lastEvent,undefined);
 gem.attributeChangedCallback('rabbit-result',null,JSON.stringify({sequence:1,message:{type:'RABBIT_WIDGET_RESULT',action:'dashboard',ok:true,payload:{progress:{found:50,required:50}}}}));
 receive({source:frame.contentWindow,origin,data:{type:'RABBIT_WIDGET_SHELL_RENDERED'}});assert.equal(gem.lastEvent.type,'rabbit-shell-rendered');
 receive({source:frame.contentWindow,origin,data:{type:'RABBIT_WIDGET_SHELL_CLOSE'}});
 assert.equal(gem.opened,false);assert.equal(frame.hidden,true);assert.equal(frame.getAttribute('src'),null);assert.equal(btn.focused,true);
 btn.handlers.click({detail:0});assert.equal(gem.opened,true);assert.match(frame.src,/shell=1/);
 gem.disconnectedCallback();assert.equal(listeners.size,0);
});

test('actual native launcher wrappers are elevated without broad site or transparent live click interception',()=>{
 const css=read('src/styles/global.css');
 assert.match(css,/\[data-testid="custom-element"\]\[id\$="_r_comp-my6tvm3q"\],\s*#comp-my6td7x8\[data-testid="custom-element"\],\s*\[data-testid="custom-element"\]:has\(grimroot-floating-gem\)\{z-index:9990!important\}/);
 assert.match(css,/\[data-testid="custom-element"\]:has\(grimroot-floating-gem\)\{pointer-events:none!important;overflow:visible!important\}/);
 assert.match(shell,/:host\{[^}]*pointer-events:none\}/);
 assert.match(shell,/\.gem,\.panel\{pointer-events:auto\}/);
 assert.match(shell,/\.panel\[hidden\]\{display:none\}/);
});

test('Wix adapter keeps original dashboard until authenticated rendered acknowledgement, clears transient payload, and handles sign-out',async()=>{
 const ready=[], handlers={}, attrs={}, posted=[], status=[], legacy={src:'',collapsed:false,expand(){this.collapsed=false},show(){},collapse(){this.collapsed=true},onMessage(fn){this.listener=fn},postMessage(m){posted.push(m)}};
 const shellElement={on(n,fn){handlers[n]=fn},setAttribute(n,v){attrs[n]=v},customClassList:{add(){}}};
 let loggedIn=true, calls=0, logout;
 const $w=id=>id==='Text'||id==='Section'?[]:id==='#html2'?legacy:id==='#grimrootFloatingGemHome'?shellElement:{collapse(){},onMessage(){}};
 $w.onReady=fn=>ready.push(fn);
 const ctx={$w,console:{...console,info:(prefix,value)=>status.push(value)},currentRoute:()=> '/',bindRabbitDiscovery:()=>{},wixLocationFrontend:{baseUrl:'https://www.shop--dopadrop.com.au',to(){}},authentication:{loggedIn:()=>loggedIn,onLogout(fn){logout=fn}},currentMember:{getMember:async()=>null},getMyRabbitDashboard:async()=>{calls++;return {progress:{found:50,required:50}}}};
 vm.runInNewContext(master.replace(/^import .*;\r?\n/gm,''),ctx);
 for(const cb of ready)await cb();
 handlers['rabbit-shell-ready']();assert.equal(legacy.collapsed,false);assert.equal(status.at(-1),'bridge-ready');
 handlers['rabbit-shell-rendered']();assert.equal(legacy.collapsed,false);
 await handlers['rabbit-shell-open']();assert.equal(calls,1);assert.equal(legacy.collapsed,false);assert.equal(JSON.parse(attrs['rabbit-result']).message.payload.progress.found,50);
 handlers['rabbit-shell-rendered']();assert.equal(legacy.collapsed,true);assert.equal(attrs['rabbit-result'],'');assert.equal(status.at(-1),'dashboard-rendered');
 handlers['rabbit-shell-closed']();assert.equal(attrs['rabbit-result'],'');
 loggedIn=false;logout();assert.equal(legacy.collapsed,false);assert.equal(posted.at(-1).error,'MEMBER_LOGIN_REQUIRED');
 await handlers['rabbit-shell-open']();assert.equal(calls,1);assert.equal(legacy.collapsed,false);assert.equal(JSON.parse(attrs['rabbit-result']).message.ok,false);
 handlers['rabbit-shell-rendered']();assert.equal(legacy.collapsed,false);
});
