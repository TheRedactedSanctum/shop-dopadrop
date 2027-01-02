// Separate owner-only terminal entitlement. The first 500-point/coupon ledger
// is never reopened. One lifetime terminal record, unique member ID, separate
// provider idempotency key; pending/unknown outcomes remain locked.
import { assertTerminalBonus, TERMINAL_BONUS_POINTS } from './rabbitPrestigeCycles.js';
export const TERMINAL_COLLECTION='RabbitHuntTerminalRewards';
const READ={suppressAuth:true,consistentRead:true},WRITE={suppressAuth:true};
const proof=(r,id,plan)=>r?._id===id&&r.memberId===id&&r.amount===TERMINAL_BONUS_POINTS&&r.runId===plan.runId&&r.idempotencyKey===plan.idempotencyKey;
export async function readTerminalBonus(data,id){
    const result=await data.query(TERMINAL_COLLECTION).eq('_id',id).limit(1).find(READ);
    return result.items?.[0]||null;
}
export function terminalPublicStatus(claim,state){
    if(!claim)return 'unclaimed';
    if(state&&(claim._id!==state.memberId||claim.memberId!==state.memberId||claim.runId!==state.runId||claim.amount!==TERMINAL_BONUS_POINTS||claim.idempotencyKey!=='rabbit-hole-terminal:'+state.memberId))return 'reconciliation_required';
    return claim.status==='awarded'&&claim.transactionId?'awarded':'reconciliation_required';
}
export async function resolveTerminalBonus({state,receipt,request,now},adapter){
    const plan=assertTerminalBonus(state,receipt,request,now);
    const reserved=await adapter.reserve(plan);
    if(!proof(reserved.claim,plan.memberId,plan))throw Error('TERMINAL_RECONCILIATION_REQUIRED');
    if(!reserved.isNew){
        if(reserved.claim.status==='awarded'&&reserved.claim.transactionId)
            return {status:'awarded',points:TERMINAL_BONUS_POINTS,alreadyAwarded:true};
        throw Error('TERMINAL_RECONCILIATION_REQUIRED');
    }
    try{
        if(reserved.claim.status!=='pending')throw Error('TERMINAL_RECONCILIATION_REQUIRED');
        const provider=await adapter.earnPoints({memberId:plan.memberId,amount:TERMINAL_BONUS_POINTS,idempotencyKey:plan.idempotencyKey});
        if(typeof provider?.transactionId!=='string'||!provider.transactionId)throw Error('TERMINAL_PROVIDER_UNVERIFIED');
        const done=await adapter.complete(reserved.claim,provider.transactionId);
        if(!proof(done,plan.memberId,plan)||done.status!=='awarded'||done.transactionId!==provider.transactionId)
            throw Error('TERMINAL_RECONCILIATION_REQUIRED');
        return {status:'awarded',points:TERMINAL_BONUS_POINTS,alreadyAwarded:false};
    }catch(error){throw Error('TERMINAL_RECONCILIATION_REQUIRED',{cause:error});}
}
export function createWixTerminalBonus({data,sdkUpdate,earnPoints}){
    return {
        async reserve(plan){
            const desired={_id:plan.memberId,memberId:plan.memberId,runId:plan.runId,runVersion:plan.version,
                amount:plan.amount,idempotencyKey:plan.idempotencyKey,status:'pending'};
            try{return {isNew:true,claim:await data.insert(TERMINAL_COLLECTION,desired,WRITE)};}
            catch(error){
                if(!['WD_ITEM_ALREADY_EXISTS','WDE0074'].includes(error?.code))throw error;
                return {isNew:false,claim:await readTerminalBonus(data,plan.memberId)};
            }
        },
        earnPoints,
        async complete(claim,transactionId){
            const row={...claim,status:'awarded',transactionId};delete row._createdDate;delete row._updatedDate;
            await sdkUpdate(TERMINAL_COLLECTION,row,{condition:{filter:{status:{$eq:'pending'},memberId:{$eq:claim.memberId},
                runId:{$eq:claim.runId},runVersion:{$eq:claim.runVersion},amount:{$eq:TERMINAL_BONUS_POINTS},idempotencyKey:{$eq:claim.idempotencyKey}}}});
            return readTerminalBonus(data,claim.memberId);
        }
    };
}
