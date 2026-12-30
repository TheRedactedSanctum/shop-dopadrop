const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { join } = require('node:path');

function load(name, globals = {}) {
    const source = readFileSync(join(__dirname, '../src/backend', name + '.js'), 'utf8')
        .replace(/^import [\s\S]*? from '[^']+';\n/gm, '');
    const exports = [...source.matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map(match => match[1]);
    return new Function(...Object.keys(globals), source.replace(/^export /gm, '') +
        '\nreturn { ' + exports.join(', ') + ' };')(...Object.values(globals));
}

function fixture() {
    const records = new Map();
    const wixData = {
        async insert(collection, row) {
            if (records.has(row._id)) throw new Error('duplicate');
            records.set(row._id, structuredClone(row));
            return row;
        },
        async save(collection, row) {
            records.set(row._id, structuredClone(row));
        },
        query() {
            const filters = [];
            return {
                eq(key, value) { filters.push(row => row[key] === value); return this; },
                limit() { return this; },
                descending() { return this; },
                async find(options) {
                    assert.equal(options.consistentRead, true);
                    return { items: [...records.values()].filter(row => filters.every(filter => filter(row))), hasNext: () => false };
                }
            };
        }
    };
    const registry = load('dopaAchievementRegistry');
    const roles = load('dopaRoles');
    return { records, ...registry, ...load('dopaAchievements', { wixData, createHash, ...registry, ...roles }) };
}

test('parallel and repeated trusted delivery creates a single permanent audited award per member and badge', async () => {
    const api = fixture();
    const both = { questJoined: true, hiddenButtonsFound: 1, factReviewer: true };
    await Promise.all([
        api.syncAchievementBadges('member-a', both, 'trusted-activity'),
        api.syncAchievementBadges('member-a', both, 'trusted-activity')
    ]);
    await api.syncAchievementBadges('member-a', {}, 'trusted-activity');
    assert.equal(api.records.size, 3);
    const records = await api.getUnlocks('member-a');
    assert.deepEqual(records.map(row => row.achievementId).sort(), ['ROLE-033', 'ROLE-034', 'ROLE-068']);
    assert.equal(records[0].idempotencyKey, 'member-a--' + records[0].achievementId);
    assert.equal(records[0].registryVersion, 1);
    assert.ok(records[0].recordedAt instanceof Date);
    assert.deepEqual(await api.getUnlocks('member-b'), []);
});

test('legacy sensory preference reconciles to a stable ID and private awards stay private', async () => {
    const api = fixture();
    const rows = await api.syncAchievementHistory('member-a', {
        sensoryIdentity: 'Texture Hunter', activity: { appleFound: true }
    });
    assert.deepEqual(rows.map(row => row.achievementId).sort(), ['ROLE-025', 'ROLE-042', 'ROLE-066']);
    assert.equal(await api.getAchievementPreferences('member-a'), null);
    assert.equal(api.publicAchievementIdentity(null, rows), null);
    await assert.rejects(api.selectCollectibleTitle('member-a', 'ROLE-065'), /TITLE_UNAVAILABLE/);
    await assert.rejects(api.selectCollectibleTitle('member-a', 'ROLE-039'), /TITLE_UNAVAILABLE/);
    const requested = { equippedTitleIds: ['ROLE-025'], profileVisible: true, leaderboardVisible: false, staff: true };
    await assert.rejects(api.saveAchievementPreferences('member-b', requested, []), /TITLE_NOT_OWNED/);
    const prefs = await api.saveAchievementPreferences('member-a', requested, rows);
    assert.equal(prefs.staff, undefined);
    assert.deepEqual(api.publicAchievementIdentity(prefs, rows), {
        equippedTitles: [{ id: 'ROLE-025', displayName: 'Texture Hunter' }]
    });
    const revoked = await api.saveAchievementPreferences('member-a', { ...requested, profileVisible: false }, rows);
    assert.equal(api.publicAchievementIdentity(revoked, rows), null);
});

test('member endpoints derive identity from the session and ignore caller-supplied ownership', async () => {
    const api = fixture();
    let signedIn = false;
    const methods = load('dopaProfiles.web', {
        webMethod(permission, handler) {
            assert.equal(permission, 'SiteMember');
            return handler;
        },
        Permissions: { SiteMember: 'SiteMember' },
        currentMember: { getMember: async () => signedIn ? { _id: 'session-member' } : null },
        ...api
    });
    await assert.rejects(methods.selectMyCollectibleTitle('ROLE-021'), /MEMBER_LOGIN_REQUIRED/);
    signedIn = true;
    await methods.selectMyCollectibleTitle('ROLE-021', 'other-member');
    assert.equal((await api.getUnlocks('session-member')).length, 1);
    assert.equal((await api.getUnlocks('other-member')).length, 0);
});

 test('stored 50 genuine finds and 30 solved riddles reconcile 12 ordinary receipts; empty main profile gets only registration badge',async()=>{const f=fixture();const testProfile={memberId:'test-member',activity:{questJoined:true,hiddenButtonsFound:50,riddlesSolved:30,questChainsCompleted:1,questCompleted:true}};const expected=['ROLE-033','ROLE-034','ROLE-035','ROLE-036','ROLE-037','ROLE-038','ROLE-039','ROLE-066','ROLE-068','legacy-quest-multipleElements','legacy-quest-secretPage','legacy-quest-advancedPuzzle'].sort();const rows=await f.syncAchievementHistory('test-member',testProfile);assert.deepEqual(rows.map(r=>r.achievementId).sort(),expected);const prior=f.records.size;await Promise.all([f.syncAchievementHistory('test-member',testProfile),f.syncAchievementHistory('test-member',testProfile)]);assert.equal(f.records.size,prior);const main=await f.syncAchievementHistory('main-member',{memberId:'main-member',activity:{}});assert.deepEqual(main.map(r=>r.achievementId),['ROLE-066']);assert.ok(!rows.some(r=>['ROLE-040','ROLE-041','ROLE-071'].includes(r.achievementId)));});
