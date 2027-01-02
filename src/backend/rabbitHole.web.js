import { cabinetForMember } from './dopaCabinet';
import { getUnlocks } from './dopaAchievements';
import { ACHIEVEMENT_REGISTRY } from './dopaAchievementRegistry';
import { forestJourneyView, journeySnapshot, journeyPhase, advanceJourneyState } from './rabbitJourneyGate';
import { webMethod, Permissions } from 'wix-web-module';
import wixData from 'wix-data';
import { currentMember } from 'wix-members-backend';
import { accounts } from 'wix-loyalty.v2';
import { elevate } from 'wix-auth';
import { randomBytes } from 'crypto';
import {
    CAMPAIGN_START, FOREST_ENCOUNTERS, LOOTGREM_DIALOGUE,
    HUNT_STAGES,
    REWARD_POINTS, TOTAL_BUTTONS, campaignDay, transitionLootgrem
} from './rabbitContent';
import { addFind, normaliseState, publicState } from './rabbitCore';
import { rabbitActivityFacts } from './rabbitActivity';
import { CHALLENGE_MIN_AGE_MS, issueChallenge, verifyChallenge } from './rabbitChallenge';
import { buildRabbitDashboard } from './rabbitDashboard';
import { DECOY_LEDGER_COLLECTION, hasMysteryGemCompletion } from './rabbitDecoyLedger';
import { buildCaveLore, buildForestDialogue, GUARDIAN_VOICES } from './encounterDialogue';
import { answerCharacterRiddle, RIDDLE_KEEPERS } from './rabbitCharacterRiddles';
import { tavernSnapshot, tavernDestination, applyTavernAction } from './rabbitTavern';
import { GRIMROOT_LOYALTY_APP_ID, beginCheckoutCodeClaim, beginRewardClaim } from './rabbitReward';
import { assertFinaleChoice, completeFinale, selectLoyaltyBranch, prestigeAvailability } from './rabbitFinale';
import { createConditionalMemberStore } from './rabbitConditionalMemberStore';
import { selectNarrativeEnding, confirmNarrativeEnding } from './rabbitEnding';
import { resolveInitialFinale } from './rabbitFinaleLedger';
import { createWixPrestigeCommit } from './rabbitWixPrestigeCommit';
import { readChronicleReceipt } from './rabbitChronicle';
import { planSubsequentPrestige, assertTerminalBonus, assertInitialPrestigeLedger, terminalStoryInvitation, TERMINAL_BONUS_POINTS } from './rabbitPrestigeCycles';
import { createWixTerminalBonus, readTerminalBonus, terminalPublicStatus, resolveTerminalBonus } from './rabbitTerminalBonus';
import {
    existingClaimResult, issueReservedPoints, lifetimeClaimantCount, loadRewardClaim,
    reserveRewardClaim
} from './rabbitClaimLedger';
import { collectEncounter, encounterDay, encounterJournal, encounterOffer } from './rabbitEncounters';
import { loadDopaProfile, memberProfileView, recordDopaActivity } from './dopaProfiles';

const COLLECTION = 'RabbitHuntMembers';
const REWARD_ISSUANCE_ENABLED = false;
// Do not activate until the real coupon provider, CAS and earned ending/receipt verification have passed.
// Conditional adapter remains unreachable while the independent review flags are off.
const PRESTIGE_REPLAY_ENABLED = false;
// All state writers switch together after Wix sandbox proves the conditional update contract.
const CONDITIONAL_STATE_WRITES_ENABLED = false;
const TERMINAL_REWARD_ENABLED = false;
// Wix reported a missing @wix/data module in the hosted runtime. Even disabled
// static imports prevent every web method loading. Keep the reviewed SDK
// transport outside this runtime until isolated hosted verification succeeds.
const CONDITIONAL_PROVIDER_WIRED = false;
function serverId(){ return randomBytes(24).toString('hex'); }
function requireConditionalProvider(){if(!CONDITIONAL_PROVIDER_WIRED)throw Error('CONDITIONAL_PROVIDER_NOT_ENABLED');}
const conditionalUpdate=async()=>{throw Error('CONDITIONAL_PROVIDER_NOT_ENABLED');};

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

