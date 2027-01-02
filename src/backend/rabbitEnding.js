// Narrative endings are a separate, explicit story choice, not reward choices.
// IDs come from the approved Chronicle contract; labels are original UI text.
import { completeFinale } from './rabbitFinale.js';
import { PRESTIGE_COST,MAX_PRESTIGE_CYCLES } from './rabbitPostgame.js';
export const NARRATIVE_ENDINGS=Object.freeze([
    {id:'hearthkeeper',label:'Hearthkeeper — make room at the fire'},
    {id:'chronicle_keeper',label:'Chronicle Keeper — carry the memories forward'},
    {id:'open_path',label:'Open Path — leave a clear way for the next traveller'}
]);
const ENDINGS=new Set(NARRATIVE_ENDINGS.map(e=>e.id));
function requireEndingGate(state,request){
    if(!completeFinale(state)||state.lootgremState?.node!=='reward')throw new Error('ENDING_GATE_INCOMPLETE');
    if(!state.runId||request.runId!==state.runId||request.expectedVersion!==state.version)
        throw new Error('ENDING_STALE_RUN');
    if(state.prestigeCommitState==='prepared')throw new Error('PRESTIGE_RECONCILIATION_REQUIRED');
    if(state.rewardChoice||['pending','reconciliation_required','awarded','code_issued','prestiged'].includes(state.rewardStatus))
        throw new Error('ENDING_REWARD_ALREADY_SELECTED');
}
export function selectNarrativeEnding(state,request={}){
    requireEndingGate(state,request);
    if(state.runEndingConfirmed===true)throw new Error('ENDING_ALREADY_CONFIRMED');
    if(!ENDINGS.has(request.ending))throw new Error('ENDING_UNKNOWN');
    return {...state,runEndingDraft:request.ending};
}
export function confirmNarrativeEnding(state,request={},now=new Date()){
    // Idempotent confirmation is read-only; it cannot overwrite the first ending.
    if(state.runEndingConfirmed===true){
        if(request.runId===state.runId&&request.ending===state.runEnding)return {state,already:true};
        throw new Error('ENDING_ALREADY_CONFIRMED');
    }
    requireEndingGate(state,request);
    if(!ENDINGS.has(request.ending)||state.runEndingDraft!==request.ending)
        throw new Error('ENDING_SELECTION_REQUIRED');
    const time=now.getTime(),completed=new Date(state.mainQuestCompletedAt).getTime();
    if(!state.mainQuestCompletedAt||!Number.isFinite(time)||!Number.isFinite(completed)||completed>time)
        throw new Error('ENDING_COMPLETION_UNVERIFIED');
    const confirmed=now.toISOString();
    const terminal=Number(state.prestigeCount||0)===MAX_PRESTIGE_CYCLES;
    const result={...state,runEnding:request.ending,runEndingConfirmed:true,runEndingConfirmedAt:confirmed,runEndingDraft:null,
        runEntitlementStatus:terminal?'terminal_bonus':'earned',runEntitlementPoints:terminal?250:PRESTIGE_COST};
    if(Number(state.prestigeCount||0)===0){
        if(state.firstCompletedRunId||state.firstConfirmedEnding||state.firstEndingConfirmedAt)throw new Error('FIRST_ENDING_RECONCILIATION_REQUIRED');
        Object.assign(result,{firstCompletedRunId:state.runId,firstConfirmedEnding:request.ending,firstEndingConfirmedAt:confirmed});
    }
    // Later run-specific endings never overwrite the first committed ending proof.
    return {state:result,already:false};
}
