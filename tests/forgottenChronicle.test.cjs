const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { chronicleView: coreView, isCommittedChronicleReceipt, readChronicleReceipt, readChronicleContent, isActiveChronicleQaGrant, readChronicleQaGrant } = require('../src/backend/rabbitChronicle.js');
const { planFirstPrestige } = require('../src/backend/rabbitPrestigeContract.js');
const date = new Date('2026-12-01T12:00:00Z');
const memberId='synthetic-member';
const runId='run-0';
function fixture() {
    return {
       memberId, prestigeCount:0, loyaltyPoints:71,
       run:{ memberId, runId, version:6, foundIds:Array.from({length:50},(_,i)=>i+1),
         encounters:['mothkeeper:wait','rootwhisper:protect','grumblebark:listen','tanglebright:approach'],
         endingConfirmed:true, ending:'hearthkeeper', endingConfirmedAt:'2026-11-30T11:59:00Z'},
       entitlement:{ memberId, status:'earned', mode:null, amount:500 }
    };
}
function syntheticPlan(snapshot=fixture(), now=date, request={runId, expectedVersion:6}) {
    return planFirstPrestige(snapshot,request,'run-1',now);
}
function receipt(extra={}) {
    // Test-only atomic commit fixture, never a provider or a production data operation.
    return {...syntheticPlan().receipt,status:'committed',...extra};
}
function denied(result) {
    assert.equal(result.unlocked,false);
    for(const field of ['chapter','contents','endings','secrets','edition']) assert.equal(field in result,false);
}
const content = {
    _id:'edition-1-5', edition:'UW-CHRONICLE-1.5',
    chapters:["opening","chapter-one","chapter-two","chapter-three","chapter-four","chapter-five","chapter-six","closing"].map((id,i)=>({id,title:'Synthetic title '+i,paragraphs:['Synthetic chapter paragraph '+i]})),
    endings:["hearthkeeper","chronicle_keeper","open_path"].map((id,i)=>({id,title:'Synthetic ending '+i,text:'Synthetic ending body '+i})),
    secretLeaves:["s01","s02","s03","s04","s05","s06","s07"].map((id,i)=>({id,title:'Synthetic leaf '+i,text:'Synthetic leaf body '+i}))
};
const chronicleView = (...args)=>coreView(...args,content);
test('owner-only content is unavailable without verified schema and never fetched with a locked receipt',async()=>{
    let calls=0;
    const data={query(c){calls++;assert.equal(c,'RabbitChronicleContent');return this;},eq(k,v){assert.equal(k,'_id');assert.equal(v,'edition-1-5');return this;},limit(){return this;},async find(flags){assert.deepEqual(flags,{suppressAuth:true,consistentRead:true});return {items:[content]};}};
    assert.equal(await readChronicleContent(data,null,memberId,date),null);
    assert.equal(await readChronicleContent(data,receipt(),'other',date),null);
    assert.equal(calls,0);
    assert.equal(await readChronicleContent(data,receipt(),memberId,date),content);
    assert.equal(calls,1);
    denied(coreView(receipt(),memberId,{kind:'chapter',chapterId:'opening'},{},date,null));
    denied(coreView(receipt(),memberId,{kind:'chapter',chapterId:'opening'},{},date,{...content,edition:'wrong'}));
});
test('signed-out, no receipt, wrong member, pending, prepared and false client credentials never expose reader contents',()=>{
    for(const kind of ['cover','chapter','endings','secrets']) {
        const request={kind,chapterId:'opening',memberId,prestigeCount:10,unlocked:true};
        denied(chronicleView(receipt(),null,request,{},date));
        denied(chronicleView(null,memberId,request,{found:50},date));
        denied(chronicleView(receipt(), 'wrong-member',request,{},date));
        denied(chronicleView(receipt({status:'pending'}), memberId,request,{},date));
        denied(chronicleView(syntheticPlan().receipt, memberId,request,{},date));
    }
});
test('malformed or contradictory persisted receipts fail closed',()=>{
    for(const extra of [{prestigeCount:'1'},{prestigeCount:0},{prestigeCount:11},{lifetimeMode:'POINTS'},{firstCompletedRunId:'run-1'},{firstConfirmedEnding:'invented'},{firstPrestigeCompletedAt:'2026-11-30T12:00:00Z'},{firstPrestigeCompletedAt:'2026-12-30T00:00:00Z'},{producer:'frontend'},{schemaVersion:2},{_id:'other'}]){
        assert.equal(isCommittedChronicleReceipt(receipt(extra),memberId,date),false);
        denied(chronicleView(receipt(extra),memberId,{kind:'chapter',chapterId:'opening'},{},date));
    }
});
test('genuine committed first prestige unlocks every chapter even when the new run is at zero, with no mutation',()=>{
    const saved=receipt();
    const snapshot=JSON.stringify(saved);
    const cover=chronicleView(saved,memberId,{kind:'cover'},{found:0},date);
    assert.equal(cover.unlocked,true);assert.equal(cover.contents.length,8);assert.equal(cover.edition,'UW-CHRONICLE-1.5');
    assert.equal('chapter' in cover,false);
    for(const meta of cover.contents){
        const chapter=chronicleView(saved,memberId,{kind:'chapter',chapterId:meta.id},{found:0},date).chapter;
        assert.ok(chapter.paragraphs.length>0);
        const originalLength=chapter.paragraphs.length;chapter.paragraphs.pop();
        assert.equal(chronicleView(saved,memberId,{kind:'chapter',chapterId:meta.id},{found:0},date).chapter.paragraphs.length,originalLength);
    }
    assert.equal(JSON.stringify(saved),snapshot);
    assert.equal(chronicleView(receipt({prestigeCount:10}),memberId,{kind:'cover'},{found:0},date).unlocked,true);
    assert.throws(()=>chronicleView(saved,memberId,{kind:'chapter',chapterId:'../../untrusted'},{},date),/UNKNOWN_CHAPTER/);
});
test('ending and secret appendices only read durable records; uncollected text is absent',()=>{
    const saved=receipt({endingHistory:['chronicle_keeper','invented'],collectedLeafIds:['s02','fake']});
    const endings=chronicleView(saved,memberId,{kind:'endings'},{},date).endings;
    assert.deepEqual(endings.map(x=>[x.id,x.experienced]),[['hearthkeeper',true],['chronicle_keeper',true],['open_path',false]]);
    const secrets=chronicleView(saved,memberId,{kind:'secrets'},{},date).secrets;
    assert.equal(secrets.length,7);assert.equal(secrets.find(x=>x.id==='s02').collected,true);
    assert.ok(secrets.find(x=>x.id==='s02').text);
    for(const item of endings.filter(x=>!x.experienced)) assert.equal('text' in item,false);
    for(const leaf of secrets.filter(x=>!x.collected)) assert.equal('text' in leaf,false);
});
test('future producer preparation validates completion and consumes only the unclaimed entitlement; never grants access',()=>{
    const initial=fixture();const before=JSON.stringify(initial);
    const plan=syntheticPlan(initial);
    assert.equal(plan.ok,true);assert.equal(plan.requiresAtomicCommit,true);
    assert.equal(plan.pointsAwarded,0);assert.equal(plan.loyaltyBalanceDelta,0);
    assert.equal(plan.consumeUnclaimedEntitlement.mode,'PRESTIGE');
    assert.equal(plan.nextFoundCount,0);assert.equal(plan.receipt.status,'prepared');
    assert.equal(isCommittedChronicleReceipt(plan.receipt,memberId,date),false);
    assert.equal(JSON.stringify(initial),before);
    for(const tamper of [{...initial,prestigeCount:1},{...initial,entitlement:{...initial.entitlement,status:'pending'}},{...initial,entitlement:{...initial.entitlement,mode:'CODE'}},{...initial,entitlement:{...initial.entitlement,memberId:'other'}},{...initial,run:{...initial.run,foundIds:[1,2,3]}},{...initial,run:{...initial.run,encounters:[]}},{...initial,run:{...initial.run,endingConfirmed:false}}]){
        assert.equal(syntheticPlan(tamper).ok,false);
    }
    assert.equal(syntheticPlan(initial,new Date('2026-11-30T12:00:00Z')).reason,'PRESTIGE_COOLDOWN');
    assert.equal(syntheticPlan(initial,date,{runId,expectedVersion:5}).reason,'STALE_RUN');
    const committed=receipt();assert.equal(chronicleView(committed,memberId,{kind:'chapter',chapterId:'opening'},{found:0},date).unlocked,true);
});
test('receipt lookup uses only the server session key and consistent read; no data writes',async()=>{
    let queried;
    const data={query(collection){assert.equal(collection,'RabbitHuntPrestigeReceipts');return this;},
      eq(key,id){assert.equal(key,'_id');queried=id;return this;}, limit(limit){assert.equal(limit,1);return this;},
      async find(flags){assert.deepEqual(flags,{suppressAuth:true,consistentRead:true});return {items:[receipt()]};}};
    assert.equal((await readChronicleReceipt(data,memberId)).memberId,memberId);assert.equal(queried,memberId);
});
const load=file=>fs.readFileSync(path.resolve(__dirname,'..',file),'utf8');
test('public reader has no manuscript, answers, or member-supplied grant path and backend is member-only',()=>{
    const shell=load('src/public/forgotten-chronicle.html'), bridge=load('src/public/forgottenChroniclePage.js'), web=load('src/backend/rabbitChronicle.web.js');
    for(const paragraph of content.chapters.flatMap(x=>x.paragraphs)) assert.equal(shell.includes(paragraph),false);
    assert.match(web,/webMethod\(Permissions\.SiteMember/);assert.match(web,/currentMember\.getMember/);
    assert.doesNotMatch(web,/wixData\.(?:save|insert|update|remove)|earnPoints|claimReward/);
    assert.match(bridge,/authentication\.onLogout/);assert.match(bridge,/before !== after/);
    assert.match(shell,/event\.source!==parent/);assert.match(shell,/visibilitychange/);
    assert.match(shell,/min-height:44px/);
    assert.doesNotMatch(shell,/localStorage|innerHTML/);
});
test('reader shell renders synthetic controls, content and immediate clear; ignores foreign and stale messages',()=>{
    const html=load('src/public/forgotten-chronicle.html');
    const code=html.match(/<script>([\s\S]*?)<\/script>/)[1];
    function node(tag){return {tag,textContent:'',children:[],events:{},append(...children){this.children.push(...children)},replaceChildren(...children){this.children=children},setAttribute(){},addEventListener(name,fn){this.events[name]=fn},focus(){}}}
    const nodes=Object.fromEntries(['reader','status','edition','map'].map(id=>[id,node(id)]));
    const out=[];const parent={postMessage(msg){out.push(msg)}};
    const listeners={};const window={addEventListener(name,fn){listeners[name]=fn}};
    const document={visibilityState:'visible',getElementById(id){return nodes[id]},createElement:node,addEventListener(){}};
    vm.runInNewContext(code,{window,parent,document,setTimeout(){}});
    const message=(source,d)=>listeners.message({source,data:d});
    const flatten=n=>[n.textContent,...n.children.flatMap(flatten)].join(' ');
    assert.equal(out[0].type,'CHRONICLE_READ');
    message(parent,{type:'CHRONICLE_RESULT',seq:out[0].seq,payload:{unlocked:false,message:'Closed cover',actions:[]}});
    assert.match(flatten(nodes.reader),/Closed cover/);
    message(parent,{type:'CHRONICLE_CLEAR'});
    const seq=out.at(-1).seq;
    message({}, {type:'CHRONICLE_RESULT',seq,payload:{unlocked:true,chapter:{title:'spoof',paragraphs:['spoof']},contents:[]}});
    assert.doesNotMatch(flatten(nodes.reader),/spoof/);
    const sent=chronicleView(receipt(),memberId,{kind:'chapter',chapterId:'opening'},{found:0},date);
    message(parent,{type:'CHRONICLE_RESULT',seq,payload:sent});
    assert.match(flatten(nodes.reader),/Contents Secret leaves My endings/);
    assert.match(flatten(nodes.reader),/Synthetic chapter paragraph 0/);
    message(parent,{type:'CHRONICLE_CLEAR'});
    assert.doesNotMatch(flatten(nodes.reader),/Synthetic chapter paragraph 0/);
    message(parent,{type:'CHRONICLE_RESULT',seq,payload:sent});
    assert.doesNotMatch(flatten(nodes.reader),/Synthetic chapter paragraph 0/);
});

test('temporary flagged QA grant covers only exact authenticated member, expires and cannot create earned history',async()=>{
    const member={_id:memberId,loginEmail:'qa@example.invalid',loginEmailVerified:true};
    const grant={_id:'chronicle-preview-one',schemaVersion:1,status:'ACTIVE',scope:'CHRONICLE_PRESTIGE_ONE_PREVIEW',memberId,loginEmail:'qa@example.invalid',issuer:'OWNER_APPROVED_QA',verifiedAccount:true,previewPrestigeLevel:1,authorizedAt:'2026-12-01T11:00:00Z',expiresAt:'2026-12-01T13:00:00Z'};
    assert.equal(isActiveChronicleQaGrant(grant,member,date),true);
    for(const bad of [{...grant,status:'REVOKED'},{...grant,expiresAt:'2026-12-01T11:59:00Z'},{...grant,expiresAt:'2026-12-03T12:00:00Z'},{...grant,verifiedAccount:false},{...grant,previewPrestigeLevel:2},{...grant,scope:'OTHER'},{...grant,issuer:'CLIENT'},{...grant,memberId:'different'}]){
        assert.equal(isActiveChronicleQaGrant(bad,member,date),false);
        denied(coreView(null,memberId,{kind:'chapter',chapterId:'opening'},{},date,content,bad,member));
    }
    assert.equal(isActiveChronicleQaGrant(grant,{...member,_id:'different'},date),false);
    assert.equal(isActiveChronicleQaGrant(grant,{...member,loginEmail:'other@example.invalid'},date),false);
    assert.equal(isActiveChronicleQaGrant(grant,{...member,loginEmailVerified:false},date),false);
    const view=coreView(null,memberId,{kind:'chapter',chapterId:'opening'},{},date,content,grant,member);
    assert.equal(view.unlocked,true);assert.equal(view.qaPreview,true);
    assert.match(view.previewLabel,/not earned prestige/);
    assert.equal(isCommittedChronicleReceipt(grant,memberId,date),false);
    const endings=coreView(null,memberId,{kind:'endings'},{},date,content,grant,member).endings;
    assert.ok(endings.every(x=>!x.experienced && !('text' in x)));
    const leaves=coreView(null,memberId,{kind:'secrets'},{},date,content,grant,member).secrets;
    assert.ok(leaves.every(x=>!x.collected && !('text' in x)));
    let calls=0;
    const data={query(c){calls++;assert.equal(c,'RabbitChronicleQAGrants');return this;},eq(k,v){assert.equal(k,'_id');assert.equal(v,'chronicle-preview-one');return this;},limit(){return this;},async find(flags){assert.deepEqual(flags,{suppressAuth:true,consistentRead:true});return {items:[grant]};}};
    assert.equal(await readChronicleQaGrant(data,member,date),grant);
    assert.equal(await readChronicleQaGrant(data,{...member,loginEmail:'other@example.invalid'},date),null);
    assert.equal(calls,2);
    denied(coreView(null,'other',{kind:'chapter',chapterId:'opening'},{},date,content,grant,member));
});

test('actual Wix page binds the designated embedded reader, not public content',()=>{const source=load('src/pages/Forgotten Chronicle.acapn.js');assert.match(source,/public\/forgottenChroniclePage/);assert.match(source,/bindChronicleReader\(\$w\('#html1'\)\)/);assert.doesNotMatch(source,/wixData|prestigeCount|reward/);});
