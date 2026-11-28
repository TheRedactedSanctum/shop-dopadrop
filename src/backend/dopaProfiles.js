import wixData from 'wix-data';
import { applyMemberPreferences, deriveAchievementTitles, normaliseIdentity, publicIdentity, questIdentity, rankForXp } from './dopaRoles';
import { applyTrustedActivityEvent, mergeTrustedActivity } from './dopaActivity';
import { normaliseState } from './rabbitCore';
import { rabbitActivityFacts } from './rabbitActivity';
import { syncAchievementBadges } from './dopaAchievements';

const COLLECTION = 'DopaMemberProfiles';

function fresh(memberId) {
    return {
        _id: memberId,
        memberId,
        progressionXp: 0,
        profileComplete: false,
        hasActivity: false,
        sensoryIdentity: null,
        selectedTitles: [],
        visibility: {},
        activity: {},
        processedActivityEventIds: [],
        createdAt: new Date(),
        updatedAt: new Date(),
        version: 1
    };
}

export async function loadDopaProfile(memberId) {
    try {
        const item = await wixData.get(COLLECTION, memberId, { suppressAuth: true, consistentRead: true });
        return item || fresh(memberId);
    } catch (error) {
        if (error?.code !== 'WD_ITEM_NOT_FOUND' && !String(error?.message || error).toLowerCase().includes('not found')) throw error;
        return fresh(memberId);
    }
}

export async function loadAchievementProfile(memberId) {
    const [profile, huntRows] = await Promise.all([
        loadDopaProfile(memberId),
        wixData.query('RabbitHuntMembers').eq('_id', memberId).limit(1)
            .find({ suppressAuth: true, consistentRead: true })
    ]);
    const [huntRecord] = huntRows.items;
    if (!huntRecord) return profile;
    if (huntRecord.memberId && huntRecord.memberId !== memberId) throw new Error('HUNT_MEMBER_MISMATCH');
    const hunt = normaliseState(huntRecord);
    return {
        ...profile,
        activity: mergeTrustedActivity(profile.activity, {
            ...rabbitActivityFacts(hunt),
            questJoined: hunt.foundCount > 0,
            hiddenButtonsFound: hunt.foundCount,
            questCompleted: hunt.caveUnlocked
        })
    };
}

export async function saveDopaProfile(profile) {
    const next = { ...profile, updatedAt: new Date(), version: Number(profile.version || 0) + 1 };
    return wixData.save(COLLECTION, next, { suppressAuth: true });
}

export async function recordDopaActivity(memberId, activityPatch = {}, options = {}) {
    const profile = await loadDopaProfile(memberId);
    const applied = applyTrustedActivityEvent(profile, activityPatch, options);
    const saved = await saveDopaProfile(applied.profile);
    // Use the applied snapshot even if a parallel profile save later replaces it.
    // Unlocks use independent, insert-only records.
    await syncAchievementBadges(memberId, applied.profile.activity, 'trusted-activity');
    return saved;
}

export async function updateDopaPreferences(memberId, requested = {}) {
    const profile = await loadDopaProfile(memberId);
    const unlocked = deriveAchievementTitles(profile.activity || {});
    const preferences = applyMemberPreferences(profile, requested, unlocked);
    return saveDopaProfile({ ...profile, ...preferences });
}

export async function markDopaProfileComplete(memberId) {
    const profile = await loadDopaProfile(memberId);
    profile.profileComplete = true;
    return saveDopaProfile(profile);
}

export function memberProfileView(profile, questState = {}) {
    const identity = normaliseIdentity(profile);
    const unlockedTitles = deriveAchievementTitles({
        ...profile.activity,
        hiddenButtonsFound: Math.max(Number(profile.activity?.hiddenButtonsFound || 0), Number(questState.foundCount ?? questState.found) || 0)
    });
    const effectiveQuestState = Object.keys(questState).length
        ? questState
        : { foundCount: Number(profile.activity?.hiddenButtonsFound || 0) };
    return {
        rank: rankForXp(identity.progressionXp, identity),
        progressionXp: identity.progressionXp,
        sensoryIdentity: identity.sensoryIdentity,
        selectedTitles: identity.selectedTitles.filter(title => unlockedTitles.includes(title)),
        unlockedTitles,
        quest: questIdentity(effectiveQuestState),
        visibility: identity.visibility,
        publicProfile: publicIdentity(profile, effectiveQuestState)
    };
}
