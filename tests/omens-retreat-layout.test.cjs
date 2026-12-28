const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
test('Omens scene preserves no-points disclosure while collapsing only obsolete overlapping native copy',async()=>{
 for(const text of ['A new clue appears each day. No points are awarded here.','Different useful native help']){
  const ready=[];let collapsed=0,options,discoveryBindings=0;
  const $w=id=>{assert.equal(id,'#dailyMessage');return {text,collapse(){collapsed++}}};$w.onReady=fn=>ready.push(fn);
  const scene={mode:'forest',hint:'Follow the keepers.',choices:[{id:'forest'}]};
  const ctx={$w,authentication:{onLogin(){},loggedIn:()=>true},bindRabbitDiscovery(){discoveryBindings++},bindRabbitQuestionView(_w,value){options=value;return{}},getDailyContent:async()=>scene};
  vm.runInNewContext(fs.readFileSync('src/pages/Rabbit Hole Daily.i6ju2.js','utf8').replace(/^import .*;\r?\n/gm,''),ctx);
  ready.forEach(fn=>fn());assert.equal(discoveryBindings,1);
  assert.equal(collapsed,text.startsWith('A new clue')?1:0);
  assert.equal((await options.load()).hint,'Follow the keepers. No points are awarded at this junction.');
  assert.equal(options.mapResult(scene).hint,'Follow the keepers. No points are awarded at this junction.');
  assert.equal(scene.hint,'Follow the keepers.');assert.equal(options.mapResult(scene).choices[0].id,'forest');
 }
});