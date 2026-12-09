import { GUARDIAN_MILESTONES, TOTAL_BUTTONS } from './rabbitContent.js';

const [mothkeeper, rootwhisper, grumblebark, tanglebright] = GUARDIAN_MILESTONES;
const encounterKey = ({ characterId, actionId }) => `${characterId}:${actionId}`;

// Persisted markers used by the Forest, Tavern and Cave journey. Changing
// these values would invalidate existing member progress.
export const RABBIT_SOFT_GATES = Object.freeze({
    forest: Object.freeze({
        route: '/rabbit-hole-forest',
        prelude: Object.freeze([mothkeeper, rootwhisper, grumblebark].map(encounterKey))
    }),
    tavern: Object.freeze({ route: '/grimroot-tavern', marker: 'journey:tavern' }),
    cave: Object.freeze({
        route: '/rabbit-hole-cave',
        requiredDiscoveries: TOTAL_BUTTONS,
        catacombsMarker: 'journey:catacombs',
        finale: encounterKey(tanglebright)
    })
});
