'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pages, required, validateObservation, validateReport } = require('../scripts/member-access-evidence.cjs');
const root = process.env.SDD_SOURCE_ROOT || path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, 'src/pages', file), 'utf8');

// Execute actual retrieved page controllers in an isolated VM with explicit Wix stubs.
// This is a local controller test, not a Wix session or security boundary.
function execute(file, globals) {
    const source = read(file).replace(/^import\s+(?:[\s\S]*?)\s+from\s+['"][^'"\r\n]+['"];\s*/gm, '');
    vm.runInNewContext(source, globals, { filename: file, timeout: 1000 });
}
function home(role, cancelled = false) {
    let handler, prompts = 0, loggedIn = role !== 'visitor';
    const navigation = [], messages = [];
    const forbidden = () => { throw new Error('Unexpected data or reward operation'); };
    const view = { onMessage: fn => { handler = fn; }, postMessage: msg => messages.push(msg) };
    const $w = id => id === '#html3' ? view : { collapse() {} };
    $w.onReady = fn => fn();
    execute('Home.c1dmp.js', {
        $w, URL, console,
        wixLocationFrontend: { path: [], to: route => navigation.push(route) },
        authentication: { loggedIn: () => loggedIn, onLogin() {}, async promptLogin() {
            prompts++;
            if (cancelled) throw new Error('LOGIN_CANCELLED');
            loggedIn = true;
        } },
        wixData: { query: forbidden, insert: forbidden, update: forbidden, remove: forbidden },
        beginButtonChallenge: forbidden, claimReward: forbidden, chooseLootgrem: forbidden,
        enterCave: forbidden, findButton: forbidden, forestEncounter: forbidden,
        getDailyContent: forbidden, getHuntState: forbidden, solveDailyContent: forbidden
    });
    assert.equal(typeof handler, 'function');
    return { navigation, messages, get prompts() { return prompts; }, send: data => handler({ data }) };
}
for (const role of ['visitor', 'member', 'admin']) {
    test(`controller / ${role}: Account entry uses login only when needed`, async () => {
        const h = home(role);
        await h.send({ type: 'RABBIT_LOGIN_REQUEST', intent: 'account' });
        assert.equal(h.prompts, role === 'visitor' ? 1 : 0);
        assert.deepEqual(h.navigation, ['/account-settings']);
    });
    test(`controller / ${role}: rewards route reaches native Wix gate`, async () => {
        const h = home(role);
        await h.send({ type: 'SHOP_DOPA_NAVIGATE', path: '/my-rewards' });
        assert.deepEqual(h.navigation, ['/my-rewards']);
        assert.equal(h.prompts, 0);
        // Navigation alone is NOT evidence that access is granted or denied.
    });
}
test('controller: cancelled login never navigates to account', async () => {
    const h = home('visitor', true);
    await h.send({ type: 'RABBIT_LOGIN_REQUEST', intent: 'account' });
    assert.equal(h.prompts, 1);
    assert.deepEqual(h.navigation, []);
    assert.equal(h.messages[0].ok, false);
});
test('controller: external account-like URLs cannot navigate via homepage bridge', async () => {
    const h = home('member');
    await h.send({ type: 'SHOP_DOPA_NAVIGATE', path: 'https://example.invalid/account-settings' });
    assert.deepEqual(h.navigation, []);
});
for (const [file, label, heading] of [
    ['Account Settings.e3juj.js', 'Account Settings', 'My Little Corner of Chaos'],
    ['My Orders.ofgf2.js', 'My Orders', 'My Dopamine Deliveries']
]) {
    test(`controller: ${label} heading renders without touching unrelated text`, () => {
        const unrelated = { text: 'Other content', html: '<p>Other content</p>' };
        const target = { text: label, html: `<h1>${label}</h1>` };
        const $w = selector => { assert.equal(selector, 'Text'); return [unrelated, target]; };
        $w.onReady = fn => fn();
        execute(file, { $w });
        assert.equal(target.html, `<h1>${heading}</h1><p>${label}</p>`);
        assert.equal(unrelated.html, '<p>Other content</p>');
    });
    test(`controller: ${label} tolerates missing native heading`, () => {
        const $w = () => [];
        $w.onReady = fn => fn();
        assert.doesNotThrow(() => execute(file, { $w }));
    });
}
test('controller: Notifications onReady is safe without custom app mocks', () => {
    const $w = () => { throw new Error('Unexpected custom selector'); };
    $w.onReady = fn => fn();
    execute('Notifications.u2bgt.js', { $w });
});
for (const [slug, expected] of [['my', ['/account-settings']], ['fixture-member', []]]) {
    test(`controller: profile alias ${slug} only redirects legacy placeholder`, () => {
        const navigation = [];
        const $w = () => { throw new Error('Unexpected selector'); };
        $w.onReady = fn => fn();
        execute('Profile.nqcgq.js', { $w, wixLocationFrontend: { path: ['profile', slug, 'profile'], to: r => navigation.push(r) } });
        assert.deepEqual(navigation, expected);
    });
}

