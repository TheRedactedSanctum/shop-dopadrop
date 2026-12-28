const journey = require('../src/backend/rabbitJourneyGate.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const read = p => fs.readFileSync(p, 'utf8');
const content = require('../src/backend/rabbitContent.js');
const details = require('../src/backend/rabbitState.js');
const reward = require('../src/backend/rabbitReward.js');
const ledger = require('../src/backend/rabbitClaimLedger.js');
const challenge = require('../src/backend/rabbitChallenge.js');
const { caveSnapshot } = require('../src/public/rabbitCaveView.js');
const { buildQuestionView } = require('../src/public/rabbitQuestionView.js');
function moduleInVm(path, bindings, enableFakeRewards = false, conditional = false, prestige = false, terminal = false, providerWired = conditional) {
    let source = read(path);
    if(enableFakeRewards) source=source.replace('const REWARD_ISSUANCE_ENABLED = false','const REWARD_ISSUANCE_ENABLED = true');
    if(conditional) source=source.replace('const CONDITIONAL_STATE_WRITES_ENABLED = false','const CONDITIONAL_STATE_WRITES_ENABLED = true');
    // Only the isolated VM injects the verified mock transport. Hosted source
    // has no SDK imports and refuses conditional work before any write.
    if(providerWired)source=source.replace('const CONDITIONAL_PROVIDER_WIRED = false','const CONDITIONAL_PROVIDER_WIRED = true')
        .replace("const conditionalUpdate=async()=>{throw Error('CONDITIONAL_PROVIDER_NOT_ENABLED');};",
            'const conditionalUpdate=(collection,item,options)=>sdkAuth.elevate(sdkItems.update)(collection,item,wixSdkConditionalOptions(options));');
    if(prestige) source=source.replace('const PRESTIGE_REPLAY_ENABLED = false','const PRESTIGE_REPLAY_ENABLED = true');
    if(terminal) source=source.replace('const TERMINAL_REWARD_ENABLED = false','const TERMINAL_REWARD_ENABLED = true');
    const names = [...source.matchAll(/export (?:async )?(?:function|const) (\w+)/g)].map(m => m[1]);
    const context = vm.createContext({ ...bindings, console });
    vm.runInContext(source.replace(/^import[\s\S]*?;\r?\n/gm, '').replace(/export /g, '') + `\n;globalThis.api = {${names.join(',')}};`, context);
    return context.api;
}
const core = moduleInVm('src/backend/rabbitCore.js', { ...content, ...details, ...require('../src/backend/rabbitProgression.js'), ...require('../src/backend/rabbitFinale.js'), ...require('../src/backend/rabbitPrestigeCycles.js') });
function backend(initial = {}, { enableFakeRewards = false, conditional = false, prestige = false, terminal = false, providerWired = conditional, earn } = {}) {
    const records = new Map(Object.entries(initial));
    let writes = 0, providerCalls = 0, now = Date.parse('2026-10-30T00:00:00Z');
    const clone = x => JSON.parse(JSON.stringify(x));
    const sdkUpdate=async(collection,value,{condition})=>{
        const key=collection+':'+value._id, previous=records.get(key);
        if(!previous||!Object.entries(condition).every(([field,op])=>'$exists' in op?
            (previous[field]!==undefined)===op.$exists:field==='_updatedDate'?
            new Date(previous[field]).getTime()===new Date(op.$eq).getTime():previous[field]===op.$eq))
            throw Error('SYNTHETIC_CONFLICT');
        writes++;const next={...clone(value),_updatedDate:new Date(now).toISOString()};records.set(key,next);return clone(next);
    };
    const api = moduleInVm('src/backend/rabbitHole.web.js', {
        ...content, ...core, ...reward, ...ledger, ...challenge, ...journey,
        ...require('../src/backend/rabbitFinale.js'), ...require('../src/backend/rabbitConditionalMemberStore.js'),
        ...require('../src/backend/rabbitEnding.js'), ...require('../src/backend/rabbitFinaleLedger.js'), ...require('../src/backend/rabbitWixPrestigeCommit.js'),
        ...require('../src/backend/rabbitPrestigeCycles.js'), ...require('../src/backend/rabbitChronicle.js'), ...require('../src/backend/rabbitTerminalBonus.js'),
        Date: class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } },
        webMethod: (_, fn) => fn, Permissions: { SiteMember: 'member' },
        currentMember: { getMember: async () => ({ _id: 'offline-test-member' }) },
        wixData: {
            get: async (collection, id) => clone(records.get(`${collection}:${id}`) || null),
            save: async (collection, value) => { writes++; records.set(`${collection}:${value._id}`, clone(value)); return clone(value); },
            insert: async (collection, value) => {
                const id = `${collection}:${value._id}`;
                if (records.has(id)) throw Object.assign(new Error('Duplicate'), { code: 'WDE0074' });
                records.set(id, clone({...value,...(conditional?{_updatedDate:new Date(now).toISOString()}:{})}));
                return clone(records.get(id));
            },
            update: async (collection, value) => {
                records.set(`${collection}:${value._id}`, clone(value));
                return clone(value);
            },
            query: collection => ({
                eq: (field, value) => {
                    const matching = () => [...records.entries()]
                        .filter(([id, record]) => id.startsWith(`${collection}:`) && record[field] === value)
                        .map(([, record]) => clone(record));
                    return { limit: () => ({ find: async () => ({ items: matching().slice(0, 1) }) }), count: async () => matching().length };
                }
            })
        },
        accounts: {
            getCurrentMemberAccount: async () => {
                if (enableFakeRewards) return { account: { _id: 'fake-loyalty-account' } };
                providerCalls++;
                throw new Error('PROVIDER MUST NOT BE CALLED');
            },
            earnPoints: async (account, options) => {
                providerCalls++;
                return earn(account, options);
            }
        },
        elevate: fn => fn, ...(providerWired?{sdkAuth:{elevate:fn=>fn},sdkItems:{update:sdkUpdate}}:{}), randomBytes: crypto.randomBytes,
        recordDopaActivity: async () => {}, rabbitActivityFacts: () => ({}), GUARDIAN_VOICES: {}
    }, enableFakeRewards, conditional, prestige, terminal, providerWired);
    return { api, records, counts: () => ({ writes, providerCalls }), advance: (ms=6000) => { now += ms; } };
}
const eligible = (extra = {}) => ({
    _id: 'offline-test-member', memberId: 'offline-test-member',
    foundIds: Array.from({ length: 50 }, (_, i) => i + 1), rewardStatus: 'eligible',
    forestState: { encounters: ['mothkeeper:wait', 'rootwhisper:protect', 'grumblebark:listen', 'tanglebright:approach'], fragments: ['journey:tavern','journey:catacombs'], bonds: {}, completedDays: [] },
    caveEntered: true, lootgremState: { node: 'reward', claimAuthorized: true },
    rewardChoice: 'loyalty_points', rewardLoyaltyBranch:'take_points', ...extra
});
const key = 'RabbitHuntMembers:offline-test-member';

