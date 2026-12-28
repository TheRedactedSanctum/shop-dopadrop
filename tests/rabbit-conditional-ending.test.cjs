const test=require('node:test');
const assert=require('node:assert/strict');
const {createConditionalMemberStore}=require('../src/backend/rabbitConditionalMemberStore.js');
const {selectNarrativeEnding,confirmNarrativeEnding}=require('../src/backend/rabbitEnding.js');
const {createWixPrestigeCommit,inspectPrestigeCommit}=require('../src/backend/rabbitWixPrestigeCommit.js');
const {resolveInitialFinale}=require('../src/backend/rabbitFinaleLedger.js');
const {isCommittedChronicleReceipt,PRESTIGE_RECEIPTS}=require('../src/backend/rabbitChronicle.js');
const {RABBIT_SOFT_GATES}=require('../src/backend/rabbitSoftGateRegistry.js');
const {CLAIMS_COLLECTION}=require('../src/backend/rabbitClaimLedger.js');
const id='TEST-MEMBER',members='RabbitHuntMembers',first='TEST-FIRST-RUN-0001',second='TEST-SECOND-RUN-0001';
const ending='2026-12-26T12:00:00.000Z',now='2026-12-27T12:00:00.000Z';
function fixture(confirmed=true){
 return {_id:id,memberId:id,runId:first,runWriteFence:'TEST-WRITE-FENCE-001',version:7,_updatedDate:new Date(ending),
 foundIds:Array.from({length:50},(_,i)=>i+1),foundCount:50,caveUnlocked:true,caveEntered:true,
 forestState:{encounters:[...RABBIT_SOFT_GATES.forest.prelude,RABBIT_SOFT_GATES.cave.finale],
 fragments:[RABBIT_SOFT_GATES.tavern.marker,RABBIT_SOFT_GATES.cave.catacombsMarker],
 tavern:{notes:'Original synthetic journal',revision:2,checkpointAt:ending}},
 lootgremState:{node:'reward',claimAuthorized:true},rewardStatus:'eligible',rewardChoice:confirmed?'loyalty_points':null,
 rewardLoyaltyBranch:confirmed?'prestige':null,prestigeCount:0,loyaltyPoints:1234,
 mainQuestCompletedAt:'2026-12-26T11:59:00.000Z',...(confirmed?{runEnding:'hearthkeeper',runEndingConfirmed:true,runEntitlementStatus:'earned',runEntitlementPoints:500,
 runEndingConfirmedAt:ending,firstCompletedRunId:first,firstConfirmedEnding:'hearthkeeper',firstEndingConfirmedAt:ending}:{})};
}
function fake(initial,breakAt){
 const tables=new Map(),calls=[];let tick=0,serial=0;
 const table=c=>{if(!tables.has(c))tables.set(c,new Map());return tables.get(c)};
 const cp=structuredClone, clock=()=>new Date(now);
 if(initial)table(members).set(id,cp(initial));
 const maybe=(phase)=>{if(phase===breakAt)throw Error('SYNTHETIC_INTERRUPTION');};
 const eq=(a,b)=>a instanceof Date||b instanceof Date?new Date(a).getTime()===new Date(b).getTime():a===b;
 const data={
 async get(c,key){calls.push(['get',c]);const value=table(c).get(key);if(!value)throw Object.assign(Error('missing'),{code:'WDE0073'});return cp(value)},
 async insert(c,row){calls.push(['insert',c]);if(c===PRESTIGE_RECEIPTS)maybe('receipt');if(table(c).has(row._id))throw Object.assign(Error('duplicate'),{code:'WDE0074'});let n={...cp(row),_updatedDate:new Date(Date.parse(now)+ ++tick)};table(c).set(n._id,n);return cp(n)},
 query(c){let key,value;return {eq(k,v){key=k;value=v;return this},limit(){return this},async find(){calls.push(['query',c]);return {items:[...table(c).values()].filter(r=>r[key]===value).map(r=>cp(r))}}}}
 };
 const sdkUpdate=async(c,row,{condition:{filter}})=>{
 calls.push(['conditional',c]);
 if(c===CLAIMS_COLLECTION)maybe('terminal');
 if(c===members&&row.prestigeCommitState==='prepared')maybe('prepare');
 if(c===members&&row.prestigeCommitState==='committed')maybe('release');
 const old=table(c).get(row._id);
 if(!old||!Object.entries(filter).every(([k,v])=>'$exists' in v ? (old[k]!==undefined)===v.$exists : eq(old[k],v.$eq)))return cp(old);
 const n={...cp(row),_updatedDate:new Date(Date.parse(now)+ ++tick)};
 table(c).set(row._id,n);return cp(n);
 };
 const store=createConditionalMemberStore({read:async key=>{const r=table(members).get(key);return r?cp(r):null},
 insert:r=>data.insert(members,r),update:(r,condition)=>sdkUpdate(members,r,{condition}),
 fresh:key=>({_id:key,memberId:key,foundIds:[]}),makeId:()=>`TEST-SERVER-ID-${String(++serial).padStart(8,'0')}`,clock});
 return {store,data,sdkUpdate,calls,clock,table};
}
test('fresh and legacy first writes are conditional and preserve original progress',async()=>{
 const f=fake();let a=await f.store.load(id),b=await f.store.load(id);
 assert.equal(f.table(members).size,0);await f.store.save(a);await assert.rejects(f.store.save(b),/WRITE_UNCONFIRMED/);
 const legacy=fixture(false);delete legacy.runId;delete legacy.runWriteFence;
 const g=fake(legacy),old=await g.store.load(id),stale=await g.store.load(id);
 assert.equal(old.foundCount,50);await g.store.save(old);await assert.rejects(g.store.save(stale),/WRITE_CONFLICT/);
 const saved=await g.store.load(id);assert.equal(saved.runId,old.runId);assert.equal(saved.foundCount,50);
 assert.equal(saved.forestState.tavern.notes,'Original synthetic journal');
});
test('concurrent writes rotate fence and never fall back to blind overwrite',async()=>{
 const f=fake(fixture(false)),a=await f.store.load(id),b=await f.store.load(id);
 a.runEndingDraft='hearthkeeper';b.runEndingDraft='open_path';
 await f.store.save(a);await assert.rejects(f.store.save(b),/WRITE_CONFLICT/);
 assert.equal((await f.store.load(id)).runEndingDraft,'hearthkeeper');
 assert.equal(f.calls.filter(x=>x[0]==='insert').length,0);
});
test('narrative proof is server-timed, complete, selected, and stale requests rejected',async()=>{
 const f=fake(fixture(false));let s=await f.store.load(id);
 const request={runId:first,expectedVersion:s.version,ending:'chronicle_keeper',confirmedAt:'1900-01-01'};
 assert.throws(()=>selectNarrativeEnding({...s,caveEntered:false},request),/GATE_INCOMPLETE/);
 assert.throws(()=>selectNarrativeEnding(s,{...request,runId:'FORGED'}),/STALE_RUN/);
 assert.throws(()=>selectNarrativeEnding(s,{...request,ending:'prestige'}),/UNKNOWN/);
 assert.throws(()=>confirmNarrativeEnding(s,request,new Date(now)),/SELECTION_REQUIRED/);
 s=await f.store.save(selectNarrativeEnding(s,request));
 assert.throws(()=>confirmNarrativeEnding(s,request,new Date(now)),/STALE_RUN/);
 s=await f.store.save(confirmNarrativeEnding(s,{...request,expectedVersion:s.version},new Date(now)).state);
 assert.equal(s.firstEndingConfirmedAt,now);assert.equal(s.firstCompletedRunId,first);assert.equal(s.firstConfirmedEnding,'chronicle_keeper');
 assert.equal(confirmNarrativeEnding(s,request,new Date(now)).already,true);
 assert.throws(()=>confirmNarrativeEnding(s,{...request,ending:'open_path'},new Date(now)),/ALREADY_CONFIRMED/);
});
async function replay(f){
 const member=await f.store.load(id);
 const adapter=createWixPrestigeCommit({data:f.data,sdkUpdate:f.sdkUpdate,memberStore:f.store,member,clock:f.clock});
 return resolveInitialFinale({member,choice:'prestige',now,successorRunId:second},adapter);
}
test('real adapter protocol creates exactly one earned receipt, resets only run, then releases',async()=>{
 const f=fake(fixture());const result=await replay(f);
 assert.equal(result.status,'prestiged');assert.equal(result.pointsDebited,0);assert.equal(result.pointsAwarded,0);
 assert.equal(isCommittedChronicleReceipt(result.receipt,id,new Date(now)),true);
 const row=await f.store.load(id);
 assert.equal(row.runId,second);assert.equal(row.foundCount,0);assert.equal(row.loyaltyPoints,1234);
 assert.equal(row.forestState.tavern.notes,'Original synthetic journal');assert.equal(row.prestigeCommitState,'committed');
 assert.equal(f.table(PRESTIGE_RECEIPTS).size,1);assert.equal(f.table(CLAIMS_COLLECTION).get(id).status,'prestiged');
 assert.equal((await inspectPrestigeCommit({memberId:id,memberStore:f.store,data:f.data,clock:f.clock})).phase,'complete');
 assert.ok(f.calls.every(x=>[members,CLAIMS_COLLECTION,PRESTIGE_RECEIPTS].includes(x[1])));
 await assert.rejects(replay(f));assert.equal(f.table(PRESTIGE_RECEIPTS).size,1);
});
for(const [fault,phase,receipt] of [
 ['prepare','reservation_member_not_prepared',false],
 ['terminal','successor_prepared_claim_pending',false],
 ['receipt','terminal_claim_receipt_missing',false],
 ['release','receipt_committed_release_pending',true]
]){
 test('interruption at '+fault+' cannot duplicate or unlock unearned reward',async()=>{
 const f=fake(fixture(),fault);await assert.rejects(replay(f),/RECONCILIATION_REQUIRED/);
 assert.equal(f.table(PRESTIGE_RECEIPTS).size,receipt?1:0);
 assert.equal((await inspectPrestigeCommit({memberId:id,memberStore:f.store,data:f.data,clock:f.clock})).phase,phase);
 if(fault!=='prepare')await assert.rejects(f.store.save(await f.store.load(id)),/RECONCILIATION_REQUIRED/);
 await assert.rejects(replay(f));assert.equal(f.table(PRESTIGE_RECEIPTS).size,receipt?1:0);
 });
}
test('conditional challenge binds persisted successor revision and rejects stale attempts',async()=>{
 const {issueChallenge,verifyChallenge}=require('../src/backend/rabbitChallenge.js');
 const {addFind}=require('../src/backend/rabbitCore.js');
 const {HUNT_ROUTE}=require('../src/backend/rabbitContent.js');
 const f=fake(),s=await f.store.load(id);
 const issued=issueChallenge(s,{memberId:id,buttonId:1,pagePath:HUNT_ROUTE[0],now,token:'synthetic-test'});
 issued.state.activeChallenge.stateVersion=s.version+1;
 await f.store.save(issued.state);
 const saved=await f.store.load(id);
 const attempt={memberId:id,buttonId:1,pagePath:HUNT_ROUTE[0],token:'synthetic-test',stateVersion:saved.version,now:new Date(Date.parse(now)+400)};
 assert.throws(()=>verifyChallenge(saved.activeChallenge,{...attempt,stateVersion:1}),/STATE_CHANGED/);
 saved.activeChallenge=verifyChallenge(saved.activeChallenge,attempt).challenge;
 const found=addFind(saved,1,HUNT_ROUTE[0]).state;found.activeChallenge=null;
 await f.store.save(found);assert.equal((await f.store.load(id)).foundCount,1);
 await assert.rejects(f.store.save({...found,prestigeCommitState:'committed'}),/PRESTIGE_PROOF_INVALID/);
});
test('SDK options send the plain raw filter, never a nested filter or unconditional update',()=>{
 const {wixSdkConditionalOptions}=require('../src/backend/rabbitConditionalMemberStore.js');
 const filter={runWriteFence:{$eq:'TEST-FENCE'},version:{$eq:7}};
 assert.deepEqual(wixSdkConditionalOptions({condition:{filter}}),{condition:filter});
 for(const options of [null,{}, {condition:{}}, {condition:{filter:{}}}])
 assert.throws(()=>wixSdkConditionalOptions(options),/CONDITION_REQUIRED/);
});
