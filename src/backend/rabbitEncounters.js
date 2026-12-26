import { createHash } from 'crypto';
import { guardianDisclosed } from './rabbitProgression.js';
import { journeyPhase } from './rabbitJourneyGate.js';

const COLLECTION = 'RabbitHuntEncounters';
const READ = { suppressAuth: true, consistentRead: true };
const SCENES = new Map([
    ['/', ['Kaylix', 'The Lantern That Blinked', 'A lantern pulses beneath the navigation. Kaylix asks you to wait.', 'Lantern Spark', 1]],
    ['/category/hand-fidgets-spinners', ['LOOTGREM', 'The Clicking Acorn', 'LOOTGREM rolls an acorn between two claws. It clicks in a peculiar rhythm.', 'Clicking Acorn', 1]],
    ['/category/weighted-deep-pressure', ['Rootwhisper', 'The Patient Stone', 'The roots cradle a stone that has not moved for centuries.', 'Patient Stone', 5]],
    ['/category/visual-light-stimulation', ['Kaylix', 'The Seventh Colour', 'One light in the canopy has a colour no one can name.', 'Seventh Colour', 10]],
    ['/category/auditory-rhythm-tools', ['LOOTGREM', 'The Hollow Note', 'A distant melody escapes a knothole and vanishes.', 'Hollow Note', 15]],
    ['/about', ['Rootwhisper', 'The First Promise', 'A name is carved into a living branch, but the bark is healing.', 'First Promise', 20]],
    ['/events', ['Kaylix', 'The Moonlit Invitation', 'A folded invitation appears beneath a sleeping moth.', 'Moonlit Invitation', 25]],
    ['/rabbit-hole-cave', ['LOOTGREM', 'The Last Ember', 'An ember refuses to go dark. LOOTGREM waits beside it.', 'Last Ember', 50]]
]);

const sydneyDate = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit'
});

export function encounterDay(now = new Date()) {
    const parts = Object.fromEntries(sydneyDate.formatToParts(now).map(({ type, value }) => [type, value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
}

function digest(value) {
    return createHash('sha256').update(value).digest('hex');
}

export function encounterOffer(state, day, route) {
    const scene = SCENES.get(route);
    if (!scene || state.foundCount < scene[4]) return null;
    const keeper = scene[0] === 'Kaylix' ? 'mothkeeper' : scene[0] === 'Rootwhisper' ? 'rootwhisper' : null;
    if (keeper && !guardianDisclosed(state, keeper)) return null;
    if (!keeper && journeyPhase(state, 'cave') !== 'reward') return null;
    if (route === '/rabbit-hole-cave' && !['lair', 'reward'].includes(journeyPhase(state, 'cave'))) return null;
    if (parseInt(digest(JSON.stringify([state.memberId, day, route])).slice(0, 8), 16) % 4 !== 0) return null;
    const [character, title, description, fragment] = scene;
    return { day, character, title, description, fragment };
}

export async function encounterJournal(data, memberId) {
    const result = await data.query(COLLECTION).eq('memberId', memberId)
        .descending('day').limit(30).find(READ);
    return result.items.map(({ day, title, fragment }) => ({ day, title, fragment }));
}

export async function collectEncounter(data, state, route, displayedDay, now = new Date()) {
    const day = encounterDay(now);
    const offer = encounterOffer(state, day, route);
    if (day !== displayedDay || !offer) throw new Error('ENCOUNTER_NOT_AVAILABLE');
    try {
        await data.insert(COLLECTION, {
            _id: digest(JSON.stringify([state.memberId, day])).slice(0, 32),
            memberId: state.memberId,
            ...offer
        }, { suppressAuth: true });
    } catch (error) {
        if (['WDE0074', 'WD_ITEM_ALREADY_EXISTS'].includes(error?.code)) throw new Error('ENCOUNTER_ALREADY_COLLECTED');
        throw error;
    }
    return { fragment: offer.fragment, pointsAwarded: 0 };
}