test('offline backend persists all 50 challenges/finds across reloads and unlocks only on 50', async () => {
    const b = backend();
    for (let id = 1; id <= 50; id++) {
        b.advance();
        const before = await b.api.getHuntState();
        assert.equal(before.nextButtonId, id);
        const issued = await b.api.beginButtonChallenge(id, content.HUNT_ROUTE[id - 1]);
        b.advance();
        const found = await b.api.findButton(id, content.HUNT_ROUTE[id - 1], issued.token);
        const reloaded = await b.api.getHuntState();
        assert.equal(found.found, id);
        assert.equal(reloaded.found, id);
        assert.equal(reloaded.caveUnlocked, id === 50);
        await assert.rejects(b.api.findButton(id, content.HUNT_ROUTE[id - 1], issued.token));
        const stages={20:['mothkeeper','wait'],30:['rootwhisper','protect'],40:['grumblebark','listen']};
        if(stages[id]){assert.equal(reloaded.guardianRequired,true); await assert.rejects(b.api.beginButtonChallenge(id+1,content.HUNT_ROUTE[id]),/HUNT_GUARDIAN_REQUIRED/); await b.api.forestEncounter(...stages[id],{});}
    }
    assert.equal((await b.api.getHuntState()).nextButtonId, null);
    assert.equal(b.counts().providerCalls, 0);
});

test('cave reload preserves saved dialogue/choice and does not save again', async () => {
    const b = backend({ [key]: eligible() });
    for (let i = 0; i < 2; i++) {
        const state = await b.api.enterCave();
        assert.equal(state.lootgrem.node, 'reward');
        assert.equal(state.lootgrem.claimAuthorized, true);
        assert.equal(state.rewardChoice, 'loyalty_points');
        assert.equal(state.dialogue.text, content.LOOTGREM_DIALOGUE.reward.text);
    }
    assert.equal(b.counts().writes, 0);
});

