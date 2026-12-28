const test=require('node:test');
const assert=require('node:assert/strict');
const {completeFinale,assertFinaleChoice,selectLoyaltyBranch,prestigeAvailability,planFirstEntitlementPrestige,finaleDiscountCents}=require('../src/backend/rabbitFinale.js');
const {resolveInitialFinale}=require('../src/backend/rabbitFinaleLedger.js');
const {RABBIT_SOFT_GATES}=require('../src/backend/rabbitSoftGateRegistry.js');
const {publicState,normaliseState}=require('../src/backend/rabbitCore.js');
const {LOOTGREM_DIALOGUE,transitionLootgrem}=require('../src/backend/rabbitContent.js');
const {caveSnapshot}=require('../src/public/rabbitCaveView.js');
const {previewClaim}=require('../src/backend/rabbitReconciliation.js');

const clone=structuredClone;
const now='2026-12-27T12:00:00.000Z',ending='2026-12-26T12:00:00.000Z';
function member(branch='take_points',choice='loyalty_points'){
 return {_id:'TEST-MEMBER',memberId:'TEST-MEMBER',runId:'TEST-RUN-FIRST',version:7,
 foundIds:Array.from({length:50},(_,i)=>i+1),foundCount:50,caveUnlocked:true,caveEntered:true,
 forestState:{encounters:[...RABBIT_SOFT_GATES.forest.prelude,RABBIT_SOFT_GATES.cave.finale],
 fragments:[RABBIT_SOFT_GATES.tavern.marker,RABBIT_SOFT_GATES.cave.catacombsMarker],
 bonds:{mothkeeper:4},completedDays:[1],tavern:{notes:'Original journal',revision:2,quiet:true,checkpointAt:ending,brew:'fictional tea'}},
 lootgremState:{node:'reward',claimAuthorized:true},rewardStatus:'eligible',rewardChoice:choice,rewardLoyaltyBranch:branch,
 prestigeCount:0,runEnding:'hearthkeeper',runEndingConfirmed:true,runEntitlementStatus:'earned',runEntitlementPoints:500,runEndingConfirmedAt:ending,firstCompletedRunId:'TEST-RUN-FIRST',firstConfirmedEnding:'hearthkeeper',firstEndingConfirmedAt:ending,
 mainQuestCompletedAt:'2026-12-26T11:59:00.000Z',loyaltyPoints:1234};
}
function adapter(initial,fail){
 let saved=clone(initial),reservation=null,receipt=null,pointCalls=0,couponCalls=0,replayCalls=0,receiptCalls=0;
 let calls=[];
 return {reads:()=>({saved,reservation,receipt,pointCalls,couponCalls,replayCalls,receiptCalls,calls}),
 async reserve(id,choice){calls.push('reserve');if(reservation)return {isNew:false,claim:clone(reservation)};reservation={_id:id,choice,status:'pending'};return {isNew:true,claim:clone(reservation)}},
 async awardPoints(req){calls.push('points');pointCalls++;assert.equal(req.amount,500);if(fail==='points')throw Error('unknown provider');return {transactionId:'TEST-TX'}},
 async createSingleUseOrderCoupon(req){calls.push('coupon');couponCalls++;assert.equal(req.maxDiscountCents,5000);assert.equal(req.percent,50);assert.equal(req.currency,'AUD');assert.equal(req.maxUses,1);assert.equal(req.scope,'order');return {...req,couponId:'TEST-COUPON',code:'SYNTHETIC-ONLY-NOT-REDEEMABLE',verified:true,serverSideCapVerified:fail!=='uncapped'}},
 async compareAndSaveReplay(req){calls.push('replay');replayCalls++;if(fail==='replay')throw Error('uncertain member save');assert.equal(saved.version,req.expectedVersion);assert.equal(saved.runId,req.expectedRunId);assert.equal(req.next.loyaltyPoints,saved.loyaltyPoints);saved=clone(req.next);return clone(saved)},
 async completeClaim(claim,fields){calls.push('complete');assert.equal(reservation.status,'pending');if(fail==='completion')throw Error('uncertain claim commit');Object.assign(reservation,fields);return clone(reservation)},
 async insertCommittedPrestigeReceipt(value){calls.push('receipt');receiptCalls++;assert.equal(reservation.status,'prestiged');assert.equal(saved.runId,value.firstSuccessorRunId);if(fail==='receipt')throw Error('unknown receipt outcome');receipt=clone(value);return clone(receipt)},
 async releaseCommittedReplay({memberId,receipt:proof}){calls.push('release');assert.equal(proof._id,memberId);saved={...saved,prestigeCommitState:'committed'};return clone(saved)}
 };
}
const req=(m,choice)=>({member:m,choice,now,successorRunId:'TEST-RUN-SECOND'});

