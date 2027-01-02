const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.resolve(__dirname,'../src/public/rabbitDiscovery.js'),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
const make=(type='$w.Button',link='')=>{const classes=new Set();return {type,link,alt:'decoy',tabIndex:0,label:'',accessibility:{},classes,customClassList:{add(...names){names.forEach(name=>classes.add(name))},remove(...names){names.forEach(name=>classes.delete(name))}},collapsed:false,collapse(){this.collapsed=true;},expand(){this.collapsed=false;},enable(){},disable(){},onClick(fn){this.handler=fn;},onKeyPress(fn){this.keyHandler=fn;}}};
test('eligible mystery gems accept pointer and keyboard, never call genuine game actions or advertise discovery',async()=>{
 for(const scenario of [{signed:true,n:1,limit:50,decoys:2,should:true,nativeButton:true},{signed:true,n:1,limit:50,decoys:2,should:true,preview:true},{signed:true,n:1,limit:50,decoys:2,should:true},{signed:false,n:1,limit:50,decoys:2,should:false},{signed:true,n:2,limit:46,decoys:2,should:true},{signed:true,n:2,limit:50,decoys:2,should:true},{signed:true,n:1,limit:1,decoys:2,should:false},{signed:true,n:1,limit:50,decoys:1,should:false},{signed:true,n:1,limit:50,decoys:2,badType:true,should:false},{signed:true,n:1,limit:50,decoys:2,linked:true,should:false}]){
  const route='/rabbit-hole-daily';const slots=Array.from({length:scenario.n},(_,i)=>({buttonId:46+i,route,elementId:`rabbitDiscovery${46+i}`}));let called=0,presses=[];
  const dep={wixWindowFrontend:{viewMode:scenario.preview?'Preview':'Site'},wixLocationFrontend:{path:['rabbit-hole-daily']},authentication:{loggedIn:async()=>scenario.signed,promptLogin:async()=>{}},beginButtonChallenge:async()=>{called++},findButton:async()=>{called++},recordMysteryGemPress:async(id,route)=>presses.push({id,route}),getHuntState:async()=>({unlockedButtonLimit:scenario.limit,nextPage:route,nextButtonId:46}),elementIdsForRoute:()=>slots.map(s=>s.elementId),placementsForRoute:()=>slots};
  const fn=new Function(...Object.keys(dep),source+'\nreturn bindRabbitDiscovery;')(...Object.values(dep));
  const map=Object.fromEntries(slots.map(s=>['#'+s.elementId,make()]));
  const decoys=Array.from({length:scenario.decoys},(_,i)=>make(scenario.badType&&i===0?'$w.Text':scenario.nativeButton?'$w.Button':'$w.Image',scenario.linked&&i===0?'/bad':''));
  decoys.forEach((v,i)=>map['#rabbitDecoy'+(i?'B':'A')]=v);
  await fn(id=>{if(!map[id])throw Error('missing');return map[id]});
  assert.ok(decoys.every(v=>v.collapsed!==scenario.should));
  for(const decoy of decoys){ await decoy.handler?.();if(scenario.nativeButton){assert.equal(decoy.keyHandler,undefined);await decoy.handler?.();}else await decoy.keyHandler?.({key:'Enter',preventDefault(){}});await decoy.keyHandler?.({key:'ArrowLeft',preventDefault(){throw Error('not activation')}}); }
  assert.equal(called,0);
  if(scenario.should){
    assert.ok(decoys.every(v=>(scenario.nativeButton?v.label==='Mystery discovery':v.alt==='Mystery discovery'&&v.accessibility.role==='button')&&v.tabIndex===0&&v.accessibility.ariaLabel==='Mystery discovery'&&v.classes.has('dopa-gem-pressed')));
    assert.deepEqual(presses.map(x=>x.id),scenario.preview?[]:['D45','D45','D46','D46']);
    assert.ok(presses.every(x=>x.route===route));
  } else {
    assert.equal(presses.length,0);
    assert.ok(decoys.every(v=>v.tabIndex===-1));
  }
 }
});
test("mystery gem CSS preserves fixed placement and only reacts on user interaction",()=>{
 const css=fs.readFileSync(path.resolve(__dirname,'../src/styles/global.css'),'utf8');
 const rule=css.match(/\.dopa-discovery-decoy\{([^}]+)\}/)?.[1]||'';
 assert.match(rule,/pointer-events:auto/);assert.match(rule,/width:44px/);assert.doesNotMatch(rule,/position:absolute|\b(?:left|right|top|bottom):/);assert.match(rule,/animation:none!important/);
 assert.match(css,/\.dopa-discovery-decoy\.dopa-gem-pressed\{filter:brightness/);
 assert.match(css,/\.dopa-discovery-decoy:focus-visible/);
});