test('incomplete cave remains locked; first entry saves exactly once', async () => {
    const locked = backend();
    await assert.rejects(locked.api.enterCave(), /CAVE_LOCKED/);
    assert.equal(locked.counts().writes, 0);
    const b = backend({ [key]: eligible({ caveEntered: false, lootgremState: { node: 'welcome', claimAuthorized: false } }) });
    await b.api.enterCave(); await b.api.enterCave();
    assert.equal(b.counts().writes, 1);
});

test('both explicit reward confirmations remain disabled on repeated attempts, with zero writes/provider calls/code disclosure', async () => {
    for (const choice of ['loyalty_points', 'checkout_code']) {
        const b = backend({ [key]: eligible({ rewardChoice: choice }) });
        const claim = choice === 'loyalty_points' ? b.api.claimReward : b.api.claimCheckoutCode;
        for (let i = 0; i < 3; i++) {
            const result = await claim();
            assert.equal(result.status, 'disabled');
            assert.equal(result.points, 0);
            assert.equal(result.code, undefined);
        }
        assert.deepEqual(b.counts(), { writes: 0, providerCalls: 0 });
        assert.equal(b.records.get(key).rewardStatus, 'eligible');
    }
});

test('choice changes persist; cross-type and already-completed claims cannot issue a second reward', async () => {
    const b = backend({ [key]: eligible() });
    const later = await b.api.chooseLootgrem('reward', 'later');
    assert.equal(later.lootgrem.claimAuthorized, false);
    await b.api.chooseLootgrem('later', 'reward');
    await b.api.chooseLootgrem('reward', 'code');
    assert.equal((await b.api.enterCave()).rewardChoice, 'checkout_code');
    await assert.rejects(b.api.claimReward(), /REWARD_CHOICE_MISMATCH/);
    const done = backend({ [key]: eligible({ rewardStatus: 'awarded', rewardTransactionId: 'existing-offline-txn' }) });
    assert.equal((await done.api.claimReward()).alreadyAwarded, true);
    await assert.rejects(done.api.chooseLootgrem('reward', 'code'), /REWARD_CHOICE_LOCKED/);
    assert.deepEqual(done.counts(), { writes: 0, providerCalls: 0 });
});

test('cave snapshots work with unchanged hosted renderer; confirmation/change/postpone are interactive but completed/reconciliation states locked', () => {
    const state = core.publicState(eligible());
    const view = buildQuestionView(caveSnapshot(state));
    assert.equal(view.valid, true); assert.equal(view.disabled, false);
    assert.deepEqual(view.choices.map(c => c.id), ['confirm_reward', 'change_loyalty_path', 'change_reward', 'postpone_reward']);
    for (const rewardStatus of ['awarded', 'code_issued', 'pending', 'reconciliation_required']) {
        const view = buildQuestionView(caveSnapshot({ ...state, rewardStatus }));
        assert.equal(view.valid, true); assert.equal(view.disabled, true); assert.equal(view.choices.length, 0);
    }
});

function caveController(b, loggedIn = true) {
    let options, ready, logins = 0; const destinations = [];
    let logged = loggedIn;
    const $w = { onReady: fn => { ready = fn; } };
    const source = read('src/pages/Rabbit Hole Cave.zoimi.js').replace(/^import.*;\r?\n/gm, '');
    vm.runInNewContext(source, {
        $w, ...b.api, caveSnapshot,
        authentication: { loggedIn: async () => logged, promptLogin: async () => { logins++; logged = true; }, onLogin: () => {} },
        wixLocationFrontend: { to: path => destinations.push(path) },
        bindRabbitQuestionView: (_, callbacks) => { options = callbacks; return { reload: async () => {} }; }
    });
    ready();
    return { options, destinations, logins: () => logins };
}

