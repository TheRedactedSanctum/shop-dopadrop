// Server-only conditional member storage. Every writer must use this store
// before prestige is enabled. No fallback to unconditional save after a conflict.
import { normaliseState } from './rabbitCore.js';
const EXPECTED = Symbol('server-loaded-grimroot-state');
const validId = s => typeof s === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(s);
const validToken = s => validId(s) && s.length >= 16;
const dateValue = value => value instanceof Date || typeof value === 'string' ? new Date(value) : null;
function proof(row,memberId) {
    if(!row || row._id!==memberId || (row.memberId && row.memberId!==memberId)) throw new Error('STATE_MEMBER_MISMATCH');
    const version=Number(row.version ?? 1);
    if(!Number.isSafeInteger(version)||version<1)throw new Error('STATE_VERSION_INVALID');
    const fence=row.runWriteFence??null, runId=row.runId??null;
    if(fence!==null && (!validToken(fence)||!validToken(runId)))throw new Error('STATE_FENCE_INVALID');
    if(fence===null && runId!==null)throw new Error('STATE_LEGACY_RUN_UNVERIFIED');
    const updated=dateValue(row._updatedDate);
    if(fence===null && (!updated||!Number.isFinite(updated.getTime())))throw new Error('STATE_LEGACY_VERSION_UNVERIFIED');
    return {exists:true,memberId,version,fence,runId,updated,rawVersion:row.version,rawMemberId:row.memberId,
        commitState:row.prestigeCommitState??null,count:row.prestigeCount??0,history:JSON.stringify(row.prestigeRunHistory??[]),relinquished:row.prestigeEntitlementsRelinquishedPoints??0};
}
function attach(row,expected) {
    const state=normaliseState(row);
    Object.defineProperty(state,EXPECTED,{value:expected,enumerable:true,configurable:true,writable:true});
    return state;
}
function dataPayload(state){
    const row={...state};delete row[EXPECTED];
    // These are host-managed read-only timestamps; the authoritative returned values are re-read.
    delete row._createdDate;delete row._updatedDate;
    return row;
}
function filterFor(p){
    if(p.fence!==null) return {memberId:{$eq:p.memberId},runWriteFence:{$eq:p.fence},runId:{$eq:p.runId},version:{$eq:p.version}};
    const filter={runWriteFence:{$exists:false},runId:{$exists:false},_updatedDate:{$eq:p.updated}};
    if(p.rawVersion!==undefined&&p.rawVersion!==null)filter.version={$eq:p.rawVersion};
    if(p.rawMemberId)filter.memberId={$eq:p.rawMemberId};
    return filter;
}

// @wix/data items.update expects a raw WixDataFilterInput in options.condition.
 // Its transport wraps that filter into REST's condition.filter itself.
export function wixSdkConditionalOptions(options){
    const filter=options?.condition?.filter;
    if(!filter||typeof filter!=='object'||Array.isArray(filter)||Object.keys(filter).length===0)
        throw new Error('STATE_CONDITION_REQUIRED');
    return {condition:filter};
}