async function readMemberRow(id) {
    try {
        return await wixData.get(COLLECTION,id,{suppressAuth:true,consistentRead:true});
    }catch(error){
        if(!['WD_ITEM_NOT_FOUND','WDE0073'].includes(error?.code))throw error;
        return null;
    }
}
const conditionalStore=createConditionalMemberStore({
    read:readMemberRow,
    insert:row=>wixData.insert(COLLECTION,row,{suppressAuth:true}),
    update:(row,condition)=>conditionalUpdate(COLLECTION,row,{condition}),
    fresh,makeId:serverId
});
async function load(id) {
    if(CONDITIONAL_STATE_WRITES_ENABLED){requireConditionalProvider();return conditionalStore.load(id);}
    try {
        const item = await wixData.get(COLLECTION, id, { suppressAuth: true, consistentRead: true });
        return item ? normaliseState({ ...item, memberId: id }) : fresh(id);
    } catch (error) {
        if (!['WD_ITEM_NOT_FOUND', 'WDE0073'].includes(error?.code) && !String(error?.message || error).toLowerCase().includes('not found')) throw error;
        return fresh(id);
    }
}

async function save(state) {
    if(CONDITIONAL_STATE_WRITES_ENABLED){requireConditionalProvider();return conditionalStore.save(state);}
    state.lastSeenAt = new Date();
    return normaliseState(await wixData.save(COLLECTION, state, { suppressAuth: true }));
}

