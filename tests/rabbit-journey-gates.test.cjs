const test = require('node:test');
const assert = require('node:assert/strict');
const { guardianAvailability, journeyPhase, advanceJourneyState, forestJourneyView } = require('../src/backend/rabbitJourneyGate.js');
const prelude = ['mothkeeper:wait','rootwhisper:protect','grumblebark:listen'];
const state = () => ({foundCount:50,forestState:{encounters:[...prelude],fragments:[],bonds:{}}});
test('guardian scenery is fixed by story identity, independent of device clock and timezone',()=>{
    for(const timezone of ['Australia/Sydney','America/Los_Angeles','invalid/zone',undefined]){
        for(const utc of ['2026-11-26T17:59:00Z','2026-11-27T06:00:00Z']){
            assert.deepEqual(guardianAvailability('mothkeeper',timezone,new Date(utc)),{available:true,period:'night'});
            assert.deepEqual(guardianAvailability('rootwhisper',timezone,new Date(utc)),{available:true,period:'day'});
        }
    }
});
test('completed guardians can be revisited and cave finale remains undisclosed in forest',()=>{
    const s=state();
    const guardian={guardian:{id:'rootwhisper'},choices:[{id:'protect'}]};
    assert.equal(forestJourneyView(guardian,s,{guardianKey:'rootwhisper'}),guardian);
    const trail=forestJourneyView({guardian:{id:'tanglebright'}},s,{});
    assert.equal(trail.guardian,null);
    assert.deepEqual(trail.choices.map(choice=>choice.id),['travel-tavern','revisit-mothkeeper','revisit-rootwhisper','revisit-grumblebark']);
    assert.doesNotMatch(JSON.stringify(trail),/tanglebright/i);
});
test('tavern, 50 discoveries, catacombs, lair order cannot be skipped',()=>{
    const s=state();
    assert.equal(journeyPhase(s,'cave'),'tavern-required');
    assert.throws(()=>advanceJourneyState(s,'cave','catacombs'),/LOCKED/);
    advanceJourneyState(s,'tavern','rest');
    s.foundCount=49;assert.equal(journeyPhase(s,'cave'),'discoveries-required');
    s.foundCount=50;assert.equal(journeyPhase(s,'cave'),'catacombs');
    advanceJourneyState(s,'cave','catacombs');assert.equal(journeyPhase(s,'cave'),'lair');
    s.forestState.encounters.push('tanglebright:approach');assert.equal(journeyPhase(s,'cave'),'reward');
});
test('prior completed guardians and reward progress are preserved',()=>{
    const s=state();s.forestState.encounters.push('tanglebright:approach');
    assert.equal(journeyPhase(s,'cave'),'reward');
    const early=state();early.forestState.encounters.pop();assert.equal(journeyPhase(early,'tavern'),'tavern-welcome');
    assert.equal(journeyPhase(early,'cave'),'forest');
    assert.throws(() => advanceJourneyState(early,'tavern','rest'), /LOCKED/);
});

test('soft gate registry preserves the routes and persisted markers for existing members', () => {
    const { RABBIT_SOFT_GATES } = require('../src/backend/rabbitSoftGateRegistry.js');
    assert.deepEqual(RABBIT_SOFT_GATES, {
        forest: { route: '/rabbit-hole-forest', prelude },
        tavern: { route: '/grimroot-tavern', marker: 'journey:tavern' },
        cave: { route: '/rabbit-hole-cave', requiredDiscoveries: 50, catacombsMarker: 'journey:catacombs', finale: 'tanglebright:approach' }
    });
    const returning = state();
    returning.forestState.fragments = ['journey:tavern', 'journey:catacombs'];
    assert.equal(journeyPhase(returning, 'cave'), 'lair');
});
