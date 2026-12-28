const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.resolve(__dirname,'../src/public/rabbitDiscovery.js'),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
const make=(type='$w.Button',link='')=>({type,link,alt:'decoy',tabIndex:0,label:'',accessibility:{},customClassList:{add(){},remove(){}},collapsed:false,collapse(){this.collapsed=true;},expand(){this.collapsed=false;},enable(){},disable(){},onClick(fn){this.handler=fn;}});
test('decoys only accompany one visible real mark and never bind game actions',async()=>{
 for(const scenario of [{signed:true,n:1,limit:50,decoys:2,should:true},{signed:false,n:1,limit:50,decoys:2,should:false},{signed:true,n:2,limit:46,decoys:2,should:true},{signed:true,n:2,limit:50,decoys:2,should:false},{signed:true,n:1,limit:1,decoys:2,should:false},{signed:true,n:1,limit:50,decoys:1,should:false},{signed:true,n:1,limit:50,decoys:2,badType:true,should:false},{signed:true,n:1,limit:50,decoys:2,linked:true,should:false}]){
  const route='/rabbit-hole-daily';const slots=Array.from({length:scenario.n},(_,i)=>({buttonId:46+i,route,elementId:`rabbitDiscovery${46+i}`}));let called=0;
  const dep={wixLocationFrontend:{path:['rabbit-hole-daily']},authentication:{loggedIn:async()=>scenario.signed,promptLogin:async()=>{}},beginButtonChallenge:async()=>{called++},findButton:async()=>{called++},getHuntState:async()=>({unlockedButtonLimit:scenario.limit,nextPage:route,nextButtonId:46}),elementIdsForRoute:()=>slots.map(s=>s.elementId),placementsForRoute:()=>slots};
  const fn=new Function(...Object.keys(dep),source+'\nreturn bindRabbitDiscovery;')(...Object.values(dep));
  const map=Object.fromEntries(slots.map(s=>['#'+s.elementId,make()]));
  const decoys=Array.from({length:scenario.decoys},(_,i)=>make(scenario.badType&&i===0?'$w.Button':'$w.Image',scenario.linked&&i===0?'/bad':''));
  decoys.forEach((v,i)=>map['#rabbitDecoy'+(i?'B':'A')]=v);
  await fn(id=>{if(!map[id])throw Error('missing');return map[id]});
  assert.ok(decoys.every(v=>v.collapsed!==scenario.should&&!v.handler));assert.equal(called,0);
  if(scenario.should)assert.ok(decoys.every(v=>v.alt===''&&v.tabIndex===-1));
 }
});
test("decorative CSS doesn't intercept clicks or autonomously offset content",()=>{
 const css=fs.readFileSync(path.resolve(__dirname,'../src/styles/global.css'),'utf8');
 const rule=css.match(/\.dopa-discovery-decoy\{([^}]+)\}/)?.[1]||'';
 assert.match(rule,/pointer-events:none/);assert.match(rule,/width:44px/);assert.doesNotMatch(rule,/position:absolute|\b(?:left|right|top|bottom):/);
});
