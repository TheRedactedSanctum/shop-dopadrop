import { RABBIT_SOFT_GATES } from './rabbitSoftGateRegistry.js';
import { MAX_PRESTIGE_CYCLES, PRESTIGE_COOLDOWN_MS, PRESTIGE_COST } from './rabbitPostgame.js';
import { planFirstPrestige } from './rabbitPrestigeContract.js';

export const FINALE_REWARD_POINTS = 500;
export const FINALE_REWARD_AUD = 50;
export const FINALE_COUPON_PERCENT = 50;
export const FINALE_COUPON_MAX_CENTS = 5000;
// Amount is the verified eligible AUD order subtotal in integer cents.
export function finaleDiscountCents(orderSubtotalCents, currency) {
    if (currency !== 'AUD' || !Number.isSafeInteger(orderSubtotalCents) || orderSubtotalCents < 0)
        throw new Error('COUPON_ORDER_AMOUNT_INVALID');
    return Math.min(FINALE_COUPON_MAX_CENTS, Math.floor(orderSubtotalCents/2));
}
export const FINALE_LOYALTY_BRANCHES = Object.freeze(['take_points', 'prestige']);
const ENDED = new Set(['awarded','code_issued','prestiged','pending','reconciliation_required']);
const ENDINGS = new Set(['hearthkeeper','chronicle_keeper','open_path']);
const validId = value => typeof value === 'string' && value.length > 0 && value.length <= 200;
const timestamp = value => value == null || value === '' ? NaN : new Date(value).getTime();

export function completeFinale(state = {}) {
    const ids = state.foundIds, expected = RABBIT_SOFT_GATES.cave.requiredDiscoveries;
    if (!Array.isArray(ids) || ids.length !== expected || new Set(ids).size !== expected ||
        ids.some(id => !Number.isInteger(id) || id < 1 || id > expected) || state.foundCount !== expected ||
        !state.caveUnlocked || !state.caveEntered) return false;
    const forest = state.forestState || {};
    const encounters = [...RABBIT_SOFT_GATES.forest.prelude,RABBIT_SOFT_GATES.cave.finale];
    return Array.isArray(forest.encounters) && forest.encounters.length === encounters.length &&
        encounters.every((key,i)=>forest.encounters[i] === key) &&
        Array.isArray(forest.fragments) && forest.fragments.includes(RABBIT_SOFT_GATES.tavern.marker) &&
        forest.fragments.includes(RABBIT_SOFT_GATES.cave.catacombsMarker);
}

export function assertUnclaimedFinale(state = {}) {
    if (!completeFinale(state) || state.lootgremState?.node !== 'reward' || state.lootgremState?.claimAuthorized !== true)
        throw new Error('REWARD_GATE_INCOMPLETE');
    if (ENDED.has(state.rewardStatus)) throw new Error(state.rewardStatus === 'pending' || state.rewardStatus === 'reconciliation_required'
        ? 'REWARD_RECONCILIATION_REQUIRED' : 'REWARD_ALREADY_CLAIMED');
    if (state.rewardStatus !== 'eligible') throw new Error('REWARD_GATE_INCOMPLETE');
    if (Number(state.prestigeCount || 0) !== 0) throw new Error('INITIAL_REWARD_ALREADY_RESOLVED');
}

export function selectLoyaltyBranch(state = {}, branch) {
    assertUnclaimedFinale(state);
    if (state.rewardChoice !== 'loyalty_points' || !FINALE_LOYALTY_BRANCHES.includes(branch)) throw new Error('REWARD_CHOICE_MISMATCH');
    return { ...state, rewardLoyaltyBranch: branch };
}

export function assertFinaleChoice(state, choice) {
    assertUnclaimedFinale(state);
    const valid = choice === 'checkout_code' ? state.rewardChoice === 'checkout_code' :
        choice === 'loyalty_points' ? state.rewardChoice === 'loyalty_points' && state.rewardLoyaltyBranch === 'take_points' :
        choice === 'prestige' ? state.rewardChoice === 'loyalty_points' && state.rewardLoyaltyBranch === 'prestige' : false;
    if (!valid) throw new Error('REWARD_CHOICE_MISMATCH');
}