async function rewardState(state) {
    if (!REWARD_ISSUANCE_ENABLED && !state.caveUnlocked) return state;
    const claim = await loadRewardClaim(wixData, state.memberId);
    if (!claim) return state;
    // The initial entitlement is closed for a lifetime after true prestige. Do not
    // let an old terminal claim overwrite the new run's discovery state.
    if(claim.status==='prestiged'&&state.lifetimeRewardMode==='PRESTIGE'){
        if(state.prestigeCount===10&&state.caveUnlocked) return {...state,terminalRewardStatus:terminalPublicStatus(await readTerminalBonus(wixData,state.memberId),state)};
        return state;
    }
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

async function readSecretAchievement(id) {
    const readOptions = {suppressAuth:true, consistentRead:true};
    const store = {
        async get(receiptId) {
            const result = await wixData.query(DECOY_LEDGER_COLLECTION).eq('_id', receiptId).limit(1).find(readOptions);
            return result.items[0] || null;
        },
        async listPresses(memberId) {
            const result = await wixData.query(DECOY_LEDGER_COLLECTION).eq('memberId', memberId)
                .eq('recordType', 'press').limit(100).find(readOptions);
            return result.items;
        }
    };
    try { return await hasMysteryGemCompletion(store, id); }
    catch (_) { return false; } // Optional read failure must never break the normal hunt dashboard.
}

export const getMyRabbitDashboard = webMethod(Permissions.SiteMember, async () => {
    const id = await memberId();
    const [huntRecord, profileRecord, secretAchievement] = await Promise.all([load(id), loadDopaProfile(id), readSecretAchievement(id)]);
    const hunt = publicState(await rewardState(huntRecord));
    const dashboard = buildRabbitDashboard({
        profile: memberProfileView(profileRecord, hunt),
        hunt,
        currentDay: campaignDay(new Date(), CAMPAIGN_START),
        campaignStart: CAMPAIGN_START
    });
    // Cabinet data is optional: missing CMS permission must not break the hunt.
    try {
        dashboard.cabinet = cabinetForMember(id, await getUnlocks(id), ACHIEVEMENT_REGISTRY);
    } catch (_) {
        dashboard.cabinet = null;
    }
    return secretAchievement === true ? {...dashboard, secretAchievement:true} : dashboard;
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
    if (expected.guardianRequired) throw new Error('HUNT_GUARDIAN_REQUIRED');
    if (requestedId !== expected.nextButtonId) throw new Error('HUNT_STEP_OUT_OF_SEQUENCE');
    if (pagePath !== expected.nextPage) throw new Error('WRONG_HUNT_PAGE');
    const issued = issueChallenge(state, {
        memberId: id,
        buttonId: requestedId,
        pagePath,
        now: new Date(),
        token: randomBytes(24).toString('base64url')
    });
    // Conditional writes advance the persisted revision on every mutation. Bind
    // the challenge to that successor revision rather than its stale prior version.
    if(CONDITIONAL_STATE_WRITES_ENABLED)issued.state.activeChallenge.stateVersion=state.version+1;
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
    if (publicState(before).guardianRequired) throw new Error('HUNT_GUARDIAN_REQUIRED');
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

// Read-only optional story invitation. Never reads a QA grant or checks a
// payment provider; only actual durable terminal completion may disclose it.
async function verifiedStoryInvitation(state){
    if(state?.prestigeCount!==10||!state.caveEntered||state.runEndingConfirmed!==true)return {available:false};
    try{
        const [receipt,claim]=await Promise.all([readChronicleReceipt(wixData,state.memberId),loadRewardClaim(wixData,state.memberId)]);
        return terminalStoryInvitation(state,receipt,claim,new Date());
    }catch(error){return {available:false};}
}
export const getTerminalStoryInvitation=webMethod(Permissions.SiteMember,async()=>{
    const state=await load(await memberId());
    return verifiedStoryInvitation(state);
});

export const enterCave = webMethod(Permissions.SiteMember, async () => {
    const id = await memberId();
    const state = await load(id);
    if (state.foundCount !== TOTAL_BUTTONS) throw new Error('CAVE_LOCKED');
    if (journeyPhase(state, 'cave') !== 'reward') throw new Error('CAVE_JOURNEY_REQUIRED');
    // Reloading the cave must not reset a saved dialogue or reward choice.
    if (!state.caveEntered || (CONDITIONAL_STATE_WRITES_ENABLED && (!state.mainQuestCompletedAt || !state.runWriteFence))) {
        state.caveEntered = true;
        if (CONDITIONAL_STATE_WRITES_ENABLED && !state.mainQuestCompletedAt && completeFinale(state)) state.mainQuestCompletedAt = new Date();
        await save(state);
    }
    return {
        character: 'LOOTGREM', scene: 'forest_cave_campfire',
        dialogue: LOOTGREM_DIALOGUE[state.lootgremState.node],
        ...publicState(await rewardState(state)),
        rewardIssuanceEnabled: REWARD_ISSUANCE_ENABLED,
        prestigeReplayEnabled: PRESTIGE_REPLAY_ENABLED&&CONDITIONAL_STATE_WRITES_ENABLED,
        terminalRewardEnabled: TERMINAL_REWARD_ENABLED&&REWARD_ISSUANCE_ENABLED&&PRESTIGE_REPLAY_ENABLED&&CONDITIONAL_STATE_WRITES_ENABLED,
        terminalStoryInvitation: (await verifiedStoryInvitation(state)).available,
        endingSelectionEnabled: CONDITIONAL_STATE_WRITES_ENABLED,
        claimantCount: await readClaimantCount()
    };
});

export const chooseLootgrem = webMethod(Permissions.SiteMember, async (node, option) => {
    const id = await memberId();
    const state = await load(id);
    if (!state.caveUnlocked || !state.caveEntered) throw new Error('CAVE_LOCKED');
    if(CONDITIONAL_STATE_WRITES_ENABLED && ['claim','code'].includes(option) && state.runEndingConfirmed!==true)
        throw new Error('ENDING_CONFIRMATION_REQUIRED');
    if(['claim','code'].includes(option)&&Number(state.prestigeCount||0)>0)throw new Error('INITIAL_REWARD_ALREADY_RESOLVED');
    const transition = transitionLootgrem(state.lootgremState, node, option, await rewardState(state));
    state.lootgremState = transition.state;
    state.rewardChoice = transition.rewardChoice;
    state.rewardLoyaltyBranch = null;
    await save(state);
    return { ...transition.response, ...publicState(state), rewardIssuanceEnabled: REWARD_ISSUANCE_ENABLED, endingSelectionEnabled: CONDITIONAL_STATE_WRITES_ENABLED };
});

// Narrative selection is separate from the two reward options. The client
// cannot nominate a member, invent a run, assert a guardian, or provide a timestamp.
export const chooseFinaleEnding = webMethod(Permissions.SiteMember, async (request={})=>{
    if(!CONDITIONAL_STATE_WRITES_ENABLED)throw new Error('ENDING_REVIEW_DISABLED');
    const state=await rewardState(await load(await memberId()));
    const selected=selectNarrativeEnding(state,{runId:request.runId,expectedVersion:request.expectedVersion,ending:request.ending});
    const saved=await save(selected);
    return {...publicState(saved),rewardIssuanceEnabled:REWARD_ISSUANCE_ENABLED,endingSelectionEnabled:true};
});
export const confirmFinaleEnding = webMethod(Permissions.SiteMember, async (request={})=>{
    if(!CONDITIONAL_STATE_WRITES_ENABLED)throw new Error('ENDING_REVIEW_DISABLED');
    const state=await rewardState(await load(await memberId()));
    const selected=confirmNarrativeEnding(state,{runId:request.runId,expectedVersion:request.expectedVersion,ending:request.ending},new Date());
    const saved=selected.already?selected.state:await save(selected.state);
    return {...publicState(saved),rewardIssuanceEnabled:REWARD_ISSUANCE_ENABLED,endingSelectionEnabled:true,terminalStoryInvitation:(await verifiedStoryInvitation(saved)).available};
});

export const chooseFinaleLoyaltyPath = webMethod(Permissions.SiteMember, async (branch) => {
    const id = await memberId();
    const state = await rewardState(await load(id));
    const selected = selectLoyaltyBranch(state, branch);
    const saved = await save(selected);
    return { ...publicState(saved), rewardIssuanceEnabled: REWARD_ISSUANCE_ENABLED, endingSelectionEnabled: CONDITIONAL_STATE_WRITES_ENABLED };
});

export const claimPrestige = webMethod(Permissions.SiteMember, async (request={}) => {
    const state = await rewardState(await load(await memberId()));
    if(state.prestigeCount>0){
        if(!PRESTIGE_REPLAY_ENABLED||!CONDITIONAL_STATE_WRITES_ENABLED)return {status:'disabled',points:0};
        conditionalStore.assertLoaded(state);
        const receipt=await readChronicleReceipt(wixData,state.memberId);
        assertInitialPrestigeLedger(await loadRewardClaim(wixData,state.memberId),receipt,state.memberId);
        const plan=planSubsequentPrestige(state,receipt,{runId:request.runId,expectedVersion:request.expectedVersion,now:new Date(),successorRunId:serverId()});
        const saved=await conditionalStore.compareAndSaveSubsequentReplay({expectedVersion:state.version,expectedRunId:state.runId,next:plan.next});
        if(saved.prestigeCount!==plan.next.prestigeCount||saved.runId!==plan.next.runId||saved.foundCount!==0||
           saved.loyaltyPoints!==state.loyaltyPoints||saved.prestigeEntitlementsRelinquishedPoints!==plan.next.prestigeEntitlementsRelinquishedPoints||JSON.stringify(saved.prestigeRunHistory)!==JSON.stringify(plan.next.prestigeRunHistory))
            throw Error('PRESTIGE_RECONCILIATION_REQUIRED');
        return {status:'prestiged',points:0,prestigeCount:saved.prestigeCount,earnedEntitlementPoints:plan.earnedEntitlementPoints,relinquishedEntitlementPoints:plan.relinquishedEntitlementPoints,nextRoute:'/rabbit-hole-forest'};
    }
    assertFinaleChoice(state, 'prestige');
    const availability = prestigeAvailability(state);
    if (!availability.ok) return { status: 'blocked', reason: availability.reason, availableAt: availability.availableAt || null, points:0 };
    // No production code executes unless both independent review flags have been
    // explicitly enabled after the real conditional and owner-only receipt checks.
    if (!PRESTIGE_REPLAY_ENABLED || !CONDITIONAL_STATE_WRITES_ENABLED)
        return { status:'disabled',points:0,message:'Prestige replay is not enabled yet. No reward or balance was changed.' };
    if(request.runId!==state.runId||request.expectedVersion!==state.version)throw new Error('PRESTIGE_STALE_RUN');
    conditionalStore.assertLoaded(state);
    const successorRunId=serverId();
    const adapter=createWixPrestigeCommit({data:wixData,sdkUpdate:conditionalUpdate,memberStore:conditionalStore,member:state});
    const outcome=await resolveInitialFinale({member:state,choice:'prestige',now:new Date(),successorRunId},adapter);
    // Never expose receipt, run fence, manuscript or a private ledger record.
    return {status:outcome.status,points:0,prestigeCount:1,earnedEntitlementPoints:500,relinquishedEntitlementPoints:outcome.relinquishedPoints,nextRoute:'/rabbit-hole-forest'};
});

// Terminal reward is separate, once-only after the eleventh completed run.
export const claimTerminalBonus=webMethod(Permissions.SiteMember,async(request={})=>{
    if(!TERMINAL_REWARD_ENABLED||!REWARD_ISSUANCE_ENABLED||!CONDITIONAL_STATE_WRITES_ENABLED||!PRESTIGE_REPLAY_ENABLED)
        return {status:'disabled',points:0};
    const state=await rewardState(await load(await memberId()));
    conditionalStore.assertLoaded(state);
    const receipt=await readChronicleReceipt(wixData,state.memberId);
    assertInitialPrestigeLedger(await loadRewardClaim(wixData,state.memberId),receipt,state.memberId);
    assertTerminalBonus(state,receipt,{runId:request.runId,expectedVersion:request.expectedVersion},new Date());
    const adapter=createWixTerminalBonus({data:wixData,sdkUpdate:conditionalUpdate,earnPoints:async({amount,idempotencyKey})=>{
        if(amount!==TERMINAL_BONUS_POINTS)throw Error('TERMINAL_AMOUNT_INVALID');
        const loyalty=await accounts.getCurrentMemberAccount(),accountId=loyalty?.account?._id||loyalty?.account?.id;
        if(!accountId)throw Error('LOYALTY_ACCOUNT_REQUIRED');
        return elevate(accounts.earnPoints)(accountId,{amount,description:'THE GRIMROOT TRIALS — final prestige treasure',
            appId:GRIMROOT_LOYALTY_APP_ID,idempotencyKey});
    }});
    return resolveTerminalBonus({state,receipt,request:{runId:request.runId,expectedVersion:request.expectedVersion},now:new Date()},adapter);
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
        hint: 'Speak to the unlocked forest keepers. Their riddles reveal as the journey progresses. This junction keeps discovery 46 on its original trail.',
        choices: [{ id: 'forest', label: 'Talk to the forest guardians', action: 'dialogue' },
            ...(count >= 3 ? [{ id: 'tavern', label: 'Rest at the tavern', action: 'dialogue' }] : []),
            ...(state.foundCount === 50 ? [{ id: 'cave', label: 'Follow the cave path', action: 'dialogue' }] : [])],
        meta: ['30 CHARACTER RIDDLES', 'SAVED MEMBER PROGRESS'],
        status: { kind: 'ready', message: 'Your previously solved riddles are still collected.' }
    };
});

// Retire the old stand-alone submission path: no alternate endpoint can bypass
// character ownership, guardian milestones or the lair journey.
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
    assertFinaleChoice(state, 'loyalty_points');
    if(CONDITIONAL_STATE_WRITES_ENABLED&&(!state.runEndingConfirmed||state.runEntitlementStatus!=='earned'||state.runEntitlementPoints!==500))throw Error('ENDING_CONFIRMATION_REQUIRED');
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
            appId: GRIMROOT_LOYALTY_APP_ID,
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
    if (prepared.action === 'already_issued') return { status:'already_issued', points:0, message:'A previous checkout reward is recorded. Contact support if you need the verified code.' };
    assertFinaleChoice(state, 'checkout_code');
    if(CONDITIONAL_STATE_WRITES_ENABLED&&(!state.runEndingConfirmed||state.runEntitlementStatus!=='earned'||state.runEntitlementPoints!==500))throw Error('ENDING_CONFIRMATION_REQUIRED');
    if (!REWARD_ISSUANCE_ENABLED) {
        return { status: 'disabled', points: 0, message: 'Checkout reward issuance is disabled until the one-use provider is verified.' };
    }
    // The old shared LOOTGREM code is not evidence of a member-specific one-use 50% discount.
    throw new Error('CHECKOUT_CODE_PROVIDER_NOT_CONFIGURED');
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