test('Cave controller does not claim on load/choice/reload; confirm is safe and postpone preserves choice', async () => {
    const b = backend({ [key]: eligible() });
    const c = caveController(b);
    let view = await c.options.load();
    assert.equal(view.choices[0].id, 'confirm_reward');
    assert.equal(b.counts().writes, 0);
    await assert.rejects(c.options.submit({ action: 'dialogue', choiceId: 'forged' }), /INVALID_DIALOGUE_CHOICE/);
    const result = await c.options.submit({ action: 'dialogue', choiceId: 'confirm_reward' });
    view = c.options.mapResult(result);
    assert.match(view.status.message, /disabled/);
    assert.deepEqual(b.counts(), { writes: 0, providerCalls: 0 });
    await c.options.submit({ action: 'dialogue', choiceId: 'postpone_reward' });
    assert.deepEqual(c.destinations, ['/']);
    assert.equal(b.records.get(key).rewardChoice, 'loyalty_points');
    const reloaded = caveController(b);
    assert.equal((await reloaded.options.load()).choices[0].id, 'confirm_reward');
});

test('Cave sign-in is explicit, does not block onReady, and resumes saved dialogue after login', async () => {
    const b = backend({ [key]: eligible() });
    const c = caveController(b, false);
    assert.equal((await c.options.load()).choices[0].id, 'sign_in');
    assert.equal(c.logins(), 0); assert.equal(b.counts().writes, 0);
    const result = await c.options.submit({ action: 'dialogue', choiceId: 'sign_in' });
    assert.equal(c.options.mapResult(result).choices[0].id, 'confirm_reward');
    assert.equal(c.logins(), 1); assert.equal(b.counts().writes, 0);
});

test('signing in at the cave resumes the locked journey when discoveries are incomplete', async () => {
    const c = caveController(backend(), false);
    await c.options.load();
    const view = c.options.mapResult(await c.options.submit({ action: 'dialogue', choiceId: 'sign_in' }));
    assert.match(view.question, /cave|ember/i);
    assert.equal(view.choices.some(choice => choice.id === 'confirm_reward'), false);
    assert.equal(c.logins(), 1);
});

test('simultaneous claims earn 500 points once and retain the lifetime count independently of hunt progress', async () => {
    const b = backend({
        [key]: eligible(),
        'RabbitHuntGlobal:global': { _id: 'global', claimantCount: 7 }
    }, {
        enableFakeRewards: true,
        earn: async (account, options) => {
            assert.equal(account, 'fake-loyalty-account');
            assert.equal(options.amount, 500);
            assert.equal(options.idempotencyKey, 'rabbit-hole:offline-test-member');
            return { transactionId: 'fake-txn' };
        }
    });
    const attempts = await Promise.allSettled([b.api.claimReward(), b.api.claimReward()]);
    assert.equal(attempts.filter(result => result.value?.alreadyAwarded === false).length, 1);
    assert.equal(b.counts().providerCalls, 1);
    assert.equal((await b.api.claimReward()).alreadyAwarded, true);
    assert.equal((await b.api.enterCave()).claimantCount, 8);
    assert.equal((await b.api.getHuntState()).rewardStatus, 'awarded');
    await assert.rejects(b.api.claimCheckoutCode(), /REWARD_CHOICE_MISMATCH/);
    b.records.delete(key);
    assert.equal((await b.api.getHuntState()).rewardStatus, 'awarded');
    assert.equal((await b.api.getHuntState()).nextPage, '/');
    assert.equal(b.records.get('RabbitHuntClaims:offline-test-member').status, 'awarded');
    assert.equal(b.records.get('RabbitHuntGlobal:global').claimantCount, 7);
});

test('disabling issuance preserves the recorded award and claimant count for a completed cave', async () => {
    const b = backend({
        [key]: eligible(),
        'RabbitHuntClaims:offline-test-member': {
            _id: 'offline-test-member', choice: 'loyalty_points', status: 'awarded', transactionId: 'recorded-txn'
        }
    });
    const cave = await b.api.enterCave();
    assert.equal(cave.rewardIssuanceEnabled, false);
    assert.equal(cave.rewardStatus, 'awarded');
    assert.equal(cave.claimantCount, 1);
    assert.equal((await b.api.claimReward()).alreadyAwarded, true);
    await assert.rejects(b.api.chooseLootgrem('reward', 'code'), /REWARD_CHOICE_LOCKED/);
    assert.deepEqual(b.counts(), { writes: 0, providerCalls: 0 });
});

