import wixData from 'wix-data';
import { createHash } from 'crypto';
import { ACHIEVEMENT_REGISTRY, LEGACY_NAMES, REGISTRY_VERSION } from './dopaAchievementRegistry';
import { SENSORY_IDENTITIES, deriveAchievementTitles } from './dopaRoles';

const COLLECTION = 'DopaMemberAchievements';
const SCHEMA_VERSION = 1;
const readOptions = { suppressAuth: true, consistentRead: true };
const writeOptions = { suppressAuth: true };
const byId = new Map(ACHIEVEMENT_REGISTRY.map(entry => [entry.id, entry]));
const byName = new Map(ACHIEVEMENT_REGISTRY.map(entry => [entry.displayName, entry.id]));

function eligibleAwards(activity, signedIn = false) {
    const legacyTitles = deriveAchievementTitles(activity);
    // Joining is permanent even when the member has already found a button.
    if (activity.questJoined === true) legacyTitles.push('Clueless Wanderer');
    const ids = legacyTitles.map(name => LEGACY_NAMES[name] || byName.get(name));
    if (signedIn) ids.push('ROLE-066');
    if (activity.rewardsAccount === true) ids.push('ROLE-067');
    if (activity.questJoined === true) ids.push('ROLE-068');
    if (Number(activity.approvedCommunityContent) > 0) ids.push('ROLE-069');
    return [...new Set(ids)].map(id => byId.get(id)).filter(entry =>
        ['badge', 'title'].includes(entry?.kind) && entry.status === 'active'
    );
}

async function getRecord(id) {
    const result = await wixData.query(COLLECTION).eq('_id', id).limit(1).find(readOptions);
    return result.items[0];
}

function verifyRecord(record, memberId, recordType) {
    if (record.memberId !== memberId || record.recordType !== recordType ||
        record.schemaVersion !== SCHEMA_VERSION) {
        throw new Error('ACHIEVEMENT_RECORD_MISMATCH');
    }
    return record;
}

function recordId(memberId, subject) {
    return createHash('sha256').update(JSON.stringify([memberId, subject])).digest('hex').slice(0, 32);
}

async function unlock(memberId, entry, source) {
    const key = `${memberId}--${entry.id}`;
    const id = recordId(memberId, entry.id);
    try {
        return await wixData.insert(COLLECTION, {
            _id: id,
            memberId,
            recordType: 'unlock',
            achievementId: entry.id,
            idempotencyKey: key,
            schemaVersion: SCHEMA_VERSION,
            registryVersion: REGISTRY_VERSION,
            recordedAt: new Date(),
            source
        }, writeOptions);
    } catch (error) {
        // A concurrent insert or a lost response can both leave a valid receipt.
        const existing = await getRecord(id);
        if (!existing || existing.idempotencyKey !== key || existing.achievementId !== entry.id) throw error;
        return verifyRecord(existing, memberId, 'unlock');
    }
}

async function recordMissingAwards(memberId, eligible, source, existing) {
    const knownIds = new Set(existing.map(receipt => receipt.achievementId));
    const pending = eligible.filter(entry => !knownIds.has(entry.id));
    for (const entry of pending) await unlock(memberId, entry, source);
}

export async function getUnlocks(memberId) {
    let page = await wixData.query(COLLECTION)
        .eq('memberId', memberId).eq('recordType', 'unlock').descending('recordedAt').limit(100).find(readOptions);
    const receipts = [...page.items];
    while (page.hasNext()) {
        page = await page.next();
        receipts.push(...page.items);
    }
    return receipts.map(receipt => verifyRecord(receipt, memberId, 'unlock'));
}

export async function syncAchievementBadges(memberId, activity, source) {
    await recordMissingAwards(memberId, eligibleAwards(activity), source, await getUnlocks(memberId));
}

export async function syncAchievementHistory(memberId, profile) {
    const activity = profile.activity || {};
    const existing = await getUnlocks(memberId);
    const badgeIds = new Set(existing.map(row => row.achievementId));
    const legacyTitle = Object.values(SENSORY_IDENTITIES).includes(profile.sensoryIdentity)
        ? byName.get(profile.sensoryIdentity) : null;
    const migrateLegacyTitle = legacyTitle && !badgeIds.has(legacyTitle);
    const eligible = eligibleAwards(activity, true);
    const missingAwards = eligible.some(entry => !badgeIds.has(entry.id));

    if (missingAwards) {
        await recordMissingAwards(memberId, eligible, 'verified-member-reconciliation', existing);
    }
    if (migrateLegacyTitle) {
        await unlock(memberId, byId.get(legacyTitle), 'legacy-sensory-identity');
    }
    return missingAwards || migrateLegacyTitle ? getUnlocks(memberId) : existing;
}

export function achievementHistory(receipts) {
    return receipts.map(receipt => ({
        id: receipt.achievementId,
        displayName: byId.get(receipt.achievementId)?.displayName || receipt.achievementId,
        recordedAt: receipt.recordedAt,
        registryVersion: receipt.registryVersion,
        source: receipt.source
    }));
}

export function collectibleRegistry() {
    return ACHIEVEMENT_REGISTRY.filter(entry => entry.kind === 'badge' || entry.kind === 'title');
}

export async function selectCollectibleTitle(memberId, id) {
    const entry = byId.get(id);
    if (entry?.kind !== 'title' || entry.status !== 'active' || entry.location !== 'Sensory specialist') throw new Error('TITLE_UNAVAILABLE');
    return unlock(memberId, entry, 'member-title-selection');
}

export async function getAchievementPreferences(memberId) {
    const record = await getRecord(recordId(memberId, 'preferences'));
    return record ? verifyRecord(record, memberId, 'preferences').preferences : null;
}

export async function saveAchievementPreferences(memberId, requested, receipts) {
    if (!requested || typeof requested !== 'object' ||
        typeof requested.profileVisible !== 'boolean' || typeof requested.leaderboardVisible !== 'boolean' ||
        !Array.isArray(requested.equippedTitleIds) || requested.equippedTitleIds.length > 4) {
        throw new Error('INVALID_ACHIEVEMENT_PREFERENCES');
    }
    const equippedTitleIds = [...new Set(requested.equippedTitleIds)];
    const owned = new Set(receipts.map(row => row.achievementId));
    if (equippedTitleIds.some(id => !owned.has(id) || byId.get(id)?.kind !== 'title')) {
        throw new Error('TITLE_NOT_OWNED');
    }
    const preferences = {
        equippedTitleIds,
        profileVisible: requested.profileVisible,
        leaderboardVisible: requested.leaderboardVisible
    };
    await wixData.save(COLLECTION, {
        _id: recordId(memberId, 'preferences'),
        memberId,
        recordType: 'preferences',
        schemaVersion: SCHEMA_VERSION,
        registryVersion: REGISTRY_VERSION,
        recordedAt: new Date(),
        preferences
    }, writeOptions);
    return preferences;
}

export function publicAchievementIdentity(preferences, receipts) {
    if (preferences?.profileVisible !== true) return null;
    const owned = new Set(receipts.map(row => row.achievementId));
    return {
        equippedTitles: preferences.equippedTitleIds
            .filter(id => owned.has(id) && byId.get(id)?.kind === 'title')
            .map(id => ({ id, displayName: byId.get(id).displayName }))
    };
}