export function prestigeAvailability(state = {}, now = new Date()) {
    if (!completeFinale(state)) return { ok:false, reason:'MAIN_QUEST_INCOMPLETE' };
    const count = Number(state.prestigeCount ?? 0);
    if (!Number.isSafeInteger(count) || count < 0) return { ok:false, reason:'INVALID_PRESTIGE_COUNT' };
    if (count >= MAX_PRESTIGE_CYCLES) return { ok:false, reason:'PRESTIGE_LIMIT_REACHED' };
    if (count !== 0) return { ok:false, reason:'INITIAL_REWARD_ALREADY_RESOLVED' };
    if (state.runEntitlementStatus!=='earned'||state.runEntitlementPoints!==PRESTIGE_COST||state.runEndingConfirmed !== true || state.runEnding !== state.firstConfirmedEnding ||
        timestamp(state.runEndingConfirmedAt) !== timestamp(state.firstEndingConfirmedAt) ||
        !ENDINGS.has(state.firstConfirmedEnding) || !validId(state.firstCompletedRunId) ||
        !validId(state.runId) || state.firstCompletedRunId !== state.runId)
        return { ok:false, reason:'PRESTIGE_ENDING_REQUIRED' };
    const ended = timestamp(state.firstEndingConfirmedAt), completed = timestamp(state.mainQuestCompletedAt), current = timestamp(now);
    if (!Number.isFinite(ended) || !Number.isFinite(completed) || !Number.isFinite(current) ||
        completed > ended || ended > current) return { ok:false, reason:'PRESTIGE_ENDING_REQUIRED' };
    const earliest = ended + PRESTIGE_COOLDOWN_MS;
    if (current < earliest) return { ok:false, reason:'PRESTIGE_COOLDOWN', availableAt:new Date(earliest).toISOString() };
    return { ok:true };
}

export function planFirstEntitlementPrestige(state, request = {}) {
    assertFinaleChoice(state,'prestige');
    const current = new Date(request.now);
    const availability = prestigeAvailability(state,current);
    if (!availability.ok) throw new Error(availability.reason);
    const memberId = state.memberId;
    if (!validId(memberId) || state._id !== memberId || !validId(request.successorRunId) ||
        request.successorRunId === state.runId || !Number.isSafeInteger(state.version) || state.version < 1)
        throw new Error('PRESTIGE_PROOF_INVALID');
    const canonicalPlan = planFirstPrestige({
        memberId, prestigeCount:state.prestigeCount??0,
        run:{memberId,runId:state.runId,version:state.version,foundIds:state.foundIds,
            encounters:state.forestState.encounters,endingConfirmed:state.runEndingConfirmed,
            ending:state.runEnding,endingConfirmedAt:state.runEndingConfirmedAt},
        entitlement:{memberId,status:'earned',amount:FINALE_REWARD_POINTS}
    },{runId:state.runId,expectedVersion:state.version},request.successorRunId,current);
    if(!canonicalPlan.ok||canonicalPlan.receipt.status!=='prepared')throw new Error(canonicalPlan.reason||'PRESTIGE_PROOF_INVALID');
    const receipt=canonicalPlan.receipt;
    // Preserve ownership, historical ending, lifetime notes, all external profile data.
    // Only run-local progress and reward choice are reset; no existing LP is debited.
    const tavern = state.forestState?.tavern || {};
    const { checkpointAt, brew, ...retainedTavern } = tavern;
    const next = {
        ...state, runId:request.successorRunId, prestigeCount:1, prestigeReceiptId:memberId,
        lifetimeRewardMode:'PRESTIGE', relinquishedInitialPoints:PRESTIGE_COST, prestigeCommitState:'prepared',
        prestigeEntitlementsRelinquishedPoints:PRESTIGE_COST,
        prestigeRunHistory:[{cycle:1,completedRunId:state.runId,successorRunId:request.successorRunId,ending:state.runEnding,
            endingConfirmedAt:receipt.firstEndingConfirmedAt,prestigeAt:receipt.firstPrestigeCompletedAt,
            earnedEntitlementPoints:PRESTIGE_COST,relinquishedEntitlementPoints:PRESTIGE_COST,walletPointsAwarded:0,walletPointsDebited:0,rewardMode:'PRESTIGE'}],
        foundIds:[], foundCount:0, caveUnlocked:false, caveEntered:false,
        forestState:{ bonds:{}, fragments:[], encounters:[], completedDays:[], tavern:retainedTavern },
        lootgremState:{node:'welcome',claimAuthorized:false}, rewardStatus:'not_eligible',
        rewardChoice:null, rewardLoyaltyBranch:null, mainQuestCompletedAt:null, activeChallenge:null,
        runEnding:null,runEndingConfirmed:false,runEndingConfirmedAt:null,runEndingDraft:null,runEntitlementStatus:null,runEntitlementPoints:0,
        dailyAttemptWindows:{}, challengeIssueTimes:[], contentDay:0, version:state.version+1
    };
    for(const field of ['rewardIdempotencyKey','rewardPendingAt','rewardTransactionId','rewardIssuedAt','rewardUncertainAt']) delete next[field];
    return { receipt, next, relinquishedPoints:FINALE_REWARD_POINTS, pointsDebited:0, pointsAwarded:0 };
}