test('a provider response without a verified transaction stays locked and does not increment the count', async () => {
    const b = backend({ [key]: eligible() }, { enableFakeRewards: true, earn: async () => ({}) });
    await assert.rejects(b.api.claimReward(), /REWARD_RECONCILIATION_REQUIRED/);
    await assert.rejects(b.api.claimReward(), /REWARD_RECONCILIATION_REQUIRED/);
    assert.equal(b.counts().providerCalls, 1);
    const state = await b.api.enterCave();
    assert.equal(state.rewardStatus, 'reconciliation_required');
    assert.equal(state.claimantCount, 0);
});

function discoveryFixture({ logged = false, cancel = false, failState = false, failStateAfterFind = false } = {}) {
    let loginCallback, reads = 0, challengeCalls = 0, finds = 0;
    let found = 4;
    const makeButton = () => ({ label: '', collapsed: false, accessibility: {}, collapse() { this.collapsed = true; }, expand() { this.collapsed = false; }, onClick(fn) { this.click = fn; } });
    const buttons = {
        rabbitDiscoveryHeading: makeButton(),
        rabbitDiscoveryGrid: makeButton(),
        rabbitDiscoveryFooter: makeButton()
    };
    const status = {};
    const api = moduleInVm('src/public/rabbitDiscovery.js', {
        wixLocationFrontend: { path: ['category', 'all-products'] },
        placementsForRoute: () => [
            { buttonId: 5, route: '/category/all-products', elementId: 'rabbitDiscoveryHeading' },
            { buttonId: 6, route: '/category/all-products', elementId: 'rabbitDiscoveryGrid' },
            { buttonId: 7, route: '/category/all-products', elementId: 'rabbitDiscoveryFooter' }
        ],
        elementIdsForRoute: () => Object.keys(buttons),
        authentication: {
            loggedIn: async () => logged,
            promptLogin: async () => { if (cancel) throw Error('LOGIN_CANCELLED'); logged = true; },
            onLogin: fn => { loginCallback = fn; }
        },
        getHuntState: async () => { reads++; if (failState) throw Error('OFFLINE'); return { foundIds: Array.from({ length: found }, (_, i) => i + 1), unlockedButtonLimit: 20, nextButtonId: found + 1, nextPage: '/category/all-products' }; },
        beginButtonChallenge: async () => { challengeCalls++; return { token: 'offline-token' }; },
        findButton: async () => { finds++; found++; if (failStateAfterFind) failState = true; return { found, required: 50, caveUnlocked: false }; }
    });
    const $w = id => buttons[id.slice(1)] || status;
    const active = () => Object.values(buttons).find(button => !button.collapsed && button.accessibility.ariaLabel?.includes(', next in order')) || Object.values(buttons).find(button => !button.collapsed);
    return { api, $w, button: buttons.rabbitDiscoveryHeading, buttons, active, status, click: () => active().click(), login: () => { logged = true; return loginCallback(); }, counts: () => ({ reads, challengeCalls, finds }), recover: () => { failState = false; cancel = false; } };
}

test('native discovery remains hidden before shared login then resumes saved state', async () => {
    const f = discoveryFixture({ cancel: true });
    await f.api.bindRabbitDiscovery(f.$w);
    assert.equal(f.button.collapsed,true); assert.equal(f.counts().reads,0);
    f.recover(); f.login(); await new Promise(resolve=>setImmediate(resolve));
    assert.match(f.button.label,/Grimroot mark/); assert.equal(f.counts().finds,0);
    await Promise.all([f.click(),f.click()]);
    assert.equal(f.counts().challengeCalls,1);assert.equal(f.counts().finds,1);
    assert.equal(f.active().accessibility.ariaLabel,'Grimroot Trials discovery 6, next in order');
});
test('native discovery state failure hides undisclosed marks until authoritative retry', async () => {
    const f=discoveryFixture({logged:true,failState:true});
    const binding=await f.api.bindRabbitDiscovery(f.$w);
    assert.equal(f.button.collapsed,true);
    f.recover(); await binding.refresh(); assert.match(f.button.label,/Grimroot mark/);
    assert.equal(f.counts().finds,0);
});

test('gem login replies using dashboard protocol and also refreshes homepage member gate', () => {
    const master = read('src/pages/masterPage.js');
    assert.match(master, /await reply\(true, await getMyRabbitDashboard\(\), undefined, 'dashboard'\)/);
    assert.match(master, /if \(!\(await sessionStillCurrent\(snapshot\)\)\) return;/);
    assert.match(master, /sendReply\(\{type:'RABBIT_WIDGET_RESULT', action, ok, payload, error\}\)/);
    assert.match(read('src/pages/Home.c1dmp.js'), /authentication\.onLogin\(\(\) => view\.postMessage\(\{ type: 'RABBIT_LOGIN_RESULT', ok: true \}\)\)/);
});

