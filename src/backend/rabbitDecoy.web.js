import wixData from 'wix-data';
import { webMethod, Permissions } from 'wix-web-module';
import { currentMember } from 'wix-members-backend';
import { HUNT_PLACEMENTS } from './rabbitContent';
import { normaliseState } from './rabbitCore';
import { unlockedButtonLimit } from './rabbitProgression';
import { DECOY_LEDGER_COLLECTION, recordMysteryGem } from './rabbitDecoyLedger';

const readOptions={suppressAuth:true,consistentRead:true};
const writeOptions={suppressAuth:true};

async function currentMemberId(){
    const member=await currentMember.getMember();
    const id=member?._id||member?.id||member?.member?._id||member?.member?.id;
    if(!id) throw new Error('MEMBER_LOGIN_REQUIRED');
    return id;
}
async function routeIsAvailable(memberId,route){
    if(route==='/') return true;
    const result=await wixData.query('RabbitHuntMembers').eq('_id',memberId).limit(1).find(readOptions);
    const row=result.items[0];
    if(row?.memberId && row.memberId!==memberId) return false;
    const state=normaliseState(row||{memberId,foundIds:[]});
    const found=new Set(state.foundIds);
    const limit=unlockedButtonLimit(state);
    return HUNT_PLACEMENTS.some(slot=>slot.route===route && (found.has(slot.buttonId)||slot.buttonId<=limit));
}

const store={
    isRouteAvailable:routeIsAvailable,
    async insert(row){return wixData.insert(DECOY_LEDGER_COLLECTION,row,writeOptions);},
    async get(id){
        const result=await wixData.query(DECOY_LEDGER_COLLECTION).eq('_id',id).limit(1).find(readOptions);
        return result.items[0]||null;
    },
    async listPresses(memberId){
        const results=await wixData.query(DECOY_LEDGER_COLLECTION).eq('memberId',memberId)
            .eq('recordType','press').limit(100).find(readOptions);
        return results.items;
    }
};

// Only this member can record a press. No count, type, completion signal, or
// achievement metadata is sent to the page. Route validation uses trusted slots.
export const recordMysteryGemPress=webMethod(Permissions.SiteMember,async(decoyId,route)=>{
    const memberId=await currentMemberId();
    return recordMysteryGem(store,{memberId,decoyId,route});
});
