import wixWindowFrontend from 'wix-window-frontend';
import wixLocationFrontend from 'wix-location-frontend';
import { authentication } from 'wix-members-frontend';
import { beginButtonChallenge, findButton, getHuntState } from 'backend/rabbitHole.web';
import { recordMysteryGemPress } from 'backend/rabbitDecoy.web';
import { elementIdsForRoute, placementsForRoute } from 'public/rabbitPlacementSlots';

export function currentRoute() {
    const parts = Array.isArray(wixLocationFrontend.path)
        ? wixLocationFrontend.path.filter(Boolean)
        : [];
    // Wix excludes a dynamic/router page's prefix from location.path.
    // The placement registry and server challenges use the complete route.
    const prefix = wixLocationFrontend.prefix;
    if (prefix && parts[0] !== prefix) parts.unshift(prefix);
    const path = parts.join('/');
    return path ? `/${path}` : '/';
}

function optionalElement($w, id) {
    try { return $w(id); } catch (_) { return null; }
}

// Ambiguous gems have no genuine hunt IDs, challenge, or reward path.
// Place the two Image elements in a verified clear artwork/whitespace band in Wix.
const DECOY_ELEMENT_IDS = ['rabbitDecoyA', 'rabbitDecoyB'];
// D01–D04 belong to the four Home artwork bands. The category template shares
// two physical image elements, but each exact canonical route owns unique IDs.
const DECOY_ROUTES = Object.freeze([
    "/category/all-products",
    "/category/desk-workspace-fidgets",
    "/category/hand-fidgets-spinners",
    "/category/sensory-rings-chains-wearables",
    "/category/chew-oral-sensory",
    "/category/tactile-textured-sensory",
    "/category/weighted-deep-pressure",
    "/category/visual-light-stimulation",
    "/category/auditory-rhythm-tools",
    "/category/focus-calm-tools",
    "/category/stim-toys-squishies",
    "/category/sensory-kits-bundles",
    "/category/movement-balance",
    "/about",
    "/contact",
    "/shipping-policy",
    "/refund-policy",
    "/privacy-policy",
    "/accessibility-statement",
    "/rabbit-hole-forest",
    "/rabbit-hole-daily",
    "/blog",
    "/blank-1"
]);
export const NATIVE_DECOY_SLOTS = Object.freeze(DECOY_ROUTES.flatMap((route,index) =>
    DECOY_ELEMENT_IDS.map((elementId,offset) => Object.freeze({route,elementId,decoyId:'D'+String(5+index*2+offset).padStart(2,'0')}))));
export const decoysForRoute = route => NATIVE_DECOY_SLOTS.filter(slot => slot.route === route);
function prepareDecoys($w, route) {
    // Keep the original draft Image placements recoverable during Button conversion.
    for (const id of ['rabbitDecoyArtA','rabbitDecoyArtB']) optionalElement($w, `#${id}`)?.collapse?.();
    const routeSlots = decoysForRoute(route);
    const decoys = [];
    let visible = false;
    DECOY_ELEMENT_IDS.forEach((id, index) => {
        const image = optionalElement($w, `#${id}`);
        if (!image) return;
        image.collapse?.();
        if ('tabIndex' in image) image.tabIndex = -1;
        const slot = routeSlots[index];
        if (!slot) return;
        // Linked or unexpected elements fail closed; genuine marks never enter this binding.
        const button = image.type === '$w.Button';
        if ((!button && (image.type !== '$w.Image' || typeof image.alt !== 'string')) || image.link || typeof image.onClick !== 'function') return;
        if (button) image.label = 'Mystery discovery';
        else { image.alt = 'Mystery discovery'; if ('clickAction' in image) image.clickAction = 'none'; }
        if (image.accessibility) {
            image.accessibility.ariaLabel = 'Mystery discovery';
            if (!button) image.accessibility.role = 'button';
        }
        NATIVE_DECOY_SLOTS.forEach(other => image.customClassList?.remove(`dopa-decoy-${other.decoyId.toLowerCase()}`));
        image.customClassList?.add('dopa-discovery-decoy', `dopa-discovery-decoy-${index + 1}`, `dopa-decoy-${slot.decoyId.toLowerCase()}`);
        let timer;
        let pending = false;
        const press = async () => {
            if (!visible) return;
            clearTimeout(timer);
            image.customClassList?.add('dopa-gem-pressed');
            timer = setTimeout(() => image.customClassList?.remove('dopa-gem-pressed'), 180);
            if (pending) return;
            pending = true;
            try { if (wixWindowFrontend.viewMode === 'Site') await recordMysteryGemPress(slot.decoyId, route); }
            catch (_) { /* no visible hint, fake save, retry prompt or game mutation */ }
            finally { pending = false; }
        };
        image.onClick(press);
        // Native Wix onClick provides pointer/tap; where the element also
        // supports key events, Enter and Space use the same local press path.
        if (!button) image.onKeyPress?.(event => {
            if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
                event.preventDefault?.();
                return press();
            }
        });
        decoys.push({image,reset:()=>{clearTimeout(timer);image.customClassList?.remove('dopa-gem-pressed');}});
    });
    return visibleRealCount => {
        visible = visibleRealCount > 0 && routeSlots.length === DECOY_ELEMENT_IDS.length && decoys.length === DECOY_ELEMENT_IDS.length;
        decoys.forEach(({image,reset}) => {
            if ('tabIndex' in image) image.tabIndex = visible ? 0 : -1;
            if (visible) image.expand?.();
            else { reset(); image.collapse?.(); }
        });
    };
}

