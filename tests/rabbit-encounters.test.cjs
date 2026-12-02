const test = require('node:test');
const assert = require('node:assert/strict');
const { encounterDay, encounterOffer, collectEncounter } = require('../src/backend/rabbitEncounters.js');

const now = new Date('2026-11-30T02:00:00Z');
const day = encounterDay(now);
const routes = ['/', '/category/hand-fidgets-spinners', '/category/weighted-deep-pressure', '/category/visual-light-stimulation', '/category/auditory-rhythm-tools', '/about', '/events'];

function memberWithTwoOffers() {
    for (let id = 1; id <= 100; id++) {
        const state = { memberId: 'test-' + id, foundCount: 49 };
        const active = routes.filter(route => encounterOffer(state, day, route));
        if (active.length >= 2) return { state, active };
    }
    throw new Error('No member with two active test locations');
}

test('whispers respect Sydney midnight and are stable by member, day and route', () => {
    assert.equal(encounterDay(new Date('2026-11-29T12:59:59Z')), '2026-11-29');
    assert.equal(encounterDay(new Date('2026-11-29T13:00:00Z')), '2026-11-30');
    const { state, active } = memberWithTwoOffers();
    const offer = encounterOffer(state, day, active[0]);
    assert.deepEqual(encounterOffer(state, day, active[0]), offer);
    assert.equal(encounterOffer({ ...state, foundCount: 0 }, day, active[0]), null);
    assert.equal(encounterOffer(state, day, '/unknown'), null);
    assert.equal(encounterOffer({ ...state, foundCount: 50 }, day, '/rabbit-hole-cave'), null);
});

test('simultaneous scene collections share one member-per-day slot and never award points', async () => {
    const { state, active } = memberWithTwoOffers();
    const records = new Map();
    const data = {
        async insert(collection, item) {
            assert.equal(collection, 'RabbitHuntEncounters');
            if (records.has(item._id)) throw Object.assign(new Error('Duplicate'), { code: 'WDE0074' });
            records.set(item._id, item);
        }
    };
    await assert.rejects(collectEncounter(data, state, active[0], '2026-11-29', now), /ENCOUNTER_NOT_AVAILABLE/);
    const results = await Promise.allSettled(active.slice(0, 2).map(route => collectEncounter(data, state, route, day, now)));
    const saved = results.find(result => result.status === 'fulfilled');
    assert.equal(saved.value.pointsAwarded, 0);
    assert.equal(records.size, 1);
    assert.match(results.find(result => result.status === 'rejected').reason.message, /ENCOUNTER_ALREADY_COLLECTED/);
});
