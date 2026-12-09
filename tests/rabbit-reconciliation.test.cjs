const test = require('node:test');
const assert = require('node:assert/strict');
const { previewClaim } = require('../src/backend/rabbitReconciliation.js');
const {
    CLAIMS_COLLECTION, existingClaimResult, lifetimeClaimantCount, loadRewardClaim
} = require('../src/backend/rabbitClaimLedger.js');

// Distinct, invented identifiers. Older reservations contain no loyalty account ID.
const memberId = '00000000-0000-4000-8000-000000000001';
const accountId = '00000000-0000-4000-8000-000000000002';
const transactionId = '00000000-0000-4000-8000-000000000003';
const otherId = '00000000-0000-4000-8000-000000000004';
const issueKey = `rabbit-hole:${memberId}`;
const pending = {
    _id: memberId, status: 'pending', choice: 'loyalty_points',
    _createdDate: '2026-12-02T10:00:00.000Z'
};
const transaction = {
    _id: transactionId,
    _createdDate: '2026-12-02T10:01:00.000Z',
    accountId,
    idempotencyKey: issueKey,
    transactionType: 'EARN',
    amount: 500,
    earnInfo: { appId: '553c79f3-5625-4f38-b14b-ef7c0d1e87df' }
};
const audit = {
    now: new Date('2026-12-02T13:00:00.000Z'),
    previewId: '00000000-0000-4000-8000-000000000005'
};

function page(...items) {
    return { items, complete: true };
}

function readers(overrides = {}) {
    return {
        async readClaim(id) {
            assert.equal(id, memberId);
            return structuredClone(pending);
        },
        async readAccountId(id) {
            assert.equal(id, memberId);
            return accountId;
        },
        async readTransactions(key) {
            assert.equal(key, issueKey);
            return page(structuredClone(transaction));
        },
        async readTransactionClaims(id) {
            assert.equal(id, transactionId);
            return page();
        },
        ...overrides
    };
}

function assertDecision(record, expected) {
    assert.ok(expected.includes(record.decision), `unexpected decision: ${record.decision}, ${record.reason}`);
    assert.equal(typeof record.reason, 'string');
    assert.ok(record.reason.length > 0);
    assert.equal(record.claimantCountDelta, 0);
    assert.equal(record.pointsToIssue, 0);
    assert.equal(record.proposedStatus, record.decision === 'review_record_award' ? 'awarded' : null);
    assert.equal(record.potentialClaimantCountDelta, record.decision === 'review_record_award' ? 1 : 0);
}

for (const status of ['pending', 'reconciliation_required']) {
    test(`a ${status} points reservation with one independently attributable earn is reviewable`, async () => {
        let claimReads = 0;
        const record = await previewClaim(memberId, readers({
            readClaim: async () => { claimReads++; return { ...pending, status }; }
        }), audit);

        assertDecision(record, ['review_record_award']);
        assert.equal(record.transactionId, transactionId);
        assert.equal(record.mode, 'preview');
        assert.equal(record.previewId, audit.previewId);
        assert.equal(record.observedAt, audit.now.toISOString());
        assert.equal(record.claimId, memberId);
        assert.equal(record.observedStatus, status);
        assert.equal(record.observedChoice, 'loyalty_points');
        assert.equal(record.reason, 'single_matching_earn');
        assert.equal(record.providerRowsObserved, 1);
        assert.equal(record.ledgerReferencesObserved, 0);
        assert.deepEqual(record.failedChecks, []);
        assert.equal(claimReads, 2);
    });
}

const earlyExits = [
    ['missing reservation', undefined, 'no_action', 'claim_missing'],
    ['already awarded', { ...pending, status: 'awarded', transactionId }, 'no_action', 'already_recorded'],
    ['issued checkout code', { ...pending, choice: 'checkout_code', status: 'code_issued' }, 'no_action', 'code_already_issued'],
    ['pending checkout code', { ...pending, choice: 'checkout_code' }, 'hold', 'checkout_requires_separate_review'],
    ['unknown reward choice', { ...pending, choice: 'other' }, 'hold', 'unknown_reward_choice'],
    ['unknown ledger status', { ...pending, status: 'failed' }, 'hold', 'unexpected_claim_state'],
    ['awarded row without receipt ID', { ...pending, status: 'awarded' }, 'hold', 'unexpected_claim_state'],
    ['different reservation returned', { ...pending, _id: otherId }, 'hold', 'claim_identity_mismatch']
];
for (const [label, row, decision, reason] of earlyExits) {
    test(`${label} never needs provider reads or a claimant count change`, async () => {
        let accountReads = 0;
        let providerReads = 0;
        const record = await previewClaim(memberId, readers({
            readClaim: async () => structuredClone(row),
            readAccountId: async () => { accountReads++; return accountId; },
            readTransactions: async () => { providerReads++; return page(transaction); }
        }), audit);
        assertDecision(record, [decision]);
        assert.equal(record.reason, reason);
        assert.equal(accountReads, 0);
        assert.equal(providerReads, 0);
    });
}

