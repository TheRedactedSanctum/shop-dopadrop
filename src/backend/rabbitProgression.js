import { GUARDIAN_MILESTONES, TOTAL_BUTTONS } from './rabbitContent.js';
const keys = GUARDIAN_MILESTONES.map(s => s.characterId + ':' + s.actionId);

export function completedGuardianCount(state = {}) {
    const encounters = state.forestState?.encounters || [];
    let count = 0;
    while (count < keys.length && encounters[count] === keys[count]) count++;
    return count;
}
export function unlockedButtonLimit(state = {}) {
    return GUARDIAN_MILESTONES[completedGuardianCount(state)]?.threshold ?? TOTAL_BUTTONS;
}
export function requiresGuardian(state = {}) {
    const count = completedGuardianCount(state);
    return count < 3 && Number(state.foundCount || 0) >= unlockedButtonLimit(state);
}
export function guardianDisclosed(state = {}, id) {
    const index = GUARDIAN_MILESTONES.findIndex(s => s.characterId === id);
    const completed = completedGuardianCount(state);
    return index >= 0 && (index < completed || (index === completed && Number(state.foundCount || 0) >= GUARDIAN_MILESTONES[index].threshold));
}
export function nextHuntStage(state = {}) {
    const i = completedGuardianCount(state);
    const stage = GUARDIAN_MILESTONES[i];
    if (!stage) return null;
    // The cave journey alone discloses its finale, even when all 50 marks are saved.
    if (i < 3 && guardianDisclosed(state, stage.characterId)) return { ...stage };
    return { threshold: stage.threshold, label: 'Undisclosed encounter', difficulty: stage.difficulty };
}
