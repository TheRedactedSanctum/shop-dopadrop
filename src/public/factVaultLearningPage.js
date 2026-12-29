// Dedicated member Fact Vault: read-only and session scoped.
import { browseFactVaultLearning } from 'backend/encounterVaultLearning.web';
import { pairCollectiveAccount, refreshCollectiveReceipts } from 'backend/collectiveProof.web';
import { authentication } from 'wix-members-frontend';
export function bindFactVaultLearningPage(frame) {
    if(!frame||typeof frame.onMessage!=='function'||typeof frame.postMessage!=='function')return false;
    let generation=0, latestRequest=-1;
    const reset=()=>{generation++;latestRequest=-1;frame.postMessage({type:'FACT_VAULT_LEARNING_RESET'});};
    const ready=()=>frame.postMessage({type:'FACT_VAULT_LEARNING_READY'});
    authentication.onLogout?.(reset);
    authentication.onLogin?.(()=>{reset();ready();});
    frame.onMessage(async event=>{
        const input=event?.data;
        if(input?.type==='COLLECTIVE_PAIR'||input?.type==='COLLECTIVE_REFRESH'){
            const session=generation,requestId=input.requestId;
            if(!Number.isSafeInteger(requestId)||input.consent!==true)return;
            try{
                if(!(await authentication.loggedIn()))throw Error('MEMBER_REQUIRED');
                const result=input.type==='COLLECTIVE_PAIR'?await pairCollectiveAccount(input.code,true):await refreshCollectiveReceipts(true);
                if(session===generation&&await authentication.loggedIn())frame.postMessage({type:'COLLECTIVE_PAIR_RESULT',requestId,result});
            }catch{if(session===generation)frame.postMessage({type:'COLLECTIVE_PAIR_RESULT',requestId,result:{linked:false,refreshed:false}});}
            return;
        }
        if(!input||input.type!=='FACT_VAULT_LEARNING_BROWSE'||!Number.isSafeInteger(input.requestId)||input.requestId<0||input.requestId<=latestRequest)return;
        latestRequest=input.requestId;
        const session=generation,requestId=input.requestId;
        const current=()=>session===generation&&requestId===latestRequest;
        try {
            if(!(await authentication.loggedIn()))throw Error('MEMBER_REQUIRED');
            if(!current())return;
            const result=await browseFactVaultLearning({query:input.query,referenceId:input.referenceId,topic:input.topic,offset:input.offset,limit:input.limit});
            if(!current())return;
            if(!(await authentication.loggedIn()))throw Error('MEMBER_REQUIRED');
            if(current())frame.postMessage({type:'FACT_VAULT_LEARNING_RESULT',requestId,result});
        } catch (_) {
            if(current())frame.postMessage({type:'FACT_VAULT_LEARNING_ERROR',requestId});
        }
    });
    ready();
    return true;
}