test('Forest and Daily resume exactly once after cancelled or successful member login without blocking onReady', async () => {
    for (const path of ['src/pages/Rabbit Hole Forest.l4tqi.js', 'src/pages/Rabbit Hole Daily.i6ju2.js']) {
        const ready = []; let loginHandler, binds = 0;
        const $w = { onReady: fn => ready.push(fn) };
        const source = read(path).replace(/^import.*;\r?\n/gm, '');
        vm.runInNewContext(source, {
            $w, console, setInterval: () => 0,
            authentication: { loggedIn: () => false, onLogin: fn => { loginHandler = fn; }, promptLogin: () => Promise.reject(Error('LOGIN_CANCELLED')) },
            bindRabbitDiscovery: () => {},
            bindRabbitQuestionView: () => { binds++; return { reload: async () => {} }; }
        });
        for (const fn of ready) await fn();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(binds, 0);
        loginHandler(); loginHandler();
        assert.equal(binds, 1);
    }
});


test('a saved discovery followed by failed refresh recovers from authoritative state without replaying the old ID', async () => {
    const f = discoveryFixture({ logged: true, failStateAfterFind: true });
    await f.api.bindRabbitDiscovery(f.$w);
    await f.click(); await f.click();
    assert.equal(f.counts().finds, 1); assert.match(f.button.label, /Retry/);
    f.recover(); await f.click();
    assert.equal(f.active().accessibility.ariaLabel, 'Grimroot Trials discovery 6, next in order');
    assert.equal(f.counts().challengeCalls, 1);
    assert.equal(f.counts().finds, 1);
});


test('uncertain saved dialogue requires readback, not replay against stale node', async () => {
    const b = backend({ [key]: eligible({ lootgremState: { node: 'welcome', claimAuthorized: false }, rewardChoice: null }) });
    const c = caveController(b);
    await c.options.load();
    // Simulate backend save succeeding but its response being lost in transit.
    await c.options.submit({ action: 'dialogue', choiceId: 'reward' });
    const uncertain = c.options.mapError(Error('NETWORK_REPLY_LOST'));
    assert.equal(uncertain.choices[0].id, 'reload_cave');
    assert.doesNotMatch(uncertain.status.message, /unchanged/);
    await assert.rejects(c.options.submit({ action: 'dialogue', choiceId: 'reward' }), /INVALID_DIALOGUE_CHOICE/);
    const recovered = c.options.mapResult(await c.options.submit({ action: 'dialogue', choiceId: 'reload_cave' }));
    assert.ok(recovered.choices.some(choice => choice.id === 'claim'));
    assert.equal(b.counts().writes, 1);
});

test('actual cave endpoints migrate legacy run, confirm narrative, reserve first prestige and grant earned receipt without financial provider',async()=>{
 const initial=eligible({rewardChoice:null,rewardLoyaltyBranch:null,version:7,_updatedDate:'2026-10-29T00:00:00Z',mainQuestCompletedAt:'2026-10-29T01:00:00Z',loyaltyPoints:321});
 const b=backend({[key]:initial},{conditional:true,prestige:true});
 let s=await b.api.enterCave();assert.ok(s.runId);assert.equal(s.endingSelectionEnabled,true);
 const run=s.runId;
 s=await b.api.chooseFinaleEnding({runId:run,expectedVersion:s.runRevision,ending:'hearthkeeper'});
 s=await b.api.confirmFinaleEnding({runId:run,expectedVersion:s.runRevision,ending:'hearthkeeper'});
 assert.equal(s.runEndingConfirmed,true);
 s=await b.api.chooseLootgrem('reward','claim');
 s=await b.api.chooseFinaleLoyaltyPath('prestige');
 b.advance(24*60*60*1000);
 const result=await b.api.claimPrestige({runId:run,expectedVersion:s.runRevision});
 assert.equal(result.status,'prestiged');
 const next=b.records.get(key);assert.equal(next.foundCount,0);assert.equal(next.loyaltyPoints,321);assert.notEqual(next.runId,run);
 assert.equal(next.prestigeCommitState,'committed');
 const receipt=b.records.get('RabbitHuntPrestigeReceipts:offline-test-member');
 assert.equal(require('../src/backend/rabbitChronicle.js').isCommittedChronicleReceipt(receipt,'offline-test-member',new Date()),true);
 assert.equal(b.counts().providerCalls,0);
 await assert.rejects(b.api.claimPrestige({runId:run,expectedVersion:s.runRevision}));
});

