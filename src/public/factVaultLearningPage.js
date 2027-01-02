// Member connection page; legacy fact requests are denied.
import { pairCollectiveAccount, refreshCollectiveReceipts } from 'backend/collectiveProof.web';
import { authentication } from 'wix-members-frontend';
export function bindFactVaultLearningPage(frame) {
    if(!frame||typeof frame.onMessage!=='function'||typeof frame.postMessage!=='function')return false;
    let generation=0;
    const reset=()=>{generation++;frame.postMessage({type:'FACT_VAULT_LEARNING_RESET'});};
    const ready=()=>frame.postMessage({type:'FACT_VAULT_LEARNING_READY',bridgeVersion:'all-members-v2'});
    authentication.onLogout?.(reset);
    authentication.onLogin?.(()=>{reset();ready();});
    frame.onMessage(async event=>{
        const input=event?.data;
        if(input?.type==='COLLECTIVE_PAIR'||input?.type==='COLLECTIVE_REFRESH'){
            const session=generation,requestId=input.requestId;
            if(!Number.isSafeInteger(requestId)||input.consent!==true)return;
            // Some Wix HtmlComponent implementations omit native origin. When present,
            // reject any origin except the verified first-party hosted HTML frame.
            if(typeof event.origin==='string'&&event.origin!==''&&event.origin!=='https://www-shop--dopadrop-com-au.filesusr.com')return;
            if(input.type==='COLLECTIVE_PAIR'&&(typeof input.code!=='string'||!/^[a-f0-9]{64}$/.test(input.code)))return;
            try{
                if(!(await authentication.loggedIn())){frame.postMessage({type:'COLLECTIVE_PAIR_RESULT',requestId,result:{linked:false,refreshed:false,reason:'MEMBER_LOGIN_REQUIRED'}});return;}
                const result=input.type==='COLLECTIVE_PAIR'?await pairCollectiveAccount(input.code,true):await refreshCollectiveReceipts(true);
                if(session===generation&&await authentication.loggedIn())frame.postMessage({type:'COLLECTIVE_PAIR_RESULT',requestId,result});
            }catch{if(session===generation)frame.postMessage({type:'COLLECTIVE_PAIR_RESULT',requestId,result:{linked:false,refreshed:false,reason:'CONNECTION_UNAVAILABLE'}});}
            return;
        }
        // Existing hosted iframe versions receive a terminal response, with no
        // backend lookup, so stale HTML cannot enumerate the protected archive.
        if(input?.type==='FACT_VAULT_LEARNING_BROWSE'&&Number.isSafeInteger(input.requestId)){
            frame.postMessage({type:'FACT_VAULT_LEARNING_ERROR',requestId:input.requestId,reason:'VEXI_ONLY'});
        }
    });
    ready();
    return true;
}

