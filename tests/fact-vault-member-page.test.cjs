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
 auth=true;login();const p2=send(3,'first');await Promise.resolve();const p3=send(4,'second');await Promise.resolve();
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