test('exact 50 discoveries and all four guardians, Tavern and Catacombs required',()=>{
 const all=member();assert.equal(completeFinale(all),true);
 for(const mutated of [
 {...all,foundIds:all.foundIds.slice(0,49)}, {...all,foundIds:[...all.foundIds.slice(0,49),49]},
 {...all,caveEntered:false},{...all,foundCount:49},
 {...all,forestState:{...all.forestState,encounters:all.forestState.encounters.slice(0,3)}},
 {...all,forestState:{...all.forestState,fragments:[RABBIT_SOFT_GATES.tavern.marker]}},
 {...all,forestState:{...all.forestState,fragments:[RABBIT_SOFT_GATES.cave.catacombsMarker]}}
 ])assert.throws(()=>assertFinaleChoice(mutated,'loyalty_points'),/REWARD_GATE_INCOMPLETE/);
});
test('first presentation has two reward paths, not prestige as a third top-level reward',()=>{
 const options=LOOTGREM_DIALOGUE.reward.choices;
 assert.deepEqual(options.map(x=>x.id),['claim','code','later']);
 assert.match(options[1].text,/50%.*max A\$50/);
 assert.match(options[0].text,/500 loyalty points/);
 assert.equal(transitionLootgrem({node:'reward'},'reward','claim',{rewardStatus:'eligible'}).rewardChoice,'loyalty_points');
});
test('loyalty selection opens second-stage take or prestige, explicit confirmation required',()=>{
 const m=member(null);assert.throws(()=>assertFinaleChoice(m,'loyalty_points'),/REWARD_CHOICE_MISMATCH/);
 const snap=caveSnapshot(publicState(normaliseState(m)));
 assert.deepEqual(snap.choices.slice(0,2).map(x=>x.id),['loyalty_take','loyalty_prestige']);
 const selected=selectLoyaltyBranch(m,'take_points');
 assert.doesNotThrow(()=>assertFinaleChoice(selected,'loyalty_points'));
 assert.throws(()=>assertFinaleChoice(selected,'prestige'),/REWARD_CHOICE_MISMATCH/);
 assert.throws(()=>assertFinaleChoice(selected,'checkout_code'),/REWARD_CHOICE_MISMATCH/);
 assert.equal(caveSnapshot(publicState(normaliseState(selected))).choices[0].id,'confirm_reward');
});
test('code route has one confirmation, never loyalty branch',()=>{
 const m=member(null,'checkout_code');assert.throws(()=>selectLoyaltyBranch(m,'prestige'),/REWARD_CHOICE_MISMATCH/);
 assert.equal(caveSnapshot(publicState(normaliseState(m))).choices[0].id,'confirm_reward');
 assert.doesNotThrow(()=>assertFinaleChoice(m,'checkout_code'));
});
test('amount math uses integer cents and AUD cap',()=>{
 assert.equal(finaleDiscountCents(6000,'AUD'),3000);assert.equal(finaleDiscountCents(10000,'AUD'),5000);
 assert.equal(finaleDiscountCents(15000,'AUD'),5000);assert.equal(finaleDiscountCents(1,'AUD'),0);
 for(const n of [-1,1.5,NaN,Infinity])assert.throws(()=>finaleDiscountCents(n,'AUD'),/INVALID/);
 assert.throws(()=>finaleDiscountCents(6000,'USD'),/INVALID/);
});
test('500 points branch award once, duplicate returns same transaction and different choice blocked',async()=>{
 const m=member(),a=adapter(m);
 const first=await resolveInitialFinale(req(m,'loyalty_points'),a);
 assert.equal(first.points,500);assert.equal(first.status,'awarded');
 const again=await resolveInitialFinale(req(m,'loyalty_points'),a);assert.equal(again.already,true);
 await assert.rejects(resolveInitialFinale(req(member(null,'checkout_code'),'checkout_code'),a),/ALREADY_CLAIMED/);
 assert.equal(a.reads().pointCalls,1);assert.equal(a.reads().couponCalls,0);assert.equal(a.reads().receiptCalls,0);
});
test('one-use capped coupon is verified before terminal claim; duplicate emits no extra coupon',async()=>{
 const m=member(null,'checkout_code'),a=adapter(m);
 const first=await resolveInitialFinale(req(m,'checkout_code'),a);assert.equal(first.status,'code_issued');
 const again=await resolveInitialFinale(req(m,'checkout_code'),a);assert.equal(again.already,true);assert.equal(first.code,again.code);
 await assert.rejects(resolveInitialFinale(req(member(),'loyalty_points'),a),/ALREADY_CLAIMED/);
 assert.equal(a.reads().couponCalls,1);assert.equal(a.reads().pointCalls,0);
});
test('uncapped or unverified coupon never terminally issues or returns code; retry locked',async()=>{
 const m=member(null,'checkout_code'),a=adapter(m,'uncapped');
 await assert.rejects(resolveInitialFinale(req(m,'checkout_code'),a),/RECONCILIATION_REQUIRED/);
 await assert.rejects(resolveInitialFinale(req(m,'checkout_code'),a),/RECONCILIATION_REQUIRED/);
 assert.equal(a.reads().reservation.status,'pending');assert.equal(a.reads().couponCalls,1);
});
test('prestige from unclaimed entitlement preserves existing balance and resets only run',()=>{
 const m=member('prestige');const p=planFirstEntitlementPrestige(m,{now,successorRunId:'TEST-RUN-SECOND'});
 assert.equal(p.pointsDebited,0);assert.equal(p.pointsAwarded,0);assert.equal(p.relinquishedPoints,500);
 assert.equal(p.next.loyaltyPoints,1234);assert.deepEqual(p.next.foundIds,[]);assert.deepEqual(p.next.forestState.encounters,[]);
 assert.equal(p.next.forestState.tavern.notes,'Original journal');assert.equal(p.next.forestState.tavern.revision,2);
 assert.equal(p.next.forestState.tavern.checkpointAt,undefined);assert.equal(p.next.rewardStatus,'not_eligible');
 assert.equal(p.next.runId,'TEST-RUN-SECOND');assert.equal(p.next.prestigeCount,1);assert.equal(p.next.version,8);
 assert.equal(p.receipt.producer,'prestige_commit_v1');assert.equal(p.receipt.status,'prepared');assert.equal(p.receipt.lifetimeMode,'PRESTIGE');
 assert.equal(m.foundCount,50);assert.equal(m.loyaltyPoints,1234);
});
test('prestige requires trusted confirmed ending and 24h, count cap and distinct run IDs',()=>{
 const m=member('prestige');
 assert.equal(prestigeAvailability(m,new Date(now)).ok,true);
 assert.equal(prestigeAvailability(m,new Date('2026-12-27T11:59:59.999Z')).reason,'PRESTIGE_COOLDOWN');
 assert.equal(prestigeAvailability({...m,firstConfirmedEnding:null},new Date(now)).reason,'PRESTIGE_ENDING_REQUIRED');
 assert.equal(prestigeAvailability({...m,prestigeCount:10},new Date(now)).reason,'PRESTIGE_LIMIT_REACHED');
 assert.throws(()=>planFirstEntitlementPrestige(m,{now,successorRunId:m.runId}),/PROOF_INVALID/);
});
test('prestige commits member and terminal claim before owner-only receipt; no financial provider',async()=>{
 const m=member('prestige'),a=adapter(m);
 const result=await resolveInitialFinale(req(m,'prestige'),a);
 assert.equal(result.status,'prestiged');assert.equal(result.pointsDebited,0);assert.equal(result.pointsAwarded,0);
 assert.deepEqual(a.reads().calls,['reserve','replay','complete','receipt','release']);
 assert.equal(a.reads().pointCalls,0);assert.equal(a.reads().couponCalls,0);
 await assert.rejects(resolveInitialFinale(req(m,'prestige'),a),/RECONCILIATION_REQUIRED/);
 await assert.rejects(resolveInitialFinale(req(member(),'loyalty_points'),a),/ALREADY_CLAIMED/);
 assert.equal(a.reads().replayCalls,1);assert.equal(a.reads().receiptCalls,1);
});
test('uncertain replay or terminal claim prevents receipt, no automatic retry',async()=>{
 for(const fail of ['replay','completion','receipt']){
  const m=member('prestige'),a=adapter(m,fail);
  await assert.rejects(resolveInitialFinale(req(m,'prestige'),a),/RECONCILIATION_REQUIRED/);
  await assert.rejects(resolveInitialFinale(req(m,'prestige'),a),/RECONCILIATION_REQUIRED/);
  assert.equal(a.reads().receipt,null);assert.equal(a.reads().replayCalls,1);
  if(fail!=='receipt')assert.equal(a.reads().receiptCalls,0);
  assert.equal(a.reads().pointCalls,0);assert.equal(a.reads().couponCalls,0);
 }
});
test('pending/uncertain/awarded/code issued/prestiged reject new reward or selection',()=>{
 for(const rewardStatus of ['pending','reconciliation_required','awarded','code_issued','prestiged']){
  const m={...member(),rewardStatus};assert.throws(()=>selectLoyaltyBranch(m,'prestige'),/REWARD_/);
 }
});
test('reconciliation for a prestige reservation cannot propose points',async()=>{
 const result=await previewClaim('TEST-MEMBER',{readClaim:async()=>({_id:'TEST-MEMBER',choice:'prestige',status:'pending'})},{now:new Date(now),previewId:'synthetic'});
 assert.equal(result.decision,'hold');assert.equal(result.reason,'prestige_requires_receipt_review');assert.equal(result.pointsToIssue,0);
});
test('all web provider flags remain off and old shared coupon cannot be returned',()=>{
 const text=require('node:fs').readFileSync('src/backend/rabbitHole.web.js','utf8');
 assert.match(text,/const REWARD_ISSUANCE_ENABLED = false/);assert.match(text,/const PRESTIGE_REPLAY_ENABLED = false/);
 assert.doesNotMatch(text,/TANGLEBRIGHT_REWARD\.code/);
 assert.match(text,/CHECKOUT_CODE_PROVIDER_NOT_CONFIGURED/);assert.match(text,/const CONDITIONAL_STATE_WRITES_ENABLED = false/);assert.match(text,/!PRESTIGE_REPLAY_ENABLED \|\| !CONDITIONAL_STATE_WRITES_ENABLED/);
});
test('actual hunt core simulates 50 sequential discoveries with milestone pauses, Tavern, Catacombs and finale',()=>{
 const {addFind,normaliseState}=require('../src/backend/rabbitCore.js');
 const {HUNT_ROUTE}=require('../src/backend/rabbitContent.js');
 const {requiresGuardian}=require('../src/backend/rabbitProgression.js');
 const {journeyPhase,advanceJourneyState}=require('../src/backend/rabbitJourneyGate.js');
 let s=normaliseState({_id:'TEST-MEMBER',memberId:'TEST-MEMBER',foundIds:[],rewardStatus:'not_eligible'});
 for(let id=1;id<=50;id++){
   s=addFind(s,id,HUNT_ROUTE[id-1]).state;
   if([20,30,40].includes(id)){
     assert.equal(requiresGuardian(s),true);
     assert.throws(()=>addFind(s,id+1,HUNT_ROUTE[id]),/HUNT_GUARDIAN_REQUIRED/);
     s.forestState.encounters.push(RABBIT_SOFT_GATES.forest.prelude[[20,30,40].indexOf(id)]);
   }
 }
 assert.equal(s.foundCount,50);assert.equal(journeyPhase(s,'cave'),'tavern-required');
 assert.equal(completeFinale(s),false);
 s=advanceJourneyState(s,'tavern','rest');assert.equal(journeyPhase(s,'cave'),'catacombs');
 s=advanceJourneyState(s,'cave','catacombs');assert.equal(journeyPhase(s,'cave'),'lair');
 s.forestState.encounters.push(RABBIT_SOFT_GATES.cave.finale);s.caveEntered=true;
 assert.equal(journeyPhase(s,'cave'),'reward');assert.equal(completeFinale(s),true);
 s.lootgremState={node:'reward',claimAuthorized:true};s.rewardChoice='loyalty_points';
 assert.throws(()=>assertFinaleChoice(s,'loyalty_points'),/MISMATCH/);
 s=selectLoyaltyBranch(s,'take_points');assert.doesNotThrow(()=>assertFinaleChoice(s,'loyalty_points'));
});
test('race between a code and points choice reserves only one reward',async()=>{
 let m=member(),a=adapter(m);
 const results=await Promise.allSettled([resolveInitialFinale(req(m,'loyalty_points'),a),resolveInitialFinale(req(member(null,'checkout_code'),'checkout_code'),a)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(a.reads().pointCalls+a.reads().couponCalls,1);
 assert.equal(a.reads().receiptCalls,0);
});
test('legacy unclaimed reward selection must be explicitly cleared before story confirmation',()=>{
 const m=member();m.runEndingConfirmed=false;
 const snapshot=caveSnapshot({...publicState(normaliseState(m)),endingSelectionEnabled:true});
 assert.deepEqual(snapshot.choices.map(c=>c.id),['change_reward','postpone_reward']);
 assert.match(snapshot.hint,/still saved/);
 const back=transitionLootgrem(m.lootgremState,'reward','later',m);
 assert.equal(back.rewardChoice,null);
 const fresh=caveSnapshot({...publicState(normaliseState({...m,rewardChoice:null,rewardLoyaltyBranch:null})),endingSelectionEnabled:true});
 assert.equal(fresh.choices.length,3);
 assert.ok(fresh.choices.every(c=>c.id.startsWith('ending_')));
});
