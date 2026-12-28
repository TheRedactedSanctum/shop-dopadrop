// Optional future Velo page binding, not automatically installed in any page.
// Attach only to a dedicated visible HTML component after editor review.
import { browseFactVaultLearning } from 'backend/encounterVaultLearning.web';
export function bindFactVaultLearningPage(frame) {
    if(!frame||typeof frame.onMessage!=='function'||typeof frame.postMessage!=='function')return false;
    frame.onMessage(async event=>{
        const input=event?.data;
        if(!input||input.type!=='FACT_VAULT_LEARNING_BROWSE'||!Number.isSafeInteger(input.requestId)||input.requestId<0)return;
        try {
            const result=await browseFactVaultLearning({query:input.query,topic:input.topic,offset:input.offset,limit:input.limit});
            frame.postMessage({type:'FACT_VAULT_LEARNING_RESULT',requestId:input.requestId,result});
        } catch (_) {
            frame.postMessage({type:'FACT_VAULT_LEARNING_ERROR',requestId:input.requestId});
        }
    });
    return true;
}
