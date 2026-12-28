const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { IMPORTED_FACTS, WHISPER_FACTS, TOPIC_INDEX, isWhisperEligible, availableDailyDay } = require('../src/backend/encounterVault.js');
const { CREW, FACT_POOLS, buildForestDialogue, buildCaveLore } = require('../src/backend/encounterDialogue.js');
const { buildQuestionView } = require('../src/public/rabbitQuestionView.js');

const sequence = ['mothkeeper:wait', 'rootwhisper:protect', 'grumblebark:listen', 'tanglebright:approach'];
const keys = ['mothkeeper', 'rootwhisper', 'grumblebark', 'tanglebright'];
const state = (foundCount, encounters = []) => ({ foundCount, forestState: { encounters } });

test('late arrivals receive their first unfinished released riddle, without skipping or exposing future days', () => {
    assert.equal(availableDailyDay(29, []), 1);
    assert.equal(availableDailyDay(29, Array.from({ length: 28 }, (_, i) => i + 1)), 29);
    assert.equal(availableDailyDay(29, Array.from({ length: 29 }, (_, i) => i + 1)), 29);
    assert.equal(availableDailyDay(0, []), null);
    assert.equal(availableDailyDay(35, Array.from({ length: 29 }, (_, i) => i + 1)), 30);
});

test('the supplied vault preserves facts, topic metadata and its learning-only boundary', () => {
    assert.equal(IMPORTED_FACTS.length, 253);
    assert.equal(TOPIC_INDEX.length, 289);
    assert.equal(WHISPER_FACTS.length, 190);
    assert.equal(IMPORTED_FACTS.filter(fact => !isWhisperEligible(fact)).length, 63);
    assert.equal(new Set(WHISPER_FACTS.map(fact => fact.id)).size, 190);
    const example = WHISPER_FACTS[0];
    for (const change of [{ eligible: false }, { lane: 'learn' }, { reviewStatus: 'unverified' }, { text: '' }, { source: { url: 'javascript:alert(1)' } }, { source: { url: 'https://user:password@example.com' } }]) {
        assert.equal(isWhisperEligible({ ...example, ...change }), false);
    }
});

test('every eligible oddity has one guardian and every supplied specialist has a crew conversation', () => {
    const assigned = Object.values(FACT_POOLS).flat().map(fact => fact.id);
    assert.equal(assigned.length, 190);
    assert.equal(new Set(assigned).size, 190);
    assert.equal(Object.values(CREW).flat().length, 17);
    for (const key of keys) assert.ok(FACT_POOLS[key].length > 0);
    assert.deepEqual(Object.values(CREW).flat().map(([name]) => name).sort(), [
        'Blaze', 'Casey', 'Dex', 'Flynn', 'Harper', 'Indi', 'Jade', 'Morgan', 'Nova',
        'Pixel', 'Posie', 'Reeve', 'Remi', 'River', 'Sable', 'Sage', 'The Alchemist'
    ].sort());
});

test('story requests cannot bypass a guardian milestone or a canonical encounter', () => {
    for (const request of [{}, { guardianKey: 'tanglebright', branch: 'fact' }, { guardianKey: 'grumblebark', branch: 'crew' }]) {
        const view = buildForestDialogue(state(19), request);
        assert.equal(view.locked, true);
        assert.equal(view.guardian, null);
        assert.deepEqual(view.choices, []);
        assert.equal(view.fact, undefined);
    }
    const view = buildForestDialogue(state(20), { guardianKey: 'tanglebright', branch: 'fact' });
    assert.equal(view.guardian.id, 'mothkeeper');
    assert.ok(FACT_POOLS.mothkeeper.some(fact => fact.id === view.fact.id));
});

