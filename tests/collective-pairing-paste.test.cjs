const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('src/public/fact-vault-learning.html','utf8');
function exec({framed=true,clipboard=undefined}={}){
 const elements=new Map(),listeners={},posts=[],timers=new Map();let timer=0;
 const get=id=>{if(!elements.has(id))elements.set(id,{value:'',type:'text',checked:false,disabled:false,textContent:'',handlers:{},attrs:{},addEventListener(k,f){this.handlers[k]=f},setAttribute(k,v){this.attrs[k]=v},focus(){this.focused=true}});return elements.get(id)};
 const window={addEventListener(k,f){listeners[k]=f}};window.parent=framed?{postMessage:(msg,origin)=>posts.push({msg,origin})}:window;
 vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],{window,navigator:{clipboard},document:{getElementById:get},setTimeout:f=>{timers.set(++timer,f);return timer},clearTimeout:i=>timers.delete(i)});
 const click=id=>get(id).handlers.click(),event=(origin,source,data)=>listeners.message({origin,source,data});
 return {get,click,posts,event,window,timers};
}
// Deliberately synthetic format-only string; never submitted to any live endpoint.
const mock='AB'.repeat(32),canonical=mock.toLowerCase(),origin='https://www.shop--dopadrop.com.au';
test('mobile-friendly editable field and clear labelled actions preserve manual paste',()=>{
 assert.match(html,/id="collective-code" type="text" autocomplete="off" inputmode="text" autocapitalize="none" autocorrect="off" spellcheck="false"/);
 assert.match(html,/id="collective-paste" type="button">Paste/);assert.match(html,/Connect accounts/);assert.match(html,/Refresh earned receipts/);assert.match(html,/My Profile/);
});
test('explicit Clipboard API paste normalizes spaces, case, newline; no posting or consent',async()=>{
 const f=exec({clipboard:{readText:async()=> ' '+mock.slice(0,32)+'\n'+mock.slice(32)+' '}});
 await f.click('collective-paste');assert.equal(f.get('collective-code').value,canonical);assert.match(f.get('collective-code-status').textContent,/Code ready/);
 assert.equal(f.posts.length,0);assert.equal(f.get('collective-consent').checked,false);
});
test('permission-denied clipboard fallback focuses editable input, no fake success',async()=>{
 const f=exec({clipboard:{readText:async()=>{throw Error('denied')}}});f.click('collective-mask');await f.click('collective-paste');
 assert.equal(f.get('collective-code').type,'text');assert.equal(f.get('collective-code').focused,true);assert.match(f.get('collective-code-status').textContent,/Press and hold/);assert.equal(f.posts.length,0);
});
test('native paste supports wrapped code; short/wrong clipboard rejected rather than fabricated',()=>{
 const f=exec();let stopped=false;f.get('collective-code').handlers.paste({clipboardData:{getData:()=>mock.slice(0,20)+' '+mock.slice(20)},preventDefault(){stopped=true}});
 assert.equal(stopped,true);assert.equal(f.get('collective-code').value,canonical);assert.equal(f.posts.length,0);
});
test('invalid clipboard does not overwrite existing input or claim success',async()=>{
 const f=exec({clipboard:{readText:async()=> 'not the code'}});f.get('collective-code').value='abcd';await f.click('collective-paste');
 assert.equal(f.get('collective-code').value,'abcd');assert.match(f.get('collective-code-status').textContent,/does not contain/);assert.equal(f.posts.length,0);
});
test('Connect separately needs explicit consent and valid code; canonical origin and sanitized payload',()=>{
 const f=exec(),field=f.get('collective-code');field.value=mock;f.click('collective-pair');assert.equal(f.posts.length,0);
 f.get('collective-consent').checked=true;field.value='invalid';f.click('collective-pair');assert.equal(f.posts.length,0);
 field.value=mock;f.click('collective-pair');assert.equal(f.posts.length,1);assert.equal(f.posts[0].origin,origin);assert.equal(f.posts[0].msg.code,canonical);assert.equal(field.value,'');
});
test('refresh needs consent but sends no code; wrong origin/source and late result rejected',()=>{
 const f=exec();f.click('collective-refresh');assert.equal(f.posts.length,0);f.get('collective-consent').checked=true;f.click('collective-refresh');
 assert.equal(f.posts.length,1);assert.equal(f.posts[0].msg.type,'COLLECTIVE_REFRESH');assert.equal('code'in f.posts[0].msg,false);
 const result={type:'COLLECTIVE_PAIR_RESULT',requestId:1,result:{linked:true,refreshed:true}};
 f.event('https://evil.example',f.window.parent,result);assert.match(f.get('collective-message').textContent,/Verifying/);
 f.event(origin,{},result);assert.match(f.get('collective-message').textContent,/Verifying/);
 f.event(origin,f.window.parent,result);assert.match(f.get('collective-message').textContent,/Verified receipts synced/);
});
test('reset clears transient values/consent and invalidates pending clipboard request',async()=>{
 let resolve;const f=exec({clipboard:{readText:()=>new Promise(r=>resolve=r)}});const p=f.click('collective-paste');
 f.event(origin,f.window.parent,{type:'FACT_VAULT_LEARNING_RESET'});resolve(mock);await p;
 assert.equal(f.get('collective-code').value,'');assert.equal(f.get('collective-consent').checked,false);assert.equal(f.posts.length,0);
});
test('standalone frame disabled; no content lookup or wildcard messaging',()=>{
 const f=exec({framed:false});for(const id of ['collective-code','collective-consent','collective-paste','collective-pair','collective-refresh'])assert.equal(f.get(id).disabled,true);assert.doesNotMatch(html,/postMessage\([^;]+,\s*['"]\*['"]/);
 assert.doesNotMatch(html,/FACT_VAULT_LEARNING_BROWSE/);
});
test('Wix bridge is scoped to actual component; validates origin if provided and canonical pair code; no fact data',async()=>{
 const src=fs.readFileSync('src/public/factVaultLearningPage.js','utf8').replace(/^import .*;\n/gm,'').replace(/^export /gm,'');
 const calls=[],posts=[];let handler;
 const frame={onMessage(f){handler=f},postMessage(m){posts.push(m)}};
 const authentication={loggedIn:async()=>true,onLogout(){},onLogin(){}};
 const bind=new Function('pairCollectiveAccount','refreshCollectiveReceipts','authentication',src+'\nreturn bindFactVaultLearningPage;')(
  async(code,consent)=>{calls.push(['pair',code,consent]);return {linked:true}},
  async(consent)=>{calls.push(['refresh',consent]);return {refreshed:true}},authentication);
 assert.equal(bind(frame),true);
 const data={type:'COLLECTIVE_PAIR',requestId:1,consent:true,code:canonical};
 await handler({origin:'https://evil.example',data});assert.equal(calls.length,0);
 await handler({origin:'https://www-shop--dopadrop-com-au.filesusr.com',data:{...data,code:'invalid'}});assert.equal(calls.length,0);
 await handler({origin:'https://www-shop--dopadrop-com-au.filesusr.com',data});assert.deepEqual(calls,[['pair',canonical,true]]);
 await handler({data:{type:'COLLECTIVE_REFRESH',requestId:2,consent:true}});assert.deepEqual(calls[1],['refresh',true]);
 await handler({data:{type:'FACT_VAULT_LEARNING_BROWSE',requestId:3}});assert.match(JSON.stringify(posts.at(-1)),/VEXI_ONLY/);
});
