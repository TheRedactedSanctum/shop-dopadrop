// Provider-free replay planning after the first lifetime entitlement was relinquished.
// Each replay hands in a newly earned 500-point entitlement; no wallet credit/debit. Ten transitions = eleven runs.
import { MAX_PRESTIGE_CYCLES, PRESTIGE_COOLDOWN_MS, PRESTIGE_COST } from './rabbitPostgame.js';
import { completeFinale } from './rabbitFinale.js';
import { isCommittedChronicleReceipt } from './rabbitChronicle.js';
export const PRESTIGE_CYCLE_ENTITLEMENT_POINTS=PRESTIGE_COST;
export const TERMINAL_BONUS_POINTS=250;
export const TERMINAL_BONUS_AUD=25;
const ENDINGS=new Set(['hearthkeeper','chronicle_keeper','open_path']);
const token=v=>typeof v==='string'&&v.length>0&&v.length<=160;
const time=v=>v==null||v===''?NaN:new Date(v).getTime();
const fail=reason=>({ok:false,reason});
export function validPrestigeRunHistory(state,receipt,now=new Date()){
    const h=state?.prestigeRunHistory, count=state?.prestigeCount;
    if(!Number.isSafeInteger(count)||count<1||count>MAX_PRESTIGE_CYCLES||!Array.isArray(h)||h.length!==count||
       state.lifetimeRewardMode!=='PRESTIGE'||state.prestigeReceiptId!==state.memberId||
       state.prestigeCommitState!=='committed'||state.prestigeEntitlementsRelinquishedPoints!==count*PRESTIGE_COST||!token(state.memberId)||state._id!==state.memberId||
       !isCommittedChronicleReceipt(receipt,state.memberId,now)||receipt.prestigeCount!==1)return false;
    const used=new Set();let previous=null,last=NaN;
    for(let i=0;i<h.length;i++){
        const r=h[i],ended=time(r?.endingConfirmedAt),prestiged=time(r?.prestigeAt);
        if(r?.cycle!==i+1||r.earnedEntitlementPoints!==PRESTIGE_COST||r.relinquishedEntitlementPoints!==PRESTIGE_COST||
           r.walletPointsAwarded!==0||r.walletPointsDebited!==0||r.rewardMode!=='PRESTIGE'||!token(r.completedRunId)||!token(r.successorRunId)||r.completedRunId===r.successorRunId||
           used.has(r.completedRunId)||used.has(r.successorRunId)||!ENDINGS.has(r.ending)||
           !Number.isFinite(ended)||!Number.isFinite(prestiged)||prestiged-ended<PRESTIGE_COOLDOWN_MS||prestiged>time(now)||
           (i>0&&(r.completedRunId!==previous||ended<last)))return false;
        used.add(r.completedRunId); // next successor can become next completed, never an older run
        previous=r.successorRunId;last=prestiged;
    }
    const first=h[0];
    return previous===state.runId&&first.completedRunId===receipt.firstCompletedRunId&&
        first.successorRunId===receipt.firstSuccessorRunId&&first.ending===receipt.firstConfirmedEnding&&
        time(first.endingConfirmedAt)===time(receipt.firstEndingConfirmedAt)&&time(first.prestigeAt)===time(receipt.firstPrestigeCompletedAt)&&
        state.firstCompletedRunId===first.completedRunId&&state.firstConfirmedEnding===first.ending&&
        time(state.firstEndingConfirmedAt)===time(first.endingConfirmedAt);
}
// UI availability without reading/exposing receipt. Server calls full history validator.
export function assertInitialPrestigeLedger(claim,receipt,memberId){
    if(claim?._id!==memberId||claim.status!=='prestiged'||claim.choice!=='prestige'||claim.prestigeReceiptId!==memberId||
       claim.runId!==receipt?.firstCompletedRunId||claim.successorRunId!==receipt?.firstSuccessorRunId)throw Error('PRESTIGE_HISTORY_UNVERIFIED');
}
export function subsequentRunAvailability(state,now=new Date(),terminal=false){
    const count=state?.prestigeCount;
    if(!Number.isSafeInteger(count)||count<1||count>MAX_PRESTIGE_CYCLES)return fail('PRESTIGE_COUNT_INVALID');
    if(terminal?count!==MAX_PRESTIGE_CYCLES:count>=MAX_PRESTIGE_CYCLES)return fail(terminal?'TERMINAL_RUN_REQUIRED':'PRESTIGE_LIMIT_REACHED');
    const h=state.prestigeRunHistory,prev=Array.isArray(h)&&h.length===count?h[h.length-1]:null;
    if(state.lifetimeRewardMode!=='PRESTIGE'||state.prestigeCommitState!=='committed'||state.prestigeEntitlementsRelinquishedPoints!==count*PRESTIGE_COST||!prev||prev.successorRunId!==state.runId)
        return fail('PRESTIGE_HISTORY_REQUIRED');
    if(!completeFinale(state)||state.lootgremState?.node!=='reward')return fail('MAIN_QUEST_INCOMPLETE');
    const ended=time(state.runEndingConfirmedAt),completed=time(state.mainQuestCompletedAt),last=time(prev.prestigeAt),current=time(now);
    if(state.runEntitlementStatus!==(terminal?'terminal_bonus':'earned')||state.runEntitlementPoints!==(terminal?TERMINAL_BONUS_POINTS:PRESTIGE_COST)||state.runEndingConfirmed!==true||!ENDINGS.has(state.runEnding)||!Number.isFinite(current)||!Number.isFinite(ended)||
       !Number.isFinite(completed)||!Number.isFinite(last)||completed<last||ended<completed||ended>current)
        return fail('PRESTIGE_ENDING_REQUIRED');
    if(!terminal&&current-ended<PRESTIGE_COOLDOWN_MS)return {...fail('PRESTIGE_COOLDOWN'),availableAt:new Date(ended+PRESTIGE_COOLDOWN_MS).toISOString()};
    return {ok:true};
}
export function planSubsequentPrestige(state,receipt,request={}){
    const now=new Date(request.now),available=subsequentRunAvailability(state,now);
    if(!available.ok)throw Error(available.reason);
    if(!validPrestigeRunHistory(state,receipt,now))throw Error('PRESTIGE_HISTORY_UNVERIFIED');
    if(request.runId!==state.runId||request.expectedVersion!==state.version||!token(request.successorRunId)||
       request.successorRunId===state.runId||state.prestigeRunHistory.some(r=>[r.completedRunId,r.successorRunId].includes(request.successorRunId)))
        throw Error('PRESTIGE_STALE_RUN');
    const cycle=state.prestigeCount+1,history=[...state.prestigeRunHistory,{cycle,completedRunId:state.runId,
        successorRunId:request.successorRunId,ending:state.runEnding,endingConfirmedAt:new Date(state.runEndingConfirmedAt).toISOString(),prestigeAt:now.toISOString(),
        earnedEntitlementPoints:PRESTIGE_COST,relinquishedEntitlementPoints:PRESTIGE_COST,walletPointsAwarded:0,walletPointsDebited:0,rewardMode:'PRESTIGE'}];
    const {checkpointAt,brew,...tavern}=state.forestState?.tavern||{};
    const next={...state,runId:request.successorRunId,prestigeCount:cycle,prestigeRunHistory:history,prestigeEntitlementsRelinquishedPoints:cycle*PRESTIGE_COST,version:state.version+1,
        foundIds:[],foundCount:0,caveUnlocked:false,caveEntered:false,forestState:{bonds:{},fragments:[],encounters:[],completedDays:[],tavern},
        lootgremState:{node:'welcome',claimAuthorized:false},rewardStatus:'not_eligible',rewardChoice:null,rewardLoyaltyBranch:null,
        mainQuestCompletedAt:null,activeChallenge:null,runEnding:null,runEndingConfirmed:false,runEndingConfirmedAt:null,runEndingDraft:null,runEntitlementStatus:null,runEntitlementPoints:0,
        dailyAttemptWindows:{},challengeIssueTimes:[],contentDay:0};
    return {next,pointsDebited:0,pointsAwarded:0,earnedEntitlementPoints:PRESTIGE_COST,relinquishedEntitlementPoints:PRESTIGE_COST};
}
export function assertTerminalBonus(state,receipt,request={},now=new Date()){
    const available=subsequentRunAvailability(state,now,true);
    if(!available.ok)throw Error(available.reason);
    if(!validPrestigeRunHistory(state,receipt,now))throw Error('PRESTIGE_HISTORY_UNVERIFIED');
    if(request.runId!==state.runId||request.expectedVersion!==state.version)throw Error('PRESTIGE_STALE_RUN');
    return {memberId:state.memberId,runId:state.runId,version:state.version,amount:TERMINAL_BONUS_POINTS,
        idempotencyKey:'rabbit-hole-terminal:'+state.memberId};
}

