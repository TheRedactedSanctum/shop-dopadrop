// Wix adapter for the conditional first-prestige protocol. No calls happen at import
// time. The authenticated web method is the only intended caller, with disabled flags.
// The injected transport adapter converts REST-shaped condition.filter into SDK filter input.
import { PRESTIGE_RECEIPTS,isCommittedChronicleReceipt } from './rabbitChronicle.js';
import { CLAIMS_COLLECTION,loadRewardClaim } from './rabbitClaimLedger.js';
import { validPrestigeRunHistory,assertInitialPrestigeLedger } from './rabbitPrestigeCycles.js';
const WRITE={suppressAuth:true};
const READ={suppressAuth:true,consistentRead:true};
const duplicate=error=>['WD_ITEM_ALREADY_EXISTS','WDE0074'].includes(error?.code);
const notFound=error=>['WD_ITEM_NOT_FOUND','WDE0073'].includes(error?.code);
const payload=row=>{const copy={...row};delete copy._createdDate;delete copy._updatedDate;return copy;};
const invariant=value=>{if(!value)throw new Error('PRESTIGE_RECONCILIATION_REQUIRED');};
export function createWixPrestigeCommit({data,sdkUpdate,memberStore,member,clock=()=>new Date()}){
    const id=member.memberId;
    invariant(member._id===id&&id&&member.runId&&member.runWriteFence);
    const original={runId:member.runId,runVersion:member.version,runFence:member.runWriteFence};
    return {
        async reserve(memberId,choice){
            invariant(memberId===id&&choice==='prestige');
            try{
                const claim=await data.insert(CLAIMS_COLLECTION,{_id:id,choice,status:'pending',...original},WRITE);
                return {isNew:true,claim};
            }catch(error){
                if(!duplicate(error))throw error;
                return {isNew:false,claim:await loadRewardClaim(data,id)};
            }
        },
        async awardPoints(){throw new Error('PRESTIGE_FINANCIAL_PROVIDER_FORBIDDEN');},
        async createSingleUseOrderCoupon(){throw new Error('PRESTIGE_FINANCIAL_PROVIDER_FORBIDDEN');},
        async compareAndSaveReplay(request){
            invariant(request.expectedRunId===original.runId&&request.expectedVersion===original.runVersion);
            return memberStore.compareAndSaveReplay(request);
        },
        async completeClaim(claim,fields){
            invariant(claim._id===id&&claim.choice==='prestige'&&claim.status==='pending'&&fields.status==='prestiged'&&fields.prestigeReceiptId===id);
            const successor=await memberStore.load(id);
            invariant(successor.prestigeCommitState==='prepared'&&successor.firstCompletedRunId===original.runId&&successor.prestigeReceiptId===id&&successor.prestigeCount===1);
            const next=payload({...claim,...fields,successorRunId:successor.runId,successorFence:successor.runWriteFence});
            await sdkUpdate(CLAIMS_COLLECTION,next,{condition:{filter:{
                status:{$eq:'pending'},choice:{$eq:'prestige'},runId:{$eq:original.runId},
                runVersion:{$eq:original.runVersion},runFence:{$eq:original.runFence}
            }}});
            const read=await loadRewardClaim(data,id);
            invariant(read?.status==='prestiged'&&read.choice==='prestige'&&read.prestigeReceiptId===id&&
                read.successorRunId===successor.runId&&read.successorFence===successor.runWriteFence);
            return read;
        },
        async insertCommittedPrestigeReceipt(receipt){
            invariant(isCommittedChronicleReceipt(receipt,id,clock()));
            const [successor,claim]=await Promise.all([memberStore.load(id),loadRewardClaim(data,id)]);
            invariant(successor.prestigeCommitState==='prepared'&&successor.prestigeCount===1&&successor.prestigeReceiptId===id&&
                successor.runId===receipt.firstSuccessorRunId&&successor.firstCompletedRunId===receipt.firstCompletedRunId&&
                claim?.status==='prestiged'&&claim.choice==='prestige'&&claim.prestigeReceiptId===id&&
                claim.successorRunId===successor.runId&&claim.successorFence===successor.runWriteFence&&
                claim.runId===receipt.firstCompletedRunId);
            // This insert is the final authorization commit marker. It never touches the QA grant collection.
            await data.insert(PRESTIGE_RECEIPTS,{...receipt,firstEndingConfirmedAt:new Date(receipt.firstEndingConfirmedAt),
                firstPrestigeCompletedAt:new Date(receipt.firstPrestigeCompletedAt)},WRITE);
            const verified=await data.get(PRESTIGE_RECEIPTS,id,READ);
            invariant(isCommittedChronicleReceipt(verified,id,clock())&&verified.firstSuccessorRunId===successor.runId);
            return verified;
        },
        async releaseCommittedReplay({memberId,receipt}){
            invariant(memberId===id&&isCommittedChronicleReceipt(receipt,id,clock()));
            // The readback is the only grant proof, not a browser request or prepared receipt.
            const verified=await data.get(PRESTIGE_RECEIPTS,id,READ);
            invariant(isCommittedChronicleReceipt(verified,id,clock())&&verified.firstSuccessorRunId===receipt.firstSuccessorRunId);
            return memberStore.releaseCommittedReplay({memberId:id,receipt:verified});
        }
    };
}

