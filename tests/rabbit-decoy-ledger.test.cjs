const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const {createHash}=require('node:crypto');
const read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
const strip=s=>s.replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
const HUNT_ROUTE=new Function(strip(read('src/backend/rabbitContent.js'))+'\nreturn HUNT_ROUTE')();
const ledger=new Function('HUNT_ROUTE','createHash',strip(read('src/backend/rabbitDecoyLedger.js'))+'\nreturn {DECOY_PRESS_SLOTS,mysteryGemSlot,recordMysteryGem,pressReceiptId,completionReceiptId,hasMysteryGemCompletion};')(HUNT_ROUTE,createHash);
const front=new Function(strip(read('src/public/rabbitDiscovery.js'))+'\nreturn NATIVE_DECOY_SLOTS')();
const store=()=>{let rows=new Map(),denied=new Set();return {rows,denied,
 async isRouteAvailable(memberId,route){return !denied.has(memberId+':'+route)},
 async insert(row){if(rows.has(row._id))throw Error('duplicate');rows.set(row._id,{...row});},
 async get(id){return rows.get(id)},
 async listPresses(memberId){return [...rows.values()].filter(row=>row.memberId===memberId&&row.recordType==='press')}
 }};
const press=(db,memberId,slot)=>ledger.recordMysteryGem(db,{memberId,...slot});
test('backend and front-end registry describe exactly the same 50 canonical gem IDs',()=>{
 const expected=[...Array.from({length:4},(_,i)=>({route:'/',decoyId:'D0'+(i+1)})),...front.map(({route,decoyId})=>({route,decoyId}))];
 assert.deepEqual(ledger.DECOY_PRESS_SLOTS,expected);
 assert.equal(new Set(expected.map(x=>x.decoyId)).size,50);
});
test('distinct receipts are isolated and idempotent; 49 never completes; 50 completes exactly once',async()=>{
 const db=store(),slots=ledger.DECOY_PRESS_SLOTS;
 for(const slot of slots.slice(0,49))assert.deepEqual(await press(db,'member-a',slot),{ok:true});
 assert.equal(db.rows.size,49);assert.ok(!db.rows.has(ledger.completionReceiptId('member-a')));
 for(let i=0;i<5;i++)assert.deepEqual(await press(db,'member-a',slots[0]),{ok:true});
 assert.equal(db.rows.size,49);
 await Promise.all(Array.from({length:8},()=>press(db,'member-a',slots[49])));
 assert.equal(db.rows.size,51);
 const completed=db.rows.get(ledger.completionReceiptId('member-a'));
 assert.equal(completed.recordType,'completion');assert.equal(completed.memberId,'member-a');
 assert.equal([...db.rows.values()].filter(row=>row.recordType==='completion').length,1);
 await press(db,'member-b',slots[0]);
 assert.equal(db.rows.size,52);assert.ok(!db.rows.has(ledger.completionReceiptId('member-b')));
 assert.notEqual(ledger.pressReceiptId('member-a','D01'),ledger.pressReceiptId('member-b','D01'));
 assert.ok([...db.rows.values()].every(row=>!('foundIds' in row)&&!('points' in row)&&!('role' in row)&&!('XP' in row)));
});
test('wrong route, denied gate, invalid case, unauthenticated and collision cannot add receipts',async()=>{
 const db=store();const first=ledger.DECOY_PRESS_SLOTS[0];
 for(const input of [{memberId:'a',decoyId:'D01',route:'/about'},{memberId:'a',decoyId:'d01',route:'/'},{memberId:'a',decoyId:'D51',route:'/'},{memberId:'',...first}]){
  await assert.rejects(()=>ledger.recordMysteryGem(db,input));
 }
 db.denied.add('a:/about');const about=ledger.DECOY_PRESS_SLOTS.find(s=>s.route==='/about');
 await assert.rejects(()=>press(db,'a',about),/GEM_UNAVAILABLE/);
 assert.equal(db.rows.size,0);
 db.rows.set(ledger.pressReceiptId('a','D01'),{memberId:'different',recordType:'press',decoyId:'D01',route:'/'});
 await assert.rejects(()=>press(db,'a',first),/duplicate/);
 assert.equal(db.rows.size,1);
});
test('tampered or foreign press rows cannot unlock completion',async()=>{
 const db=store(),slots=ledger.DECOY_PRESS_SLOTS;
 for(const slot of slots.slice(0,48))await press(db,'a',slot);
 db.rows.set('fake-d49',{memberId:'a',recordType:'press',decoyId:slots[48].decoyId,route:slots[48].route,schemaVersion:1,_id:'fake-d49'});
 await press(db,'b',slots[48]);
 await press(db,'a',slots[49]);
 assert.ok(!db.rows.has(ledger.completionReceiptId('a')));
 await press(db,'a',slots[48]);assert.ok(db.rows.has(ledger.completionReceiptId('a')));
});
test('web endpoint derives member identity and only reads genuine hunt availability',()=>{
 const web=read('src/backend/rabbitDecoy.web.js');
 assert.match(web,/webMethod\(Permissions.SiteMember/);
 assert.match(web,/const memberId=await currentMemberId\(\)/);
 assert.match(web,/currentMember.getMember\(\)/);
 assert.match(web,/wixData.query\('RabbitHuntMembers'\)/);
 assert.doesNotMatch(web,/wixData\.(?:save|update|insert)\('RabbitHuntMembers'|recordDopaActivity|claimReward|loyalty/i);
 assert.match(web,/wixData.insert\(DECOY_LEDGER_COLLECTION/);
});

test('secret trophy reveal requires committed receipt plus every valid unique press and is read-only, isolated', async()=>{
 const db=store(),slots=ledger.DECOY_PRESS_SLOTS;
 for(const slot of slots.slice(0,49)) await press(db,'member-a',slot);
 assert.equal(await ledger.hasMysteryGemCompletion(db,'member-a'),false);
 assert.equal(db.rows.size,49);
 await press(db,'member-a',slots[49]);
 const receipt=ledger.completionReceiptId('member-a');
 assert.equal(await ledger.hasMysteryGemCompletion(db,'member-a'),true);
 assert.equal(await ledger.hasMysteryGemCompletion(db,'member-b'),false);
 assert.equal(db.rows.size,51);
 const marker=db.rows.get(receipt);db.rows.delete(receipt);
 assert.equal(await ledger.hasMysteryGemCompletion(db,'member-a'),false);
 db.rows.set(receipt,{...marker,memberId:'member-b'});
 assert.equal(await ledger.hasMysteryGemCompletion(db,'member-a'),false);
 db.rows.set(receipt,marker);
 const pressId=ledger.pressReceiptId('member-a','D50');
 const valid=db.rows.get(pressId);db.rows.set(pressId,{...valid,route:'/wrong'});
 assert.equal(await ledger.hasMysteryGemCompletion(db,'member-a'),false);
 db.rows.set(pressId,valid);
 assert.equal(await ledger.hasMysteryGemCompletion(db,'member-a'),true);
 assert.equal(db.rows.size,51);
});
test('dashboard only returns positive per-session neutral secret reveal, no counts or receipts',()=>{
 const web=read('src/backend/rabbitHole.web.js');
 assert.match(web,/async function readSecretAchievement\(id\)/);
 assert.match(web,/const id = await memberId\(\);\s*const \[huntRecord, profileRecord, secretAchievement\]/);
 assert.match(web,/secretAchievement === true \? \{\.\.\.dashboard, secretAchievement:true\} : dashboard/);
 assert.match(web,/try \{ return await hasMysteryGemCompletion\(store, id\); \}/);
 const readScope=web.slice(web.indexOf('async function readSecretAchievement('),web.indexOf('export const getMyRabbitDashboard'));
 assert.doesNotMatch(readScope,/wixData\.(insert|save|update|remove)|recordDopaActivity|claimReward/);
});