// Synthetic observations exercise the offline verification rules. They do not simulate Wix internals.
function observation(entry) {
    const { role, route } = entry;
    return { ...entry, state: 'observed', settled: true, foreignDataVisible: false, businessDataChanged: false,
        authenticated: role !== 'visitor', activeMember: role !== 'visitor', customRoleCount: 0,
        adminPrivilege: role === 'admin', privateDataVisible: role !== 'visitor', repeatLogin: false,
        ownScopeConfirmed: role !== 'visitor', outcome: role === 'visitor' ? 'login-gate' : pages[route] };
}
for (const entry of required) {
    test(`SIMULATED observation / ${entry.role} / ${entry.route} / ${entry.scenario}`, () => {
        const row = observation(entry);
        assert.deepEqual(validateObservation(row), []);
        const broken = { ...row, outcome: entry.role === 'visitor' ? pages[entry.route] : 'access-denied' };
        assert.ok(validateObservation(broken).length > 0);
    });
}
const goodReport = () => ({ environment: 'simulation', observations: required.map(observation),
    permissionsReloaded: true, logoutBackNavigationSafe: true, twoTestAccountsIsolated: true,
    unrelatedPermissionsUnchanged: true, noOrdersOrRewardsIssued: true });
const mutate = (role, route, changes) => ({ ...observation({ role, route, scenario: 'direct' }), ...changes });
for (const [label, row] of [
    ['visitor private-data leak', mutate('visitor', '/account-settings', { privateDataVisible: true })],
    ['member assigned custom role', mutate('member', '/account-settings', { customRoleCount: 1 })],
    ['member second login prompt', mutate('member', '/my-rewards', { repeatLogin: true })],
    ['orders still blank/loading', mutate('member', '/my-orders', { settled: false, outcome: 'loading' })],
    ['notifications foreign data', mutate('member', '/notifications', { foreignDataVisible: true })],
    ['admin dashboard without member session', mutate('admin', '/my-orders', { authenticated: false })],
    ['reward balance changed', mutate('member', '/my-rewards', { businessDataChanged: true })],
    ['empty state alone cannot prove ownership', mutate('member', '/my-orders', { ownScopeConfirmed: false })]
]) test(`SIMULATED rejection: ${label}`, () => assert.ok(validateObservation(row).length));
test('SIMULATED complete report can never qualify as live', () => {
    const r = validateReport(goodReport());
    assert.equal(r.complete, true);
    assert.equal(r.passed, 36);
    assert.equal(r.operatorAttestedLive, false);
});
test('offline validator rejects incomplete, duplicate, or unobserved cases', () => {
    for (const edit of [r => r.observations.pop(), r => r.observations.push(r.observations[0]), r => {r.observations[0].state = 'pending';}]) {
        const report = goodReport(); edit(report); assert.equal(validateReport(report).complete, false);
    }
});
test('offline validator rejects unsupported live claim lacking evidence and metadata', () => {
    const report = goodReport(); report.environment = 'wix-live';
    assert.equal(validateReport(report).operatorAttestedLive, false);
});
test('offline validator rejects missing logout / isolation / permission / mutation checks', () => {
    for (const field of ['permissionsReloaded', 'logoutBackNavigationSafe', 'twoTestAccountsIsolated', 'unrelatedPermissionsUnchanged', 'noOrdersOrRewardsIssued']) {
        const report = goodReport(); report[field] = false; assert.equal(validateReport(report).complete, false);
    }
});

test('SIMULATED hidden menu accepted for signed-out navigation only', () => {
    const row = mutate('visitor', '/my-orders', { outcome: 'entry-hidden', scenario: 'navigation' });
    assert.deepEqual(validateObservation(row), []);
    assert.ok(validateObservation({ ...row, scenario: 'direct' }).length);
});