for (const [label, change] of [
    ['wrong loyalty account', { accountId: memberId }],
    ['wrong earn key', { idempotencyKey: `rabbit-hole:${otherId}` }],
    ['redemption', { transactionType: 'REDEEM' }],
    ['zero-point earn attempt', { amount: 0, transactionType: 'EARN_ATTEMPT' }],
    ['partial award', { amount: 499 }],
    ['string amount', { amount: '500' }],
    ['absent transaction ID', { _id: undefined }],
    ['blank transaction ID', { _id: '  ' }],
    ['malformed provider transaction GUID', { _id: 'not-a-wix-transaction-guid' }],
    ['wrong app', { earnInfo: { appId: otherId } }],
    ['missing earn details', { earnInfo: null }]
]) {
    test(`${label} holds the existing reservation`, async () => {
        const record = await previewClaim(memberId, readers({
            readTransactions: async () => page({ ...transaction, ...change })
        }), audit);
        assertDecision(record, ['hold']);
    });
}

for (const [label, evidence] of [
    ['zero matches', page()],
    ['unavailable page', undefined],
    ['missing items', { complete: true }],
    ['unconfirmed completeness', { items: [transaction] }],
    ['partial page with one match', { items: [transaction], complete: false }],
    ['same provider identifier returned twice', page(transaction, transaction)],
    ['two earns for one key', page(transaction, { ...transaction, _id: otherId })],
    ['one matching and one conflicting earn for one key', page(transaction, { ...transaction, accountId: otherId })]
]) {
    test(`${label} cannot establish a unique earn`, async () => {
        const record = await previewClaim(memberId, readers({
            readTransactions: async () => structuredClone(evidence)
        }), audit);
        assertDecision(record, ['hold']);
    });
}

test('the provider account cannot be inferred from the member ID when the account lookup is empty', async () => {
    const record = await previewClaim(memberId, readers({
        readAccountId: async () => undefined,
        readTransactions: async () => page({ ...transaction, accountId: memberId })
    }), audit);
    assertDecision(record, ['hold']);
});

for (const [label, ownership] of [
    ['another pending reservation', page({ ...pending, _id: otherId, transactionId })],
    ['another awarded reservation', page({ ...pending, _id: otherId, status: 'awarded', transactionId })],
    ['unknown transaction ownership', { complete: false, items: [] }]
]) {
    test(`${label} blocks reuse of the provider transaction`, async () => {
        const record = await previewClaim(memberId, readers({
            readTransactionClaims: async () => structuredClone(ownership)
        }), audit);
        assertDecision(record, ['hold']);
    });
}

test('a conflicting transaction ID on the reservation requires manual investigation', async () => {
    const record = await previewClaim(memberId, readers({
        readClaim: async () => ({ ...pending, transactionId: otherId })
    }), audit);
    assertDecision(record, ['hold']);
});

for (const failedRead of ['readClaim', 'readAccountId', 'readTransactions', 'readTransactionClaims']) {
    test(`a failed ${failedRead} holds the reservation without copying raw errors to the audit`, async () => {
        const record = await previewClaim(memberId, readers({
            [failedRead]: async () => { throw new Error('synthetic-private-error-detail'); }
        }), audit);
        assertDecision(record, ['hold']);
        assert.doesNotMatch(JSON.stringify(record), /synthetic-private-error-detail/);
    });
}

test('a reservation settled during the provider lookup cannot receive a stale proposal', async () => {
    const snapshots = [pending, { ...pending, status: 'awarded', transactionId }];
    const record = await previewClaim(memberId, readers({
        readClaim: async () => structuredClone(snapshots.shift())
    }), audit);
    assertDecision(record, ['hold', 'no_action']);
    assert.equal(snapshots.length, 0);
});

