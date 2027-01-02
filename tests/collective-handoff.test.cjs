const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const script=fs.readFileSync(path.join(__dirname,'../src/public/fact-vault-learning.html'),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const alc='https://alchemise-collective.probablykodama.chatgpt.site',shop='https://www.shop--dopadrop.com.au',code='b'.repeat(64);
function fixture({blocked=false}={}){
 const elements=new Map(),notifications=[],posted=[],callbacks=[],timeouts=[];
 const $=id=>{if(!elements.has(id))elements.set(id,{value:'',textContent:'',checked:false,type:'text',listeners:{},addEventListener(type,fn){this.listeners[type]=fn},setAttribute(){},focus(){this.focused=true}});return elements.get(id);};
 const popup={postMessage(data,origin){notifications.push({data,origin})}};
 const parent={postMessage(data,origin){posted.push({data,origin})}};
 let url;
 const window={parent,open(u){url=u;return blocked?null:popup},addEventListener(t,fn){if(t==='message')callbacks.push(fn)}};
 vm.runInNewContext(script,{document:{getElementById:$},window,crypto:{getRandomValues(a){return a.fill(3)}},navigator:{},clearTimeout(){},setTimeout(fn){timeouts.push(fn);return timeouts.length}});
 return {$,window,popup,parent,posted,notifications,get url(){return url},deliver(data,origin=alc,source=popup){for(const fn of callbacks)fn({source,origin,data})}};
}
test('clipboard-free approval accepts code only from exact popup/origin/state and requires member consent',()=>{
 const f=fixture();f.$('collective-handoff').listeners.click();
 const state=new URL(f.url).hash.split('=')[1];assert.equal(state.length,32);assert(!f.url.includes(code));
 f.deliver({type:'ALCHEMISE_HANDOFF_READY',state},'https://evil.test');assert.equal(f.notifications.length,0);
 f.deliver({type:'ALCHEMISE_HANDOFF_READY',state},alc,{});assert.equal(f.notifications.length,0);
 f.deliver({type:'ALCHEMISE_HANDOFF_READY',state});assert.equal(f.notifications[0].data.type,'SHOP_HANDOFF_CHALLENGE');
 f.deliver({type:'ALCHEMISE_HANDOFF_CODE',state:'0'.repeat(32),code});assert.equal(f.notifications.length,1);
 f.deliver({type:'ALCHEMISE_HANDOFF_CODE',state,code:['b'.repeat(64)]});assert.equal(f.notifications.length,1);
 f.deliver({type:'ALCHEMISE_HANDOFF_CODE',state,code});assert.equal(f.notifications.at(-1).data.type,'SHOP_HANDOFF_ACK');
 assert.equal(f.$('collective-code').value,'');assert(!f.$('collective-handoff-status').textContent.includes(code));assert.equal(f.posted.length,0);
 f.$('collective-pair').listeners.click();assert.equal(f.posted.length,0);
 f.$('collective-consent').checked=true;f.$('collective-pair').listeners.click();
 assert.equal(f.posted.length,1);assert.equal(f.posted[0].origin,shop);assert.equal(f.posted[0].data.code,code);
 f.deliver({type:'ALCHEMISE_HANDOFF_CODE',state,code});assert.equal(f.posted.length,1);
});
test('popup blocked fails safely; refresh remains separate',()=>{
 const f=fixture({blocked:true});f.$('collective-handoff').listeners.click();assert.match(f.$('collective-handoff-status').textContent,/blocked/);
 f.$('collective-consent').checked=true;f.$('collective-refresh').listeners.click();assert.equal(f.posted.length,1);assert.equal(f.posted[0].data.type,'COLLECTIVE_REFRESH');assert(!('code' in f.posted[0].data));
});
test('logout/reset discards pending handoff even if popup later returns',()=>{
 const f=fixture();f.$('collective-handoff').listeners.click();const state=new URL(f.url).hash.split('=')[1];f.deliver({type:'FACT_VAULT_LEARNING_RESET'},shop,f.parent);f.deliver({type:'ALCHEMISE_HANDOFF_CODE',state,code});assert.equal(f.notifications.length,0);assert.equal(f.$('collective-consent').checked,false);
});

 test('source rejection and successful receipt synchronization update the handoff status honestly',()=>{const f=fixture();const stateStart=()=>{f.$('collective-handoff').listeners.click();const state=new URL(f.url).hash.split('=')[1];f.deliver({type:'ALCHEMISE_HANDOFF_READY',state});f.deliver({type:'ALCHEMISE_HANDOFF_CODE',state,code});f.$('collective-consent').checked=true;f.$('collective-pair').listeners.click();return f.posted.at(-1).data.requestId;};let requestId=stateStart();f.deliver({type:'COLLECTIVE_PAIR_RESULT',requestId,result:{linked:false,refreshed:false,reason:'PROOF_NOT_ACCEPTED'}},shop,f.parent);assert.match(f.$('collective-message').textContent,/Alchemise did not accept/);assert.match(f.$('collective-handoff-status').textContent,/not confirmed/);requestId=stateStart();f.deliver({type:'COLLECTIVE_PAIR_RESULT',requestId,result:{linked:true,refreshed:true}},shop,f.parent);assert.match(f.$('collective-message').textContent,/Verified receipts synced/);assert.equal(f.$('collective-handoff-status').textContent,'Account verified.');});
