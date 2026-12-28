const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function harness({route = [], env = 'browser', data = new Map(), blocked = false, readOnly = false, failOpen = false} = {}) {
    const timers = [], opened = [], homeReady = [], popupReady = [];
    const local = {
        getItem(key) { if (blocked) throw Error('blocked'); return data.get(key); },
        setItem(key,value) { if (blocked) throw Error('blocked'); if (!readOnly) data.set(key,value); }
    };
    const wixLocationFrontend = {path: route};
    const wixWindowFrontend = {
        rendering: {env},
        openLightbox(name) {
            assert.equal(data.get('dopaWelcomeBonusSeen:v1'), 'seen');
            opened.push(name);
            return failOpen ? Promise.reject(Error('unavailable')) : Promise.resolve();
        }
    };
    const read = name => fs.readFileSync(path.join(__dirname, '../src/pages', name), 'utf8')
        .replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\s*/gm, '');
    const ctx = {local, wixWindowFrontend, wixLocationFrontend, setTimeout(fn, ms) {timers.push({fn,ms});}, $w:{onReady(fn){homeReady.push(fn);}}};
    vm.runInNewContext(read('Home.c1dmp.js'), ctx);
    vm.runInNewContext(read('Center.lwhng.js'), {...ctx, $w:{onReady(fn){popupReady.push(fn);}}});
    return {home:()=>homeReady[0](), manual:()=>popupReady[0](), run:()=>timers.splice(0).forEach(t=>t.fn()), timers, opened, data, wixLocationFrontend};
}

test('one automatic welcome after 8 seconds on Home, never again after revisit/reload',()=>{
    const h = harness();
    h.home(); assert.equal(h.timers.length, 1); assert.equal(h.timers[0].ms, 8000);
    h.run(); assert.deepEqual(h.opened,['Center']);
    h.home(); h.run(); assert.deepEqual(h.opened,['Center']);
    const revisit = harness({data:h.data}); revisit.home(); revisit.run(); assert.deepEqual(revisit.opened,[]);
});
test('multiple scheduled callbacks share a single persistent impression',()=>{
    const h = harness(); h.home(); h.home(); h.run(); assert.deepEqual(h.opened,['Center']);
});
test('other pages and SSR do not schedule',()=>{
    for (const options of [{route:['category','all-products']},{env:'backend'},{route:null}]) {
        const h=harness(options); h.home(); assert.equal(h.timers.length,0);
    }
});
test('navigation away before timer suppresses popup and leaves it unmarked',()=>{
    const h=harness(); h.home(); h.wixLocationFrontend.path=['contact']; h.run();
    assert.deepEqual(h.opened,[]); assert.equal(h.data.size,0);
});
test('manual open counts and suppresses automatic timer without touching form',()=>{
    const h=harness(); h.home(); h.manual(); h.run(); assert.deepEqual(h.opened,[]);
    assert.equal(h.data.get('dopaWelcomeBonusSeen:v1'),'seen');
});
test('unavailable or unwritable persistent storage fails closed',()=>{
    for(const options of [{blocked:true},{readOnly:true}]) {
        const h=harness(options);h.home();h.run();assert.deepEqual(h.opened,[]);assert.doesNotThrow(h.manual);
    }
});
test('failed popup is handled and never automatically retried',async()=>{
    const h=harness({failOpen:true}); h.home();h.run();await Promise.resolve();
    h.home();h.run();assert.deepEqual(h.opened,['Center']);
});
