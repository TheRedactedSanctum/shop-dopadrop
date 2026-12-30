const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const source=fs.readFileSync('src/public/factVaultLearningPage.js','utf8').replace(/^import .*;\n/gm,'').replace(/^export /gm,'');
function fixture(){const posts=[],calls=[],pending=[];let listener,logout,login,auth=true;
 const authentication={loggedIn:()=>auth,onLogout:f=>logout=f,onLogin:f=>login=f};
 const binder=new Function('pairCollectiveAccount','refreshCollectiveReceipts','authentication',source+'\nreturn bindFactVaultLearningPage')((...args)=>{calls.push(['pair',...args]);return new Promise(resolve=>pending.push(resolve))},(...args)=>{calls.push(['refresh',...args]);return Promise.resolve({refreshed:true})},authentication);
 assert.equal(binder({postMessage:m=>posts.push(m),onMessage:f=>listener=f}),true);return {posts,calls,pending,send:data=>listener({data}),logout(){auth=false;logout()},login(){auth=true;login()}};
}
test('stale client fact requests fail closed with no data or lookup, before and after sign-in',async()=>{
 const f=fixture();assert.equal(f.posts.at(-1).type,'FACT_VAULT_LEARNING_READY');assert.equal(f.posts.at(-1).bridgeVersion,'all-members-v2');
 for(const [id,request] of [[1,{}],[2,{actor:'Vexi',limit:914,referenceId:'SDD-REC-FG-BUBBLE-05'}],[3,{topic:'x',query:'x',offset:99}]]){
  await f.send({type:'FACT_VAULT_LEARNING_BROWSE',requestId:id,...request});
  assert.deepEqual(f.posts.at(-1),{type:'FACT_VAULT_LEARNING_ERROR',requestId:id,reason:'VEXI_ONLY'});
 }
 f.logout();await f.send({type:'FACT_VAULT_LEARNING_BROWSE',requestId:4});assert.equal(f.posts.at(-1).reason,'VEXI_ONLY');
 assert.equal(f.calls.length,0);assert.ok(!f.posts.some(x=>x.result?.records));
});
test('existing consented pairing and receipt refresh still work; stale results are rejected after logout',async()=>{
 const f=fixture(),code='a'.repeat(64);
 await f.send({type:'COLLECTIVE_PAIR',requestId:1,code,consent:false});assert.equal(f.calls.length,0);
 const p=f.send({type:'COLLECTIVE_PAIR',requestId:2,code,consent:true});await Promise.resolve();assert.deepEqual(f.calls,[['pair',code,true]]);
 f.logout();f.pending.shift()({linked:true,refreshed:true});await p;assert.equal(f.posts.at(-1).type,'FACT_VAULT_LEARNING_RESET');
 await f.send({type:'COLLECTIVE_PAIR',requestId:3,code,consent:true});assert.equal(f.calls.length,1);assert.equal(f.posts.at(-1).result.linked,false);assert.equal(f.posts.at(-1).result.reason,'MEMBER_LOGIN_REQUIRED');
 f.login();const p2=f.send({type:'COLLECTIVE_PAIR',requestId:4,code,consent:true});await Promise.resolve();f.pending.shift()({linked:true,refreshed:true});await p2;assert.deepEqual(f.posts.at(-1),{type:'COLLECTIVE_PAIR_RESULT',requestId:4,result:{linked:true,refreshed:true}});
 await f.send({type:'COLLECTIVE_REFRESH',requestId:5,consent:true});assert.deepEqual(f.calls.at(-1),['refresh',true]);assert.equal(f.posts.at(-1).result.refreshed,true);
});
test('actual Wix page still uses named binder; iframe presents sealed vault and pairing, never catalogue controls',()=>{
 const page=fs.readFileSync('src/pages/Grimroot Fact Vault.z1yjj.js','utf8');assert.match(page,/import \{ bindFactVaultLearningPage \} from 'public\/factVaultLearningPage.js'/);assert.match(page,/#factVaultLearningFrame/);
 const html=fs.readFileSync('src/public/fact-vault-learning.html','utf8');assert.match(html,/The vault is sealed/);assert.match(html,/Vexi is the keeper/);assert.match(html,/Connect your Alchemise account/);assert.match(html,/Refresh earned receipts/);assert.match(html,/FACT_VAULT_LEARNING_RESET/);
 assert.ok(!html.includes('FACT_VAULT_LEARNING_BROWSE'));assert.ok(!html.includes('FACT_VAULT_LEARNING_RESULT'));assert.ok(!/id="(?:facts-view|index-view|query|topic|cards|next|previous)"/.test(html));assert.ok(!html.includes('innerHTML'));
});
