import wixLocationFrontend from 'wix-location-frontend';
import { local } from 'wix-storage-frontend';
import wixWindowFrontend from 'wix-window-frontend';
import { bindNativeTracker } from 'public/rabbitNativeTracker';
import { authentication, currentMember } from 'wix-members-frontend';
import { collectMyHiddenEncounter, getHuntState, getMyHiddenEncounters, getMyRabbitDashboard } from 'backend/rabbitHole.web';
import { bindRabbitDiscovery, currentRoute } from 'public/rabbitDiscovery';
// The non-purchasing Wix draft trail is deliberately separate from the restricted purchasing page.
$w.onReady(() => { if (currentRoute() === '/blank-1') return bindRabbitDiscovery($w); });
// Shared Shop-DopaDrop branding. Existing Wix store and member controls stay native.
$w.onReady(function () {
    // Obsolete hunt placeholders can also remain on member pages that no
    // longer own a discovery. Preserve them in the Editor, hide them live.
    for (const id of ['#rabbitDiscoveryButton', '#rabbitDiscoveryRetired1', '#rabbitDiscoveryRetired2']) {
        try {
            const retired = $w(id);
            if (typeof retired?.collapse === 'function') retired.collapse();
        } catch (_) { /* this page has no obsolete hunt control */ }
    }
    $w('#vectorImage2').src = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"32\" height=\"32\" viewBox=\"0 0 32 32\"><circle cx=\"16\" cy=\"16\" r=\"14\" fill=\"#09090d\" stroke=\"#ff37bb\" stroke-width=\"2\"/><path d=\"M18 4 8 18h7l-1 10 10-15h-7z\" fill=\"#f5ff37\"/></svg>";
    // The full-page Home embed owns the visible header. Remove both native
    // member bars at runtime so one cannot sit behind it on desktop while two
    // overlap it on mobile. The Home header exposes the single Account link.
    for (const accountId of ['#comp-m00ruy093', '#comp-mvl7duy5']) {
        try {
            const accountControl = $w(accountId);
            if (accountControl && typeof accountControl.delete === 'function') accountControl.delete();
            else if (accountControl && typeof accountControl.collapse === 'function') accountControl.collapse();
        } catch (_) { /* the native member bar is not present on this breakpoint */ }
    }
    $w('Text').forEach(element => {
        const pageNames = {
            'THE RABBIT HOLE — FOREST': 'The Grinning Wrongwoods',
            'THE RABBIT HOLE — DAILY': 'The Omens Retreat',
            'THE RABBIT HOLE — CAVE': 'The Last Ember',
            'Rabbit Hole Forest': 'The Grinning Wrongwoods',
            'Rabbit Hole Daily': 'The Omens Retreat',
            'Rabbit Hole Cave': 'The Last Ember'
        };
        if (pageNames[element.text?.trim()]) element.text = pageNames[element.text.trim()];
        const originalText = element.text || '';
        if (/(?:rabbit hole|rabbit warren)/i.test(originalText)) {
            element.text = originalText.replace(/(?:the\s+)?rabbit (?:hole|warren)/gi, 'The Grimroot Trials');
        }
        const text = (element.text || '').trim();
        if (text === 'About' || text === 'Contact') {
            const path = text === 'About' ? '/about' : '/contact';
            const url = wixLocationFrontend.baseUrl.replace(/\/$/, '') + path;
            element.html = '<p><a href="' + url + '" style="color:inherit;text-decoration:underline">' + text + '</a></p>';
            element.onClick(() => wixLocationFrontend.to(path));
        } else if (text === 'Visuelle' || text === 'Shop-DopaDrop') {
            element.text = 'Shop-DopaDrop';
            element.customClassList.add('dopa-brand');
        } else if (text.includes('© 2035 by Visuelle')) {
            element.text = '© 2026 by Shop-DopaDrop. Built on Wix Studio.';
        } else if (text.includes('Get 15% off your first purchase') || text === 'Built for your brain. Free shipping Australia-wide.') {
            element.text = 'Built for your brain. Free shipping Australia-wide on orders $60 AUD and over.';
            element.customClassList.add('dopa-announcement');
        } else if (text.includes('We ship Australia-wide. Standard shipping is free.')) {
            element.html = element.html.replace('We ship Australia-wide. Standard shipping is free.', 'We ship Australia-wide. Standard shipping is free on orders of $60 AUD or more. Orders below $60 AUD have a $7.95 AUD standard shipping charge.');
        } else if (text === 'info@mysite.com' || text === 'dylan.thorne@alchemisecollectiveptyltd.com') {
            element.html = '<p><a href="mailto:dylan.thorne@alchemisecollectiveptyltd.com" style="color:#37e8ff;text-decoration:underline;overflow-wrap:anywhere">dylan.thorne@alchemisecollectiveptyltd.com</a></p>';
        } else if ( text === '123-456-7890' || text.includes('500 Terry Francine') || text === '/') {
            element.collapse();
        } else if (/https?:\/\/(www\.)?(facebook\.com\/WixStudio|instagram\.com\/wixstudio|twitter\.com\/WixStudio|tiktok\.com\/@wix|pinterest\.com\/wixcom)/i.test(element.html || '')) {
            element.collapse();
        }
    });
});

