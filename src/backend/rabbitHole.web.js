import { forestJourneyView, guardianAvailability, journeySnapshot, journeyPhase, advanceJourneyState } from './rabbitJourneyGate';
import { webMethod, Permissions } from 'wix-web-module';
import wixData from 'wix-data';
import { currentMember } from 'wix-members-backend';
import { accounts } from 'wix-loyalty.v2';
import { elevate } from 'wix-auth';
import { randomBytes } from 'crypto';
import {
    CAMPAIGN_START, FOREST_ENCOUNTERS, LOOTGREM_DIALOGUE,
    HUNT_STAGES, TANGLEBRIGHT_REWARD,
    REWARD_POINTS, TOTAL_BUTTONS, campaignDay, transitionLootgrem
} from './rabbitContent';
import { addFind, normaliseState, publicState } from './rabbitCore';
import { rabbitActivityFacts } from './rabbitActivity';
import { CHALLENGE_MIN_AGE_MS, issueChallenge, verifyChallenge } from './rabbitChallenge';
import { buildRabbitDashboard } from './rabbitDashboard';
import { buildCaveLore, buildForestDialogue, GUARDIAN_VOICES } from './encounterDialogue';
import { answerCharacterRiddle, RIDDLE_KEEPERS } from './rabbitCharacterRiddles';
import { tavernSnapshot, tavernDestination, applyTavernAction } from './rabbitTavern';
import { beginCheckoutCodeClaim, beginRewardClaim } from './rabbitReward';
import {
    existingClaimResult, issueReservedPoints, lifetimeClaimantCount, loadRewardClaim,
    recordIssuedCode, reserveRewardClaim
} from './rabbitClaimLedger';
import { collectEncounter, encounterDay, encounterJournal, encounterOffer } from './rabbitEncounters';
import { loadDopaProfile, memberProfileView, recordDopaActivity } from './dopaProfiles';

const COLLECTION = 'RabbitHuntMembers';
const REWARD_ISSUANCE_ENABLED = false;
const MANUAL_LOYALTY_APP_ID = '553c79f3-5625-4f38-b14b-ef7c0d1e87df';

async function memberId() {
    const member = await currentMember.getMember();
    const id = member?._id || member?.id || member?.member?._id || member?.member?.id;
    if (!id) throw new Error('MEMBER_LOGIN_REQUIRED');
    return id;
}

function fresh(id) {
    return normaliseState({
        _id: id,
        memberId: id,
        foundIds: [],
        lastSeenAt: new Date(),
        contentDay: 0,
        rewardStatus: 'not_eligible',
        version: 1
    });
}

async function load(id) {
    try {
        const item = await wixData.get(COLLECTION, id, { suppressAuth: true, consistentRead: true });
        return item ? normaliseState({ ...item, memberId: id }) : fresh(id);
    } catch (error) {
        if (!['WD_ITEM_NOT_FOUND', 'WDE0073'].includes(error?.code) && !String(error?.message || error).toLowerCase().includes('not found')) throw error;
        return fresh(id);
    }
}

async function save(state) {
    state.lastSeenAt = new Date();
    return normaliseState(await wixData.save(COLLECTION, state, { suppressAuth: true }));
}

async function rewardState(state) {
    if (!REWARD_ISSUANCE_ENABLED && !state.caveUnlocked) return state;
    const claim = await loadRewardClaim(wixData, state.memberId);
    if (!claim) return state;
    return {
        ...state,
        rewardStatus: claim.status === 'pending' ? 'reconciliation_required' : claim.status,
        rewardChoice: claim.choice,
        rewardTransactionId: claim.transactionId
    };
}

async function readClaimantCount() {
    try {
        return await lifetimeClaimantCount(wixData);
    } catch (error) {
        console.error('Unable to read the lifetime hunt claimant count:', error);
        return null;
    }
}

export const getHuntState = webMethod(Permissions.SiteMember, async () => {
    const id = await memberId();
    return publicState(await rewardState(await load(id)));
});

export const getMyRabbitDashboard = webMethod(Permissions.SiteMember, async () => {
    const id = await memberId();
    const [huntRecord, profileRecord] = await Promise.all([load(id), loadDopaProfile(id)]);
    const hunt = publicState(await rewardState(huntRecord));
    return buildRabbitDashboard({
        profile: memberProfileView(profileRecord, hunt),
        hunt,
        currentDay: campaignDay(new Date(), CAMPAIGN_START),
        campaignStart: CAMPAIGN_START
    });
});