test('conditional mode persists every real discovery challenge and guardian across 50 synthetic marks',async()=>{
 const b=backend({}, {conditional:true,prestige:true});
 for(let id=1;id<=50;id++){
   b.advance();
   const before=await b.api.getHuntState();
   assert.equal(before.nextButtonId,id);
   const issued=await b.api.beginButtonChallenge(id,content.HUNT_ROUTE[id-1]);
   b.advance();
   const found=await b.api.findButton(id,content.HUNT_ROUTE[id-1],issued.token);
   assert.equal(found.found,id);
   await assert.rejects(()=>b.api.findButton(id,content.HUNT_ROUTE[id-1],issued.token));
   const guardians={20:['mothkeeper','wait'],30:['rootwhisper','protect'],40:['grumblebark','listen']};
   if(guardians[id])await b.api.forestEncounter(...guardians[id],{});
 }
 const saved=await b.api.getHuntState();assert.equal(saved.found,50);assert.ok(saved.runId);
 assert.equal((await b.api.getJourneyStage('cave')).phase,'tavern-required');
 await b.api.advanceJourney('tavern','rest');await b.api.advanceJourney('cave','catacombs');
 await b.api.forestEncounter('tanglebright','approach',{});
 const cave=await b.api.enterCave();assert.equal(cave.caveUnlocked,true);assert.equal(cave.runId,saved.runId);
 assert.equal(b.counts().providerCalls,0);
});

