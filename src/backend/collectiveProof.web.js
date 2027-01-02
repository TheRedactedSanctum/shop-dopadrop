// SiteMember-only bridge: every authenticated site member may link their own account.
// No client-supplied member ID; no reward, points, journal or progress mutations.
import {webMethod,Permissions} from 'wix-web-module';
import {currentMember} from 'wix-members-backend';
import {getSecret} from 'wix-secrets-backend';
import {fetch} from 'wix-fetch';
import wixData from 'wix-data';
import {ACHIEVEMENT_REGISTRY} from './dopaAchievementRegistry';
import {syncAchievementHistory} from './dopaAchievements';
import {loadAchievementProfile} from './dopaProfiles';
import {readChronicleReceipt} from './rabbitChronicle';
import {loadRewardClaim} from './rabbitClaimLedger';
import {assertInitialPrestigeLedger,validPrestigeRunHistory} from './rabbitPrestigeCycles';
import {DECOY_LEDGER_COLLECTION,hasMysteryGemCompletion} from './rabbitDecoyLedger';
import {createShopAttestationAuthority} from './collectiveProofAuthority';
const registryDigest='860f83229ee77d2641ae8ac4580b5f0b96e74cb8f3e04a2e72bc6dafbcd7dfed';
const target='https://alchemise-collective.probablykodama.chatgpt.site/api/campaign/achievement-source-proof';
const readOptions={suppressAuth:true,consistentRead:true};
const secretStore={
 async get(id){return (await wixData.query(DECOY_LEDGER_COLLECTION).eq('_id',id).limit(1).find(readOptions)).items[0]||null;},
 async listPresses(m){return (await wixData.query(DECOY_LEDGER_COLLECTION).eq('memberId',m).eq('recordType','press').limit(100).find(readOptions)).items;}
};
// Read only validated committed prestige history; never invoke claim or wallet writers.
async function readVerifiedPrestigeIds(memberId){
 const state=(await wixData.query('RabbitHuntMembers').eq('_id',memberId).limit(1).find(readOptions)).items[0];
 if(!state||state.memberId!==memberId||!Number.isSafeInteger(state.prestigeCount)||state.prestigeCount<1)return [];
 const [receipt,claim]=await Promise.all([readChronicleReceipt(wixData,memberId),loadRewardClaim(wixData,memberId)]);
 if(!validPrestigeRunHistory(state,receipt))return [];
 try{assertInitialPrestigeLedger(claim,receipt,memberId)}catch{return []}
 return state.prestigeCount===10?['ROLE-040','ROLE-041']:['ROLE-040'];
}
async function authenticatedAuthority(){
 const m=await currentMember.getMember(),memberId=m?._id||m?.id||m?.member?._id||m?.member?.id;
 if(typeof memberId!=='string'||!memberId||memberId.length>200)throw Error('MEMBER_LOGIN_REQUIRED');
 if(['PENDING','BLOCKED','REJECTED'].includes(m?.status||m?.member?.status))throw Error('MEMBER_LOGIN_REQUIRED');
 const [enabled,subjectPepper,signingSecret]=await Promise.all(['COLLECTIVE_PROOF_ENABLED','COLLECTIVE_PROOF_WIX_PEPPER','COLLECTIVE_PROOF_SHOP_SIGNING'].map(getSecret));
 if(enabled!=='true')throw Error('CONNECTION_NOT_AVAILABLE');
 return createShopAttestationAuthority({enabled:true,registry:ACHIEVEMENT_REGISTRY,registrySha256:registryDigest,subjectPepper,signingSecret,
  getVerifiedMemberId:async()=>memberId,
  // Reconcile only this consenting, authenticated member from durable backend activity and hunt facts.
  // The existing insert-only receipt writer is idempotent and never calls a reward or wallet provider.
  // Read/write failure aborts attestation rather than replacing prior evidence with an empty list.
  readUnlocks:async m=>{if(m!==memberId)throw Error('MEMBER_MISMATCH');const profile=await loadAchievementProfile(m);if(profile?.memberId!==m)throw Error('MEMBER_MISMATCH');return syncAchievementHistory(m,profile)},
  // Historical rank awards remain unverified until an authoritative history exists.
  readHistoricalRankIds:async()=>[],readVerifiedPrestigeIds,
  hasVerifiedSecretCompletion:m=>hasMysteryGemCompletion(secretStore,m)
 });
}
async function transmit(envelope){const r=await fetch(target,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(envelope)});if(!r.ok)return false;return (await r.json())?.accepted===true}
export const pairCollectiveAccount=webMethod(Permissions.SiteMember,async(code,consent)=>{
 if(typeof code!=='string'||!/^[a-f0-9]{64}$/.test(code)||consent!==true)return{linked:false,refreshed:false,reason:'CONSENT_OR_CODE_REQUIRED'};
 try{const a=await authenticatedAuthority();if(a.ready!==true)return{linked:false,refreshed:false,reason:'CONNECTION_UNAVAILABLE'};const linked=await transmit(await a.link(code,true));if(!linked)return{linked:false,refreshed:false,reason:'PROOF_NOT_ACCEPTED'};try{return{linked:true,refreshed:await transmit(await a.attest())}}catch{return{linked:true,refreshed:false}}}catch(e){return{linked:false,refreshed:false,reason:e?.message==='MEMBER_LOGIN_REQUIRED'?'MEMBER_LOGIN_REQUIRED':'CONNECTION_UNAVAILABLE'}}
});
export const refreshCollectiveReceipts=webMethod(Permissions.SiteMember,async(consent)=>{
 if(consent!==true)return{refreshed:false,reason:'CONSENT_OR_CODE_REQUIRED'};try{const a=await authenticatedAuthority();if(a.ready!==true)return{refreshed:false,reason:'CONNECTION_UNAVAILABLE'};const refreshed=await transmit(await a.attest());return refreshed?{refreshed:true}:{refreshed:false,reason:'PROOF_NOT_ACCEPTED'}}catch(e){return{refreshed:false,reason:e?.message==='MEMBER_LOGIN_REQUIRED'?'MEMBER_LOGIN_REQUIRED':'CONNECTION_UNAVAILABLE'}}
});