export const getMyHiddenEncounters = webMethod(Permissions.SiteMember, async route => {
    const id = await memberId();
    const [state, journal] = await Promise.all([load(id), encounterJournal(wixData, id)]);
    const day = encounterDay();
    return {
        journal,
        offer: journal[0]?.day === day ? null : encounterOffer(state, day, route)
    };
});

export const collectMyHiddenEncounter = webMethod(Permissions.SiteMember, async (route, day) => {
    return collectEncounter(wixData, await load(await memberId()), route, day);
});

export const beginButtonChallenge = webMethod(Permissions.SiteMember, async (buttonId, pagePath) => {
    const id = await memberId();
    const state = await load(id);
    const expected = publicState(state);
    const requestedId = Number(buttonId);
    if (requestedId !== expected.nextButtonId) throw new Error('HUNT_STEP_OUT_OF_SEQUENCE');
    if (pagePath !== expected.nextPage) throw new Error('WRONG_HUNT_PAGE');
    const issued = issueChallenge(state, {
        memberId: id,
        buttonId: requestedId,
        pagePath,
        now: new Date(),
        token: randomBytes(24).toString('base64url')
    });
    await save(issued.state);
    return {
        token: issued.token,
        buttonId: issued.buttonId,
        pagePath: issued.pagePath,
        expiresAt: issued.expiresAt,
        waitMs: Math.max(0, Date.parse(issued.issuedAt) + CHALLENGE_MIN_AGE_MS - Date.now())
    };
});

export const findButton = webMethod(Permissions.SiteMember, async (buttonId, pagePath, challengeToken) => {
    const id = await memberId();
    const before = await load(id);
    const verified = verifyChallenge(before.activeChallenge, {
        memberId: id,
        buttonId: Number(buttonId),
        pagePath,
        token: challengeToken,
        stateVersion: before.version,
        now: new Date()
    });
    before.activeChallenge = verified.challenge;
    const { state, isNew } = addFind(before, Number(buttonId), pagePath);
    if (isNew) {
        state.activeChallenge = null;
        await save(state);
        try {
            await recordDopaActivity(id, {
                questJoined: true,
                hiddenButtonsFound: state.foundCount,
                questCompleted: state.caveUnlocked
            });
        } catch (error) {
            // A profile-sync issue must never invalidate an already-saved hunt find.
            console.error('DopaVerse profile sync failed:', error);
        }
    }
    return { newFind: isNew, ...publicState(state) };
});

export const enterCave = webMethod(Permissions.SiteMember, async () => {
    const id = await memberId();
    const state = await load(id);
    if (state.foundCount !== TOTAL_BUTTONS) throw new Error('CAVE_LOCKED');
    if (journeyPhase(state, 'cave') !== 'reward') throw new Error('CAVE_JOURNEY_REQUIRED');
    // Reloading the cave must not reset a saved dialogue or reward choice.
    if (!state.caveEntered) {
        state.caveEntered = true;
        await save(state);
    }
    return {
        character: 'LOOTGREM', scene: 'forest_cave_campfire',
        dialogue: LOOTGREM_DIALOGUE[state.lootgremState.node],
        ...publicState(await rewardState(state)),
        rewardIssuanceEnabled: REWARD_ISSUANCE_ENABLED,
        claimantCount: await readClaimantCount()
    };
});

export const chooseLootgrem = webMethod(Permissions.SiteMember, async (node, option) => {
    const id = await memberId();
    const state = await load(id);
    if (!state.caveUnlocked || !state.caveEntered) throw new Error('CAVE_LOCKED');
    const transition = transitionLootgrem(state.lootgremState, node, option, await rewardState(state));
    state.lootgremState = transition.state;
    if (transition.rewardChoice) state.rewardChoice = transition.rewardChoice;
    await save(state);
    return { ...transition.response, ...publicState(state), rewardIssuanceEnabled: REWARD_ISSUANCE_ENABLED };
});

export const getForestContent = webMethod(Permissions.SiteMember, async (request = {}) => {
    const id = await memberId();
    const state = await load(id);
    return forestJourneyView(buildForestDialogue(state, request), state, request);
});

export const getCaveLore = webMethod(Permissions.SiteMember, async (request = {}) => {
    const id = await memberId();
    const state = await load(id);
    if (!['lair', 'reward'].includes(journeyPhase(state, 'cave'))) throw new Error('TAVERN_OR_CATACOMBS_REQUIRED');
    return buildCaveLore(state, request);
});

