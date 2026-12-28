// Read-only first-prestige preparation contract. Not connected to a web method.
// The eventual producer must atomically freeze the current run, consume its
// unclaimed entitlement, create the successor layout, and commit the receipt.
// Never treat a prepared receipt as proof that this transaction has happened.
const ENDINGS = new Set(['hearthkeeper','chronicle_keeper','open_path']);
const GUARDIANS = ['mothkeeper:wait','rootwhisper:protect','grumblebark:listen','tanglebright:approach'];
const DAY = 24 * 60 * 60 * 1000;

export function planFirstPrestige(snapshot = {}, request = {}, nextRunId, now = new Date()) {
    const { memberId, run, entitlement } = snapshot;
    if (typeof memberId !== 'string' || !memberId || run?.memberId !== memberId || entitlement?.memberId !== memberId) return { ok: false, reason: 'MEMBER_MISMATCH' };
    if (snapshot.prestigeCount !== 0) return { ok: false, reason: 'FIRST_PRESTIGE_ONLY' };
    if (typeof run.runId !== 'string' || !run.runId || typeof nextRunId !== 'string' || !nextRunId || nextRunId === run.runId
        || request.runId !== run.runId || !Number.isSafeInteger(run.version) || run.version < 1 || request.expectedVersion !== run.version) return { ok: false, reason: 'STALE_RUN' };
    const marks = Array.isArray(run.foundIds) ? new Set(run.foundIds) : new Set();
    if (marks.size !== 50 || !Array.from({length: 50}, (_,i)=>i+1).every(id=>marks.has(id))
        || !Array.isArray(run.encounters) || run.encounters.length !== GUARDIANS.length || !GUARDIANS.every((id,i)=>run.encounters[i]===id)
        || run.endingConfirmed !== true || !ENDINGS.has(run.ending)) return { ok:false, reason:'MAIN_QUEST_INCOMPLETE' };
    if (entitlement.status !== 'earned' || entitlement.mode || entitlement.amount !== 500) return { ok: false, reason: 'FINALE_ALREADY_SELECTED_OR_UNAVAILABLE' };
    const completed = run.endingConfirmedAt instanceof Date || (typeof run.endingConfirmedAt === 'string' && run.endingConfirmedAt.trim()) ? new Date(run.endingConfirmedAt).getTime() : NaN;
    const time = now instanceof Date ? now.getTime() : NaN;
    if (!Number.isFinite(completed) || !Number.isFinite(time) || time - completed < DAY) return { ok:false, reason:'PRESTIGE_COOLDOWN' };
    return {
        ok: true, requiresAtomicCommit: true, pointsAwarded: 0, loyaltyBalanceDelta: 0,
        consumeUnclaimedEntitlement: { mode:'PRESTIGE', amount:500 },
        freezeRunId:run.runId, nextRunId, nextFoundCount:0,
        receipt: {
            _id: memberId, memberId, schemaVersion:1, producer:'prestige_commit_v1', status:'prepared', lifetimeMode:'PRESTIGE',
            prestigeCount:1, firstCompletedRunId:run.runId, firstSuccessorRunId:nextRunId,
            firstEndingConfirmedAt:new Date(completed).toISOString(), firstPrestigeCompletedAt:now.toISOString(),
            firstConfirmedEnding:run.ending, endingHistory:[run.ending], collectedLeafIds:[]
        }
    };
}