export function createConditionalMemberStore({read,insert,update,fresh,makeId,clock=()=>new Date()}){
    function mint(){const id=makeId();if(!validToken(id))throw new Error('STATE_SERVER_ID_INVALID');return id;}
    async function load(memberId){
        if(!validId(memberId))throw new Error('STATE_MEMBER_MISMATCH');
        const row=await read(memberId);
        if(row===null||row===undefined){
            const state=fresh(memberId);
            return attach({...state,_id:memberId,memberId,runId:mint(),version:1},
                {exists:false,memberId,version:1,fence:null,runId:null,commitState:null,count:0,history:'[]',relinquished:0});
        }
        const expected=proof(row,memberId);
        // Legacy progress remains intact; run is assigned server-side only when its first durable CAS succeeds.
        return attach({...row,memberId,runId:expected.runId??mint()},expected);
    }
    function assertLoaded(state){
        const e=state?.[EXPECTED];
        if(!e||state._id!==e.memberId||state.memberId!==e.memberId)throw new Error('STATE_SERVER_SNAPSHOT_REQUIRED');
        return e;
    }
    async function write(state,mode){
        const expected=assertLoaded(state);
        if(expected.commitState==='prepared'&&mode!=='release')throw new Error('PRESTIGE_RECONCILIATION_REQUIRED');
        if(mode==='ordinary'&&expected.runId!==null&&state.runId!==expected.runId)throw new Error('STATE_RUN_MISMATCH');
        if(mode==='ordinary'&&((state.prestigeCommitState??null)!==expected.commitState||(state.prestigeCount??0)!==expected.count||JSON.stringify(state.prestigeRunHistory??[])!==expected.history||(state.prestigeEntitlementsRelinquishedPoints??0)!==expected.relinquished))throw new Error('PRESTIGE_PROOF_INVALID');
        if(mode==='subsequent_replay'&&(!expected.exists||!expected.fence||expected.commitState!=='committed'||state.prestigeCommitState!=='committed'||
            state.runId===expected.runId||state.prestigeCount!==expected.count+1||state.prestigeCount>10||state.prestigeEntitlementsRelinquishedPoints!==expected.relinquished+500||state.prestigeReceiptId!==expected.memberId||
            !Array.isArray(state.prestigeRunHistory)||state.prestigeRunHistory.length!==state.prestigeCount||
            JSON.stringify(state.prestigeRunHistory.slice(0,-1))!==expected.history))throw new Error('PRESTIGE_PROOF_INVALID');
        if(mode==='replay'&&(!expected.exists||!expected.fence||!expected.runId||state.runId===expected.runId||
            state.prestigeCommitState!=='prepared'||state.prestigeCount!==1||state.prestigeEntitlementsRelinquishedPoints!==500||state.prestigeReceiptId!==expected.memberId))
            throw new Error('PRESTIGE_PROOF_INVALID');
        if(mode==='release'&&(expected.commitState!=='prepared'||state.runId!==expected.runId||state.prestigeCommitState!=='committed'))
            throw new Error('PRESTIGE_PROOF_INVALID');
        if(!validToken(state.runId))throw new Error('STATE_SERVER_ID_INVALID');
        const nextFence=mint();
        if(nextFence===expected.fence||nextFence===state.runId)throw new Error('STATE_SERVER_ID_REUSED');
        const next=dataPayload({...state,version:expected.version+1,runWriteFence:nextFence,lastSeenAt:clock()});
        try{
            if(expected.exists) await update(next,{filter:filterFor(expected)});
            else await insert(next);
        }catch(error){
            // No automatic retry, save fallback or upsert. A provider write can time out after it succeeded.
            throw new Error('STATE_WRITE_UNCONFIRMED',{cause:error});
        }
        const verified=await read(expected.memberId);
        if(!verified||verified._id!==expected.memberId||verified.memberId!==expected.memberId||
            verified.runWriteFence!==nextFence||verified.runId!==next.runId||verified.version!==next.version)
            throw new Error('STATE_WRITE_CONFLICT');
        if(mode!=='ordinary'&&verified.prestigeCommitState!==next.prestigeCommitState)throw new Error('STATE_WRITE_CONFLICT');
        const result=attach(verified,proof(verified,expected.memberId));
        Object.assign(state,result);
        return result;
    }
    return {
        load,
        save:state=>write(state,'ordinary'),
        assertLoaded,
        async compareAndSaveReplay({expectedVersion,expectedRunId,next}){
            const meta=assertLoaded(next);
            if(meta.version!==expectedVersion||meta.runId!==expectedRunId)throw new Error('PRESTIGE_STALE_RUN');
            return write(next,'replay');
        },
        async compareAndSaveSubsequentReplay({expectedVersion,expectedRunId,next}){
            const meta=assertLoaded(next);
            if(meta.version!==expectedVersion||meta.runId!==expectedRunId)throw new Error('PRESTIGE_STALE_RUN');
            return write(next,'subsequent_replay');
        },
        async releaseCommittedReplay({memberId,receipt}){
            const state=await load(memberId);
            if(state.prestigeCommitState!=='prepared'||state.prestigeReceiptId!==memberId||
                state.runId!==receipt?.firstSuccessorRunId||state.firstCompletedRunId!==receipt?.firstCompletedRunId||
                state.prestigeCount!==1||receipt?.status!=='committed'||receipt?._id!==memberId)
                throw new Error('PRESTIGE_RELEASE_PROOF_INVALID');
            return write({...state,prestigeCommitState:'committed'},'release');
        }
    };
}
