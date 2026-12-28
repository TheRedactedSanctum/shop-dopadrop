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
 for(const marker of ['RABBIT_WIDGET_SHELL_OPEN','RABBIT_WIDGET_SHELL_CLOSE','RABBIT_WIDGET_SHELL_READY'])assert.ok(widget.includes(marker));
 assert.ok(master.includes("if (!(await authentication.loggedIn())) throw new Error('MEMBER_LOGIN_REQUIRED')"));
 assert.ok(master.includes('getMyRabbitDashboard()'));assert.ok(master.includes('legacy?.collapse?.()'));
 assert.ok(master.includes("authentication.onLogout?.("));assert.ok(!shell.includes('memberId'));
});
