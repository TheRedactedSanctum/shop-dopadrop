
export const PRESTIGE_RECEIPTS = 'RabbitHuntPrestigeReceipts';
const TITLE = 'The Forgotten Chronicle';
const ROUTE = '/rabbit-hole-forest';
const READ = { suppressAuth: true, consistentRead: true };
export const CONTENT_COLLECTION = 'RabbitChronicleContent';
export const CONTENT_ID = 'edition-1-5';
const CHRONICLE_EDITION = 'UW-CHRONICLE-1.5';
export const QA_COLLECTION = 'RabbitChronicleQAGrants';
const QA_GRANT_ID = 'chronicle-preview-one';
const QA_SCOPE = 'CHRONICLE_PRESTIGE_ONE_PREVIEW';
const CHAPTER_IDS = ["opening","chapter-one","chapter-two","chapter-three","chapter-four","chapter-five","chapter-six","closing"];
const ENDINGS = new Set(["hearthkeeper","chronicle_keeper","open_path"]);
const LEAVES = new Set(["s01","s02","s03","s04","s05","s06","s07"]);
function validText(s) { return typeof s === 'string' && s.trim().length > 0 && s.length <= 30000; }
function matchesIds(items, ids) { return Array.isArray(items) && items.length === ids.length && ids.every((id,i)=>items[i]?.id === id && validText(items[i]?.title)); }
function validContent(content) {
    return content?._id === CONTENT_ID && content.edition === CHRONICLE_EDITION &&
        matchesIds(content.chapters, CHAPTER_IDS) && content.chapters.every(c=>Array.isArray(c.paragraphs) && c.paragraphs.length && c.paragraphs.every(validText)) &&
        matchesIds(content.endings, [...ENDINGS]) && content.endings.every(c=>validText(c.text)) &&
        matchesIds(content.secretLeaves, [...LEAVES]) && content.secretLeaves.every(c=>validText(c.text));
}
export function isActiveChronicleQaGrant(grant, member, now = new Date()) {
    const memberId = member?._id || member?.id;
    const email = typeof member?.loginEmail === 'string' ? member.loginEmail.trim().toLowerCase() : '';
    const issued = timestamp(grant?.authorizedAt), expires = timestamp(grant?.expiresAt), time = timestamp(now);
    return token(memberId) && !!email && grant?._id === QA_GRANT_ID
      && grant.schemaVersion === 1 && grant.status === 'ACTIVE' && grant.scope === QA_SCOPE
      && grant.memberId === memberId && grant.loginEmail === email
      && grant.issuer === 'OWNER_APPROVED_QA' && grant.verifiedAccount === true && member?.loginEmailVerified !== false && grant.previewPrestigeLevel === 1
      && Number.isFinite(issued) && Number.isFinite(expires) && Number.isFinite(time)
      && issued <= time && time < expires && expires - issued <= DAY;
}
export async function readChronicleQaGrant(data, member, now = new Date()) {
    if (!token(member?._id || member?.id) || !member?.loginEmail) return null;
    const result = await data.query(QA_COLLECTION).eq('_id', QA_GRANT_ID).limit(1).find(READ);
    const grant = result.items?.[0];
    return isActiveChronicleQaGrant(grant, member, now) ? grant : null;
}
export async function readChronicleContent(data, receipt, memberId, now = new Date(), qaGrant = null, member = null) {
    if (!isCommittedChronicleReceipt(receipt, memberId, now) && !((member?._id || member?.id) === memberId && isActiveChronicleQaGrant(qaGrant, member, now))) return null;
    const result = await data.query(CONTENT_COLLECTION).eq('_id', CONTENT_ID).limit(1).find(READ);
    const item = result.items?.[0];
    return validContent(item) ? item : null;
}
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

export function chronicleView(receipt, memberId, request = {}, hunt = {}, now = new Date(), content = null, qaGrant = null, member = null) {
    if (!token(memberId)) return chronicleClosed('signed-out');
    const committed = isCommittedChronicleReceipt(receipt, memberId, now);
    const qaPreview = !committed && (member?._id || member?.id) === memberId && isActiveChronicleQaGrant(qaGrant, member, now);
    if (!committed && !qaPreview) return chronicleClosed('locked', hunt);
    if (!validContent(content)) return chronicleClosed('unavailable');
    const kind = request && typeof request === 'object' ? request.kind : null;
    const manifests = content.chapters.map(chapter => ({ id: chapter.id, title: chapter.title }));
    const base = { title: TITLE, world: 'The Unwritten Wilds', edition: CHRONICLE_EDITION, unlocked: true, status: 'unlocked', contents: manifests, ...(qaPreview ? {qaPreview:true, previewLabel:'QA preview only — not earned prestige'} : {}) };
    if (!kind || kind === 'cover') return base;
    if (kind === 'chapter') {
        const chapter = content.chapters.find(item => item.id === request.chapterId);
        if (!chapter) throw new Error('CHRONICLE_UNKNOWN_CHAPTER');
        return { ...base, chapter: { id: chapter.id, title: chapter.title, paragraphs: [...chapter.paragraphs] } };
    }
    if (kind === 'endings') {
        const history = new Set(committed ? [receipt.firstConfirmedEnding, ...(Array.isArray(receipt.endingHistory) ? receipt.endingHistory.filter(id => ENDINGS.has(id)) : [])] : []);
        return { ...base, endings: content.endings.map(item => ({ id: item.id, title: item.title, experienced: history.has(item.id), ...(history.has(item.id) ? {text: item.text} : {}) })) };
    }
    if (kind === 'secrets') {
        const collected = new Set(committed && Array.isArray(receipt.collectedLeafIds) ? receipt.collectedLeafIds.filter(id => LEAVES.has(id)) : []);
        return { ...base, secrets: content.secretLeaves.map(item => collected.has(item.id)
            ? {id: item.id, title:item.title, text:item.text, collected: true } : { id: item.id, title: item.title, collected: false }) };
    }
    throw new Error('CHRONICLE_UNKNOWN_REQUEST');
}

export async function readChronicleReceipt(data, memberId) {
    if (!token(memberId)) return null;
    const result = await data.query(PRESTIGE_RECEIPTS).eq('_id', memberId).limit(1).find(READ);
    return result.items?.[0] || null;
}
