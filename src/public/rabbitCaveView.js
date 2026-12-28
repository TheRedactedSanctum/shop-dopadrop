// Pure presentation model. Uses the existing hosted question-view protocol;
// all eligibility and issuance decisions remain on the authenticated backend.
export function caveSnapshot(state = {}, dialogue, status) {
    const issuanceEnabled = state.rewardIssuanceEnabled === true;
    const meta = ['PRIVATE MEMBER PROGRESS', issuanceEnabled ? 'ONE REWARD PER MEMBER' : 'REWARDS DISABLED'];
    if (Number.isSafeInteger(state.claimantCount) && state.claimantCount >= 0) {
        meta.push(`Lifetime points claimants · ${state.claimantCount}`);
    }
    const base = {
        mode: 'cave', guardianKey: 'tanglebright', eyebrow: 'The Last Ember · Tanglebright’s Lair',
        progress: { current: 0, total: 3 }, meta
    };
    if (!state.caveUnlocked) return {
        ...base, question: 'The cave remains sealed.',
        hint: 'Find all 50 hidden discoveries before entering the cave.', choices: [],
        status: { kind: 'locked', message: 'CAVE LOCKED' }
    };
    if (['awarded', 'code_issued', 'pending', 'reconciliation_required', 'prestiged'].includes(state.rewardStatus)) {
        const done = ['awarded', 'code_issued', 'prestiged'].includes(state.rewardStatus);
        return {
            ...base, progress: { current: 3, total: 3 },
            question: done ? 'Your treasure has already been recorded.' : 'Your reward needs a status check.',
            hint: done ? 'No second reward will be issued.' : 'Please contact support. Do not repeat the claim.',
            choices: [], status: status || { kind: done ? 'completed' : 'locked', message: state.rewardStatus }
        };
    }
    if(state.endingSelectionEnabled && state.lootgrem?.node==='reward' && !state.runEndingConfirmed){
        // An older incomplete selection must be explicitly cleared by its player;
        // never silently discard their previous unclaimed reward intent.
        if(state.rewardChoice)return {...base,progress:{current:1,total:3},
            question:'Confirm your story ending before your reward.',
            hint:'Your earlier unclaimed reward choice is still saved. Return to the reward choices to confirm your ending first. No points or code have been issued.',
            choices:[{id:'change_reward',label:'Return to choices',action:'dialogue'},{id:'postpone_reward',label:'Not now — keep my choice',action:'dialogue'}],
            status:status||{kind:'ready',message:'Your existing entitlement is unchanged.'}};

        const endings=[
            {id:'ending_hearthkeeper',label:'Hearthkeeper — make room at the fire',action:'dialogue'},
            {id:'ending_chronicle_keeper',label:'Chronicle Keeper — carry the memories forward',action:'dialogue'},
            {id:'ending_open_path',label:'Open Path — leave a clear way for the next traveller',action:'dialogue'}
        ];
        return {...base,progress:{current:1,total:3},question:state.runEndingDraft?'Confirm the story ending you chose?':'Before choosing a reward, how will your story end?',
            hint:'This is your narrative ending only. It does not claim a code, award points or unlock prestige.',
            choices:[...(state.runEndingDraft?[{id:'confirm_ending',label:'Confirm this story ending',action:'dialogue'}]:[]),...endings],
            status:status||{kind:'ready',message:state.runEndingDraft?'Your story ending choice is saved but not final.':'No story ending has been confirmed.'}};
    }
    if(state.prestigeCount>0){
        const cycle=state.prestigeCount, terminal=cycle===10;
        if(state.lootgrem?.node!=='reward')return {...base,progress:{current:1,total:3},
            question:'Tanglebright remembers your return.',hint:`Run ${cycle+1} of 11. Your original reward is already resolved; no repeat initial reward will be issued.`,
            choices:[{id:'reward',label:'Return to the fire',action:'dialogue'}],status:status||{kind:'ready',message:'Your journey is saved.'}};
        if(terminal){
            const terminalStatus=state.terminalRewardStatus;
            const invitation=state.terminalStoryInvitation===true?[{id:'continue_alchemise_journey',label:'Continue the story in Alchemise Collective',action:'dialogue'}]:[];
            const invitationHint=invitation.length?' The next story is optional, and opens the public Alchemise Journey without transferring your account or progress.':'';
            if(terminalStatus==='awarded'||terminalStatus==='reconciliation_required')return {...base,progress:{current:3,total:3},
                question:terminalStatus==='awarded'?'Your final 250 loyalty points are recorded.':'Your final reward needs reconciliation.',
                hint:(terminalStatus==='awarded'?'Eleven completed runs. Ten prestige cycles. No further reward can be issued.':'Do not repeat an uncertain reward claim.')+invitationHint,
                choices:invitation,status:invitation.length?{kind:'ready',message:terminalStatus==='awarded'?'Your Grimroot story is complete.':'The optional story is separate from your unresolved reward.'}:status||{kind:terminalStatus==='awarded'?'completed':'locked',message:terminalStatus}};
            return {...base,progress:{current:3,total:3},question:'Eleven journeys. Ten prestiges. One final treasure.',
                hint:'Your final run earns the one-time 250 loyalty point bonus (A$25). There is no further prestige or extra 500-point reward. No existing points are removed.'+invitationHint,
                choices:[...(state.terminalAvailability?.ok?[{id:'claim_terminal_bonus',label:state.terminalRewardEnabled===true?'Confirm final 250-point reward':'Check final reward availability (disabled)',action:'dialogue'}]:[]),...invitation],
                status:status||{kind:state.terminalAvailability?.ok||invitation.length?'ready':'locked',message:state.terminalAvailability?.ok?'Your final reward has not been issued.':'Complete and confirm this final story ending first.'}};
        }
        const available=state.prestigeAvailability?.ok===true;
        return {...base,progress:{current:2,total:3},question:`Prestige ${cycle+1} of 10?`,
            hint:'You earned a new unclaimed 500-point entitlement for completing this run. Hand it in to prestige and replay after the 24-hour cooldown. It is not credited to your wallet or deducted from it.',
            choices:[...(available?[{id:'confirm_next_prestige',label:state.prestigeReplayEnabled===true?'Hand in 500-point entitlement and prestige':'Check 500-point hand-in availability (disabled)',action:'dialogue'}]:[]),{id:'postpone_reward',label:'Not now — save my journey',action:'dialogue'}],
            status:status||{kind:available?'ready':'locked',message:available?'Your next replay is ready.':state.prestigeAvailability?.reason==='PRESTIGE_COOLDOWN'?'The 24-hour cooldown has not finished.':'Your ending and run history must be verified.'}};
    }
    const selected = state.lootgrem?.claimAuthorized && ['loyalty_points', 'checkout_code'].includes(state.rewardChoice);
    const backChoices = [
        {id:'change_reward',label:'Choose a different reward',action:'dialogue'},
        {id:'postpone_reward',label:'Not now — keep my choice',action:'dialogue'}
    ];
    if (selected && state.rewardChoice === 'loyalty_points' && !state.rewardLoyaltyBranch) return {
        ...base, progress:{current:2,total:3}, question:'What will you do with the 500-point entitlement?',
        hint:'Keep the A$50 in flexible loyalty rewards, or relinquish only this unclaimed entitlement to prestige and replay. Existing loyalty balances are never debited. Nothing is issued until confirmation.',
        choices:[
            {id:'loyalty_take',label:'Keep my 500 loyalty points',action:'dialogue'},
            {id:'loyalty_prestige',label:'Prestige and replay instead',action:'dialogue'},...backChoices
        ],status:status||{kind:'ready',message:'No reward has been issued.'}
    };
    if (selected) {
        const replay = state.rewardChoice === 'loyalty_points' && state.rewardLoyaltyBranch === 'prestige';
        const blocked = replay && state.prestigeAvailability?.ok !== true;
        const reason = state.prestigeAvailability?.reason;
        const hint = blocked ? reason === 'PRESTIGE_COOLDOWN' ? 'Your prestige cooldown has not finished. Keep your choice, return later, or choose points instead.' :
            'Prestige needs a confirmed ending and verified replay entitlement. No existing points will be removed.' :
            replay ? 'You are relinquishing this unclaimed 500-point entitlement to replay. Your existing loyalty balance remains unchanged.' :
            state.rewardChoice === 'checkout_code' ? '50% off one eligible order, up to A$50, redeemable once.' :
            '500 loyalty points are worth A$50 through the flexible reward. Confirm the one-time award.';
        return {
            ...base, progress:{current:2,total:3},
            question:replay?'Confirm prestige and replay?':state.rewardChoice==='loyalty_points'?'Confirm your 500-point reward?':'Confirm 50% off one order (max A$50)?',
            hint,
            choices:[
                ...(!blocked?[{id:'confirm_reward',label:(replay?state.prestigeReplayEnabled===true:issuanceEnabled)?'Confirm reward or replay':'Check availability (currently disabled)',action:'dialogue'}]:[]),
                ...(state.rewardChoice==='loyalty_points'?[{id:'change_loyalty_path',label:'Change my loyalty choice',action:'dialogue'}]:[]),...backChoices
            ],status:status||{kind:'ready',message:'No reward has been issued or relinquished.'}
        };
    }
    return {
        ...base, progress: { current: state.lootgrem?.node === 'welcome' ? 0 : 1, total: 3 },
        question: dialogue?.text || 'The campfire waits.', hint: 'Deep inside the cave, beyond the Catacombs of Glory, Tanglebright’s lair awaits. Choose a response. Your dialogue is saved.',
        choices: (dialogue?.choices || []).map(choice => ({ id: choice.id, label: choice.text, action: 'dialogue' })),
        status: status || { kind: 'ready', message: 'The fire is listening.' }
    };
}
