import { CHRONICLE_CURRENT_EDITION as CHRONICLE_EDITION, CHRONICLE_CURRENT_CHAPTERS as CHRONICLE_CHAPTERS, CHRONICLE_CURRENT_SECRET_LEAVES as CHRONICLE_SECRET_LEAVES, CHRONICLE_ENDINGS } from './rabbitChronicleContent.js';

export const PRESTIGE_RECEIPTS = 'RabbitHuntPrestigeReceipts';
const TITLE = 'The Forgotten Chronicle';
const ROUTE = '/rabbit-hole-forest';
const READ = { suppressAuth: true, consistentRead: true };
const ENDINGS = new Set(CHRONICLE_ENDINGS.map(item => item.id));
const LEAVES = new Set(CHRONICLE_SECRET_LEAVES.map(item => item.id));
const DAY = 24 * 60 * 60 * 1000;
function timestamp(value) {
    if (!(value instanceof Date) && (typeof value !== 'string' || !value.trim())) return NaN;
    return new Date(value).getTime();
}
function token(value) { return typeof value === 'string' && value.trim().length > 0 && value.length <= 160; }

// This collection is owner-only. The only future writer must be the atomic prestige
// transaction, never an account profile, request content, old hunt completion or LP balance.
export function isCommittedChronicleReceipt(receipt, memberId, now = new Date()) {
    if (!token(memberId) || !receipt || receipt._id !== memberId || receipt.memberId !== memberId) return false;
    const ended = timestamp(receipt.firstEndingConfirmedAt);
    const unlocked = timestamp(receipt.firstPrestigeCompletedAt);
    const clock = timestamp(now);
    return receipt.schemaVersion === 1 && receipt.status === 'committed'
      && receipt.producer === 'prestige_commit_v1' && receipt.lifetimeMode === 'PRESTIGE'
      && Number.isSafeInteger(receipt.prestigeCount) && receipt.prestigeCount >= 1 && receipt.prestigeCount <= 10
      && token(receipt.firstCompletedRunId) && token(receipt.firstSuccessorRunId)
      && receipt.firstCompletedRunId !== receipt.firstSuccessorRunId
      && ENDINGS.has(receipt.firstConfirmedEnding) && Number.isFinite(ended) && Number.isFinite(unlocked)
      && Number.isFinite(clock) && unlocked - ended >= DAY && unlocked <= clock;
}

export function chronicleClosed(status = 'locked', hunt = {}) {
    const signedOut = status === 'signed-out';
    const unavailable = status === 'unavailable';
    const eligible = hunt.found === 50 && hunt.forest?.encounters?.length === 4;
    const reserved = ['pending', 'reconciliation_required', 'awarded', 'code_issued'].includes(hunt.rewardStatus);
    return {
        title: TITLE, world: 'The Unwritten Wilds', status, unlocked: false,
        message: signedOut ? 'Sign in to continue your journey.'
            : unavailable ? 'The Chronicle is unavailable at the moment. Your saved progress is unchanged.'
            : reserved ? 'The Forgotten Chronicle remains closed. Your finale choice has already been recorded or is awaiting reconciliation.'
            : eligible ? 'Your forest encounters are recorded. The Chronicle opens only after a confirmed first prestige.'
            : 'The Forgotten Chronicle opens after your first prestige.',
        actions: signedOut ? [{ id: 'sign-in', label: 'Sign in or create an account' }]
            : [{ id: 'journey', label: 'View my current journey', route: eligible ? '/rabbit-hole-cave' : ROUTE }]
    };
}

export function chronicleView(receipt, memberId, request = {}, hunt = {}, now = new Date()) {
    if (!token(memberId)) return chronicleClosed('signed-out');
    if (!isCommittedChronicleReceipt(receipt, memberId, now)) return chronicleClosed('locked', hunt);
    const kind = request && typeof request === 'object' ? request.kind : null;
    const manifests = CHRONICLE_CHAPTERS.map(chapter => ({ id: chapter.id, title: chapter.title }));
    const base = { title: TITLE, world: 'The Unwritten Wilds', edition: CHRONICLE_EDITION, unlocked: true, status: 'unlocked', contents: manifests };
    if (!kind || kind === 'cover') return base;
    if (kind === 'chapter') {
        const chapter = CHRONICLE_CHAPTERS.find(item => item.id === request.chapterId);
        if (!chapter) throw new Error('CHRONICLE_UNKNOWN_CHAPTER');
        return { ...base, chapter: { id: chapter.id, title: chapter.title, paragraphs: [...chapter.paragraphs] } };
    }
    if (kind === 'endings') {
        const history = new Set([receipt.firstConfirmedEnding, ...(Array.isArray(receipt.endingHistory) ? receipt.endingHistory.filter(id => ENDINGS.has(id)) : [])]);
        return { ...base, endings: CHRONICLE_ENDINGS.map(item => ({ ...item, experienced: history.has(item.id) })) };
    }
    if (kind === 'secrets') {
        const collected = new Set(Array.isArray(receipt.collectedLeafIds) ? receipt.collectedLeafIds.filter(id => LEAVES.has(id)) : []);
        return { ...base, secrets: CHRONICLE_SECRET_LEAVES.map(item => collected.has(item.id)
            ? { ...item, collected: true } : { id: item.id, title: item.title, collected: false }) };
    }
    throw new Error('CHRONICLE_UNKNOWN_REQUEST');
}

export async function readChronicleReceipt(data, memberId) {
    if (!token(memberId)) return null;
    const result = await data.query(PRESTIGE_RECEIPTS).eq('_id', memberId).limit(1).find(READ);
    return result.items?.[0] || null;
}
