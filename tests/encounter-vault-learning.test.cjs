const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs');
const {LEARNING_FACTS}=require('../src/backend/encounterVaultLearningData.js');
const {browseVaultLearning,readVaultLearning,selectVexiFact}=require('../src/backend/encounterVaultLearning.js');
const {IMPORTED_FACTS,TOPIC_INDEX,WHISPER_FACTS}=require('../src/backend/encounterVault.js');
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
test('learning projection is independently stable and has no private metadata',()=>{
 assert.equal(LEARNING_FACTS.length,914);assert.equal(new Set(LEARNING_FACTS.map(r=>r.id)).size,914);
 for(const f of LEARNING_FACTS){assert.equal(f.eligible,false);assert.equal(f.lane,'learn');assert.ok(f.sourceTitle);if(f.sourceUrl)assert.equal(new URL(f.sourceUrl).protocol,'https:');else assert.equal(f.reviewStatus,'archive_reference_unlinked');assert.deepEqual(Object.keys(f).sort(),['id','title','text','topic','category','sourceTitle','sourceUrl','sourceOtherUrls','lane','eligible','reviewStatus'].sort());assert.equal(readVaultLearning(f.id).rewardEligible,false)}
 assert.equal(hash(LEARNING_FACTS.slice(0,514)),'ddbe6cf67fca3ac97de60caf2058e62d57005df6349bf5e12eea02c7261fa769');
 assert.equal(hash(LEARNING_FACTS.slice(0,329)),'7332e3d174b7220bc0bcef4e34340b88a9ca9ce77716fb4420e7744230abfb0c');
 const norm=s=>s.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ');
 assert.equal(new Set(LEARNING_FACTS.map(r=>norm(r.text))).size,914);
 assert.equal(readVaultLearning('SDD-FV-0001'),null);assert.equal(readVaultLearning({}),null);
});
test('original runtime arrays and reward IDs stay byte-exact',()=>{
 assert.equal(IMPORTED_FACTS.length,253);assert.equal(WHISPER_FACTS.length,190);assert.equal(hash(IMPORTED_FACTS),'37771a57e1a011d35e6c8f3926f4a60133b1ab5e4e92a5714f328c9926ab60bc');assert.equal(hash(TOPIC_INDEX),'84b17dfde44279127c29b0dc55d4a5032cd44d8d7cd3d950a0ae7406250f0823');assert.equal(hash(WHISPER_FACTS.map(f=>f.id)),'30fb20b648c416ab4b8bd8f450cf8c11d903fa2bda0e9171c7b42e0038c51e69');assert.ok(LEARNING_FACTS.every(f=>!WHISPER_FACTS.some(w=>w.id===f.id)));
});
test('stable browsable page/search, bounded request fields and no reward action',()=>{
 const entries=[];for(let offset=0;offset<914;offset+=12)entries.push(...browseVaultLearning({offset}).records);assert.equal(entries.length,914);assert.equal(new Set(entries.map(r=>r.id)).size,914);assert.equal(browseVaultLearning({limit:1000}).records.length,25);assert.equal(browseVaultLearning({offset:-1}).offset,0);assert.equal(browseVaultLearning({topic:'never-a-topic'}).total,0);
 const topic=LEARNING_FACTS[0].topic,result=browseVaultLearning({topic});assert.ok(result.records.every(r=>r.topic===topic));
 const tail=browseVaultLearning({offset:912});assert.equal(tail.records.length,2);assert.equal(tail.nextOffset,null);assert.equal(tail.total,914);
 assert.equal(browseVaultLearning({offset:914}).records.length,0);
 const later=LEARNING_FACTS[913];assert.deepEqual(browseVaultLearning({query:later.id}).records,[readVaultLearning(later.id)]);const found=browseVaultLearning({query:later.text,limit:25});assert.ok(found.records.some(r=>r.id===later.id));assert.deepEqual(readVaultLearning(later.id),found.records.find(r=>r.id===later.id));
 const byTopic=browseVaultLearning({topic:later.topic,limit:25});assert.ok(byTopic.records.some(r=>r.id===later.id));
 assert.equal(LEARNING_FACTS.filter(r=>r.reviewStatus==='archive_reference_linked').length,53);
 assert.equal(LEARNING_FACTS.filter(r=>r.reviewStatus==='archive_reference_unlinked').length,347);
 const noLink=LEARNING_FACTS.find(r=>r.reviewStatus==='archive_reference_unlinked');assert.equal(readVaultLearning(noLink.id).sourceUrl,'');assert.match(readVaultLearning(noLink.id).sourceStatus,/no confirmed direct link/);
 const archival=LEARNING_FACTS.find(r=>r.reviewStatus==='archive_reference_linked');assert.match(readVaultLearning(archival.id).sourceStatus,/not newly checked/);
 const text=fs.readFileSync('src/backend/encounterVaultLearning.web.js','utf8');assert.ok(text.includes('Permissions.SiteMember'));assert.ok(!/wixData|currentMember|rabbit|claimReward|insert\(|update\(|remove\(|from ['"]\.\/encounterVaultLearning|selectVexiFact/.test(text));
 const html=fs.readFileSync('src/public/fact-vault-learning.html','utf8');assert.ok(html.includes('e.source!==window.parent'));assert.ok(html.includes('textContent'));assert.ok(!html.includes('FACT_VAULT_LEARNING_BROWSE'));assert.ok(!html.includes('FACT_VAULT_LEARNING_RESULT'));assert.ok(!html.includes('innerHTML'));assert.ok(!html.includes('SYMPHONY-'));
});

test('exact reference selection distinguishes shared-prefix fact IDs and keeps manual search broad',()=>{
 const id='SDD-REC-FG-BUBBLE-05', other=id+'-ORIGIN';
 const search=browseVaultLearning({query:id});
 assert.ok(search.records.some(r=>r.id===id));
 assert.ok(search.records.some(r=>r.id===other));
 for(const referenceId of [id,other]){
  const result=browseVaultLearning({referenceId,query:id});
  assert.equal(result.total,1);
  assert.equal(result.offset,0);
  assert.equal(result.nextOffset,null);
  assert.deepEqual(result.records,[readVaultLearning(referenceId)]);
 }
 assert.deepEqual(browseVaultLearning({referenceId:id+'-missing',query:id}).records,[]);
});

test('private Vexi selection delivers exactly one cited learning fact, no reward',()=>{
 const oldRandom=Math.random;
 try{for(let i=0;i<LEARNING_FACTS.length;i++){
   Math.random=()=>((i+0.5)/LEARNING_FACTS.length);
   const fact=selectVexiFact();assert.deepEqual(fact,readVaultLearning(LEARNING_FACTS[i].id));
   assert.equal(fact.rewardEligible,false);assert.ok(fact.sourceTitle);assert.ok(!('records' in fact));
 }}finally{Math.random=oldRandom;}
});
test('both legacy member web methods deny access even with forged Vexi flags and record ID',async()=>{
 const api=fs.readFileSync('src/backend/encounterVaultLearning.web.js','utf8').replace(/^import .*;\n/gm,'').replace(/^export /gm,'');
 const {browseFactVaultLearning,readFactVaultLearning}=new Function('Permissions','webMethod',api+'\nreturn {browseFactVaultLearning,readFactVaultLearning}')({SiteMember:'member'},(permission,fn)=>{assert.equal(permission,'member');return fn});
 for(const input of [{actor:'Vexi',offset:0,limit:914,query:'',referenceId:LEARNING_FACTS[0].id}, LEARNING_FACTS[0].id, null]){
  assert.deepEqual(await browseFactVaultLearning(input),{available:false,reason:'VEXI_ONLY'});
  assert.deepEqual(await readFactVaultLearning(input),{available:false,reason:'VEXI_ONLY'});
 }
});