// The shared header is the one owner of the Grimroot Trials launcher. The Home
// embed still contains the hunt, but its internal HUD is hidden so there is
// exactly one visible control.
$w.onReady(function () {
    const optional = id => { try { return $w(id); } catch (_) { return null; } };
    const shell = currentRoute() === '/' ? optional('#grimrootFloatingGemHome') : optional('#grimrootFloatingGem');
    const legacy = optional('#html2');
    const panel = currentRoute() === '/' ? optional('#grimrootPanelHome') : optional('#grimrootPanel');
    const supportsShell = shell && typeof shell.on === 'function' && typeof shell.setAttribute === 'function';
    const supportsPanel = panel && typeof panel.onMessage === 'function' && typeof panel.postMessage === 'function' && typeof panel.collapse === 'function' && typeof panel.expand === 'function';
    const supportsLegacy = legacy && typeof legacy.onMessage === 'function';
    const nativeFrame = currentRoute() === '/' ? optional('#grimrootNativeTrackerHome') : optional('#grimrootNativeTracker');
    // HtmlComponent messages work in Wix live/test runtime, but that element's
    // custom classes do not render. Apply classes through supported Section/Header.
    const nativePositioner = currentRoute() === '/' ? optional('#section13') : optional('#section3');
    const supportsNative = nativeFrame && typeof nativeFrame.onMessage === 'function' && typeof nativeFrame.postMessage === 'function';
    let nativeTracker;
    const nativeReady = Boolean(supportsShell && supportsPanel);
    if (!nativeReady && !supportsLegacy && !supportsNative) return;
    const actions = new Set(['dashboard','dashboard-next','sign-in','state','encounters','collect-encounter','enter-cave','forest','tavern','daily-clue','welcome-closed']);
    let shellReady = false, panelReady = false, shellOpen = false, shellVerified = false, awaitingDashboardAck = false;
    let openAttempt = 0, sessionEpoch = 0, activeCycle = '';
    const readIdentity = async () => {
        if (!(await authentication.loggedIn())) return null;
        const member = await currentMember.getMember();
        return typeof member?._id === 'string' && member._id ? member._id : null;
    };
    const captureSession = async () => {
        const epoch = sessionEpoch, route = currentRoute();
        const member = await readIdentity();
        return {epoch, route, member};
    };
    const sessionStillCurrent = async snapshot => {
        if (!snapshot || snapshot.epoch !== sessionEpoch || snapshot.route !== currentRoute()) return false;
        const member = await readIdentity();
        return snapshot.epoch === sessionEpoch && snapshot.route === currentRoute() && member === snapshot.member;
    };
    const panelUrl = 'https://theredactedsanctum.github.io/shop-dopadrop/rabbit-widget.html?v=grimroot-native-panel-20261228&shell=1';
    const restoreLegacy = () => { if (supportsLegacy) try { legacy.expand?.(); legacy.show?.(); } catch (_) {} };
    const postLegacy = message => { if (supportsLegacy) legacy.postMessage(message); };
    const setStatus = value => { if (nativeReady) console.info('[Grimroot bridge]', value); };
    const postShell = message => {
        if (!shellOpen || !panelReady) return;
        if (message.type === 'RABBIT_WIDGET_RESULT' && message.action === 'dashboard') {
            awaitingDashboardAck = message.ok === true && Boolean(message.payload?.progress);
            if (!awaitingDashboardAck) { shellVerified = false; restoreLegacy(); }
            setStatus(awaitingDashboardAck ? 'dashboard-sent' : 'dashboard-unavailable');
        }
        panel.postMessage({...message, cycle:activeCycle});
    };
    const closePanel = () => {
        shellOpen = false;
        awaitingDashboardAck = false;
        ++openAttempt;
        if (panelReady) try { panel.postMessage({type:'RABBIT_WIDGET_SHELL_RESET',cycle:activeCycle}); } catch (_) {}
        panelReady = false;
        activeCycle = '';
        try { panel.collapse(); panel.hide?.(); panel.src = panelUrl; } catch (_) {}
        try { shell.setAttribute('rabbit-panel','closed:'+openAttempt); } catch (_) {}
        if (!shellVerified) restoreLegacy();
        setStatus('bridge-ready');
    };
    const openPanel = () => {
        if (!shellReady || shellOpen) return;
        shellOpen = true;
        awaitingDashboardAck = false;
        const attempt = ++openAttempt;
        activeCycle = Date.now() + '-' + attempt;
        setStatus('dashboard-requested');
        panelReady = false;
        try {
            panel.src = panelUrl + '&open=1&cycle=' + activeCycle;
            panel.expand(); panel.show?.();
        } catch (_) { closePanel(); return; }
        // A failed frame never leaves an obstructing, undismissable surface.
        if (typeof setTimeout === 'function') setTimeout(() => {
            if (shellOpen && attempt === openAttempt && !panelReady) { shellVerified=false; closePanel(); }
        }, 8000);
    };
    if (supportsLegacy) {
        legacy.src = 'https://theredactedsanctum.github.io/shop-dopadrop/rabbit-widget.html?v=grimroot-whispers-20261130';
        restoreLegacy();
    }
    const rabbitWidget = {
        onMessage: handler => {
            if (supportsLegacy) legacy.onMessage(event => { if (!shellVerified && !nativeTracker?.isRendered()) return handler(event, postLegacy); });
            if (supportsNative) {
                nativeFrame.src = 'https://theredactedsanctum.github.io/shop-dopadrop/rabbit-native-tracker.html?v=oneframe-pointer-surface-20261228';
                nativeTracker = bindNativeTracker(nativeFrame, {positioner:nativePositioner,surface:currentRoute()==='/'?'home':'native',storage:local, boundingRect:()=>wixWindowFrontend.getBoundingRect(), onAction:handler, restoreLegacy, hideLegacy:()=>{try{legacy?.collapse?.()}catch(_){}}, route:currentRoute});
            }
            if (!nativeReady) return;
            try {
                // Wix's supported HtmlComponent channel is bound to this one
                // explicitly configured HTTPS frame, not arbitrary window messages.
                panel.onMessage(event => {
                    const data = event.data;
                    if (!data || typeof data !== 'object' || !shellOpen || data.cycle !== activeCycle) return;
                    if (data.type === 'RABBIT_WIDGET_SHELL_READY') {
                        panelReady = true;
                        if (shellOpen) panel.postMessage({type:'RABBIT_WIDGET_SHELL_OPEN',cycle:activeCycle});
                        return;
                    }
                    if (!shellOpen) return;
                    if (data.type === 'RABBIT_WIDGET_SHELL_CLOSE') { closePanel(); return; }
                    if (data.type === 'RABBIT_WIDGET_SHELL_RENDERED') {
                        if (!awaitingDashboardAck) return;
                        awaitingDashboardAck = false;
                        shellVerified = true;
                        setStatus('dashboard-rendered');
                        try { legacy?.collapse?.(); } catch (_) {}
                        return;
                    }
                    if (data.type !== 'rabbit-hole-action' || !actions.has(data.action)) return;
                    if (data.action === 'collect-encounter' && typeof data.day !== 'string') return;
                    const requestAttempt = openAttempt, requestCycle = activeCycle;
                    return handler({data}, message => {
                        if (shellOpen && requestAttempt === openAttempt && requestCycle === activeCycle) postShell(message);
                    });
                });
                panel.src = panelUrl;
                panel.collapse(); panel.hide?.();
                shell.on('rabbit-shell-ready', () => { shellReady=true; setStatus('bridge-ready'); });
                // Dispatched from the physical click, not a cross-frame window message.
                shell.on('rabbit-shell-open', openPanel);
                shell.customClassList?.add('dopa-grimroot-host');
                panel.customClassList?.add('dopa-grimroot-panel');
                shell.setAttribute('rabbit-bind', 'ready');
            } catch (_) { try { closePanel(); } catch (_) {} restoreLegacy(); }
        },
        postMessage: message => {
            if (nativeTracker?.isRendered()) nativeTracker.emit(message);
            else if (shellVerified && shellOpen) postShell(message);
            else postLegacy(message);
        }
    };
    let welcomeMemberId;
    const showSignupWelcome = async () => {
        const snapshot = await captureSession();
        if (!snapshot.member) return;
        const member = await currentMember.getMember();
        if (member?._id !== snapshot.member || !(await sessionStillCurrent(snapshot))) return;
        const age = Date.now() - new Date(member?._createdDate).getTime();
        if (!member?._id || !(age >= 0 && age < 10 * 60 * 1000)) return;
        if (local.getItem('dopaSignupWelcome:' + member._id)) return;
        welcomeMemberId = member._id;
        rabbitWidget.postMessage({ type: 'DOPA_SIGNUP_WELCOME' });
    };
    const checkSignupWelcome = () => showSignupWelcome().catch(() => {});
    authentication.onLogin?.(() => {
        ++sessionEpoch;
        nativeTracker?.reset();
        welcomeMemberId = undefined;
        shellVerified = false;
        awaitingDashboardAck = false;
        restoreLegacy();
        if (shellOpen) closePanel();
        postLegacy({type:'RABBIT_WIDGET_RESULT',action:'dashboard',ok:false,error:'MEMBER_LOGIN_REQUIRED'});
        checkSignupWelcome();
    });
    authentication.onLogout?.(() => {
        ++sessionEpoch;
        nativeTracker?.reset();
        welcomeMemberId = undefined;
        shellVerified = false;
        awaitingDashboardAck = false;
        restoreLegacy();
        const message = {type:'RABBIT_WIDGET_RESULT', action:'dashboard', ok:false, error:'MEMBER_LOGIN_REQUIRED'};
        postLegacy(message);
        if (shellOpen) { postShell(message); closePanel(); }
    });
    rabbitWidget.onMessage(async (event, sendReply = rabbitWidget.postMessage) => {
        const data = event.data || {};
        if (data.type !== 'rabbit-hole-action') return;
        let snapshot;
        const reply = async (ok, payload, error, action = data.action) => {
            try {
                if (!(await sessionStillCurrent(snapshot))) return;
                if (snapshot.epoch !== sessionEpoch || snapshot.route !== currentRoute() || (ok && !snapshot.member)) return;
                sendReply({type:'RABBIT_WIDGET_RESULT', action, ok, payload, error});
            } catch (_) { /* identity unavailable: fail closed */ }
        };
        try {
            if (data.action !== 'sign-in') snapshot = await captureSession();
            if (data.action === 'welcome-closed') {
                if (welcomeMemberId) local.setItem('dopaSignupWelcome:' + welcomeMemberId, 'seen');
                return;
            }
            if (data.action === 'sign-in') {
                if (!(await authentication.loggedIn())) await authentication.promptLogin();
                snapshot = await captureSession();
                if (!snapshot.member) return await reply(false, undefined, 'MEMBER_LOGIN_REQUIRED', 'dashboard');
                if (!(await sessionStillCurrent(snapshot))) return;
                await reply(true, await getMyRabbitDashboard(), undefined, 'dashboard');
                return;
            }
            if (!(await authentication.loggedIn()) || !snapshot.member) throw new Error('MEMBER_LOGIN_REQUIRED');
            if (!(await sessionStillCurrent(snapshot))) return;
            if (data.action === 'dashboard') {
                checkSignupWelcome();
                await reply(true, await getMyRabbitDashboard());
            }
            else if (data.action === 'dashboard-next') {
                const dashboard = await getMyRabbitDashboard();
                if (!(await sessionStillCurrent(snapshot))) return;
                const safePath = value => typeof value === 'string' && /^\/(?!\/)/.test(value) ? value : '/';
                const destinations = {
                    complete_guardian: dashboard.pathways?.forest,
                    enter_cave: dashboard.pathways?.cave,
                    talk_to_lootgrem: dashboard.pathways?.cave,
                    claim_checkout_code: dashboard.pathways?.cave,
                    loyalty_points_unavailable: dashboard.pathways?.cave,
                    reward_processing: dashboard.pathways?.cave,
                    reward_support_required: '/contact',
                    journey_complete: dashboard.pathways?.account
                };
                const destination = dashboard.nextAction === 'find_next_secret'
                    ? dashboard.progress?.nextPage
                    : destinations[dashboard.nextAction] || dashboard.pathways?.hunt;
                wixLocationFrontend.to(safePath(destination));
            }
            else if (data.action === 'encounters') await reply(true, await getMyHiddenEncounters(currentRoute()));
            else if (data.action === 'collect-encounter') {
                const route = currentRoute();
                await collectMyHiddenEncounter(route, data.day);
                await reply(true, await getMyHiddenEncounters(route));
            }
            else if (data.action === 'state') await reply(true, await getHuntState());
            else if (data.action === 'enter-cave') wixLocationFrontend.to('/rabbit-hole-cave');
            else if (data.action === 'forest') wixLocationFrontend.to('/rabbit-hole-forest');
            else if (data.action === 'tavern') wixLocationFrontend.to('/grimroot-tavern');
            else if (data.action === 'daily-clue') wixLocationFrontend.to('/rabbit-hole-daily');
        } catch (error) {
            if (snapshot) await reply(false, undefined, String(error?.message || error));
        }
    });
    // Relay discoveries from the Home hunt iframe to the single visible header HUD.
    try {
        const huntFrame = $w('#html3');
        huntFrame.onMessage(async event => {
            if (event.data?.type !== 'RABBIT_HOLE_RESULT') return;
            try {
                const snapshot = await captureSession();
                const attempt = openAttempt;
                if (!snapshot.member) return;
                const payload = await getHuntState();
                if (attempt !== openAttempt || !(await sessionStillCurrent(snapshot))) return;
                rabbitWidget.postMessage({type:'RABBIT_WIDGET_RESULT',action:'state',ok:true,payload});
            } catch (_) { /* authoritative current state unavailable */ }
        });
    } catch (_) { /* Home-only hunt frame is not present on other pages. */ }
});

// If a page contains a custom logout control, use Wix's member session API.
// Missing IDs are ignored so native Wix member menus continue to work normally.
$w.onReady(async function () {
    for (const id of ['#logoutButton', '#logout', '#signOut']) {
        try {
            const control = $w(id);
            if (control && typeof control.onClick === 'function') {
                control.onClick(() => authentication.logout());
            }
        } catch (_) { /* this page has no custom logout control */ }
    }
});

// Consistent native text styling without changing repeater content.
$w.onReady(function () {
    $w('Text').forEach(element => {
        element.customClassList.add('dopa-native-text');
        if (/<h[1-6][ >]/i.test(element.html || '')) {
            element.customClassList.add('dopa-neon-heading');
        }
    });
});
$w.onReady(function () {
    $w('Section').forEach(section => section.customClassList.add('dopa-page-section'));
});
