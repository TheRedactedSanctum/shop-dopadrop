(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.RabbitQuestionView = api;
}(typeof window !== 'undefined' ? window : this, function () {
    const MODES = Object.freeze(['daily', 'forest', 'cave', 'tavern']);
    const ACTION_IDS = Object.freeze(['answer', 'encounter', 'dialogue']);
    const STATUS_KINDS = Object.freeze([
        'ready', 'pending', 'correct', 'incorrect', 'locked', 'completed', 'error', 'limited'
    ]);
    const IDENTIFIER = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
    const ENVIRONMENTS = Object.freeze({
        daily: 'assets/rabbit-hole/daily-tavern-v4.webp',
        tavern: 'assets/rabbit-hole/daily-tavern-v4.webp',
        forest: 'assets/rabbit-hole/forest-night-v3.webp',
        cave: 'assets/rabbit-hole/cave-environment-v4.webp'
    });
    const DAY_ENVIRONMENTS = Object.freeze({
        forest: 'assets/rabbit-hole/forest-day-v3.webp'
    });
    const GUARDIANS = Object.freeze({
        mothkeeper: ['assets/rabbit-hole/mothkeeper.webp', 'Mothkeeper, guardian of the Grimroot Trials'],
        rootwhisper: ['assets/rabbit-hole/rootwhisper-v7.webp', 'Rootwhisper, guardian of the Grimroot Trials'],
        grumblebark: ['assets/rabbit-hole/grumblebark-v2.webp', 'Grumblebark, guardian of the Grimroot Trials'],
        tanglebright: ['assets/rabbit-hole/tanglebright-v4.webp', 'Tanglebright, guardian of the Grimroot Trials']
    });

    function cleanText(value, maximum = 500) {
        return typeof value === 'string' ? value.trim().slice(0, maximum) : '';
    }

    function invalidView() {
        return { valid: false, disabled: true, choices: [] };
    }

    function cleanFact(value) {
        if (!value || typeof value !== 'object') return null;
        const text = cleanText(value.text, 1000);
        const sourceTitle = cleanText(value.sourceTitle, 200);
        const url = cleanText(value.sourceUrl, 2048);
        if (!text || !sourceTitle || !/^https:\/\//i.test(url)) return null;
        try {
            const parsed = new URL(url);
            if (parsed.username || parsed.password || !parsed.hostname) return null;
            return { id: cleanText(value.id, 64), text, sourceTitle, sourceUrl: parsed.href };
        } catch (_) { return null; }
    }

    function buildQuestionView(snapshot) {
        if (!snapshot || typeof snapshot !== 'object' || !MODES.includes(snapshot.mode)) return invalidView();
        const question = cleanText(snapshot.question, 1000);
        const statusKind = STATUS_KINDS.includes(snapshot.status?.kind) ? snapshot.status.kind : 'ready';
        const choicesMissing = !Array.isArray(snapshot.choices) || snapshot.choices.length === 0;
        if (!question || (choicesMissing && !['locked', 'completed'].includes(statusKind))) return invalidView();

        const choices = (snapshot.choices || []).map(choice => {
            const id = cleanText(choice?.id, 64);
            const label = cleanText(choice?.label, 500);
            const action = cleanText(choice?.action, 32);
            if (!IDENTIFIER.test(id) || !label || !ACTION_IDS.includes(action)) return null;
            return { id, label, action, disabled: false };
        });
        if (choices.some(choice => !choice)) return invalidView();

        const disabled = ['pending', 'locked', 'completed'].includes(statusKind);
        const current = Math.max(0, Math.floor(Number(snapshot.progress?.current) || 0));
        const total = Math.max(1, Math.floor(Number(snapshot.progress?.total) || 1));
        const meta = Array.isArray(snapshot.meta)
            ? snapshot.meta.map(value => cleanText(value, 100)).filter(Boolean).slice(0, 2)
            : [];
        const guardianKey = cleanText(snapshot.guardianKey, 64).toLowerCase();
        const guardian = snapshot.mode === 'forest' && guardianKey === 'tanglebright' ? null : GUARDIANS[guardianKey] || null;
        const environment = snapshot.mode === 'forest' && guardianKey === 'rootwhisper' ? DAY_ENVIRONMENTS.forest : ENVIRONMENTS[snapshot.mode];

        return {
            valid: true,
            mode: snapshot.mode,
            eyebrow: cleanText(snapshot.eyebrow, 160),
            progress: { current, total, percent: Math.min(100, Math.round((current / total) * 100)) },
            question,
            hint: cleanText(snapshot.hint, 1200),
            quiet: snapshot.quiet === true,
            checkpointAt: snapshot.mode === 'tavern' && typeof snapshot.checkpointAt === 'string' && Number.isFinite(Date.parse(snapshot.checkpointAt)) ? snapshot.checkpointAt : null,
            editor: snapshot.mode === 'tavern' && snapshot.editor ? { label: cleanText(snapshot.editor.label, 100), value: typeof snapshot.editor.value === 'string' ? snapshot.editor.value.slice(0, 1500) : '', revision: Math.max(0, Math.floor(Number(snapshot.editor.revision) || 0)), maxLength: 1500 } : null,
            details: snapshot.mode === 'tavern' && Array.isArray(snapshot.details) ? snapshot.details.slice(0, 60).map(item => ({ title: cleanText(item.title, 200), text: cleanText(item.text, 300) })) : [],
            fact: cleanFact(snapshot.fact),
            choices: choices.map(choice => ({ ...choice, disabled })),
            meta,
            status: { kind: statusKind, message: cleanText(snapshot.status?.message, 500) },
            artwork: {
                environment,
                environmentDay: environment,
                environmentNight: environment,
                guardian: guardian ? guardian[0] : null,
                guardianAlt: guardian ? guardian[1] : ''
            },
            disabled
        };
    }

    function normaliseRenderMessage(data) {
        if (!data || data.type !== 'RABBIT_QUESTION_RENDER' || !IDENTIFIER.test(String(data.requestId || ''))) return null;
        const payload = buildQuestionView(data.payload);
        if (!payload.valid) return null;
        return { type: 'RABBIT_QUESTION_RENDER', requestId: String(data.requestId), payload };
    }

    function normaliseActionMessage(data) {
        if (!data || data.type !== 'RABBIT_QUESTION_ACTION') return null;
        const requestId = String(data.requestId || '');
        const action = cleanText(data.action, 32);
        const choiceId = cleanText(data.choiceId, 64);
        if (!IDENTIFIER.test(requestId) || !ACTION_IDS.includes(action) || !IDENTIFIER.test(choiceId)) return null;
        if (choiceId === 'save-notes') {
            if (typeof data.value !== 'string' || data.value.length > 1500 || !Number.isSafeInteger(data.revision) || data.revision < 0) return null;
            return { type: 'RABBIT_QUESTION_ACTION', requestId, action, choiceId, value: data.value, revision: data.revision };
        }
        return { type: 'RABBIT_QUESTION_ACTION', requestId, action, choiceId };
    }

    return { ACTION_IDS, buildQuestionView, normaliseRenderMessage, normaliseActionMessage };
}));

