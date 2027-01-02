const test=require('node:test'),assert=require('node:assert/strict');
const {validPrestigeRunHistory,subsequentRunAvailability,planSubsequentPrestige,assertTerminalBonus,assertInitialPrestigeLedger,verifiedPrestigeEndings}=require('../src/backend/rabbitPrestigeCycles.js');
const {resolveTerminalBonus,terminalPublicStatus}=require('../src/backend/rabbitTerminalBonus.js');
const {caveSnapshot}=require('../src/public/rabbitCaveView.js');
const {RABBIT_SOFT_GATES:g}=require('../src/backend/rabbitSoftGateRegistry.js');
const date=i=>new Date(Date.UTC(2026,10,1+i*2)).toISOString(),now=new Date(date(12));
const id='SYNTHETIC-MEMBER';
const receipt={_id:id,memberId:id,schemaVersion:1,producer:'prestige_commit_v1',status:'committed',lifetimeMode:'PRESTIGE',prestigeCount:1,
 firstCompletedRunId:'run-0',firstSuccessorRunId:'run-1',firstEndingConfirmedAt:date(0),firstPrestigeCompletedAt:date(1),firstConfirmedEnding:'hearthkeeper'};
function member(count=10){return {_id:id,memberId:id,runId:'run-'+count,version:7,prestigeCount:count,prestigeReceiptId:id,lifetimeRewardMode:'PRESTIGE',prestigeCommitState:'committed',prestigeEntitlementsRelinquishedPoints:count*500,
 firstCompletedRunId:'run-0',firstEndingConfirmedAt:date(0),firstConfirmedEnding:'hearthkeeper',
 prestigeRunHistory:Array.from({length:count},(_,i)=>({cycle:i+1,completedRunId:'run-'+i,successorRunId:'run-'+(i+1),ending:i===0?'hearthkeeper':'chronicle_keeper',endingConfirmedAt:date(i),prestigeAt:date(i+1),earnedEntitlementPoints:500,relinquishedEntitlementPoints:500,walletPointsAwarded:0,walletPointsDebited:0,rewardMode:'PRESTIGE'})),
 foundIds:Array.from({length:50},(_,i)=>i+1),foundCount:50,caveUnlocked:true,caveEntered:true,
 forestState:{encounters:[...g.forest.prelude,g.cave.finale],fragments:[g.tavern.marker,g.cave.catacombsMarker],tavern:{notes:'Preserved notes'}},
 lootgremState:{node:'reward'},rewardStatus:'eligible',runEnding:'open_path',runEndingConfirmed:true,runEntitlementStatus:count===10?'terminal_bonus':'earned',runEntitlementPoints:count===10?250:500,runEndingConfirmedAt:date(count+1),mainQuestCompletedAt:date(count),loyaltyPoints:123};}