// Read-only diagnostic for owners/reconciliation. It cannot repair, issue,
// consume, debit or unlock anything. Never use a QA grant as evidence.
export async function inspectPrestigeCommit({memberId,memberStore,data,clock=()=>new Date()}){
    const member=await memberStore.load(memberId);
    const claim=await loadRewardClaim(data,memberId);
    let receipt=null;
    try{receipt=await data.get(PRESTIGE_RECEIPTS,memberId,READ);}catch(error){if(!notFound(error))throw error;}
    const validReceipt=isCommittedChronicleReceipt(receipt,memberId,clock());
    if(!claim&&member.prestigeCommitState==null&&!receipt)return {phase:'not_started',action:'none'};
    if(claim?.choice!=='prestige')return {phase:'other_or_invalid_claim',action:'hold'};
    if(member.prestigeCommitState==='prepared'&&member.prestigeReceiptId===memberId&&member.runId&&member.prestigeCount===1){
        if(validReceipt&&claim.status==='prestiged'&&receipt.firstSuccessorRunId===member.runId&&
            claim.successorRunId===member.runId&&claim.successorFence===member.runWriteFence&&
            receipt.firstCompletedRunId===member.firstCompletedRunId)
            return {phase:'receipt_committed_release_pending',action:'review_conditional_release'};
        if(!receipt&&claim.status==='prestiged'&&claim.successorRunId===member.runId&&claim.successorFence===member.runWriteFence)
            return {phase:'terminal_claim_receipt_missing',action:'review_receipt_creation'};
        if(!receipt&&claim.status==='pending'&&claim.runId===member.firstCompletedRunId)
            return {phase:'successor_prepared_claim_pending',action:'review_terminal_claim'};
    }
    if(member.prestigeCommitState==='committed'&&validReceipt&&claim.status==='prestiged'){
        if(member.prestigeCount===1&&receipt.firstSuccessorRunId===member.runId)return {phase:'complete',action:'none'};
        if(member.prestigeCount>1&&validPrestigeRunHistory(member,receipt,clock())){
            try{assertInitialPrestigeLedger(claim,receipt,memberId);return {phase:'complete',action:'none'};}
            catch(error){return {phase:'inconsistent',action:'hold'};}
        }
    }
    if(!receipt&&claim.status==='pending'&&claim.runId===member.runId)
        return {phase:'reservation_member_not_prepared',action:'review_reservation'};
    return {phase:'inconsistent',action:'hold'};
}
