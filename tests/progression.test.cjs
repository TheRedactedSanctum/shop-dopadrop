const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {execFileSync}=require('node:child_process');
const {normaliseState,addFind,publicState} = require('../src/backend/rabbitCore.js');
const {HUNT_ROUTE} = require('../src/backend/rabbitContent.js');
const {guardianAvailability,forestJourneyView,journeyPhase,journeySnapshot,advanceJourneyState} = require('../src/backend/rabbitJourneyGate.js');
const {buildForestDialogue} = require('../src/backend/encounterDialogue.js');
const {buildQuestionView} = require('../src/public/rabbitQuestionView.js');
const {assertRiddleAccess} = require('../src/backend/rabbitCharacterRiddles.js');
const {tavernSnapshot,tavernDestination,applyTavernAction} = require('../src/backend/rabbitTavern.js');
const {buildRabbitDashboard} = require('../src/backend/rabbitDashboard.js');
const {encounterOffer} = require('../src/backend/rabbitEncounters.js');
const {guardianDisclosed} = require('../src/backend/rabbitProgression.js');
const keys=['mothkeeper:wait','rootwhisper:protect','grumblebark:listen','tanglebright:approach'];
function state(n=0,c=0){return normaliseState({memberId:'synthetic',foundIds:Array.from({length:n},(_,i)=>i+1),forestState:{encounters:keys.slice(0,c)},rewardStatus:'not_eligible'});}
function view(s,req={}){return forestJourneyView(buildForestDialogue(s,req),s,req);}
const noFuture=(x,ids)=>{let serial=JSON.stringify(x).toLowerCase();for(let name of ids)assert.ok(!serial.includes(name.toLowerCase()),name+' leaked');};
test('initial 20 marks unlocked, future identities and later buttons not delivered',()=>{
 let s=state();let p=publicState(s);
 assert.equal(p.unlockedButtonLimit,20);assert.equal(p.nextButtonId,1);assert.equal(p.guardianRequired,false);
 noFuture(p,['mothkeeper','kaylix','rootwhisper','grumblebark','tanglebright']);noFuture(view(s),['mothkeeper','kaylix','rootwhisper','grumblebark','tanglebright']);
 assert.equal(view(s).guardian,null);assert.equal(view(s).locked,true);
});
test('every block rejects advancement until its predecessor encounter recorded',()=>{
 for(let [n,c] of [[20,0],[30,1],[40,2]]){
  let s=state(n,c);let p=publicState(s);
  assert.equal(p.nextButtonId,null);assert.equal(p.nextPage,null);assert.equal(p.guardianRequired,true);
  assert.throws(()=>addFind(s,n+1,HUNT_ROUTE[n]),/HUNT_GUARDIAN_REQUIRED/);
  let unlocked=state(n,c+1);
  assert.equal(publicState(unlocked).nextButtonId,n+1);
  assert.equal(publicState(unlocked).unlockedButtonLimit,n+10);
  assert.equal(addFind(unlocked,n+1,HUNT_ROUTE[n]).state.foundCount,n+1);
 }
});
test('full 50-mark synthetic replay, all gates apply and no stored history removed',()=>{
 let s=state();
 for(let n=1;n<=50;n++){
  s=addFind(s,n,HUNT_ROUTE[n-1]).state;
  if([20,30,40].includes(n)){
   let k=keys[[20,30,40].indexOf(n)];
   assert.equal(view(s).guardian.id,k.split(':')[0]);
   s.forestState.encounters.push(k);
  }
 }
 assert.equal(s.foundCount,50);assert.equal(s.caveUnlocked,true);
 assert.equal(journeyPhase(s,'cave'),'tavern-required');
 advanceJourneyState(s,'tavern','rest');assert.equal(journeyPhase(s,'cave'),'catacombs');
 noFuture(journeySnapshot(s,'cave'),['tanglebright']);
 advanceJourneyState(s,'cave','catacombs');assert.equal(journeyPhase(s,'cave'),'lair');
 assert.equal(journeySnapshot(s,'cave').guardianKey,'tanglebright');
});
test('Mothkeeper stays night; Rootwhisper stays daytime regardless of real time or timezone',()=>{
 for(let timezone of ['Australia/Sydney','America/Los_Angeles','invalid','UTC',undefined]){
  for(let utc of ['2026-12-27T00:00:00Z','2026-12-27T12:00:00Z']){
   assert.deepEqual(guardianAvailability('mothkeeper',timezone,new Date(utc)),{available:true,period:'night'});
   assert.deepEqual(guardianAvailability('rootwhisper',timezone,new Date(utc)),{available:true,period:'day'});
   assert.equal(view(state(20),{timeZone:timezone}).guardian.id,'mothkeeper');
   assert.equal(view(state(30,1),{timeZone:timezone}).guardian.id,'rootwhisper');
   assert.doesNotThrow(()=>assertRiddleAccess(state(20),'mothkeeper',{timeZone:timezone},new Date(utc)));
  }
 }
 for(let [id,file] of [['mothkeeper','forest-night-v3.webp'],['rootwhisper','forest-day-v3.webp']]){
  let art=buildQuestionView({mode:'forest',guardianKey:id,question:'test',choices:[],status:{kind:'locked'}}).artwork;
  assert.ok(art.environment.endsWith(file));assert.equal(art.environmentDay,art.environmentNight);assert.equal(art.environment,art.environmentDay);
 }
});
test('guessed future guardian route falls back to current eligible scene without leaking identities',()=>{
 let s=state(10);
 noFuture(view(s,{guardianKey:'rootwhisper',branch:'riddle'}),['rootwhisper','grumblebark','tanglebright']);
 assert.throws(()=>assertRiddleAccess(s,'rootwhisper'),/FOREST_STAGE_LOCKED/);
 let a=state(20);assert.equal(view(a,{guardianKey:'rootwhisper'}).guardian.id,'mothkeeper');
 noFuture(view(a,{guardianKey:'rootwhisper'}),['rootwhisper','grumblebark','tanglebright']);
 let b=state(25,1);
 assert.equal(view(b).guardian,null);noFuture(view(b),['rootwhisper','grumblebark','tanglebright']);
 let revis=view(b,{guardianKey:'mothkeeper'});assert.equal(revis.guardian.id,'mothkeeper');
 noFuture(revis,['rootwhisper','grumblebark','tanglebright']);
});
test('legacy already-saved marks retained, but no further advance until prior encounter complete',()=>{
 let s=state(45,0);assert.equal(publicState(s).found,45);assert.equal(publicState(s).guardianRequired,true);
 assert.throws(()=>addFind(s,46,HUNT_ROUTE[45]),/HUNT_GUARDIAN_REQUIRED/);
 let finished=state(50,4);finished.rewardStatus='awarded';assert.equal(publicState(finished).rewardStatus,'awarded');assert.equal(journeyPhase(finished,'cave'),'reward');
});
test('tavern route and dashboard point to unlocked encounter rather than expose next mark',()=>{
 let s=state(20);let dash=buildRabbitDashboard({hunt:publicState(s)});
 assert.equal(dash.nextAction,'complete_guardian');assert.equal(dash.progress.nextButtonId,null);
 assert.equal(tavernDestination(s,'next-mark'),'/rabbit-hole-forest');assert.equal(tavernDestination(s,'resume'),'/rabbit-hole-forest');
 for(let mode of ['map','recap','stories','tale-1','brews'])noFuture(tavernSnapshot(state(),mode),['kaylix','rootwhisper','grumblebark','tanglebright']);
 assert.throws(()=>applyTavernAction(state(),'brew-2'),/INVALID_TAVERN_ACTION/);
});
test('hidden optional encounters do not disclose previously unseen guardians',()=>{
 for(let day=1;day<=31;day++){
  let d='2026-12-'+String(day).padStart(2,'0');
  for(let route of ['/','/category/hand-fidgets-spinners','/category/weighted-deep-pressure','/category/visual-light-stimulation','/category/auditory-rhythm-tools','/about','/events','/rabbit-hole-cave']){
   const o=encounterOffer(state(20),d,route);
   if(o)assert.equal(o.character,'Kaylix');
  }
 }
 assert.equal(guardianDisclosed(state(20),'rootwhisper'),false);
});
test('frontend code collapses undisclosed buttons and renderer never uses device clock for artwork',()=>{
 let js=fs.readFileSync('src/public/rabbitDiscovery.js','utf8');
 assert.match(js,/slot.buttonId <= Number\(nextState\?\.unlockedButtonLimit/);
 assert.match(js,/if \(!unlocked\) \{[\s\S]*?slot.button.collapse\(\);/);
 for(let p of ['src/public/rabbit-question.html','docs/rabbit-question.html']){
  let html=fs.readFileSync(p,'utf8');assert.ok(!html.includes('getHours()'));assert.match(html,/storyEnvironment=artwork=>artwork.environment/);
 }
});
test('backend direct challenge issue and submission both enforce progression; no reward edits',()=>{
 let s=fs.readFileSync('src/backend/rabbitHole.web.js','utf8');
 assert.match(s,/if \(expected.guardianRequired\) throw new Error\('HUNT_GUARDIAN_REQUIRED'\)/);
 assert.match(s,/if \(publicState\(before\).guardianRequired\) throw new Error\('HUNT_GUARDIAN_REQUIRED'\)/);
 assert.match(s,/REWARD_ISSUANCE_ENABLED = false/);
 for(let p of ['src/backend/rabbitClaimLedger.js','src/backend/rabbitReward.js'])assert.equal(fs.readFileSync(p,'utf8'),execFileSync('git',['show','HEAD:'+p],{encoding:'utf8'}));
});
test('discovery renderer actually hides future groups, enables next mark after refresh, preserves saved marks', async()=>{
 let current=publicState(state(20));
 const slots=[1,20,21,30,31,40,41,50].map(buttonId=>({buttonId,elementId:'rabbitDiscovery'+buttonId}));
 const buttons=new Map(slots.map(s=>['#'+s.elementId,{visible:true,enabled:true,label:'',accessibility:{},customClassList:{add(){},remove(){}},collapse(){this.visible=false},expand(){this.visible=true},enable(){this.enabled=true},disable(){this.enabled=false},onClick(f){this.click=f}}]));
 let js=fs.readFileSync('src/public/rabbitDiscovery.js','utf8').replace(/^import .*;\n/gm,'').replace(/\bexport /g,'');
 const factory=new Function('wixLocationFrontend','authentication','beginButtonChallenge','findButton','getHuntState','elementIdsForRoute','placementsForRoute',js+'\nreturn bindRabbitDiscovery;');
 let bind=factory({path:[]},{loggedIn:()=>true,onLogin(){}},async()=>{throw Error('not needed')},async()=>{throw Error('not needed')},async()=>current,()=>slots.map(x=>x.elementId),()=>slots);
 let b=await bind(id=>buttons.get(id)||null);
 assert.equal(b.buttonId,null);
 assert.ok(buttons.get('#rabbitDiscovery20').visible);assert.equal(buttons.get('#rabbitDiscovery20').enabled,false);
 assert.equal(buttons.get('#rabbitDiscovery21').visible,false);assert.equal(buttons.get('#rabbitDiscovery31').visible,false);
 current=publicState(state(20,1));await b.refresh();
 assert.equal(buttons.get('#rabbitDiscovery21').visible,true);assert.equal(buttons.get('#rabbitDiscovery21').enabled,true);
 assert.equal(buttons.get('#rabbitDiscovery30').visible,true);assert.equal(buttons.get('#rabbitDiscovery31').visible,false);
 current=publicState(state(30,2));await b.refresh();assert.equal(buttons.get('#rabbitDiscovery31').visible,true);assert.equal(buttons.get('#rabbitDiscovery41').visible,false);
});

test('daily trail junction never identifies the undisclosed cave guardian',()=>{
 const s=fs.readFileSync('src/backend/rabbitHole.web.js','utf8');
 const daily=s.slice(s.indexOf('export const getDailyContent'),s.indexOf('export const solveDailyContent'));
 assert.match(daily,/Follow the cave path/);
 assert.doesNotMatch(daily,/tanglebright/i);
});
