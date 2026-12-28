const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs');
const {LEARNING_FACTS}=require('../src/backend/encounterVaultLearningData.js');
const {browseVaultLearning,readVaultLearning}=require('../src/backend/encounterVaultLearning.js');
const {IMPORTED_FACTS,TOPIC_INDEX,WHISPER_FACTS}=require('../src/backend/encounterVault.js');
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
test('learning projection is independently stable and has no private metadata',()=>{
 assert.equal(LEARNING_FACTS.length,329);assert.equal(new Set(LEARNING_FACTS.map(r=>r.id)).size,329);
 for(const f of LEARNING_FACTS){assert.equal(f.eligible,false);assert.equal(f.lane,'learn');assert.ok(f.sourceTitle);assert.equal(new URL(f.sourceUrl).protocol,'https:');assert.deepEqual(Object.keys(f).sort(),['id','title','text','topic','category','sourceTitle','sourceUrl','sourceOtherUrls','lane','eligible','reviewStatus'].sort());assert.equal(readVaultLearning(f.id).rewardEligible,false)}
 assert.equal(readVaultLearning('SDD-FV-0001'),null);assert.equal(readVaultLearning({}),null);
});
test('original runtime arrays and reward IDs stay byte-exact',()=>{
 assert.equal(IMPORTED_FACTS.length,253);assert.equal(WHISPER_FACTS.length,190);assert.equal(hash(IMPORTED_FACTS),'37771a57e1a011d35e6c8f3926f4a60133b1ab5e4e92a5714f328c9926ab60bc');assert.equal(hash(TOPIC_INDEX),'84b17dfde44279127c29b0dc55d4a5032cd44d8d7cd3d950a0ae7406250f0823');assert.equal(hash(WHISPER_FACTS.map(f=>f.id)),'30fb20b648c416ab4b8bd8f450cf8c11d903fa2bda0e9171c7b42e0038c51e69');assert.ok(LEARNING_FACTS.every(f=>!WHISPER_FACTS.some(w=>w.id===f.id)));
});
test('stable browsable page/search, bounded request fields and no reward action',()=>{
 const entries=[];for(let offset=0;offset<329;offset+=12)entries.push(...browseVaultLearning({offset}).records);assert.equal(entries.length,329);assert.equal(new Set(entries.map(r=>r.id)).size,329);assert.equal(browseVaultLearning({limit:1000}).records.length,25);assert.equal(browseVaultLearning({offset:-1}).offset,0);assert.equal(browseVaultLearning({topic:'never-a-topic'}).total,0);
 const topic=LEARNING_FACTS[0].topic,result=browseVaultLearning({topic});assert.ok(result.records.every(r=>r.topic===topic));
 const text=fs.readFileSync('src/backend/encounterVaultLearning.web.js','utf8');assert.ok(text.includes('Permissions.SiteMember'));assert.ok(!/wixData|currentMember|rabbit|claimReward|insert\(|update\(|remove\(/.test(text));
 const html=fs.readFileSync('src/public/fact-vault-learning.html','utf8');assert.ok(html.includes('event.source!==window.parent'));assert.ok(html.includes('textContent'));assert.ok(html.includes('sessionStorage'));assert.ok(!html.includes('innerHTML'));assert.ok(!html.includes('SYMPHONY-'));
});