test('repeated and concurrent previews preserve the live counting formula and existing reservation lock', async () => {
    const rows = {
        RabbitHuntGlobal: [{ _id: 'global', claimantCount: 7 }],
        [CLAIMS_COLLECTION]: [
            { ...pending },
            { _id: otherId, status: 'awarded', choice: 'loyalty_points', transactionId: 'synthetic-earlier-earn' },
            { _id: 'synthetic-checkout', status: 'code_issued', choice: 'checkout_code' }
        ]
    };
    // Only query operations exist on this synthetic adapter.
    const data = {
        query(collection) {
            return {
                eq(field, value) {
                    const items = rows[collection].filter(row => row[field] === value);
                    return {
                        limit: size => ({ find: async () => ({ items: items.slice(0, size) }) }),
                        count: async () => items.length
                    };
                }
            };
        }
    };
    const original = structuredClone(rows);
    const sources = readers({
        readClaim: id => loadRewardClaim(data, id),
        readTransactionClaims: async id => page(...rows[CLAIMS_COLLECTION].filter(row => row.transactionId === id))
    });
    assert.equal(await lifetimeClaimantCount(data), 8);

    const results = await Promise.all([previewClaim(memberId, sources), previewClaim(memberId, sources)]);
    results.push(await previewClaim(memberId, sources));
    for (const record of results) assertDecision(record, ['review_record_award']);
    assert.equal(new Set(results.map(record => record.previewId)).size, results.length);

    assert.deepEqual(rows, original);
    assert.equal(await lifetimeClaimantCount(data), 8);
    const stillReserved = await loadRewardClaim(data, memberId);
    assert.throws(() => existingClaimResult(stillReserved, 'loyalty_points'), /REWARD_RECONCILIATION_REQUIRED/);
    assert.throws(() => existingClaimResult(stillReserved, 'checkout_code'), /REWARD_ALREADY_CLAIMED/);
});

test('invalid identifiers reject before a CMS or provider read', async () => {
    let reads = 0;
    const sources = readers({ readClaim: async () => { reads++; return pending; } });
    for (const id of [null, '', {}, 'a b', 'a'.repeat(129)]) {
        await assert.rejects(previewClaim(id, sources), /INVALID_RECONCILIATION_MEMBER_ID/);
    }
    assert.equal(reads, 0);
});

test('mismatch audit records list failed checks and exclude raw provider payloads', async () => {
    const record = await previewClaim(memberId, readers({
        readTransactions: async () => page({
            ...transaction,
            amount: 501,
            description: 'synthetic-private-description',
            accountId: otherId
        }),
        readClaim: async () => ({ ...pending, reviewerNotes: 'synthetic-private-notes' })
    }), audit);
    assertDecision(record, ['hold']);
    assert.equal(record.reason, 'transaction_mismatch');
    assert.deepEqual([...record.failedChecks].sort(), ['account_id', 'amount']);
    const serialized = JSON.stringify(record);
    assert.ok(!serialized.includes(otherId));
    assert.doesNotMatch(serialized, /synthetic-private/);
});

test('a prefilled matching transaction belongs only to the original reservation', async () => {
    const row = { ...pending, transactionId };
    const record = await previewClaim(memberId, readers({
        readClaim: async () => ({ ...row }),
        readTransactionClaims: async () => page({ ...row })
    }), audit);
    assertDecision(record, ['review_record_award']);
    assert.equal(record.ledgerReferencesObserved, 1);

    const missingReference = await previewClaim(memberId, readers({ readClaim: async () => ({ ...row }) }), audit);
    assertDecision(missingReference, ['hold']);
    assert.equal(missingReference.reason, 'ledger_reference_conflict');
});

test('a changed Wix row timestamp or failed reread prevents a stale candidate', async () => {
    for (const [reread, reason] of [
        [async () => ({ ...pending, _updatedDate: '2026-12-02T13:00:01Z' }), 'claim_changed_during_preview'],
        [async () => { throw Error('synthetic-private-error'); }, 'claim_recheck_unavailable']
    ]) {
        let reads = 0;
        const record = await previewClaim(memberId, readers({
            readClaim: async () => {
                reads++;
                if (reads === 2) return reread();
                return { ...pending, _updatedDate: '2026-12-02T13:00:00Z' };
            }
        }), audit);
        assertDecision(record, ['hold']);
        assert.equal(record.reason, reason);
        assert.equal(reads, 2);
    }
});

test('the provider earn must be attributable to the reservation or later', async () => {
    for (const [created, earned] of [
        [undefined, transaction._createdDate],
        ['invalid', transaction._createdDate],
        [pending._createdDate, undefined],
        [pending._createdDate, 'invalid'],
        ['1', transaction._createdDate],
        ['2026-02-30T10:00:00Z', transaction._createdDate],
        [pending._createdDate, '2026-12-02T13:00:01Z'],
        [pending._createdDate, '2026-12-02T09:59:59.999Z']
    ]) {
        const record = await previewClaim(memberId, readers({
            readClaim: async () => ({ ...pending, _createdDate: created }),
            readTransactions: async () => page({ ...transaction, _createdDate: earned })
        }), audit);
        assertDecision(record, ['hold']);
    }

    // Timestamps with the same millisecond precision can coincide on a genuine award.
    const simultaneous = await previewClaim(memberId, readers({
        readTransactions: async () => page({ ...transaction, _createdDate: new Date(pending._createdDate) })
    }), audit);
    assertDecision(simultaneous, ['review_record_award']);
});