test('each unlocked guardian has sourced read-only branches and one canonical next action', () => {
    for (let index = 0; index < keys.length - 1; index += 1) {
        const member = state(50, sequence.slice(0, index));
        const before = JSON.stringify(member);
        const entry = buildForestDialogue(member);
        assert.equal(entry.guardian.id, keys[index]);
        const canonical = entry.choices.filter(choice => choice.kind === 'encounter');
        assert.equal(canonical.length, 1);
        assert.equal(`${canonical[0].characterId}:${canonical[0].actionId}`, sequence[index]);
        for (const branch of ['fact', 'crew', 'guide']) {
            const view = buildForestDialogue(member, { guardianKey: keys[index], branch, cursor: 999 });
            assert.equal(view.choices.some(choice => choice.kind === 'encounter'), false);
            if (branch === 'fact') assert.match(view.fact.sourceUrl, /^https:\/\//);
        }
        assert.equal(JSON.stringify(member), before);
    }
});

test('finished guardians can be revisited without advancing or resetting progress', () => {
    const member = state(50, sequence);
    const before = JSON.stringify(member);
    for (let index = 0; index < keys.length - 1; index += 1) {
        const view = buildForestDialogue(member, { guardianKey: keys[index], branch: 'entry' });
        assert.equal(view.guardian.id, keys[index]);
        assert.equal(view.guardian.ordinal, index + 1);
        assert.equal(view.progress.current, 4);
        assert.equal(view.choices.some(choice => choice.kind === 'encounter'), false);
        assert.equal(view.locked, false);
    }
    assert.equal(JSON.stringify(member), before);
});

test('a completed conversation remains available while the next guardian is locked', () => {
    const member = state(20, sequence.slice(0, 1));
    const hub = buildForestDialogue(member);
    assert.equal(hub.nextGuardianLocked, true);
    assert.equal(hub.choices.length, 1);
    assert.equal(hub.choices[0].guardianKey, 'mothkeeper');
    assert.equal(hub.choices.some(choice => choice.kind === 'encounter'), false);
    const revisit = buildForestDialogue(member, { guardianKey: 'mothkeeper', branch: 'fact' });
    assert.equal(revisit.guardian.id, 'mothkeeper');
    assert.ok(revisit.fact);
});

test('cave lore checks eligibility and never changes a saved reward choice', () => {
    assert.throws(() => buildCaveLore(state(49)), /CAVE_LOCKED/);
    const member = { ...state(50, sequence), rewardChoice: 'checkout_code', rewardStatus: 'eligible', lootgremState: { node: 'reward', claimAuthorized: true } };
    const before = JSON.stringify(member);
    const view = buildCaveLore(member, { branch: 'fact', cursor: 0 });
    assert.ok(view.fact);
    assert.equal(view.choices.some(choice => /claim|confirm_reward/.test(choice.id)), false);
    assert.equal(JSON.stringify(member), before);
});

test('the renderer keeps citations as text and accepts only credential-free HTTPS links', () => {
    const snapshot = { mode: 'forest', question: 'A sourced oddity', choices: [{ id: 'back', action: 'encounter', label: 'Back' }], fact: { id: 'test', text: '<img src=x onerror=alert(1)>', sourceTitle: 'A source', sourceUrl: 'https://example.com/research' } };
    const view = buildQuestionView(snapshot);
    assert.equal(view.fact.text, snapshot.fact.text);
    for (const url of ['javascript:alert(1)', 'http://example.com', '//example.com', 'https://name:secret@example.com']) {
        assert.equal(buildQuestionView({ ...snapshot, fact: { ...snapshot.fact, sourceUrl: url } }).fact, null);
    }
});

test('the legacy daily junction preserves discovery binding and navigates to the character without a quiz', async () => {
    const ready = []; let options; const destinations = []; let discoveries = 0;
    const snapshot = { mode: 'forest', question: 'The riddles travel with their keepers.', choices: [{ id: 'forest', action: 'dialogue', label: 'Talk to the forest guardians' }] };
    const context = {
        $w: { onReady(fn) { ready.push(fn); } },
        authentication: { loggedIn: () => true, onLogin() {} },
        wixLocationFrontend: { to(route) { destinations.push(route); } },
        bindRabbitDiscovery() { discoveries++; },
        bindRabbitQuestionView(_w, value) { options = value; return { reload() {} }; },
        getDailyContent: async () => snapshot
    };
    const source = fs.readFileSync(path.join(__dirname, '../src/pages/Rabbit Hole Daily.i6ju2.js'), 'utf8').replace(/^import .*;\r?\n/gm, '');
    vm.runInNewContext(source, context); ready.forEach(fn => fn());
    assert.equal(discoveries, 1);
    const view = await options.load();
    assert.equal(view.mode, snapshot.mode);
    assert.equal(view.question, snapshot.question);
    assert.equal(view.choices, snapshot.choices);
    assert.equal(view.hint, 'No points are awarded at this junction.');
    assert.equal(snapshot.hint, undefined);
    await options.submit({ action: 'dialogue', choiceId: 'forest' });
    assert.deepEqual(destinations, ['/rabbit-hole-forest']);
    await assert.rejects(options.submit({ choiceId: 'answer-1' }), /INVALID_TRAIL_CHOICE/);
});