const req=m=>({runId:m.runId,expectedVersion:m.version});
test('subsequent run proof requires original receipt and intact ordered ten-or-fewer unique run history',()=>{
 const m=member(5);assert.ok(validPrestigeRunHistory(m,receipt,now));
 for(const r of [{...receipt,status:'prepared'},{...receipt,prestigeCount:2},{...receipt,firstSuccessorRunId:'forged'}])assert.equal(validPrestigeRunHistory(m,r,now),false);
 for(const h of [m.prestigeRunHistory.slice(1),m.prestigeRunHistory.map((x,i)=>i===3?{...x,successorRunId:'run-0'}:x),
 m.prestigeRunHistory.map((x,i)=>i===3?{...x,prestigeAt:x.endingConfirmedAt}:x),
 m.prestigeRunHistory.map((x,i)=>i===3?{...x,earnedEntitlementPoints:250}:x),m.prestigeRunHistory.map((x,i)=>i===3?{...x,walletPointsAwarded:500}:x)])assert.equal(validPrestigeRunHistory({...m,prestigeRunHistory:h},receipt,now),false);
 assert.deepEqual(verifiedPrestigeEndings(m,receipt,now).sort(),['chronicle_keeper','hearthkeeper','open_path']);
 assert.deepEqual(verifiedPrestigeEndings({...m,prestigeRunHistory:[]},receipt,now),[]);
 assert.equal(validPrestigeRunHistory({...m,prestigeEntitlementsRelinquishedPoints:2000},receipt,now),false);
});
test('initial lifetime claim must prove relinquished initial entitlement, never coupon or points',()=>{
 const claim={_id:id,status:'prestiged',choice:'prestige',prestigeReceiptId:id,runId:'run-0',successorRunId:'run-1'};
 assert.doesNotThrow(()=>assertInitialPrestigeLedger(claim,receipt,id));
 for(const c of [null,{...claim,choice:'checkout_code'},{...claim,status:'pending'},{...claim,successorRunId:'forged'}])assert.throws(()=>assertInitialPrestigeLedger(c,receipt,id),/HISTORY_UNVERIFIED/);
});
test('later replay has per-ending cooldown, exact revision, next unique run, no new points and preserves history',()=>{
 const m=member(5);assert.equal(subsequentRunAvailability(m,new Date(m.runEndingConfirmedAt)).reason,'PRESTIGE_COOLDOWN');
 const p=planSubsequentPrestige(m,receipt,{...req(m),now,successorRunId:'run-6'});
 assert.equal(p.next.prestigeCount,6);assert.equal(p.next.foundCount,0);assert.equal(p.next.loyaltyPoints,123);assert.equal(p.next.forestState.tavern.notes,'Preserved notes');
 assert.deepEqual(p.next.prestigeRunHistory.slice(0,5),m.prestigeRunHistory);
 assert.equal(p.pointsDebited,0);assert.equal(p.pointsAwarded,0);assert.equal(p.earnedEntitlementPoints,500);assert.equal(p.relinquishedEntitlementPoints,500);
 assert.equal(p.next.prestigeEntitlementsRelinquishedPoints,3000);assert.equal(p.next.runEntitlementPoints,0);
 for(const opts of [{expectedVersion:6},{successorRunId:'run-1'}])assert.throws(()=>planSubsequentPrestige(m,receipt,{...req(m),now,successorRunId:'run-6',...opts}),/STALE_RUN/);
});
test('terminal requires 10 prestiges AND completed 11th run; no tenth replay or early bonus',()=>{
 const m=member();assert.equal(subsequentRunAvailability(m,now).reason,'PRESTIGE_LIMIT_REACHED');
 assert.equal(assertTerminalBonus(m,receipt,req(m),now).amount,250);
 for(const a of [member(9),{...m,foundIds:m.foundIds.slice(0,49)},{...m,runEndingConfirmed:false},{...m,prestigeRunHistory:[]},{...m,runEntitlementStatus:'earned',runEntitlementPoints:500}])assert.throws(()=>assertTerminalBonus(a,receipt,req(a),now));
});
test('terminal provider outcome uncertain stays reserved, no duplicate; completed readback is idempotent',async()=>{
 const m=member();let claim=null,calls=0,fail=true;
 const a={reserve:async plan=>claim?{isNew:false,claim}:{isNew:true,claim:claim={_id:id,memberId:id,runId:m.runId,amount:250,idempotencyKey:plan.idempotencyKey,status:'pending'}},
 earnPoints:async()=>{calls++;if(fail)throw Error('UNKNOWN');return {transactionId:'SYNTHETIC-TXN'}},
 complete:async(c,tx)=>claim={...c,status:'awarded',transactionId:tx}};
 const input={state:m,receipt,request:req(m),now};
 await assert.rejects(resolveTerminalBonus(input,a),/TERMINAL_RECONCILIATION_REQUIRED/);
 await assert.rejects(resolveTerminalBonus(input,a),/TERMINAL_RECONCILIATION_REQUIRED/);assert.equal(calls,1);assert.equal(terminalPublicStatus(claim),'reconciliation_required');
 // Independent synthetic claim with known successful provider.
 claim=null;fail=false;const done=await resolveTerminalBonus(input,a);assert.equal(done.points,250);assert.equal((await resolveTerminalBonus(input,a)).alreadyAwarded,true);assert.equal(calls,2);
});
test('cycle and terminal screen never present initial reward choices; disabled provider stays clearly labelled',()=>{
 const base={caveUnlocked:true,lootgrem:{node:'reward'},runEndingConfirmed:true,prestigeReplayEnabled:true,prestigeAvailability:{ok:true},terminalAvailability:{ok:true}};
 const mid=caveSnapshot({...base,prestigeCount:5});assert.deepEqual(mid.choices.map(c=>c.id),['confirm_next_prestige','postpone_reward']);assert.match(mid.choices[0].label,/Hand in 500/);assert.match(mid.hint,/unclaimed 500-point/);
 const end=caveSnapshot({...base,prestigeCount:10,terminalRewardStatus:'unclaimed',rewardIssuanceEnabled:true,terminalRewardEnabled:false});
 assert.deepEqual(end.choices.map(c=>c.id),['claim_terminal_bonus']);assert.match(end.choices[0].label,/disabled/);assert.match(end.hint,/250.*A\$25/);
 assert.deepEqual(caveSnapshot({...base,prestigeCount:10,terminalRewardStatus:'awarded'}).choices,[]);
});
test('later cycle reconciliation recognises verified history; tampered terminal status stays locked',async()=>{
 const {inspectPrestigeCommit}=require('../src/backend/rabbitWixPrestigeCommit.js');
 const m=member(),claim={_id:id,status:'prestiged',choice:'prestige',prestigeReceiptId:id,runId:'run-0',successorRunId:'run-1'};
 const data={query(){return {eq(){return this},limit(){return this},async find(){return {items:[claim]}}}},async get(){return receipt}};
 assert.deepEqual(await inspectPrestigeCommit({memberId:id,memberStore:{load:async()=>m},data,clock:()=>now}),{phase:'complete',action:'none'});
 assert.equal((await inspectPrestigeCommit({memberId:id,memberStore:{load:async()=>({...m,prestigeRunHistory:[]})},data,clock:()=>now})).phase,'inconsistent');
 const paid={_id:id,memberId:id,amount:250,runId:m.runId,idempotencyKey:'rabbit-hole-terminal:'+id,status:'awarded',transactionId:'SYNTHETIC'};
 assert.equal(terminalPublicStatus(paid,m),'awarded');assert.equal(terminalPublicStatus({...paid,amount:500},m),'reconciliation_required');
});

