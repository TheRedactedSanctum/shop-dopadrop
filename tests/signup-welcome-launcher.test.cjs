const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

// Execute the actual widget, popup controls and floating shell in a local DOM.
// Messages are recorded; no Wix session, network or member database is used.
function fixture(file, shellMode) {
    const native = file.includes('rabbit-native-tracker');
    const elements = new Map(), listeners = {}, sent = [], shellEvents = [];
    const doc = {
        activeElement: null,
        getElementById: id => elements.get(id),
        createElement: () => element(),
        addEventListener() {}, removeEventListener() {}
    };
    function element(id) {
        const classes = new Set(), events = {}, attributes = {};
        const node = {
            id, ownerDocument: doc, children: [], hidden: false, disabled: false, dataset: {},
            style: { display: '', setProperty(key, value) { this[key] = value; } },
            classList: { add: key => classes.add(key), remove: key => classes.delete(key), contains: key => classes.has(key) },
            setAttribute(key, value) { attributes[key] = value; }, getAttribute: key => attributes[key],
            addEventListener(type, handler) { events[type] = handler; },
            focus() { doc.activeElement = node; },
            click() { if (node.onclick) node.onclick({ detail: 0 }); else events.click?.(); },
            emit(type, event) { events[type]?.(event); },
            appendChild(child) { node.children.push(child); if (child.id) elements.set(child.id, child); },
            prepend(child) { node.children.unshift(child); },
            contains(child) { return child === node || node.children.some(item => item.contains(child)); },
            replaceChildren(...children) { node.children = children; },
            querySelectorAll: () => [], parentElement: { setAttribute() {} }
        };
        if (id) elements.set(id, node);
        return node;
    }
    doc.head = element(); doc.body = element();
    const html = read(file);
    for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) element(id);
    const cycle = 'signup-fixture-cycle';
    let shell;
    const parent = { postMessage(data) {
        sent.push(data);
        if (native && data.type === 'RABBIT_NATIVE_CLOSE') message({ type: 'RABBIT_NATIVE_RESET' });
        if (native && data.type === 'RABBIT_NATIVE_OPEN') message({ type: 'RABBIT_NATIVE_OPENED' });
        if (shell && data.type === 'RABBIT_WIDGET_SHELL_CLOSE' && data.cycle === cycle) {
            shell.frame.hidden = true;
            shell.attributeChangedCallback('rabbit-panel', null, 'closed:fixture');
        }
    } };
    const widget = vm.createContext({
        ...Object.fromEntries(elements), document: doc, parent, URLSearchParams,
        setTimeout() {},
        location: { search: shellMode ? '?shell=1&cycle=' + cycle : '' },
        window: { addEventListener(type, handler) { (listeners[type] ||= []).push(handler); } }
    });
    vm.runInContext(read('src/public/popupGems.js'), widget);
    widget.PopupGems = widget.window.PopupGems;
    vm.runInContext(read('src/public/rabbitDashboardView.js'), widget);
    widget.RabbitDashboardView = widget.window.RabbitDashboardView;
    for (const [, script] of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)) {
        if (script.trim()) vm.runInContext(script, widget);
    }
    const message = data => listeners.message.forEach(handler => handler({ source: parent, data: shellMode || native ? { ...data, cycle } : data }));
    if (native) {
        message({ type: 'RABBIT_NATIVE_INIT' });
        elements.get('g').click();
    } else if (shellMode) {
        const button = element(), frame = element();
        frame.hidden = true;
        let Shell;
        class HTMLElement {
            getAttribute(name) { return name === 'rabbit-bind' ? 'ready' : null; }
            attachShadow() { return this.shadowRoot = { querySelector: () => button }; }
            dispatchEvent(event) {
                shellEvents.push(event.type);
                if (event.type === 'rabbit-shell-open') {
                    frame.hidden = false;
                    message({ type: 'RABBIT_WIDGET_SHELL_OPEN' });
                }
            }
        }
        vm.runInNewContext(read('src/public/custom-elements/grimroot-floating-gem.js'), {
            HTMLElement, customElements: { get() {}, define(_name, constructor) { Shell = constructor; } },
            CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
            window: { addEventListener() {}, removeEventListener() {} },
            localStorage: { getItem() { return null; } }, innerWidth: 390, innerHeight: 844
        });
        shell = new Shell(); shell.frame = frame; shell.connectedCallback(); shell.open();
    } else {
        elements.get('g').click();
    }
    const welcomeControl = () => vm.runInContext('welcomeGemControl', widget);
    return { elements, doc, sent, shell, shellEvents, message, welcomeControl };
}

for (const file of ['src/public/rabbit-native-tracker.html', 'docs/rabbit-native-tracker.html']) {
    for (const escape of [false, true]) {
        test(`${file}: native welcome ${escape ? 'Escape' : 'click'} restores dashboard and allows fresh close/reopen`, () => {
            const h = fixture(file, false);
            h.message({ type: 'DOPA_SIGNUP_WELCOME' });
            assert.equal(h.elements.get('g').hidden, true);
            assert.equal(h.elements.get('p').classList.contains('open'), false);
            if (escape) h.elements.get('welcome').emit('keydown', { key: 'Escape' });
            else h.welcomeControl().close.click();
            assert.equal(h.elements.get('p').classList.contains('open'), true);
            assert.equal(h.welcomeControl().gem.hidden, false);
            assert.equal(h.doc.activeElement, h.elements.get('x'));
            assert.deepEqual(h.sent.slice(-2).map(item => item.action), ['welcome-closed', 'dashboard']);
            h.elements.get('x').click();
            assert.equal(h.elements.get('g').hidden, false);
            h.elements.get('g').click();
            assert.equal(h.elements.get('p').classList.contains('open'), true);
            assert.ok(h.sent.filter(item => item.type === 'rabbit-hole-action').every(item => ['dashboard', 'welcome-closed'].includes(item.action)));
        });
    }
}

