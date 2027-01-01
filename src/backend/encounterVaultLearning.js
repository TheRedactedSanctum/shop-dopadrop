import {linkedReference} from './vexiSourceLinks.js';
import { LEARNING_FACTS } from './encounterVaultLearningData.js';
const byId=new Map(LEARNING_FACTS.map(f=>[f.id,f]));
const topics=Object.freeze([...new Set(LEARNING_FACTS.map(f=>f.topic))].sort());
const safeHttp=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}};
function view(f) {
    if(!f||f.eligible!==false||f.lane!=='learn'||!f.sourceTitle)return null;
    const linked=safeHttp(f.sourceUrl);
    const original=f.reviewStatus==='archived_source_checked';
    const archivedLinked=f.reviewStatus==='archive_reference_linked';
    const archivedUnlinked=f.reviewStatus==='archive_reference_unlinked';
    if(!(original||archivedLinked||archivedUnlinked)||(original||archivedLinked)&&!linked||archivedUnlinked&&f.sourceUrl!=='')return null;
    const ref=linkedReference(f);
    const sourceStatus=ref?'Matched reference for an archived fact':original?'Historically source-checked educational fact':archivedLinked?'Archived citation and link, not newly checked':'Archived citation; no confirmed direct link';
    return {id:f.id,title:f.title,text:f.text,topic:f.topic,category:f.category,sourceTitle:ref?.sourceTitle||f.sourceTitle,
        sourceUrl:safeHttp(ref?.sourceUrl||f.sourceUrl),sourceOtherUrls:f.sourceOtherUrls.map(safeHttp).filter(Boolean),
        rewardEligible:false,sourceStatus};
}
export function browseVaultLearning(request={}) {
    if(typeof request?.referenceId==='string'){
        const record=request.referenceId.length<=100?readVaultLearning(request.referenceId):null;
        return {total:record?1:0,offset:0,nextOffset:null,topics,records:record?[record]:[]};
    }
    const topic=typeof request?.topic==='string'?request.topic.slice(0,100):'';
    const query=typeof request?.query==='string'?request.query.trim().slice(0,100).toLowerCase():'';
    const limit=Number.isSafeInteger(request?.limit)?Math.max(1,Math.min(25,request.limit)):12;
    const offset=Number.isSafeInteger(request?.offset)?Math.max(0,Math.min(LEARNING_FACTS.length,request.offset)):0;
    const list=LEARNING_FACTS.filter(r=>(!topic||r.topic===topic)&&(!query||[r.id,r.title,r.text,r.sourceTitle,linkedReference(r)?.sourceTitle].join(' ').toLowerCase().includes(query)));
    return {total:list.length,offset,nextOffset:offset+limit<list.length?offset+limit:null,topics,
        records:list.slice(offset,offset+limit).map(view).filter(Boolean)};
}
export function readVaultLearning(id){return typeof id==='string'?view(byId.get(id)):null}

// Private server-only selection. No browser webMethod imports this function, and
// its trusted caller must authorize adult/member Vexi delivery before invoking it.
// Select one record without accepting a caller-supplied record ID, query, or offset.
export function selectVexiFact(){
    return view(LEARNING_FACTS[Math.floor(Math.random()*LEARNING_FACTS.length)]);
}
