const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const home = fs.readFileSync(path.resolve(__dirname,'../src/public/shop-dopadrop-home-current.html'),'utf8');
const docs = fs.readFileSync(path.resolve(__dirname,'../docs/index.html'),'utf8');
test('canonical Home embed and documentation mirror are identical',()=>assert.equal(home,docs));
test('Home has collapsed native keyboard-accessible disclosures and preserved links',()=>{
 const nav = home.match(/<nav class="nav">[\s\S]*?<\/nav>/)[0];
 const footer = home.match(/<footer class="footer">[\s\S]*?<\/footer>/)[0];
 assert.match(nav,/<details class="compact-home-navigation"><summary>Explore Home<\/summary>/);
 assert.match(footer,/<details class="compact-home-footer-links"><summary>Useful links &amp; policies<\/summary>/);
 assert.equal((nav.match(/<a\b/g)||[]).length,8);
 assert.equal((footer.match(/<a\b/g)||[]).length,13);
 for (const route of ['/about','/contact','/profile/my/profile','/cart-page']) assert.ok(nav.includes('data-route="'+route+'"'));
 assert.ok(nav.includes('href="#products"'));assert.ok(nav.includes('href="#collections"'));assert.ok(nav.includes('/search'));
 for (const route of ['/shipping-policy','/refund-policy','/privacy-policy','/terms-and-conditions','/accessibility-statement','/gift-card','/blog','/category/all-products','/category/best-sellers']) assert.ok(footer.includes('data-route="'+route+'"'));
 assert.ok(footer.includes('Social content'));assert.ok(footer.includes('© 2026'));
 assert.match(home,/\.footer\{padding:16px 5%;position:static\}/);
 assert.match(home,/\.compact-home-navigation summary:focus-visible/);
 assert.match(home,/min-height:44px/);
});
test('first four hunt marks move inward and stay in safe artwork bounds',()=>{
 for(const [id,x] of [[1,25],[2,34],[3,52],[4,45]]) assert.ok(home.includes('data-rabbit-id="'+id+'" style="--x:'+x+'%;'));
 assert.match(home,/left:clamp\(14px,var\(--x\),calc\(100% - 58px\)\)/);
});