export function verifiedPrestigeEndings(state,receipt,now=new Date()){
    if(!validPrestigeRunHistory(state,receipt,now))return [];
    const result=new Set(state.prestigeRunHistory.map(r=>r.ending));
    const last=state.prestigeRunHistory.at(-1),ended=time(state.runEndingConfirmedAt),completed=time(state.mainQuestCompletedAt);
    if(completeFinale(state)&&state.runEndingConfirmed===true&&ENDINGS.has(state.runEnding)&&
       completed>=time(last.prestigeAt)&&ended>=completed&&ended<=time(now))result.add(state.runEnding);
    return [...result];
}

// Optional story bridge, not a reward or an account integration. The public URL
// is fixed and carries no member identifier, token, balance or progress data.
export const ALCHEMISE_JOURNEY_URL='https://alchemise-collective.probablykodama.chatgpt.site/#journey';
export function terminalStoryInvitation(state,firstReceipt,initialClaim,now=new Date()){
    try{
        assertInitialPrestigeLedger(initialClaim,firstReceipt,state?.memberId);
        assertTerminalBonus(state,firstReceipt,{runId:state.runId,expectedVersion:state.version},now);
        return {available:true,url:ALCHEMISE_JOURNEY_URL};
    }catch(error){return {available:false};}
}