function statusElementId(elementId) {
    return elementId.replace(/^rabbitDiscovery/, 'rabbitDiscoveryStatus');
}

export async function bindRabbitDiscovery($w, options = {}) {
    for (const id of ['rabbitDiscoveryButton', 'rabbitDiscoveryRetired1', 'rabbitDiscoveryRetired2']) {
        const retired = optionalElement($w, `#${id}`);
        if (typeof retired?.collapse === 'function') retired.collapse();
    }
    const route = currentRoute();
    const placements = placementsForRoute(route);
    const updateDecoys = prepareDecoys($w, route);
    const physicalButtons = new Map(elementIdsForRoute(route).map(elementId => [
        elementId, optionalElement($w, `#${elementId}`)
    ]));
    physicalButtons.forEach(button => button?.collapse());
    if (!placements.length) return { bound: false, reason: 'NO_DISCOVERY_PLACEMENTS', route };

    const slots = placements.map(placement => ({
        ...placement,
        button: physicalButtons.get(placement.elementId),
        status: optionalElement($w, `#${statusElementId(placement.elementId)}`)
    }));
    slots.forEach(slot => {
        slot.button?.customClassList?.add('dopa-discovery', `dopa-discovery-${slot.buttonId}`);
    });
    const challenges = new Map();
    const foundIds = new Set();
    let activeButtonId = null;
    let lastState = null;
    let inFlight = false;
    let armingButtonId = null;
    let secondTapQueued = false;
    const collapseAll = () => {
        slots.forEach(slot => slot.button?.collapse());
        updateDecoys(0);
    };
    const setStatus = (slot, message) => {
        if (slot.status) slot.status.text = message;
    };
    const setLabel = (slot, label) => {
        if (slot && typeof slot.button.label === 'string') slot.button.label = label;
    };
    const setInteractive = (slot, interactive) => {
        if (!slot?.button) return;
        // Some original marks are Images, so also guard their handler and tab stop.
        if (interactive) slot.button.enable?.();
        else slot.button.disable?.();
        if ('tabIndex' in slot.button) slot.button.tabIndex = interactive ? 0 : -1;
    };
    const expose = (slot, label, ariaLabel) => {
        collapseAll();
        slots.forEach(candidate => candidate.button?.customClassList?.remove('dopa-discovery-next', 'dopa-discovery-found', 'dopa-discovery-touched'));
        slot?.button.customClassList?.add('dopa-discovery-touched');
        setInteractive(slot, true);
        setLabel(slot, label);
        if (slot?.button.accessibility && ariaLabel) slot.button.accessibility.ariaLabel = ariaLabel;
        slot?.button.expand();
        return slot;
    };
    const activate = nextState => {
        lastState = nextState;
        foundIds.clear();
        (nextState?.foundIds || []).forEach(id => foundIds.add(Number(id)));
        activeButtonId = null;
        challenges.clear();
        let visibleRealCount = 0;
        slots.forEach(slot => {
            if (!slot.button) return;
            const found = foundIds.has(slot.buttonId);
            const unlocked = found || slot.buttonId <= Number(nextState?.unlockedButtonLimit || 0);
            if (!unlocked) {
                setInteractive(slot, false);
                slot.button.collapse();
                return;
            }
            setInteractive(slot, !found);
            const next = !found && slot.buttonId === nextState?.nextButtonId && nextState.nextPage === route;
            slot.button.customClassList?.remove('dopa-discovery-next', 'dopa-discovery-found', 'dopa-discovery-touched');
            if (found) slot.button.customClassList?.add('dopa-discovery-found');
            if (next) {
                activeButtonId = slot.buttonId;
                slot.button.customClassList?.add('dopa-discovery-next');
            }
            setLabel(slot, found ? 'Grimroot mark saved' : 'A Grimroot mark');
            if (slot.button.accessibility) slot.button.accessibility.ariaLabel = found
                ? `Grimroot Trials discovery ${slot.buttonId}, already saved`
                : `Grimroot Trials discovery ${slot.buttonId}${next ? ', next in order' : ', waiting for earlier discoveries'}`;
            slot.button.expand();
            visibleRealCount += 1;
        });
        updateDecoys(visibleRealCount);
        return slots.find(slot => slot.buttonId === activeButtonId) || null;
    };

    const availableSlots = slots.filter(slot => slot.button);
    if (!availableSlots.length) {
        return { bound: false, reason: 'EDITOR_ELEMENT_MISSING', missingElementId: slots[0]?.elementId, route };
    }
    const signInSlot = () => {
        const first = availableSlots.find(slot => slot.buttonId === 1);
        collapseAll();
        return first ? expose(first, 'Sign in to enter The Grimroot Trials', 'Sign in to enter The Grimroot Trials') : null;
    };
    const retrySlot = (preferred, message) => {
        activeButtonId = null;
        challenges.clear();
        const eligible = candidate => !foundIds.has(candidate.buttonId) && (lastState ? candidate.buttonId <= Number(lastState.unlockedButtonLimit || 0) : candidate.buttonId === 1);
        const slot = preferred?.button && eligible(preferred)
            ? preferred
            : availableSlots.find(eligible);
        // A failed refresh must not turn a saved discovery into a retry button.
        if (!slot) return null;
        if (lastState) {
            availableSlots.forEach(candidate => {
                candidate.button.customClassList?.remove('dopa-discovery-next', 'dopa-discovery-touched');
                if (foundIds.has(candidate.buttonId) || candidate.buttonId <= Number(lastState.unlockedButtonLimit || 0)) candidate.button.expand();
                else candidate.button.collapse();
            });
            slot.button.customClassList?.add('dopa-discovery-touched');
            setInteractive(slot, true);
            setLabel(slot, 'Retry loading The Grimroot Trials');
        } else expose(slot, 'Retry loading The Grimroot Trials', 'Retry loading The Grimroot Trials');
        setStatus(slot, message);
        return slot;
    };
    const refresh = async () => {
        challenges.clear();
        if (!(await authentication.loggedIn())) {
            activeButtonId = null;
            foundIds.clear();
            lastState = null;
            return signInSlot();
        }
        const state = await getHuntState();
        const requiredSlot = state?.nextPage === route
            ? slots.find(slot => slot.buttonId === state.nextButtonId)
            : null;
        if (requiredSlot && !requiredSlot.button) {
            collapseAll();
            return { error: 'EDITOR_ELEMENT_MISSING', missingElementId: requiredSlot.elementId };
        }
        return activate(state);
    };

    availableSlots.forEach(slot => {
        const handleTap = async () => {
            if (foundIds.has(slot.buttonId)) return;
            if (inFlight) {
                if (armingButtonId === slot.buttonId) secondTapQueued = true;
                return;
            }
            inFlight = true;
            if (activeButtonId === slot.buttonId && !challenges.has(slot.buttonId)) armingButtonId = slot.buttonId;
            try {
                if (!(await authentication.loggedIn())) {
                    await authentication.promptLogin();
                    await refresh();
                    return;
                }
                if (activeButtonId !== slot.buttonId) {
                    await refresh();
                    setStatus(slot, foundIds.has(slot.buttonId)
                        ? 'This discovery is already saved.'
                        : 'Follow the illuminated marks in order. Open the gem for your next step.');
                    return;
                }
                const challenge = challenges.get(slot.buttonId);
                if (!challenge) {
                    const issued = await beginButtonChallenge(slot.buttonId, route);
                    challenges.set(slot.buttonId, { ...issued, readyAt: Date.now() + (issued.waitMs || 0) });
                    setLabel(slot, 'The mark stirred');
                    slot.button.customClassList?.add('dopa-discovery-touched');
                    setStatus(slot, 'The mark stirred.');
                    return;
                }
                const wait = challenge.readyAt - Date.now();
                if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
                const result = await findButton(slot.buttonId, route, challenge.token);
                challenges.delete(slot.buttonId);
                setStatus(slot, result.caveUnlocked
                    ? 'All 50 discoveries are complete. Follow the unlocked cave trail.'
                    : `Discovery ${result.found} of ${result.required} saved.`);
                const nextState = await getHuntState();
                activate(nextState);
                if (typeof options.onFound === 'function') await options.onFound(result, nextState);
            } catch (error) {
                retrySlot(slot, String(error?.message || error));
            } finally {
                const submitQueuedTap = secondTapQueued && challenges.has(slot.buttonId);
                armingButtonId = null;
                secondTapQueued = false;
                inFlight = false;
                if (submitQueuedTap) await handleTap();
            }
        };
        slot.button.onClick(handleTap);
    });

    if (typeof authentication.onLogin === 'function') authentication.onLogin(() => {
        if (!inFlight) refresh().catch(error => retrySlot(null, String(error?.message || error)));
    });

    authentication.onLogout?.(() => updateDecoys(0));

    try {
        const activeSlot = await refresh();
        if (activeSlot?.error) {
            return {
                bound: false,
                reason: activeSlot.error,
                missingElementId: activeSlot.missingElementId,
                route
            };
        }
        return { bound: true, buttonId: activeButtonId, route, refresh };
    } catch (error) {
        retrySlot(null, 'Hunt state unavailable. Your saved progress has not been changed.');
        return { bound: true, buttonId: null, route, refresh };
    }
}