test('terminal invitation is a fixed public URL gated by earned run proof, not payout or QA grants',()=>{
 const {terminalStoryInvitation,ALCHEMISE_JOURNEY_URL}=require('../src/backend/rabbitPrestigeCycles.js');
 const m=member(),claim={_id:id,status:'prestiged',choice:'prestige',prestigeReceiptId:id,runId:'run-0',successorRunId:'run-1'};
 assert.equal(ALCHEMISE_JOURNEY_URL,'https://alchemise-collective.probablykodama.chatgpt.site/#journey');
 assert.deepEqual(terminalStoryInvitation(m,receipt,claim,now),{available:true,url:ALCHEMISE_JOURNEY_URL});
 for(const state of [member(9),{...m,runEndingConfirmed:false},{...m,prestigeRunHistory:[]},{...m,runEntitlementPoints:500}])
 assert.deepEqual(terminalStoryInvitation(state,receipt,claim,now),{available:false});
 for(const proof of [null,{...receipt,status:'prepared'},{_id:id,status:'active',qaPreview:true}])
 assert.deepEqual(terminalStoryInvitation(m,proof,claim,now),{available:false});
 assert.deepEqual(terminalStoryInvitation(m,receipt,{...claim,choice:'checkout_code'},now),{available:false});
 const base={caveUnlocked:true,lootgrem:{node:'reward'},runEndingConfirmed:true,prestigeCount:10,terminalAvailability:{ok:true},terminalStoryInvitation:true,terminalRewardEnabled:false};
 assert.equal(caveSnapshot(base).choices.some(c=>c.id==='continue_alchemise_journey'),true);
 assert.equal(caveSnapshot({...base,terminalStoryInvitation:false}).choices.some(c=>c.id==='continue_alchemise_journey'),false);
 for(const status of ['awarded','reconciliation_required']){
   const v=caveSnapshot({...base,terminalRewardStatus:status});
   assert.deepEqual(v.choices.map(c=>c.id),['continue_alchemise_journey']);assert.equal(v.status.kind,'ready');
 }
});
