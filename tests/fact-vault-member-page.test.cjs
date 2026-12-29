const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const source=fs.readFileSync('src/public/factVaultLearningPage.js','utf8').replace(/^import .*;\n/gm,'').replace(/^export /gm,'');
test('member-only browse is session scoped and late responses after logout cannot leave the frame',async()=>{
 const posts=[],pending=[];let listener,logout,login,auth=true;
 const authentication={loggedIn:()=>auth,onLogout:f=>logout=f,onLogin:f=>login=f};
 const binder=new Function('browseFactVaultLearning','authentication', source+'\nreturn bindFactVaultLearningPage')(q=>new Promise(resolve=>pending.push({q,resolve})),authentication);
 const frame={postMessage:m=>posts.push(m),onMessage:f=>listener=f};
 assert.equal(binder(frame),true);assert.equal(posts.at(-1).type,'FACT_VAULT_LEARNING_READY');
 const send=(requestId,query)=>listener({data:{type:'FACT_VAULT_LEARNING_BROWSE',requestId,query,topic:'',offset:0,limit:12}});
 const p1=send(1,'old');await Promise.resolve();assert.equal(pending.length,1);
 auth=false;logout();pending.shift().resolve({records:['stale']});await p1;
 assert.equal(posts.at(-1).type,'FACT_VAULT_LEARNING_RESET');assert.ok(!posts.some(p=>p.result?.records?.includes('stale')));
 await send(2,'signed-out');assert.equal(posts.at(-1).type,'FACT_VAULT_LEARNING_ERROR');assert.equal(pending.length,0);
 auth=true;login();const p2=listener({data:{type:'FACT_VAULT_LEARNING_BROWSE',requestId:3,query:'first',referenceId:'SDD-REC-FG-BUBBLE-05',topic:'',offset:0,limit:12}});await Promise.resolve();const p3=send(4,'second');await Promise.resolve();
 assert.equal(pending[0].q.referenceId,'SDD-REC-FG-BUBBLE-05');
 pending[1].resolve({records:['fresh']});await p3;pending[0].resolve({records:['first']});await p2;
 assert.equal(posts.at(-1).requestId,4);assert.deepEqual(posts.at(-1).result.records,['fresh']);
});
test('actual member page uses named binder and embeds no learning records or persistent query state',()=>{
 const page=fs.readFileSync('src/pages/Grimroot Fact Vault.z1yjj.js','utf8');
 assert.match(page,/import \{ bindFactVaultLearningPage \} from 'public\/factVaultLearningPage.js'/);assert.match(page,/#factVaultLearningFrame/);
 const html=fs.readFileSync('src/public/fact-vault-learning.html','utf8');
 assert.match(html,/FACT_VAULT_LEARNING_RESET/);assert.match(html,/FACT_VAULT_LEARNING_READY/);assert.match(html,/attempts<3/);assert.match(html,/clearCards\(\)/);
 assert.ok(!html.includes('sessionStorage.setItem'));assert.ok(!html.includes('innerHTML'));assert.match(html,/r\.rewardEligible!==false/);
});
test('source index is separate, opens a specific reference, restores browsing, and clears on logout',()=>{
 const vm=require('node:vm'),{browseVaultLearning}=require('../src/backend/encounterVaultLearning.js');
 const html=fs.readFileSync('src/public/fact-vault-learning.html','utf8');
 const elements=new Map(),posts=[],listeners={};
 class Element{
  constructor(tag=''){this.tag=tag;this.children=[];this.attrs={};this.handlers={};this.textContent='';this.value='';this.hidden=false;}
  append(...children){this.children.push(...children)}
  replaceChildren(...children){this.children=children}
  setAttribute(k,v){this.attrs[k]=v}
  addEventListener(k,f){this.handlers[k]=f}
  focus(){}
  click(){this.handlers.click?.()}
 }
 const get=id=>{if(!elements.has(id))elements.set(id,new Element(id));return elements.get(id)};
 const parent={postMessage:m=>posts.push(m)};
 const window={parent,addEventListener:(k,f)=>listeners[k]=f,scrollTo(){}};
 vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],{document:{getElementById:get,createElement:tag=>new Element(tag)},window,URL,sessionStorage:{removeItem(){}},setTimeout:()=>1,clearTimeout(){}});
 function respond(){const input=posts.at(-1);listeners.message({source:parent,data:{type:'FACT_VAULT_LEARNING_RESULT',requestId:input.requestId,result:browseVaultLearning(input)}})}
 const flatten=e=>[e,...e.children.flatMap(flatten)];
 respond();const first=get('cards').children[0],title=first.children[0].textContent;
 assert.equal(get('status').textContent,'914 learning facts');assert.ok(!flatten(first).some(e=>e.tag==='a'||e.className==='source'));
 first.children[2].click();assert.equal(get('index-view').attrs['aria-pressed'],'true');assert.ok(posts.at(-1).query);
 respond();assert.equal(get('cards').children.length,1);assert.equal(get('cards').children[0].children[0].textContent,title);assert.ok(flatten(get('cards')).some(e=>e.tag==='a'));
 get('facts-view').click();respond();assert.equal(get('query').value,'');assert.equal(get('status').textContent,'914 learning facts');assert.ok(!flatten(get('cards')).some(e=>e.tag==='a'));
 get('query').value='SDD-REC-FG-BUBBLE-05';get('search').handlers.submit({preventDefault(){}});respond();
 assert.equal(get('cards').children.length,2);
 for(const expected of ['Bubble Wrap Appreciation Day',"Bubble Wrap Appreciation Day's radio origin"]){
  const f=get('cards').children.find(e=>e.children[0].textContent===expected);f.children[2].click();respond();
  assert.equal(get('status').textContent,'1 indexed references');
  assert.equal(get('cards').children[0].children[0].textContent,expected);
  get('facts-view').click();respond();assert.equal(get('cards').children.length,2);
 }
 get('index-view').click();respond();assert.equal(get('status').textContent,'914 indexed references');
 get('query').value='SDD-REC-FG-BUBBLE-05';get('search').handlers.submit({preventDefault(){}});respond();assert.equal(get('status').textContent,'2 indexed references');
 listeners.message({source:parent,data:{type:'FACT_VAULT_LEARNING_RESET'}});
 assert.equal(get('cards').children.length,0);assert.equal(get('index-view').attrs['aria-pressed'],'false');assert.equal(get('query').value,'');
});
