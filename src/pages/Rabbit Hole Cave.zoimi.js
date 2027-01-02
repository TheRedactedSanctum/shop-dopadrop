import { authentication } from 'wix-members-frontend';
import wixLocationFrontend from 'wix-location-frontend';
import { enterCave, chooseLootgrem, claimReward, claimCheckoutCode, claimPrestige, claimTerminalBonus, getTerminalStoryInvitation, chooseFinaleLoyaltyPath, chooseFinaleEnding, confirmFinaleEnding, getCaveLore, getJourneyStage, advanceJourney, forestEncounter, solveCharacterRiddle } from 'backend/rabbitHole.web';
import { bindRabbitQuestionView } from 'public/rabbitQuestionBridge';
import { caveSnapshot } from 'public/rabbitCaveView';

$w.onReady(function () {
    let state = {};
    let journeyView = null;
    let dialogue;
    let currentNode = 'welcome';
    let shownChoices = new Set();
    let loreView = null;
    let loreCursor = 0;
    let loreChoices = new Map();
    const context = extra => ({ ...extra, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    const render = status => {
        if (journeyView) { shownChoices = new Set(journeyView.choices.map(choice => choice.id)); return journeyView; }
        const snapshot = loreView ? {
            mode: 'cave', guardianKey: 'tanglebright', eyebrow: 'The Last Ember',
            progress: { current: 0, total: 3 }, question: loreView.prompt,
            hint: loreView.hint, fact: loreView.fact, choices: loreView.choices,
            meta: ['THE ALCHEMIST’S VAULT', 'NO REWARD CLAIMED'],
            status: status || { kind: 'ready', message: 'The offer waits while we talk.' }
        } : caveSnapshot(state, dialogue, status);
        if (!loreView && snapshot.status.kind === 'ready' && !state.lootgrem?.claimAuthorized && state.lootgrem?.node!=='reward') {
            snapshot.choices.push(
                { id: 'story-riddle', label: 'Ask me your riddle', action: 'dialogue' },
                { id: 'story-fact', label: 'One beautifully odd thing before the offer', action: 'dialogue' },
                { id: 'story-crew', label: 'Who keeps the shop running?', action: 'dialogue' },
                { id: 'story-guide', label: 'Explain the final choice', action: 'dialogue' }
            );
        }
        loreChoices = new Map((loreView?.choices || []).map(choice => [choice.id, choice]));
        shownChoices = new Set(snapshot.choices.map(choice => choice.id));
        return snapshot;
    };
    const accept = result => {
        loreView = null;
        state = { ...state, ...result };
        currentNode = result.lootgrem?.node || result.next || currentNode;
        if (result.dialogue) dialogue = result.dialogue;
    };
    const loadMemberScene = async () => {
        const journey = await getJourneyStage('cave');
        if (journey.phase === 'lair') return { journey: null, lore: await getCaveLore(context()) };
        if (journey.phase === 'reward') return { journey: null, state: await enterCave() };
        return { journey, clearLore: true };
    };
    const applyScene = result => {
        if (Object.prototype.hasOwnProperty.call(result, 'journey')) journeyView = result.journey;
        if (result.clearLore) loreView = null;
        if (result.lore) loreView = result.lore;
        if (result.state) accept(result.state);
    };
    // Bind immediately so the hosted renderer's READY handshake is not lost
    // behind a login modal. Authentication is requested only by an explicit click.
    const questionView = bindRabbitQuestionView($w, {
        load: async () => {
            if (!(await authentication.loggedIn())) {
                shownChoices = new Set(['sign_in']);
                return {
                    mode: 'cave', guardianKey: 'tanglebright', question: 'Sign in to continue your saved hunt.',
                    progress: { current: 0, total: 3 }, hint: 'Signing in does not claim a reward.',
                    choices: [{ id: 'sign_in', label: 'Sign in', action: 'dialogue' }],
                    meta: ['MEMBER SIGN-IN REQUIRED', 'REWARDS DISABLED'],
                    status: { kind: 'ready', message: 'Your progress stays with your account.' }
                };
            }
            applyScene(await loadMemberScene());
            return render();
        },
        submit: async action => {
            if (action.action !== 'dialogue' || !shownChoices.has(action.choiceId)) throw new Error('INVALID_DIALOGUE_CHOICE');
            if (journeyView) {
                if (['forest', 'tavern'].includes(action.choiceId)) {
                    wixLocationFrontend.to(action.choiceId === 'forest' ? '/rabbit-hole-forest' : '/grimroot-tavern');
                    return { journey: journeyView };
                }
                if (action.choiceId === 'approach') await forestEncounter('tanglebright', 'approach');
                else await advanceJourney('cave', action.choiceId);
                return loadMemberScene();
            }
            if (action.choiceId === 'sign_in') {
                await authentication.promptLogin();
                return loadMemberScene();
            }
            if (action.choiceId === 'reload_cave') return { state: await enterCave() };
            const loreChoice = loreChoices.get(action.choiceId);
            if (loreChoice?.kind === 'riddle') {
                const outcome = await solveCharacterRiddle('tanglebright', loreChoice.day, loreChoice.answerIndex, context());
                return { lore: await getCaveLore(context({ branch: 'riddle' })), riddle: outcome };
            }
            if (action.choiceId === 'approach' && loreChoice?.kind === 'encounter') {
                await forestEncounter('tanglebright', 'approach', context());
                return { journey: null, state: await enterCave() };
            }
            if (action.choiceId === 'story-back') return loadMemberScene();
            if (['story-riddle', 'story-fact', 'story-crew', 'story-guide', 'story-another'].includes(action.choiceId)) {
                const branch = action.choiceId === 'story-riddle' ? 'riddle' : action.choiceId === 'story-crew' ? 'crew'
                    : action.choiceId === 'story-guide' ? 'guide' : 'fact';
                loreCursor = action.choiceId === 'story-another' ? loreCursor + 1 : 0;
                return { lore: await getCaveLore(context({ branch, cursor: loreCursor })) };
            }
            if (action.choiceId === 'postpone_reward') {
                // No backend write: the already-saved choice survives leaving/reloading.
                wixLocationFrontend.to('/');
                return { postponed: true };
            }
            if (action.choiceId === 'change_reward') return { state: await chooseLootgrem(currentNode, 'later') };
            if (['ending_hearthkeeper','ending_chronicle_keeper','ending_open_path'].includes(action.choiceId))
                return {state:await chooseFinaleEnding({ending:action.choiceId.slice(7),runId:state.runId,expectedVersion:state.runRevision})};
            if(action.choiceId==='confirm_ending')
                return {state:await confirmFinaleEnding({ending:state.runEndingDraft,runId:state.runId,expectedVersion:state.runRevision})};
            if (action.choiceId === 'loyalty_take' || action.choiceId === 'loyalty_prestige')
                return { state: await chooseFinaleLoyaltyPath(action.choiceId === 'loyalty_take' ? 'take_points' : 'prestige') };
            if (action.choiceId === 'change_loyalty_path') return { state: await chooseLootgrem(currentNode, 'claim') };
            if(action.choiceId==='confirm_next_prestige')return {claim:await claimPrestige({runId:state.runId,expectedVersion:state.runRevision})};
            if(action.choiceId==='continue_alchemise_journey'){
                const invitation=await getTerminalStoryInvitation();
                const fixedUrl='https://alchemise-collective.probablykodama.chatgpt.site/#journey';
                if(invitation?.available!==true||invitation.url!==fixedUrl)throw Error('STORY_INVITATION_UNAVAILABLE');
                wixLocationFrontend.to(fixedUrl);
                return {storyOpened:true};
            }
            if(action.choiceId==='claim_terminal_bonus')return {claim:await claimTerminalBonus({runId:state.runId,expectedVersion:state.runRevision}),terminal:true};
            if (action.choiceId === 'confirm_reward') {
                const result = state.rewardChoice === 'checkout_code' ? await claimCheckoutCode() :
                    state.rewardLoyaltyBranch === 'prestige' ? await claimPrestige({runId:state.runId,expectedVersion:state.runRevision}) : await claimReward();
                return { claim: result };
            }
            return { state: await chooseLootgrem(currentNode, action.choiceId) };
        },
        mapResult: result => {
            applyScene(result);
            if (result.riddle) { loreView.fact = result.riddle.fact; return render({ kind: result.riddle.correct ? 'correct' : 'incorrect', message: result.riddle.feedback }); }
            if (result.claim) {
                if (result.claim.status === 'disabled') return render({ kind: 'ready', message: 'Reward issuance is still disabled. Your choice is saved; no points or checkout code were issued.' });
                if (result.claim.status === 'blocked') return render({kind:'locked',message:'Prestige is not available yet. No points or reward were changed.'});
                if (result.claim.status === 'already_issued') return render({kind:'completed',message:result.claim.message});
                if (result.claim.status==='prestiged') {
                    wixLocationFrontend.to('/rabbit-hole-forest');
                    return render({kind:'completed',message:'Your 500-point entitlement was handed in and your replay has begun. No existing loyalty points were removed.'});
                }
                if (result.claim.status === 'awarded') {
                    if(result.terminal)state.terminalRewardStatus='awarded';else state.rewardStatus = 'awarded';
                    return render({ kind: 'completed', message: `${result.claim.points} loyalty points recorded.` });
                }
                if(result.claim.status==='code_issued'&&result.claim.code){state.rewardStatus='code_issued';return render({kind:'completed',message:`Your checkout code is ${result.claim.code}.`});}
                return render({kind:'locked',message:'The outcome is unconfirmed. Contact support before retrying.'});
            }
            return render();
        },
        mapError: error => {
            const message = String(error?.message || error || '');
            if (message.includes('CAVE_LOCKED')) return caveSnapshot({ caveUnlocked: false });
            if (message.includes('REWARD_CLAIM_IN_PROGRESS') || message.includes('REWARD_RECONCILIATION_REQUIRED')) {
                return render({ kind: 'locked', message: 'Please contact support before retrying this reward.' });
            }
            if (!state.caveUnlocked) {
                shownChoices = new Set(['sign_in']);
                return {
                    mode: 'cave', guardianKey: 'tanglebright', question: 'Your cave session could not be opened.',
                    choices: [{ id: 'sign_in', label: 'Sign in and retry', action: 'dialogue' }],
                    status: { kind: 'error', message: 'No reward was requested. You can sign in again or return later.' }
                };
            }
            // A mutation may have saved even if its response was lost. Never
            // replay it against stale dialogue; require authoritative readback.
            const snapshot = render({ kind: 'error', message: 'That action could not be confirmed. Reload saved progress before continuing; no automatic retry was made.' });
            snapshot.choices = [{ id: 'reload_cave', label: 'Reload saved cave progress', action: 'dialogue' }];
            shownChoices = new Set(['reload_cave']);
            return snapshot;
        }
    });
    authentication.onLogin(() => questionView.reload());
});
