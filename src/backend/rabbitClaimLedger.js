import { finalizeRewardClaim } from './rabbitReward.js';

export const CLAIMS_COLLECTION = 'RabbitHuntClaims';
const READ = { suppressAuth: true, consistentRead: true };
const WRITE = { suppressAuth: true };

export async function lifetimeClaimantCount(data) {
    const [baseline, awarded] = await Promise.all([
        data.query('RabbitHuntGlobal').eq('_id', 'global').limit(1).find(READ),
        data.query(CLAIMS_COLLECTION).eq('status', 'awarded').count(READ)
    ]);
    const historical = baseline.items[0]?.claimantCount ?? 0;
    if (!Number.isSafeInteger(historical) || historical < 0) throw new Error('INVALID_CLAIMANT_BASELINE');
    return historical + awarded;
}

export async function loadRewardClaim(data, id) {
    const result = await data.query(CLAIMS_COLLECTION).eq('_id', id).limit(1).find(READ);
    return result.items[0];
}

export async function reserveRewardClaim(data, id, choice) {
    try {
        const claim = await data.insert(CLAIMS_COLLECTION, { _id: id, choice, status: 'pending' }, WRITE);
        return { isNew: true, claim };
    } catch (error) {
        // Only the request that successfully inserted this ID may issue a reward.
        if (!['WD_ITEM_ALREADY_EXISTS', 'WDE0074'].includes(error?.code)) throw error;
        const claim = await loadRewardClaim(data, id);
        if (!claim) throw new Error('REWARD_RECONCILIATION_REQUIRED');
        return { isNew: false, claim };
    }
}

export function existingClaimResult(claim, choice) {
    if (claim.choice !== choice) throw new Error('REWARD_ALREADY_CLAIMED');
    if (claim.status === 'awarded') return { transactionId: claim.transactionId, alreadyAwarded: true };
    if (claim.status === 'code_issued') return { alreadyIssued: true };
    throw new Error('REWARD_RECONCILIATION_REQUIRED');
}

export async function issueReservedPoints(data, claim, prepared, earnPoints) {
    const result = await earnPoints(prepared.idempotencyKey);
    const completed = finalizeRewardClaim(prepared.state, {
        idempotencyKey: prepared.idempotencyKey,
        transactionId: result?.transactionId || result?.transaction_id,
        now: new Date()
    });
    await data.update(CLAIMS_COLLECTION, {
        ...claim, status: 'awarded', transactionId: completed.rewardTransactionId
    }, WRITE);
    return completed;
}

export function recordIssuedCode(data, claim) {
    return data.update(CLAIMS_COLLECTION, { ...claim, status: 'code_issued' }, WRITE);
}
