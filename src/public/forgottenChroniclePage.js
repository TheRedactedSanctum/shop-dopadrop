import { getMyChronicle } from 'backend/rabbitChronicle.web';
import { currentMember, authentication } from 'wix-members-frontend';
import wixLocationFrontend from 'wix-location-frontend';

const KINDS = new Set(['cover','chapter','endings','secrets']);
const ALLOWED_ROUTES = new Set(['/','/rabbit-hole-forest','/rabbit-hole-cave']);
const SIGNED_OUT = { title: 'The Forgotten Chronicle', world: 'The Unwritten Wilds', status: 'signed-out', unlocked: false, message: 'Sign in to continue your journey.', actions: [{ id: 'sign-in', label: 'Sign in or create an account' }] };
async function getId() {
    if (!authentication.loggedIn()) return null;
    try {
        const data = await currentMember.getMember();
        return data?._id || data?.id || data?.member?._id || data?.member?.id || null;
    } catch (_) { return null; }
}

// Call from the actual UW-13 Wix page onReady after assigning #forgottenChronicleEmbed.
// The iframe's own event handler is the only bridge; no client member identity is accepted.
export function bindChronicleReader(frame) {
    let epoch = 0;
    let lastAction = null;
    const clear = () => {
        epoch += 1;
        lastAction = null;
        frame.postMessage({ type: 'CHRONICLE_CLEAR' });
    };
    authentication.onLogout(clear);
    authentication.onLogin(clear);
    frame.onMessage(async event => {
        const data = event.data;
        if (!data || typeof data !== 'object') return;
        if (data.type === 'CHRONICLE_SIGN_IN') {
            if (authentication.loggedIn()) return;
            try { await authentication.promptLogin(); } catch (_) { /* dismissal has no effects */ }
            clear();
            return;
        }
        if (data.type === 'CHRONICLE_JOURNEY' && lastAction && ALLOWED_ROUTES.has(lastAction)) {
            wixLocationFrontend.to(lastAction);
            return;
        }
        if (data.type === 'CHRONICLE_MAP') { wixLocationFrontend.to('/'); return; }
        if (data.type !== 'CHRONICLE_READ' || !Number.isSafeInteger(data.seq) || data.seq < 1 || !KINDS.has(data.kind)) return;
        const request = { kind: data.kind };
        if (data.kind === 'chapter') {
            if (typeof data.chapterId !== 'string' || data.chapterId.length > 32) return;
            request.chapterId = data.chapterId;
        }
        const ownEpoch = ++epoch;
        const before = await getId();
        let payload = SIGNED_OUT;
        if (before) {
            try { payload = await getMyChronicle(request); }
            catch (_) { payload = { title: 'The Forgotten Chronicle', world: 'The Unwritten Wilds', status: 'unavailable', unlocked: false, message: 'The Chronicle is unavailable at the moment. Your saved progress is unchanged.', actions: [] }; }
        }
        const after = await getId();
        // Ignore responses racing logout, login, a later request or another account.
        if (ownEpoch !== epoch) return;
        if (before !== after) { clear(); return; }
        const route = payload?.actions?.find(item => item.id === 'journey')?.route;
        lastAction = !payload.unlocked && ALLOWED_ROUTES.has(route) ? route : null;
        frame.postMessage({ type: 'CHRONICLE_RESULT', seq: data.seq, payload });
    });
    clear();
}