for (const file of ['src/public/rabbit-widget.html', 'docs/rabbit-widget.html']) {
    for (const shellMode of [true, false]) {
        test(`${file}: signup minimise restores hunt access in ${shellMode ? 'floating' : 'legacy'} mode`, () => {
            const h = fixture(file, shellMode), panel = h.elements.get('p');
            assert.equal(panel.classList.contains('open'), true);
            h.message({ type: 'DOPA_SIGNUP_WELCOME' });
            assert.equal(panel.classList.contains('open'), false);
            const welcome = h.welcomeControl();
            welcome.close.click();
            assert.equal(panel.classList.contains('open'), true, 'hunt must reopen without navigation/reload');
            assert.equal(h.doc.activeElement, h.elements.get('x'));
            assert.equal(welcome.gem.hidden, false, 'welcome remains restorable');
            assert.deepEqual(h.sent.slice(-2).map(item => item.action), ['welcome-closed', 'dashboard']);
            // Restoring and minimising again must keep both controls usable.
            welcome.gem.click(); welcome.close.click();
            assert.equal(panel.classList.contains('open'), true);
            h.elements.get('x').click();
            assert.equal(panel.classList.contains('open'), false);
            if (shellMode) {
                assert.equal(h.shell.frame.hidden, true);
                assert.equal(h.shell.button.hidden, false);
                assert.equal(h.shell.button.getAttribute('aria-expanded'), 'false');
                h.shell.button.click();
            } else h.elements.get('g').click();
            assert.equal(panel.classList.contains('open'), true);
            assert.ok(h.sent.every(item => item.type !== 'rabbit-hole-action' || ['dashboard', 'welcome-closed'].includes(item.action)));
        });
        test(`${file}: Escape minimisation restores the hunt in ${shellMode ? 'floating' : 'legacy'} mode`, () => {
            const h = fixture(file, shellMode);
            h.message({ type: 'DOPA_SIGNUP_WELCOME' });
            h.elements.get('welcome').emit('keydown', { key: 'Escape' });
            assert.equal(h.elements.get('p').classList.contains('open'), true);
            assert.equal(h.welcomeControl().gem.hidden, false);
        });
    }
}

for (const floating of [true, false]) {
    test(`welcome acknowledgement and dashboard refresh preserve synthetic member records (${floating ? 'floating' : 'legacy'})`, async () => {
        const ready = [], posted = [], writes = [], seen = new Map(), handlers = {};
        const records = {
            memberA: { found: [1, 2, 3], prestige: 2, xp: 120, rewardChoice: 'points', receipts: ['fixture-receipt'] },
            memberB: { found: [1], prestige: 0, xp: 10, rewardChoice: null, receipts: [] }
        };
        const before = JSON.stringify(records);
        let listener, dashboardReads = 0;
        const legacy = { collapse() {}, onMessage(fn) { listener = fn; }, postMessage: message => posted.push(message) };
        const shell = { on(name, fn) { handlers[name] = fn; }, setAttribute() {} };
        const panel = { src: '', collapse() {}, expand() {}, onMessage(fn) { this.listener = fn; }, postMessage: message => posted.push(message) };
        const $w = id => {
            if (id === '#grimrootFloatingGem') return floating ? shell : null;
            if (id === '#grimrootPanel') return floating ? panel : null;
            if (id === '#html2') return legacy;
            return { onMessage() {} };
        };
        $w.onReady = fn => ready.push(fn);
        vm.runInNewContext(read('src/pages/masterPage.js').replace(/^import .*;\r?\n/gm, ''), {
            $w, currentRoute: () => '/test', console: { info() {} },
            local: { getItem: key => seen.get(key), setItem(key, value) { writes.push(key); seen.set(key, value); } },
            authentication: { loggedIn: async () => true, onLogin() {}, onLogout() {} },
            currentMember: { getMember: async () => ({ _id: 'fixture-member-A', _createdDate: new Date().toISOString() }) },
            getMyRabbitDashboard: async () => { dashboardReads++; return { progress: { found: records.memberA.found.length, required: 50 } }; },
            collectMyHiddenEncounter() { assert.fail('welcome must never collect or grant rewards'); }
        });
        // Run the whole widget owner callback; unrelated page layout callbacks are skipped.
        ready.find(fn => fn.toString().includes("optional('#grimrootFloatingGem')"))();
        if (floating) {
            handlers['rabbit-shell-ready'](); handlers['rabbit-shell-open']();
            const cycle = new URL(panel.src).searchParams.get('cycle');
            await panel.listener({ data: { type: 'RABBIT_WIDGET_SHELL_READY', cycle } });
            listener = event => panel.listener({ data: { ...event.data, cycle } });
        }
        const emit = action => listener({ data: { type: 'rabbit-hole-action', action } });
        await emit('dashboard');
        // The newer session guards perform additional asynchronous identity checks.
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(posted.filter(item => item.type === 'DOPA_SIGNUP_WELCOME').length, 1);
        await emit('welcome-closed');
        await emit('dashboard');
        assert.equal(posted.filter(item => item.type === 'DOPA_SIGNUP_WELCOME').length, 1);
        assert.deepEqual(writes, ['dopaSignupWelcome:fixture-member-A']);
        assert.equal(dashboardReads, 2);
        assert.equal(posted.at(-1).payload.progress.found, 3);
        assert.equal(JSON.stringify(records), before);
    });
}