export const forestEncounter = webMethod(Permissions.SiteMember, async (characterId, actionId, request = {}) => {
    const id = await memberId();
    const state = await load(id);
    if (!guardianAvailability(characterId, request.timeZone).available) throw new Error('FOREST_TIME_LOCKED');
    if (characterId === 'tanglebright' && journeyPhase(state, 'cave') !== 'lair') throw new Error('TAVERN_OR_CATACOMBS_REQUIRED');
    const encounterNumber = state.forestState?.encounters?.length || 0;
    const requiredThreshold = HUNT_STAGES[encounterNumber]?.threshold;
    if (!requiredThreshold || state.foundCount < requiredThreshold) throw new Error('FOREST_STAGE_LOCKED');
    const encounter = FOREST_ENCOUNTERS[characterId]?.actions?.[actionId];
    if (!encounter) throw new Error('UNKNOWN_FOREST_ENCOUNTER');
    const key = `${characterId}:${actionId}`;
    const forest = state.forestState;
    const sequence = ['mothkeeper:wait', 'rootwhisper:protect', 'grumblebark:listen', 'tanglebright:approach'];
    const expected = sequence[forest.encounters.length];
    if (key !== expected) throw new Error('FOREST_PREDECESSOR_REQUIRED');
    if (forest.encounters.includes(key)) throw new Error('ENCOUNTER_ALREADY_RECORDED');
    forest.encounters.push(key);
    forest.bonds[characterId] = Number(forest.bonds[characterId] || 0) + encounter.affinity;
    if (!forest.fragments.includes(encounter.fragment)) forest.fragments.push(encounter.fragment);
    if (forest.bonds[characterId] >= 3 && !forest.fragments.includes(`${characterId}:trusted`)) forest.fragments.push(`${characterId}:trusted`);
    state.forestState = forest;
    await save(state);
    try {
        await recordDopaActivity(id, rabbitActivityFacts(state));
    } catch (error) {
        // Profile synchronization cannot invalidate a durable forest encounter.
        console.error('DopaVerse forest activity sync failed:', error);
    }
    return { dialogue: GUARDIAN_VOICES[characterId]?.after || encounter.line, affinity: forest.bonds[characterId], fragment: encounter.fragment, trusted: forest.bonds[characterId] >= 3, pointsAwarded: 0, stage: encounterNumber + 1 };
});

// Legacy daily route remains a trail junction (and discovery 46), never a quiz.
export const getDailyContent = webMethod(Permissions.SiteMember, async () => {
    const state = await load(await memberId());
    const count = state.forestState.encounters.length;
    return {
        mode: 'forest', eyebrow: 'The Omens Retreat · Trail junction',
        progress: { current: state.forestState.completedDays.length, total: 30 },
        question: 'The riddles travel with their keepers.',
        hint: 'Speak to Kaylix, Rootwhisper and Grumblebark in the forest, or Tanglebright in the lair. Each keeps their own part of the thirty-riddle chronicle. This junction keeps discovery 46 on its original trail.',
        choices: [{ id: 'forest', label: 'Talk to the forest guardians', action: 'dialogue' },
            ...(count >= 3 ? [{ id: 'tavern', label: 'Rest at the tavern', action: 'dialogue' }] : []),
            ...(state.foundCount === 50 ? [{ id: 'cave', label: 'Follow the cave path to Tanglebright', action: 'dialogue' }] : [])],
        meta: ['30 CHARACTER RIDDLES', 'SAVED MEMBER PROGRESS'],
        status: { kind: 'ready', message: 'Your previously solved riddles are still collected.' }
    };
});

// Retire the old stand-alone submission path: no alternate endpoint can bypass
// character ownership, guardian milestones, local time or the lair journey.
export const solveDailyContent = webMethod(Permissions.SiteMember, async () => {
    throw new Error('RIDDLES_LIVE_WITH_CHARACTERS');
});

export const solveCharacterRiddle = webMethod(Permissions.SiteMember, async (key, day, answerIndex, request = {}) => {
    const id = await memberId();
    if (!RIDDLE_KEEPERS.includes(key)) throw new Error('UNKNOWN_GUARDIAN');
    let result;
    try { result = answerCharacterRiddle(await load(id), key, day, answerIndex, request); }
    catch (error) {
        if (error?.message === 'DAILY_ATTEMPT_LIMITED') throw new Error(`DAILY_ATTEMPT_LIMITED:${Math.ceil(Number(error.retryAfterMs || 0) / 1000)}`);
        throw error;
    }
    if (!result.alreadyCompleted) await save(result.state);
    if (result.correct && !result.alreadyCompleted) {
        try { await recordDopaActivity(id, rabbitActivityFacts(result.state)); }
        catch (error) { console.error('DopaVerse character riddle activity sync failed:', error); }
    }
    return { correct: result.correct, feedback: result.feedback, fact: result.fact, attemptsRemaining: result.attemptsRemaining, pointsAwarded: 0 };
});