test('actual backend completes 11 full 50-mark runs, 10 prestige transitions and one 250-point terminal bonus',async()=>{
 let earned=[];
 const b=backend({}, {conditional:true,prestige:true,terminal:true,enableFakeRewards:true,earn:async(account,options)=>{
    earned.push({account,...options});return {transactionId:'SYNTHETIC-TERMINAL-TXN'};
 }});
 let previousRun=null,firstProof=null;
 for(let cycle=0;cycle<=10;cycle++){
   for(let id=1;id<=50;id++){
      b.advance();
      const before=await b.api.getHuntState();assert.equal(before.nextButtonId,id);
      const issued=await b.api.beginButtonChallenge(id,content.HUNT_ROUTE[id-1]);b.advance();
      const found=await b.api.findButton(id,content.HUNT_ROUTE[id-1],issued.token);assert.equal(found.found,id);
      const guardians={20:['mothkeeper','wait'],30:['rootwhisper','protect'],40:['grumblebark','listen']};if(guardians[id])await b.api.forestEncounter(...guardians[id],{});
   }
   await b.api.advanceJourney('tavern','rest');await b.api.advanceJourney('cave','catacombs');await b.api.forestEncounter('tanglebright','approach',{});
   let s=await b.api.enterCave();assert.equal(s.prestigeCount,cycle);assert.notEqual(s.runId,previousRun);previousRun=s.runId;
   s=await b.api.chooseLootgrem('welcome','reward');
   s=await b.api.chooseFinaleEnding({runId:s.runId,expectedVersion:s.runRevision,ending:'hearthkeeper'});
   s=await b.api.confirmFinaleEnding({runId:s.runId,expectedVersion:s.runRevision,ending:'hearthkeeper'});
   assert.equal(s.runEntitlementPoints,cycle===10?250:500);assert.equal(s.runEntitlementStatus,cycle===10?'terminal_bonus':'earned');
   if(cycle<10)assert.deepEqual(JSON.parse(JSON.stringify(await b.api.getTerminalStoryInvitation())),{available:false});
   if(cycle===0){s=await b.api.chooseLootgrem('reward','claim');s=await b.api.chooseFinaleLoyaltyPath('prestige');}
   else await assert.rejects(b.api.chooseLootgrem('reward','claim'),/INITIAL_REWARD_ALREADY_RESOLVED/);
   if(cycle<10){
      const req={runId:s.runId,expectedVersion:s.runRevision};
      await assert.rejects(b.api.claimPrestige(req),/COOLDOWN/);
      b.advance(24*60*60*1000);
      const result=await b.api.claimPrestige(req);assert.equal(result.prestigeCount,cycle+1);assert.equal(result.points,0);assert.equal(result.earnedEntitlementPoints,500);assert.equal(result.relinquishedEntitlementPoints,500);
      assert.equal((await b.api.getHuntState()).found,0);
      assert.equal(earned.length,0);
      const receipt=b.records.get('RabbitHuntPrestigeReceipts:offline-test-member');
      if(cycle===0)firstProof=JSON.stringify(receipt);else assert.equal(JSON.stringify(receipt),firstProof);
      assert.equal(b.records.get(key).prestigeRunHistory.length,cycle+1);assert.equal(b.records.get(key).prestigeEntitlementsRelinquishedPoints,(cycle+1)*500);
      assert.equal(b.records.get(key).runEntitlementPoints,0);
      assert.ok(b.records.get(key).prestigeRunHistory.every(r=>r.earnedEntitlementPoints===500&&r.relinquishedEntitlementPoints===500&&r.walletPointsAwarded===0&&r.walletPointsDebited===0));
   }else{
      const req={runId:s.runId,expectedVersion:s.runRevision};await assert.rejects(b.api.claimPrestige(req),/LIMIT_REACHED/);
      // Actual terminal completion qualifies for an optional story even with
      // every production reward and conditional provider flag disabled.
      const disabled=backend(Object.fromEntries(b.records));disabled.advance(12*24*60*60*1000);
      const invitation=await disabled.api.getTerminalStoryInvitation();
      assert.equal(invitation.available,true);assert.equal(invitation.url,'https://alchemise-collective.probablykodama.chatgpt.site/#journey');
      assert.deepEqual(Object.keys(invitation).sort(),['available','url']);
      const controller=caveController(disabled);
      const invitationView=await controller.options.load();
      assert.ok(invitationView.choices.some(c=>c.id==='continue_alchemise_journey'));
      assert.equal(controller.destinations.length,0);
      await controller.options.submit({action:'dialogue',choiceId:'continue_alchemise_journey'});
      assert.deepEqual(controller.destinations,[invitation.url]);
      assert.deepEqual(disabled.counts(),{writes:0,providerCalls:0});

      const outcomes=await Promise.allSettled([b.api.claimTerminalBonus(req),b.api.claimTerminalBonus(req)]);
      assert.equal(outcomes.filter(x=>x.value?.alreadyAwarded===false).length,1);
      assert.equal(earned.length,1);assert.equal(earned[0].amount,250);assert.equal(earned[0].idempotencyKey,'rabbit-hole-terminal:offline-test-member');
      assert.equal((await b.api.claimTerminalBonus(req)).alreadyAwarded,true);
      assert.equal((await b.api.enterCave()).terminalRewardStatus,'awarded');
      assert.equal(b.records.get('RabbitHuntClaims:offline-test-member').status,'prestiged');
      assert.equal(JSON.stringify(b.records.get('RabbitHuntPrestigeReceipts:offline-test-member')),firstProof);
   }
 }
 assert.equal(b.records.get(key).foundCount,50);
 assert.equal(b.records.get(key).prestigeRunHistory.length,10);assert.equal(b.records.get(key).prestigeEntitlementsRelinquishedPoints,5000);
 assert.equal(b.counts().providerCalls,1);
});

test('missing optional hosted SDK cannot break normal signed-in gameplay with all flags off',async()=>{
 const source=read('src/backend/rabbitHole.web.js');
 assert.doesNotMatch(source,/^import .*['"]@wix\/(data|essentials)['"]/m);
 assert.match(source,/const CONDITIONAL_PROVIDER_WIRED = false/);
 const b=backend({[key]:eligible()});
 assert.equal((await b.api.getDailyContent()).status.kind,'ready');
 assert.equal((await b.api.getHuntState()).found,50);
 assert.equal((await b.api.enterCave()).rewardIssuanceEnabled,false);
 assert.equal(b.counts().providerCalls,0);assert.equal(b.counts().writes,0);
 const misconfigured=backend({}, {conditional:true,providerWired:false});
 await assert.rejects(misconfigured.api.getDailyContent(),/CONDITIONAL_PROVIDER_NOT_ENABLED/);
 await assert.rejects(misconfigured.api.beginButtonChallenge(1,content.HUNT_ROUTE[0]),/CONDITIONAL_PROVIDER_NOT_ENABLED/);
 assert.equal(misconfigured.records.size,0);assert.equal(misconfigured.counts().writes,0);
});
