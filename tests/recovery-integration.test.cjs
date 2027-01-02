const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const home=fs.readFileSync('docs/index.html','utf8');
const widget=fs.readFileSync('docs/rabbit-widget.html','utf8');
const {cabinetForMember}=require('../src/backend/dopaCabinet.js');
const {ACHIEVEMENT_REGISTRY: registry}=require('../src/backend/dopaAchievementRegistry.js');
const {SENSORY_IDENTITIES}=require('../src/backend/dopaRoles.js');
const r=(id,memberId='A')=>({memberId,recordType:'unlock',achievementId:id,recordedAt:'2027-01-01T22:45:00Z',source:'private'});
const entry=id=>registry.find(x=>x.id===id);
function harness(){
 const map={};
 function make(tag){return {tag,dataset:{},children:[],attrs:{},style:{setProperty(k,v){this[k]=v}},append(...a){this.children.push(...a)},replaceChildren(...a){this.children=a},
 addEventListener(k,f){this[k]=f},setAttribute(k,v){this.attrs[k]=v},removeAttribute(k){delete this.attrs[k]}}}
 const byId=k=>map[k]??=make(k);
 const document={getElementById:byId,createElement:make,createElementNS:(ns,t)=>make(t),querySelectorAll:()=>[byId('stim-go')]};
 const sent=[],parent={},ctx={document,window:{parent},parent,send:x=>sent.push(x)};
 return {ctx,map,make,byId,sent};
}
test('recovered workbook keeps unique role IDs and separates titles from permissions',()=>{
 assert.equal(new Set(registry.filter(x=>/^ROLE-/.test(x.id)).map(x=>x.id)).size,70);
 for(let i=21;i<=32;i++)assert.equal(entry('ROLE-0'+i).kind,'title');
 assert.equal(entry('ROLE-065').kind,'staff');
});
test('only owned receipts render; wrong owner and malformed input fail closed',()=>{
 assert.equal(cabinetForMember('A',[r('ROLE-034'),r('ROLE-033','B')],registry),null);
 assert.equal(cabinetForMember('',[],registry),null);
 assert.equal(cabinetForMember('A',[{...r('ROLE-034'),recordType:'preferences'}],registry),null);
 const rows=cabinetForMember('A',[r('ROLE-034'),r('ROLE-034'),r('ROLE-065'),r('ROLE-001'),r('unknown')],registry);
 assert.deepEqual(rows,[{kind:'badge',name:'Button Sniffer',rarity:entry('ROLE-034').rarity,recordedAt:'2027-01-01T22:45:00.000Z'}]);
});
test('the member dashboard only reads earned records for the authenticated member',()=>{
 const api=fs.readFileSync('src/backend/rabbitHole.web.js','utf8');
 const body=api.slice(api.indexOf('export const getMyRabbitDashboard'),api.indexOf('export const getMyHiddenEncounters'));
 assert.match(body,/Permissions.SiteMember, async \(\) =>/);assert.match(body,/const id = await memberId\(\)/);
 assert.match(body,/cabinetForMember\(id, await getUnlocks\(id\)/);
 assert.doesNotMatch(body,/\.save\(|\.insert\(|syncAchievementHistory|sendReward/);
 assert.match(body,/dashboard.cabinet = null/);
});
test('cabinet filters, clears all rows and drops handlers on account change',()=>{
 const {ctx,byId,make}=harness();
 const buttons=['all','badge','title'].map(kind=>({...make('button'),dataset:{kind}}));
 const box=byId('earned-cabinet');box.querySelectorAll=()=>buttons;
 vm.runInNewContext(widget.slice(widget.indexOf('function renderCabinet'),widget.indexOf('const shellParams')),ctx);
 ctx.renderCabinet(cabinetForMember('A',[r('ROLE-034'),r('ROLE-066')],registry));
 const ul=byId('cabinet-items');
 assert.equal(ul.children.length,2);
 buttons[1].onclick();assert.equal(ul.children.length,1);assert.equal(ul.children[0].children[0].textContent,'Button Sniffer');
 buttons[2].onclick();assert.equal(ul.children[0].children[0].textContent,entry('ROLE-066').displayName);
 ctx.renderCabinet(null);assert.equal(box.hidden,true);assert.equal(ul.children.length,0);
 assert.ok(buttons.every(b=>!b.onclick));ctx.renderCabinet([]);assert.equal(ul.children.length,0);assert.equal(box.hidden,false);
 assert.match(widget,/closePanel=\(\)=>\{renderCabinet\(null\)/);
 assert.equal(widget,fs.readFileSync('src/public/rabbit-widget.html','utf8'));
});
test('all twelve buttons use the existing Wix category and display-only title',()=>{
 const {ctx,byId,sent}=harness();
 const source=home.slice(home.indexOf('const collectionSlugs='),home.indexOf('const catalogueFeatures='))+
  home.slice(home.indexOf('function setRouteLinks()'),home.indexOf('\nrender();setRouteLinks();'));
 vm.runInNewContext(source,ctx);
 const buttons=[...byId('stim-main').children,...byId('stim-extra').children];
 const choices=new Set();assert.equal(buttons.length,12);
 for(const b of buttons){
   b.click();assert.equal(buttons.filter(x=>x.attrs['aria-pressed']==='true').length,1);
   const dest=byId('stim-go').dataset.route;choices.add(dest);
   assert.ok(fs.readFileSync('src/pages/Home.c1dmp.js','utf8').includes("'"+dest+"'"));
   assert.equal(byId('stim-role').textContent,SENSORY_IDENTITIES[dest.split('/').at(-1)]);
   assert.ok(byId('stim-note').textContent.length>25);
 }
 assert.equal(choices.size,12);assert.equal(sent.length,0);
 assert.doesNotMatch(source,/localStorage|sessionStorage|play\(|getMyAchievements|selectMyCollectibleTitle|\.save\(/);
});
test('unavailable or empty feed never recycles old inventory, prices or products',()=>{
 const {ctx,byId,make}=harness();
 Object.assign(ctx,{el:make,themes:[],catalogueFeatures:[]});
 vm.runInNewContext(home.slice(home.indexOf('function render('),home.indexOf('function setRouteLinks()')),ctx);
 let sample={name:'Preview',image:'https://example.org/p.png',url:'/product-page/sample',price:'A$18'};
 ctx.render({loaded:true,total:1,minPrice:'A$18',products:[sample,sample,{...sample,visible:false,url:'/product-page/hidden'},{...sample,url:'https://example.org/wrong'}]});
 assert.equal(byId('productsGrid').children.length,1);assert.equal(byId('productCount').textContent,'1');
 ctx.render({error:true});assert.equal(byId('productsGrid').children.length,0);
 assert.equal(byId('minPrice').textContent,'—');assert.equal(byId('productCount').textContent,'—');
 ctx.render({loaded:true,total:0,products:[]});assert.equal(byId('productCount').textContent,'0');
 assert.doesNotMatch(home,/300 PRODUCTS|>299<|collectionCounts\[|30 October 2026/);
});
test('complete catalogue script handles live, empty and error snapshots without breaking the guide',()=>{
 const {ctx,byId}=harness();
 const listeners={};
 ctx.document.querySelector=s=>byId(s);
 ctx.document.querySelectorAll=s=>s==='[data-route]'?[byId('stim-go')]:[];
 ctx.window.addEventListener=(t,fn)=>{listeners[t]=fn};
 const script=[...home.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(m=>m[1].includes('const brandedNavigation'))[1];
 vm.runInNewContext(script,ctx);
 const respond=(obj,source=ctx.parent)=>listeners.message({source,data:{type:'SHOP_DOPA_CATALOG',...obj}});
 const product={name:'Test product',price:'A$19.95',image:'https://example.org/one.png',url:'/product-page/one'};
 assert.equal(byId('collectionsGrid').children.length,14);
 assert.equal(byId('productsGrid').children.length,0);
 respond({loaded:true,total:1,products:[product]},{});
 assert.equal(byId('productsGrid').children.length,0);
 respond({loaded:true,total:1,products:[product]});
 assert.equal(byId('productsGrid').children.length,1);
 byId('stim-main').children[5].click();
 assert.equal(byId('stim-heading').textContent,'The Sound Lab');
 respond({error:true});
 assert.equal(byId('productsGrid').children.length,0);
 assert.equal(byId('stim-go').dataset.route,'/category/auditory-rhythm-tools');
});
test('private cabinet endpoint attaches only the requesting account and survives unavailable history',async()=>{
 const api=fs.readFileSync('src/backend/rabbitHole.web.js','utf8');
 const body=api.slice(api.indexOf('export const getMyRabbitDashboard'),api.indexOf('export const getMyHiddenEncounters'));
 const ctx={webMethod:(p,fn)=>fn,Permissions:{SiteMember:'member'},memberId:async()=>'A',load:async()=>({}),loadDopaProfile:async()=>({}),readSecretAchievement:async()=>false,
 publicState:()=>({}),rewardState:()=>({}),memberProfileView:()=>({}),campaignDay:()=>1,CAMPAIGN_START:'2026-10-30',buildRabbitDashboard:()=>({progress:{found:9}}),
 ACHIEVEMENT_REGISTRY:registry,cabinetForMember,getUnlocks:async id=>{assert.equal(id,'A');return [r('ROLE-034')]}};
 const run=vm.runInNewContext(body.replace('export const ','const ')+'\ngetMyRabbitDashboard',ctx);
 assert.equal((await run('B')).cabinet[0].name,'Button Sniffer');
 ctx.getUnlocks=async()=>[r('ROLE-034','B')];assert.equal((await run()).cabinet,null);
 ctx.getUnlocks=async()=>{throw new Error('CMS unavailable')};
 const state=await run();assert.equal(state.cabinet,null);assert.equal(state.progress.found,9);
});
test('active native tracker uses the same private cabinet and rejects closed, missing or signed-out data',()=>{
 const native=fs.readFileSync('docs/rabbit-native-tracker.html','utf8');
 assert.equal(native,fs.readFileSync('src/public/rabbit-native-tracker.html','utf8'));
 const body=widget.slice(widget.indexOf('function renderCabinet'),widget.indexOf('const shellParams'));
 assert.ok(native.includes(body.trim()));
 assert.equal(native.match(/id="earned-cabinet"/g).length,1);
 const {ctx,byId,make}=harness();
 const box=byId('earned-cabinet');box.querySelectorAll=()=>[];
 const classes={remove(){},add(){},contains:()=>true};
 Object.assign(ctx,{RabbitDashboardView:{buildDashboardView:s=>({signedIn:!!s,primary:{label:'next'},percent:0})},nativeOpen:false,p:{classList:classes},dashboard:{classList:classes,setAttribute(){}},statusNode:{classList:classes},text:()=>{},clearDashboard:()=>{},bar:{style:{},parentElement:{setAttribute(){}}}});
 for(const k of ['n','c','rank','identity','xp','count','forest','daily','reward'])ctx[k]=make(k);
 const render=vm.runInNewContext(body+native.slice(native.indexOf('const renderDashboard=snapshot=>'),native.indexOf(';g.onclick='))+';renderDashboard',ctx);
 const payload={cabinet:cabinetForMember('A',[r('ROLE-034')],registry)};
 render(payload);assert.equal(box.hidden,true);
 ctx.nativeOpen=true;render(payload);assert.equal(box.hidden,false);
 assert.equal(byId('cabinet-items').children[0].children[0].textContent,'Button Sniffer');
 render(null);assert.equal(box.hidden,true);assert.equal(byId('cabinet-items').children.length,0);
 render({});assert.equal(box.hidden,true);
 render({cabinet:[]});assert.equal(box.hidden,false);assert.equal(byId('cabinet-items').children.length,0);
 ctx.nativeOpen=false;render(payload);assert.equal(box.hidden,true);
 assert.match(native,/resetNative=\(\)=>\{[^\n]*renderDashboard\(null\)/);
});
