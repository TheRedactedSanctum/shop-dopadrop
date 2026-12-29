const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('src/public/fact-vault-learning.html','utf8');
test('static Wix function serves exact locked HTML, no fact or identity processing',()=>{
 const moduleSource=fs.readFileSync('src/backend/http-functions.js','utf8').replace(/^import .*;\n/gm,'').replace(/^export /gm,'');
 const route=new Function('ok',moduleSource+'\nreturn get_collectiveConnectionFrame')((x)=>x);const r=route({query:{memberId:'ignored',code:'ignored',offset:0}});
 assert.equal(r.body,html);assert.equal(r.headers['Content-Type'],'text/html; charset=utf-8');assert.equal(r.headers['Cache-Control'],'no-store');assert.match(r.headers['Content-Security-Policy'],/frame-ancestors 'self'/);
 assert.ok(!r.body.includes('ignored'));assert.ok(!r.body.includes('FACT_VAULT_LEARNING_BROWSE'));assert.ok(!r.body.includes('View reference'));assert.ok(!r.body.includes('914 learning facts'));
});
test('actual Wix custom member page binds pairing to only the exact HTTPS static route',()=>{
 const page=fs.readFileSync('src/pages/Grimroot Fact Vault.z1yjj.js','utf8').replace(/^import .*;\n/gm,'');const frame={},calls=[];const $w=x=>{assert.equal(x,'#factVaultLearningFrame');return frame};$w.onReady=f=>f();new Function('$w','bindFactVaultLearningPage',page)($w,x=>calls.push(x));assert.deepEqual(calls,[frame]);assert.equal(frame.src,'https://www.shop--dopadrop.com.au/_functions/collectiveConnectionFrame');
});
function execute(embedded){const elements=new Map(),listeners={},posts=[];const get=id=>{if(!elements.has(id))elements.set(id,{value:'',checked:false,disabled:false,textContent:'',handlers:{},addEventListener(k,f){this.handlers[k]=f}});return elements.get(id)};const window={addEventListener(k,f){listeners[k]=f}};window.parent=embedded?{postMessage:(msg,origin)=>posts.push({msg,origin})}:window;vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],{window,document:{getElementById:get},setTimeout:()=>1});return {get,listeners,posts,window};}
test('standalone static HTML disables pairing fields; framed UI posts only to canonical Wix origin',()=>{
 const direct=execute(false);assert.equal(direct.get('collective-code').disabled,true);assert.equal(direct.get('collective-pair').disabled,true);
 const f=execute(true);f.get('collective-code').value='a'.repeat(64);f.get('collective-consent').checked=true;f.get('collective-pair').handlers.click();assert.equal(f.posts.length,1);assert.equal(f.posts[0].origin,'https://www.shop--dopadrop.com.au');assert.equal(f.posts[0].msg.consent,true);assert.equal(f.get('collective-code').value,'');
 const result={type:'COLLECTIVE_PAIR_RESULT',requestId:1,result:{linked:true,refreshed:true}};f.listeners.message({source:f.window.parent,origin:'https://evil.example',data:result});assert.match(f.get('collective-message').textContent,/Verifying/);f.listeners.message({source:{},origin:'https://www.shop--dopadrop.com.au',data:result});assert.match(f.get('collective-message').textContent,/Verifying/);f.listeners.message({source:f.window.parent,origin:'https://www.shop--dopadrop.com.au',data:result});assert.match(f.get('collective-message').textContent,/Verified receipts synced/);
});