test('exact 50 logical decoy IDs are disjoint from all real discoveries and templates do not add route aliases',()=>{
 const native=new Function(source+'\nreturn NATIVE_DECOY_SLOTS;')();
 assert.equal(native.length,46);
 assert.equal(new Set(native.map(x=>x.decoyId)).size,46);
 const slotsSource=fs.readFileSync(path.resolve(__dirname,'../src/public/rabbitPlacementSlots.js'),'utf8').replace(/^export /gm,'');
 const real=new Function(slotsSource+'\nreturn NATIVE_DISCOVERY_SLOTS;')();
 assert.equal(real.length,46);assert.equal(new Set(real.map(x=>x.buttonId)).size,46);
 const nativeRoutes=new Set(real.map(x=>x.route));
 const countedRoutes=new Set(native.map(x=>x.route));
 assert.deepEqual([...countedRoutes].sort(),[...nativeRoutes].sort());
 for(const route of nativeRoutes)assert.equal(native.filter(x=>x.route===route).length,2);
 assert.equal([...countedRoutes].filter(x=>x.startsWith('/category/')).length,13);
 assert.ok(native.every(s=>['rabbitDecoyA','rabbitDecoyB'].includes(s.elementId)&&!real.some(r=>r.elementId===s.elementId)));
 const home=fs.readFileSync(path.resolve(__dirname,'../src/public/shop-dopadrop-home-current.html'),'utf8');
 const docs=fs.readFileSync(path.resolve(__dirname,'../docs/index.html'),'utf8');assert.equal(home,docs);
 const homeReal=[...home.matchAll(/data-rabbit-id="(\d+)"/g)].map(m=>Number(m[1])).sort();
 assert.deepEqual(homeReal,[1,2,3,4]);assert.equal(homeReal.length+real.length,50);
 const homeDecoys=[...home.matchAll(/<div class="home-decoy-band" data-rabbit-decoy-id="(D\d+)" hidden><button type="button" class="home-decoy-press" aria-label="Mystery discovery"><img[^>]+draggable="false"><\/button><\/div>/g)];
 assert.equal(homeDecoys.length,4);assert.equal(new Set([...native.map(s=>s.decoyId),...homeDecoys.map(m=>m[1])]).size,50);
 assert.deepEqual([...native.map(s=>s.decoyId),...homeDecoys.map(m=>m[1])].sort(),Array.from({length:50},(_,i)=>'D'+String(i+1).padStart(2,'0')));
 assert.ok(homeDecoys.every(m=>!/data-rabbit-id=|onclick=/i.test(m[0])));
 assert.match(home,/\.home-decoy-band\{[^}]*min-height:60px[^}]*pointer-events:none!important/);
 assert.match(home,/\.home-decoy-mark\{[^}]*animation:none!important/);
 assert.match(home,/\.home-decoy-press\{[^}]*pointer-events:auto!important/);
 assert.match(home,/\.home-decoy-press\.gem-pressed\{filter:brightness/);
});
test('noncanonical shared-category alias collapses physical decoy images even when markup exists',async()=>{
 const route='/category/not-a-hunt-route';const images=[make('$w.Image'),make('$w.Image')],real=make();
 const slots=[{buttonId:5,route,elementId:'rabbitDiscoveryHeading'}];
 const dep={wixLocationFrontend:{path:['category','not-a-hunt-route']},authentication:{loggedIn:async()=>true},getHuntState:async()=>({unlockedButtonLimit:50,nextPage:route,nextButtonId:5}),elementIdsForRoute:()=>slots.map(x=>x.elementId),placementsForRoute:()=>slots};
 const fn=new Function(...Object.keys(dep),source+'\nreturn bindRabbitDiscovery;')(...Object.values(dep));
 await fn(id=>({'#rabbitDiscoveryHeading':real,'#rabbitDecoyA':images[0],'#rabbitDecoyB':images[1]})[id]||null);
 assert.ok(images.every(i=>i.collapsed&&!i.handler));assert.equal(real.collapsed,false);
});