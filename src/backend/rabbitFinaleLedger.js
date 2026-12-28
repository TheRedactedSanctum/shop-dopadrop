// Synthetic/staging adapter contract: no Wix provider or production write here.
// Production must use a server-side conditional member write and owner-only receipt store.
import {
    assertFinaleChoice, FINALE_REWARD_POINTS, FINALE_COUPON_PERCENT, FINALE_COUPON_MAX_CENTS, planFirstEntitlementPrestige
} from './rabbitFinale.js';

function checkClaim(claim, memberId, choice, status) {
    if (!claim || claim._id !== memberId || claim.choice !== choice || claim.status !== status)
        throw new Error('REWARD_RECONCILIATION_REQUIRED');
}
function existingResult(claim, memberId, choice) {
    if (!claim || claim._id !== memberId) throw new Error('REWARD_RECONCILIATION_REQUIRED');
    if (claim.choice !== choice) throw new Error('REWARD_ALREADY_CLAIMED');
    if (choice === 'loyalty_points' && claim.status === 'awarded' && claim.transactionId)
        return { status:'awarded', points:FINALE_REWARD_POINTS, transactionId:claim.transactionId, already:true };
    if (choice === 'checkout_code' && claim.status === 'code_issued' && claim.couponId && claim.code)
        return { status:'code_issued', code:claim.code, couponId:claim.couponId, already:true };
    throw new Error('REWARD_RECONCILIATION_REQUIRED');
}

export async function resolveInitialFinale({ member, choice, now, successorRunId }, adapter) {
    assertFinaleChoice(member,choice);
    const memberId = member.memberId;
    if (!memberId || member._id !== memberId) throw new Error('REWARD_MEMBER_REQUIRED');
    // Validate a prestige plan before consuming the reward or reserving a claim.
    const plan = choice === 'prestige' ? planFirstEntitlementPrestige(member,{now,successorRunId}) : null;
    const reserve = await adapter.reserve(memberId,choice);
    if (!reserve.isNew) return existingResult(reserve.claim,memberId,choice);
    checkClaim(reserve.claim,memberId,choice,'pending');
    const key='rabbit-hole:'+memberId;
    try {
        if(choice==='loyalty_points'){
            const tx=await adapter.awardPoints({memberId,idempotencyKey:key,amount:FINALE_REWARD_POINTS});
            if(!tx?.transactionId) throw new Error('MISSING_TRANSACTION');
            const claim=await adapter.completeClaim(reserve.claim,{status:'awarded',transactionId:tx.transactionId});
            checkClaim(claim,memberId,choice,'awarded');
            if(claim.transactionId!==tx.transactionId) throw new Error('CLAIM_READBACK_MISMATCH');
            return {status:'awarded',points:FINALE_REWARD_POINTS,transactionId:tx.transactionId,already:false};
        }
        if(choice==='checkout_code'){
            const coupon=await adapter.createSingleUseOrderCoupon({memberId,idempotencyKey:key,percent:FINALE_COUPON_PERCENT,maxUses:1,scope:'order',currency:'AUD',maxDiscountCents:FINALE_COUPON_MAX_CENTS});
            if(!coupon?.code || !coupon?.couponId || coupon.percent!==50 || coupon.maxUses!==1 ||
                coupon.scope!=='order' || coupon.memberId!==memberId || coupon.verified!==true || coupon.currency!=='AUD' ||
                coupon.maxDiscountCents!==FINALE_COUPON_MAX_CENTS || coupon.serverSideCapVerified!==true)
                throw new Error('COUPON_PROVIDER_UNVERIFIED');
            const claim=await adapter.completeClaim(reserve.claim,{status:'code_issued',couponId:coupon.couponId,code:coupon.code});
            checkClaim(claim,memberId,choice,'code_issued');
            if(claim.code!==coupon.code || claim.couponId!==coupon.couponId) throw new Error('CLAIM_READBACK_MISMATCH');
            return {status:'code_issued',code:claim.code,couponId:claim.couponId,already:false};
        }
        // A provider-free replay. Adapter must atomically compare-and-swap this exact run/version.
        const saved=await adapter.compareAndSaveReplay({expectedVersion:member.version,expectedRunId:member.runId,next:plan.next});
        if(!saved || saved.memberId!==memberId || saved.version!==plan.next.version || saved.runId!==successorRunId ||
            saved.prestigeCount!==1 || saved.prestigeEntitlementsRelinquishedPoints!==500 || JSON.stringify(saved.prestigeRunHistory)!==JSON.stringify(plan.next.prestigeRunHistory) || saved.prestigeCommitState!=='prepared' || saved.prestigeReceiptId!==memberId || saved.lifetimeRewardMode!=='PRESTIGE' ||
            saved.foundCount!==0 || saved.foundIds?.length!==0 || saved.caveUnlocked!==false || saved.caveEntered!==false ||
            saved.loyaltyPoints!==member.loyaltyPoints || saved.forestState?.encounters?.length!==0 ||
            saved.forestState?.tavern?.notes!==member.forestState?.tavern?.notes) throw new Error('PRESTIGE_MEMBER_READBACK_MISMATCH');
        const claim=await adapter.completeClaim(reserve.claim,{status:'prestiged',prestigeReceiptId:memberId});
        checkClaim(claim,memberId,choice,'prestiged');
        if(claim.prestigeReceiptId!==memberId) throw new Error('CLAIM_READBACK_MISMATCH');
        // Do not create Chronicle grant until both the replay member and terminal claim are durable.
        const committedReceipt={...plan.receipt,status:'committed'};
        const proof=await adapter.insertCommittedPrestigeReceipt(committedReceipt);
        if(!proof || Object.entries(committedReceipt).some(([k,v])=>JSON.stringify(proof[k])!==JSON.stringify(v)))
            throw new Error('PRESTIGE_RECEIPT_READBACK_MISMATCH');
        const released=await adapter.releaseCommittedReplay({memberId,receipt:proof});
        if(!released||released.runId!==successorRunId||released.prestigeCommitState!=='committed'||released.prestigeCount!==1)
            throw new Error('PRESTIGE_RELEASE_READBACK_MISMATCH');
        return {status:'prestiged',pointsAwarded:0,pointsDebited:0,relinquishedPoints:FINALE_REWARD_POINTS,receipt:proof};
    } catch(error) {
        // An uncertain provider, member write, terminal claim or receipt is not retried automatically.
        throw new Error('REWARD_RECONCILIATION_REQUIRED',{cause:error});
    }
}
