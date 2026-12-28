import { authentication } from 'wix-members-frontend';
import wixLocationFrontend from 'wix-location-frontend';
import { getDailyContent } from 'backend/rabbitHole.web';
import { bindRabbitDiscovery } from 'public/rabbitDiscovery';
import { bindRabbitQuestionView } from 'public/rabbitQuestionBridge';

$w.onReady(() => {
    bindRabbitDiscovery($w); // Discovery 46 retains its original identity and route.
    // The old daily prompt is obsolete and overlaps the current scene on phones.
    // Preserve the native element in Studio; the accessible scene owns this copy.
    try {
        const legacyCopy = $w('#dailyMessage');
        if ((legacyCopy?.text || '').trim() === 'A new clue appears each day. No points are awarded here.') legacyCopy.collapse?.();
    } catch (_) { /* legacy native copy is optional */ }
    const presentDaily = result => ({...result, hint: [result?.hint, 'No points are awarded at this junction.'].filter(Boolean).join(' ')});
    let view;
    const initialize = () => {
    if (view) { view.reload(); return; }
    view = bindRabbitQuestionView($w, {
        load: async () => presentDaily(await getDailyContent()),
        submit: async ({ choiceId }) => {
            const routes = { forest: '/rabbit-hole-forest', tavern: '/grimroot-tavern', cave: '/rabbit-hole-cave' };
            if (!routes[choiceId]) throw new Error('INVALID_TRAIL_CHOICE');
            wixLocationFrontend.to(routes[choiceId]);
            return getDailyContent();
        },
        mapResult: presentDaily,
        mapError: () => ({ mode: 'forest', eyebrow: 'The Omens Retreat', question: 'Sign in to continue your saved trail.', choices: [], status: { kind: 'locked', message: 'Reload or sign in to reopen this junction.' } })
    });
    };
    authentication.onLogin(initialize);
    if (authentication.loggedIn()) initialize();
    else authentication.promptLogin().then(initialize).catch(() => {});
});
