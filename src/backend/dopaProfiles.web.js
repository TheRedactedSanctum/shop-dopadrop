import { webMethod, Permissions } from 'wix-web-module';
import { currentMember } from 'wix-members-backend';
import { loadAchievementProfile, loadDopaProfile, markDopaProfileComplete, memberProfileView, updateDopaPreferences } from './dopaProfiles';

import {
    achievementHistory, collectibleRegistry, getAchievementPreferences, getUnlocks, publicAchievementIdentity,
    saveAchievementPreferences, selectCollectibleTitle, syncAchievementHistory
} from './dopaAchievements';

async function memberId() {
    const member = await currentMember.getMember();
    const id = member?._id || member?.id || member?.member?._id || member?.member?.id;
    if (!id) throw new Error('MEMBER_LOGIN_REQUIRED');
    return id;
}

export const getMyDopaProfile = webMethod(Permissions.SiteMember, async () => {
    const id = await memberId();
    return memberProfileView(await loadDopaProfile(id));
});

export const updateMyDopaPreferences = webMethod(Permissions.SiteMember, async (preferences = {}) => {
    const id = await memberId();
    return memberProfileView(await updateDopaPreferences(id, preferences));
});

export const completeMyDopaProfile = webMethod(Permissions.SiteMember, async () => {
    const id = await memberId();
    return memberProfileView(await markDopaProfileComplete(id));
});

export const getMyAchievements = webMethod(Permissions.SiteMember, async () => {
    const id = await memberId();
    const [profile, preferences] = await Promise.all([
        loadAchievementProfile(id), getAchievementPreferences(id)
    ]);
    const receipts = await syncAchievementHistory(id, profile);
    return {
        registry: collectibleRegistry(),
        history: achievementHistory(receipts),
        preferences: preferences || { equippedTitleIds: [], profileVisible: false, leaderboardVisible: false }
    };
});

export const selectMyCollectibleTitle = webMethod(Permissions.SiteMember, async (achievementId) => {
    const id = await memberId();
    const receipt = await selectCollectibleTitle(id, achievementId);
    return achievementHistory([receipt])[0];
});

export const setMyAchievementPreferences = webMethod(Permissions.SiteMember, async (requested) => {
    const id = await memberId();
    return saveAchievementPreferences(id, requested, await getUnlocks(id));
});

export const getVisibleAchievementProfile = webMethod(Permissions.SiteMember, async (profileId) => {
    await memberId();
    if (typeof profileId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(profileId)) {
        throw new Error('INVALID_PROFILE_ID');
    }
    const preferences = await getAchievementPreferences(profileId);
    if (preferences?.profileVisible !== true) return null;
    return publicAchievementIdentity(preferences, await getUnlocks(profileId));
});
