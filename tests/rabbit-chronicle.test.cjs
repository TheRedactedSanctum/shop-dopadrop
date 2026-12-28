const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { CHRONICLE_EDITION, CHRONICLE_CHAPTERS, CHRONICLE_CURRENT_EDITION, CHRONICLE_CURRENT_CHAPTERS, CHRONICLE_SECRET_LEAVES } = require('../src/backend/rabbitChronicleContent.js');
const { chronicleView, isCommittedChronicleReceipt, readChronicleReceipt } = require('../src/backend/rabbitChronicle.js');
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
test('preserves original complete manuscript and separately labels approved current-story edition',()=>{
    assert.equal(CHRONICLE_EDITION,'UW-CHRONICLE-1.4');
    assert.equal(CHRONICLE_CHAPTERS.length,8);
    assert.equal(CHRONICLE_CHAPTERS.reduce((n,c)=>n+c.paragraphs.length,0),69);
    assert.equal(CHRONICLE_CURRENT_EDITION,'UW-CHRONICLE-1.5');
    assert.equal(CHRONICLE_CURRENT_CHAPTERS.length,8);
    assert.equal(CHRONICLE_CURRENT_CHAPTERS.reduce((n,c)=>n+c.paragraphs.length,0),71);
    const original=CHRONICLE_CHAPTERS.map(c=>c.paragraphs.join(' ')).join(' ');
    const updated=CHRONICLE_CURRENT_CHAPTERS.map(c=>c.paragraphs.join(' ')).join(' ');
    assert.match(original,/800 years… ish…/);
    assert.match(updated,/eight hundred and forty-three/i);
    assert.match(updated,/Night had settled/);
    assert.match(updated,/daylight returned/);
    assert.match(updated,/twenty, thirty and forty marks/);
    assert.match(updated,/Thirty optional riddles/);
    assert.match(updated,/After the Tavern and the fiftieth discovery, the Catacombs of Glory/);
    assert.match(updated,/unclaimed reward and begin again/);
    assert.ok(CHRONICLE_SECRET_LEAVES.length===7);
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
    for(const paragraph of CHRONICLE_CHAPTERS.flatMap(x=>x.paragraphs)) assert.equal(shell.includes(paragraph),false);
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
    assert.match(flatten(nodes.reader),/You have been here before/);
    message(parent,{type:'CHRONICLE_CLEAR'});
    assert.doesNotMatch(flatten(nodes.reader),/You have been here before/);
    message(parent,{type:'CHRONICLE_RESULT',seq,payload:sent});
    assert.doesNotMatch(flatten(nodes.reader),/You have been here before/);
});
