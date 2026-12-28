const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = relativePath => fs.readFileSync(path.join(root, relativePath), 'utf8');

test('Home uses html3 for the hunt and does not create a second header widget', () => {
    const source = read('src/pages/Home.c1dmp.js');

    assert.doesNotMatch(source, /const view = \$w\(['"]#html1['"]\)/);
    assert.doesNotMatch(source, /\$w\(['"]#html2['"]\)/);
    assert.doesNotMatch(source, /rabbit-widget\.html/);
    assert.match(source, /const view = \$w\(['"]#html3['"]\)/);
});

test('the shared header owns the single gemstone launcher', () => {
    const source = read('src/pages/masterPage.js');

    assert.match(source, /const shell = currentRoute\(\) === '\/' \? optional\('#grimrootFloatingGemHome'\) : optional\('#grimrootFloatingGem'\)/);
    assert.match(source, /const legacy = optional\('#html2'\)/);
    assert.match(source, /legacy\?\.collapse\?\.\(\)/);
    assert.match(source, /if \(!shellVerified && !nativeTracker\?\.isRendered\(\)\) return handler\(event, postLegacy\)/);
    assert.match(source, /currentRoute\(\) === '\/' \? optional\('#grimrootNativeTrackerHome'\) : optional\('#grimrootNativeTracker'\)/);
    assert.match(source, /if \(!awaitingDashboardAck\) return/);
    assert.match(source, /data\.type === 'RABBIT_WIDGET_SHELL_RENDERED'/);
    assert.match(source, /panel\.onMessage\(/);
    assert.match(source, /shell\.on\('rabbit-shell-ready'/);
    assert.match(source, /rabbit-widget\.html\?v=/);
    assert.match(source, /legacy\.expand\?\.\(\)/);
    assert.match(source, /legacy\.show\?\.\(\)/);
    assert.doesNotMatch(source, /rabbitWidget\.collapse\(\)/);
});

test('Wix embeds use the current hosted asset cache revision', () => {
    const masterSource = read('src/pages/masterPage.js');
    const homeSource = read('src/pages/Home.c1dmp.js');

    assert.match(masterSource, /theredactedsanctum\.github\.io\/shop-dopadrop\/rabbit-widget\.html\?v=grimroot-whispers-20261130/);
    assert.match(homeSource, /theredactedsanctum\.github\.io\/shop-dopadrop\/\?v=grimroot-saved-inactive-20261127/);
});

test('the embedded Home header owns one account link and native member bars are removed', () => {
    const source = read('src/pages/masterPage.js');
    const home = read('src/public/shop-dopadrop-home-current.html');

    assert.match(source, /#comp-m00ruy093/);
    assert.match(source, /#comp-mvl7duy5/);
    assert.match(source, /accountControl\.delete\(\)/);
    assert.equal((home.match(/aria-label="Account"/g) || []).length, 1);
});

test('the Home embed suppresses its internal HUD so only the header gem is visible', () => {
    const source = read('src/public/shop-dopadrop-home-current.html');
    const servedSource = read('docs/index.html');

    assert.match(source, /\.rabbit-hud\{display:none!important\}/);
    assert.match(servedSource, /\.rabbit-hud\{display:none!important\}/);
    assert.match(source, /installRabbitHunt\(\)/);
    assert.match(servedSource, /installRabbitHunt\(\)/);
});

test('all header Rabbit Hole destinations have page controllers', () => {
    const masterPage = read('src/pages/masterPage.js');
    const destinations = [
        ['rabbit-hole-cave', 'src/pages/Rabbit Hole Cave.zoimi.js'],
        ['rabbit-hole-forest', 'src/pages/Rabbit Hole Forest.l4tqi.js'],
        ['rabbit-hole-daily', 'src/pages/Rabbit Hole Daily.i6ju2.js']
    ];

    destinations.forEach(([route, controller]) => {
        assert.match(masterPage, new RegExp(`/${route}`));
        assert.ok(fs.existsSync(path.join(root, controller)), `${controller} is missing`);
    });
});

test('the cave page cannot directly issue a live reward', () => {
    const source = read('src/pages/Rabbit Hole Cave.zoimi.js');

    assert.doesNotMatch(source, /accounts\.earnPoints|elevate\(/);
    assert.match(read('src/backend/rabbitHole.web.js'), /const REWARD_ISSUANCE_ENABLED = false/);
    assert.match(source, /chooseLootgrem\(currentNode,\s*action\.choiceId\)/);
    assert.match(source, /result\.claim\.status === 'disabled'/);
});

test('the compact widget has one complete document and one small login control', () => {
    // The served and source widgets now intentionally share byte-identical shell and whisper support.
    for (const [file, scriptCount] of [
        ['src/public/rabbit-widget.html', 4],
        ['docs/rabbit-widget.html', 4]
    ]) {
        const widget = read(file);
        assert.equal((widget.match(/<\/html>/gi) || []).length, 1, file);
        assert.equal((widget.match(/<script(?:\s|>)/gi) || []).length, scriptCount, file);
        assert.match(widget, /src="popupGems\.js/, file);
        assert.equal((widget.match(/<\/script>/gi) || []).length, scriptCount, file);
        assert.equal((widget.match(/id=["']login["']/g) || []).length, 1, file);
        assert.match(widget, /class="login"/, file);
        assert.match(widget, /\.login\{[^}]*font-size:10px/, file);
        assert.match(widget, /document\.getElementById\('login'\)\.onclick=\(\)=>send\('sign-in'\)/, file);
    }
});

test('the compact widget cannot reset hunt progress and exposes dialog state', () => {
    const widget = read('src/public/rabbit-widget.html');
    const masterPage = read('src/pages/masterPage.js');

    assert.doesNotMatch(widget, /reset-test/);
    assert.doesNotMatch(masterPage, /resetHuntState/);
    assert.match(widget, /aria-controls="p"/);
    assert.match(widget, /aria-expanded="false"/);
    assert.match(widget, /role="dialog"/);
    assert.match(widget, /e\.key==='Escape'/);
    assert.match(widget, /id="c" type="button" disabled/);
    assert.match(widget, /c\.disabled=view\.percent<100/);
    assert.match(widget, /c\.disabled=!message\.payload\.caveUnlocked/);
    assert.match(widget, /e\.source!==parent/);
    assert.match(widget, /e\.key==='Tab'/);
    assert.match(widget, /button:not\(:disabled\)/);

    const homePage = read('src/pages/Home.c1dmp.js');
    const homeEmbed = read('src/public/shop-dopadrop-home-current.html');
    assert.doesNotMatch(homePage, /resetHuntState/);
    assert.doesNotMatch(homeEmbed, /rabbitRequest\('reset'\)/);
    assert.doesNotMatch(homeEmbed, /id="rabbitReset"/);

    const servedHome = read('docs/index.html');
    assert.doesNotMatch(servedHome, /rabbitRequest\('reset'\)/);
    assert.doesNotMatch(servedHome, /id="rabbitReset"/);

    const backend = read('src/backend/rabbitHole.web.js');
    assert.doesNotMatch(backend, /export const resetHuntState/);
});

test('the single gem requests and renders the allowlisted member dashboard', () => {
    const view = read('src/public/rabbitDashboardView.js');
    const servedView = read('docs/rabbitDashboardView.js');
    const masterPage = read('src/pages/masterPage.js');

    assert.equal(servedView, view);
    for (const file of ['src/public/rabbit-widget.html', 'docs/rabbit-widget.html']) {
        const widget = read(file);
        assert.match(widget, /rabbitDashboardView\.js/, file);
        assert.match(widget, /id="dashboard"/, file);
        assert.match(widget, /send\('dashboard'\)/, file);
        assert.match(widget, /send\('dashboard-next'\)/, file);
        assert.doesNotMatch(widget, /innerHTML\s*=/, file);
    }
    assert.match(masterPage, /getMyRabbitDashboard/);
    assert.match(masterPage, /data\.action === 'dashboard'/);
    assert.match(masterPage, /data\.action === 'dashboard-next'/);
});

test('the gem clears prior member data when the dashboard becomes signed out', () => {
    for (const file of ['src/public/rabbit-widget.html', 'docs/rabbit-widget.html']) {
        const widget = read(file);
        assert.match(widget, /const clearDashboard=/, file);
        assert.match(widget, /if\(!view\.signedIn\)\{clearDashboard\(\);/, file);
        assert.match(widget, /text\(xp,'0 XP'\)/, file);
        assert.match(widget, /text\(count,'0 \/ 50'\)/, file);
        assert.match(widget, /text\(forest,'0 encounters'\)/, file);
        assert.match(widget, /text\(daily,'0 \/ 0'\)/, file);
        assert.match(widget, /text\(reward,'Treasure locked'\)/, file);
        assert.match(widget, /bar\.style\.width='0%'/, file);
    }
});

test('the member dashboard renders when window.status is the browser status string', () => {
    const widget = read('src/public/rabbit-widget.html');
    const inlineScripts = [...widget.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
    const script = inlineScripts.find(([, body]) => body.includes('renderDashboard'))[1];
    const listeners = {};
    const makeClassList = initial => {
        const values = new Set(initial);
        return {
            add: value => values.add(value),
            remove: value => values.delete(value),
            contains: value => values.has(value)
        };
    };
    const makeElement = (...classes) => ({
        classList: makeClassList(classes),
        setAttribute() {},
        focus() {},
        querySelectorAll() { return []; },
        addEventListener() {},
        parentElement: { setAttribute() {} },
        style: {},
        textContent: '',
        disabled: false,
        title: ''
    });
    const elements = Object.fromEntries(
        ['g', 'p', 'x', 'login', 'xp', 'count', 'forest', 'daily', 'reward', 'n', 'bar', 'c', 'f', 'd', 'dashboard', 'rank', 'identity', 'badges', 'status', 'welcome', 'closeWelcome', 'tavern']
            .map(id => [id, makeElement(...(id === 'dashboard' ? ['dashboard', 'loading'] : []))])
    );
    const parent = { postMessage() {} };
    const context = {
        ...elements,
        status: '',
        URLSearchParams, location: {search:''},
        parent,
        document: {
            activeElement: null,
            addEventListener() {},
            getElementById: id => elements[id]
        },
        window: {
            addEventListener: (type, listener) => { listeners[type] = listener; }
        },
        RabbitDashboardView: {
            buildDashboardView: snapshot => snapshot ? ({
                signedIn: true,
                rank: 'Trail Starter',
                identity: 'Dylan',
                xp: '10 XP',
                progress: '2 / 50',
                forest: '1 encounter',
                daily: '1 / 30',
                reward: 'Treasure locked',
                primary: { label: 'Continue the hunt' },
                percent: 4
            }) : ({ signedIn: false })
        }
    };

    vm.runInNewContext(script, context);
    listeners.message({
        source: parent,
        data: { type: 'RABBIT_WIDGET_RESULT', action: 'dashboard', ok: true, payload: {} }
    });

    assert.equal(elements.dashboard.classList.contains('loading'), false);
    assert.equal(elements.status.textContent, 'DopaHQ ready.');
    assert.equal(elements.rank.textContent, 'Trail Starter');
    assert.equal(elements.login.hidden, true);
    listeners.message({
        source: parent,
        data: { type: 'RABBIT_WIDGET_RESULT', action: 'dashboard', ok: false, error: 'MEMBER_LOGIN_REQUIRED' }
    });
    assert.equal(elements.login.hidden, false);
});

test('source and served mobile decoration bands clip transformed artwork', () => {
    const source = read('src/public/shop-dopadrop-home-current.html');
    const servedSource = read('docs/index.html');

    assert.match(source, /\.art-sprinkles\{[^}]*overflow:hidden/);
    assert.match(servedSource, /\.art-sprinkles\{[^}]*overflow:hidden/);
});

test('homepage discoveries remain reliable 44px touch targets on mobile', () => {
    const source = read('src/public/shop-dopadrop-home-current.html');
    const servedSource = read('docs/index.html');

    for (const html of [source, servedSource]) {
        assert.match(html, /\.rabbit-secret\{[^}]*touch-action:manipulation/);
        assert.match(html, /@media\(max-width:600px\)\{\.rabbit-secret\{[^}]*min-width:44px[^}]*min-height:44px/);
    }
});

test('saved homepage marks stay visible but ignore pointer and keyboard activation until fresh state enables them', async () => {
    const html = read('src/public/shop-dopadrop-home-current.html');
    assert.equal(read('docs/index.html'), html);
    assert.match(html, /\.rabbit-secret\.rabbit-found\{[^}]*pointer-events:none!important/);
    const nodes = [1, 2, 3, 4].map(id => {
        const classes = new Set();
        return {
            dataset: { rabbitId: String(id) },
            attributes: {}, handlers: {}, hidden: false, tabIndex: 0,
            parentElement: { removeAttribute() {} },
            classList: {
                add(name) { classes.add(name); },
                toggle(name, active) { active ? classes.add(name) : classes.delete(name); },
                contains(name) { return classes.has(name); }
            },
            setAttribute(name, value) { this.attributes[name] = String(value); },
            addEventListener(name, handler) { this.handlers[name] = handler; }
        };
    });
    const controls = Object.fromEntries(['rabbitCount', 'rabbitSignIn', 'rabbitCave', 'rabbitForest', 'rabbitDaily']
        .map(id => [id, {}]));
    const requests = [];
    const decoys = Array.from({ length: 4 }, (_,i) => ({ hidden: true, dataset:{rabbitDecoyId:'D0'+(i+1)}, querySelector(){return {addEventListener(){}}} }));
    const context = vm.createContext({
        rabbitState: { foundIds: [], found: 0, required: 50, caveUnlocked: false },
        rabbitChallenge: null,
        document: {
            querySelectorAll: selector => (selector === '.rabbit-secret' || selector === '[data-rabbit-id]') ? nodes : selector === '.home-decoy-band[data-rabbit-decoy-id]' ? decoys : [],
            getElementById: id => controls[id],
            body: { append() {} }
        },
        el: () => ({ querySelector: () => ({}) }),
        rabbitRequest: async action => {
            requests.push(action);
            if (action !== 'state') throw Error('Saved marks must not request a challenge or claim');
            return { foundIds: [1], found: 1, required: 50, nextButtonId: 2, caveUnlocked: false };
        },
        rabbitToast() { throw Error('Saved marks must not display another interaction'); },
        send() { throw Error('Saved marks must not prompt login'); },
        enterRabbitCave() {}, showForest() {}, showDaily() {},
        console, Date, setTimeout
    });
    const interactions = html.slice(html.indexOf('function updateRabbitHud(){'), html.indexOf('function showDialogue(result)'));
    const installation = html.slice(html.indexOf('function installRabbitHunt(){'), html.indexOf('function installStandaloneGem(){'));
    vm.runInContext(interactions + '\n' + installation, context);
    context.installRabbitHunt();
    await new Promise(resolve => setImmediate(resolve));

    const saved = nodes[0];
    assert.equal(saved.attributes['aria-disabled'], 'true');
    assert.equal(saved.tabIndex, -1);
    assert.equal(saved.classList.contains('rabbit-found'), true);
    assert.equal(nodes.every(node => !node.hidden), true);
    assert.equal(decoys.every(node => !node.hidden), true);
    assert.equal(nodes[1].attributes['aria-disabled'], 'false');
    assert.equal(nodes[1].tabIndex, 0);
    await saved.handlers.click();
    let prevented = 0;
    for (const key of ['Enter', ' ']) saved.handlers.keydown({ key, preventDefault() { prevented++; } });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(prevented, 2);
    assert.deepEqual(requests, ['state']);

    // A new authoritative run snapshot restores only marks it reports as unfinished.
    context.rabbitState = { ...context.rabbitState, foundIds: [], found: 0, nextButtonId: 1 };
    context.updateRabbitHud();
    assert.equal(saved.attributes['aria-disabled'], 'false');
    assert.equal(saved.tabIndex, 0);
    assert.equal(saved.classList.contains('rabbit-found'), false);

    context.rabbitState = { ...context.rabbitState, memberReady: false };
    context.updateRabbitHud();
    assert.equal(saved.attributes['aria-disabled'], 'false', 'the first mark retains its signup entry point');
    assert.equal(nodes[1].attributes['aria-disabled'], 'true');
    assert.equal(nodes[1].tabIndex, -1);
    assert.equal(nodes.every(node => !node.hidden), true);
    assert.equal(decoys.every(node => node.hidden), true);
});

test('homepage discovery bands stay above decorative and text layers without leaving their bands', () => {
    const source = read('src/public/shop-dopadrop-home-current.html');
    const servedSource = read('docs/index.html');

    for (const html of [source, servedSource]) {
        assert.match(html, /\.art-sprinkles\{[^}]*overflow:hidden[^}]*isolation:isolate[^}]*z-index:2/);
        assert.match(html, /\.rabbit-secret\{[^}]*z-index:3/);
    }
});

test('homepage discoveries occupy four explicit canonical section bands', () => {
    for (const relativePath of ['src/public/shop-dopadrop-home-current.html', 'docs/index.html']) {
        const html = read(relativePath);
        const expectedSections = [
            ['top', 1],
            ['products', 2],
            ['collections', 3],
            ['about', 4]
        ];
        for (const [sectionId, rabbitId] of expectedSections) {
            const section = html.match(new RegExp(`<section[^>]*id="${sectionId}"[\\s\\S]*?<\\/section>`))?.[0] || '';
            assert.match(section, new RegExp(`data-rabbit-id="${rabbitId}"`), `${relativePath} is missing discovery ${rabbitId} in ${sectionId}`);
        }
        for (let rabbitId = 1; rabbitId <= 4; rabbitId += 1) {
            assert.equal((html.match(new RegExp(`data-rabbit-id="${rabbitId}"`, 'g')) || []).length, 1);
        }
        assert.match(html, /querySelectorAll\('\[data-rabbit-id\]'\)/);
        assert.doesNotMatch(html, /querySelectorAll\('\.art-sprinkles \.float-piece'\)\]\.slice\(0,4\)/);
    }
});

test('storefront route buttons have real destinations outside the Wix iframe', () => {
    const source = read('src/public/shop-dopadrop-home-current.html');
    const servedSource = read('docs/index.html');

    for (const html of [source, servedSource]) {
        assert.match(html, /const STOREFRONT_ORIGIN='https:\/\/www\.shop--dopadrop\.com\.au'/);
        assert.match(html, /a\.href=storefrontHref\(route\)/);
        assert.match(html, /if\(window\.parent===window\)return true/);
        assert.match(html, /send\(\{type:'SHOP_DOPA_NAVIGATE',path:route\}\)/);
    }
});

test('the embedded Account control opens Wix login instead of navigating to a dead public profile URL', () => {
    const source = read('src/public/shop-dopadrop-home-current.html');
    const servedSource = read('docs/index.html');

    for (const html of [source, servedSource]) {
        assert.match(html, /route==='\/profile\/my\/profile'/);
        assert.match(html, /a\.href=storefrontHref\('\/account-settings'\)/);
        assert.match(html, /send\(\{type:'RABBIT_LOGIN_REQUEST',intent:'account'\}\)/);
        assert.match(html, /send\(\{type:'RABBIT_LOGIN_REQUEST'\}\)/);
    }
});

test('the standalone homepage mounts the gem while the Wix hunt iframe leaves it to the shared header', () => {
    const source = read('src/public/shop-dopadrop-home-current.html');
    const servedSource = read('docs/index.html');

    for (const html of [source, servedSource]) {
        assert.match(html, /if\(window\.parent!==window\)return/);
        assert.match(html, /iframe\.src='rabbit-widget\.html'/);
        assert.match(html, /iframe\.title='Grimroot Trials member dashboard'/);
        assert.match(html, /iframe\.className='standalone-gem'/);
    }
});

test('the shared Rabbit question renderer owns one safe responsive choice surface', () => {
    const source = read('src/public/rabbit-question.html');
    const servedSource = read('docs/rabbit-question.html');

    assert.equal(servedSource, source);
    assert.equal((source.match(/<!doctype html>/gi) || []).length, 1);
    assert.equal((source.match(/<\/html>/gi) || []).length, 1);
    assert.equal((source.match(/role="radiogroup"/g) || []).length, 1);
    assert.doesNotMatch(source, /innerHTML\s*=/);
    assert.match(source, /event\.source\s*!==\s*parent/);
    assert.match(source, /grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    assert.match(source, /\.choice:last-child:nth-child\(odd\)\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/s);
    assert.match(source, /min-height:\s*48px/);
    assert.match(source, /:focus-visible\s*\{[^}]*outline:\s*3px solid #f5ff37/s);
    assert.match(source, /@media\s*\(max-width:\s*600px\)/);
    assert.match(source, /@media\s*\(max-width:\s*600px\)[\s\S]*grid-template-columns:\s*1fr/);
    assert.match(source, /@media\s*\(max-width:\s*600px\)[\s\S]*border-left:\s*4px solid/);
    assert.match(source, /id="environment"/);
    assert.match(source, /id="guardian"/);
    assert.match(source, /showScene\(view\.artwork\)/);
    assert.match(source, /artwork\.guardian/);
    assert.match(source, /scene\.classList\.toggle\('has-guardian',Boolean\(artwork\.guardian\)\)/);
    assert.match(source, /prefers-reduced-motion/);

    for (const state of ['ready', 'pending', 'correct', 'incorrect', 'locked', 'completed', 'error', 'limited']) {
        assert.match(source, new RegExp(`data-state="${state}"|state-${state}`));
    }

    assert.match(source, /if\s*\(pending\)\s*return/);
    assert.doesNotMatch(source, /claimReward|resetHuntState|memberId|rewardChoice/);
});

test('shared question assets preserve served parity and reward reset safeguards', () => {
    assert.equal(read('docs/rabbit-question.html'), read('src/public/rabbit-question.html'));
    assert.equal(read('docs/rabbitQuestionView.js'), read('src/public/rabbitQuestionView.js'));
    for (const file of ['daily-tavern-v4.webp', 'forest-day-v3.webp', 'forest-night-v3.webp', 'cave-environment-v4.webp', 'mothkeeper.webp', 'rootwhisper-v7.webp', 'grumblebark-v2.webp', 'tanglebright-v4.webp']) {
        assert.deepEqual(
            fs.readFileSync(path.join(root, 'docs/assets/rabbit-hole', file)),
            fs.readFileSync(path.join(root, 'src/public/assets/rabbit-hole', file))
        );
    }

    const backend = read('src/backend/rabbitHole.web.js');
    const pages = [
        read('src/pages/Rabbit Hole Daily.i6ju2.js'),
        read('src/pages/Rabbit Hole Forest.l4tqi.js'),
        read('src/pages/Rabbit Hole Cave.zoimi.js')
    ].join('\n');
    assert.match(backend, /const REWARD_ISSUANCE_ENABLED = false/);
    assert.doesNotMatch(backend, /export const resetHuntState/);
    assert.doesNotMatch(pages, /accounts\.earnPoints|resetHuntState/);
});


test('the gem collects the displayed Sydney day and renders the saved journal without markup', () => {
    const html = read('src/public/rabbit-widget.html');
    const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(([, body]) => body.includes('Fragment saved to your whisper journal.'))[1];
    const elements = new Map();
    let click;
    let message;
    const sent = [];
    const parent = { postMessage: data => sent.push(data) };
    const document = {
        getElementById(id) {
            if (!elements.has(id)) elements.set(id, {
                addEventListener: (_event, handler) => { click = handler; },
                replaceChildren(...children) { this.children = children; }
            });
            return elements.get(id);
        },
        createElement: () => ({})
    };
    const window = { addEventListener: (_event, handler) => { message = handler; } };
    vm.runInNewContext(script, { document, window, parent, shellMode:false, sendToHost: message => parent.postMessage(message, '*') });
    const reply = (action, payload, ok = true) => message({ source: parent, data: { type: 'RABBIT_WIDGET_RESULT', action, ok, payload } });
    const day = '2026-11-30';
    reply('encounters', { offer: { day, title: 'The Lantern That Blinked', character: 'Kaylix', description: 'A tiny light waits.' }, journal: [] });
    assert.equal(elements.get('whisper').hidden, false);
    click();
    assert.equal(sent[0].day, day);
    assert.equal(sent[0].action, 'collect-encounter');
    reply('collect-encounter', { offer: null, journal: [{ day, fragment: 'Lantern Spark' }] });
    assert.equal(elements.get('whisper').hidden, true);
    assert.equal(elements.get('encounters').hidden, false);
    assert.equal(elements.get('encounterJournal').children[0].textContent, day + ' · Lantern Spark');
    reply('dashboard', null, false);
    assert.equal(elements.get('encounters').hidden, true);
    assert.equal(elements.get('encounterJournal').children.length, 0);
});