export const getTavernContent = webMethod(Permissions.SiteMember, async (branch = 'hub') => tavernSnapshot(await load(await memberId()), branch));
export const useTavern = webMethod(Permissions.SiteMember, async (action, input = {}) => {
    const state = await load(await memberId());
    const route = tavernDestination(state, action);
    if (route) return { route };
    if (action === 'resume') return tavernSnapshot(state, 'hub');
    const result = applyTavernAction(state, action, input);
    const saved = await save(result.state);
    const view = tavernSnapshot(saved, result.branch);
    view.status = { kind: 'correct', message: action === 'rest' ? 'Hearth checkpoint confirmed on your account. You can leave and return safely.' : action === 'save-notes' ? 'Your journal notes are saved to your account.' : 'Your tavern preference is saved.' };
    return view;
});

export const claimReward = webMethod(Permissions.SiteMember, async () => {
    const id = await memberId();
    const state = await rewardState(await load(id));
    const prepared = beginRewardClaim(state, { memberId: id, now: new Date() });
    if (prepared.action === 'already_awarded') {
        return { status: 'awarded', alreadyAwarded: true, points: REWARD_POINTS, transactionId: prepared.transactionId };
    }
    if (!REWARD_ISSUANCE_ENABLED) {
        return { status: 'disabled', points: 0, message: 'Reward issuance is disabled until integration testing is approved.' };
    }

    const loyalty = await accounts.getCurrentMemberAccount();
    const accountId = loyalty?.account?._id || loyalty?.account?.id;
    if (!accountId) throw new Error('LOYALTY_ACCOUNT_REQUIRED');
    const reservation = await reserveRewardClaim(wixData, id, 'loyalty_points');
    if (!reservation.isNew) {
        return { status: 'awarded', points: REWARD_POINTS, ...existingClaimResult(reservation.claim, 'loyalty_points') };
    }

    try {
        const earnPoints = elevate(accounts.earnPoints);
        const completed = await issueReservedPoints(wixData, reservation.claim, prepared, idempotencyKey => earnPoints(accountId, {
            amount: REWARD_POINTS,
            description: 'THE GRIMROOT TRIALS — LOOTGREM treasure',
            appId: MANUAL_LOYALTY_APP_ID,
            idempotencyKey
        }));
        return { status: 'awarded', alreadyAwarded: false, points: REWARD_POINTS, transactionId: completed.rewardTransactionId };
    } catch (error) {
        // A pending reservation stays locked until the provider outcome is reconciled.
        console.error('Loyalty reward outcome requires reconciliation:', error);
        throw new Error('REWARD_RECONCILIATION_REQUIRED');
    }
});

export const claimCheckoutCode = webMethod(Permissions.SiteMember, async () => {
    const id = await memberId();
    const state = await rewardState(await load(id));
    const prepared = beginCheckoutCodeClaim(state, { now: new Date() });
    if (!REWARD_ISSUANCE_ENABLED) {
        return { status: 'disabled', points: 0, message: 'Checkout reward issuance is disabled until integration testing is approved.' };
    }
    let alreadyIssued = prepared.action === 'already_issued';
    if (!alreadyIssued) {
        const reservation = await reserveRewardClaim(wixData, id, 'checkout_code');
        if (reservation.isNew) await recordIssuedCode(wixData, reservation.claim);
        else ({ alreadyIssued } = existingClaimResult(reservation.claim, 'checkout_code'));
    }
    return { status: 'code_issued', code: TANGLEBRIGHT_REWARD.code, alreadyIssued };
});

export const getJourneyStage = webMethod(Permissions.SiteMember, async (location) => {
    if (!['tavern', 'cave'].includes(location)) throw new Error('INVALID_JOURNEY_LOCATION');
    return journeySnapshot(await load(await memberId()), location);
});
export const advanceJourney = webMethod(Permissions.SiteMember, async (location, action) => {
    if (!['tavern', 'cave'].includes(location)) throw new Error('INVALID_JOURNEY_LOCATION');
    const state = advanceJourneyState(await load(await memberId()), location, action);
    await save(state);
    return journeySnapshot(state, location);
});
