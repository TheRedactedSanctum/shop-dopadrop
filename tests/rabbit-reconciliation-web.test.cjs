const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ledger = require('../src/backend/rabbitClaimLedger.js');
const reconciliation = require('../src/backend/rabbitReconciliation.js');

const memberId = '00000000-0000-4000-8000-000000000001';
const accountId = '00000000-0000-4000-8000-000000000002';
const transactionId = '00000000-0000-4000-8000-000000000003';
const key = `rabbit-hole:${memberId}`;
const privateField = 'private-fixture@example.invalid';
const claim = {
    _id: memberId, status: 'pending', choice: 'loyalty_points',
    _createdDate: '2026-12-02T10:00:00Z', privateField
};
const transaction = {
    _id: transactionId, accountId, amount: 500, transactionType: 'EARN',
    _createdDate: '2026-12-02T10:01:00Z',
    idempotencyKey: key, earnInfo: { appId: '553c79f3-5625-4f38-b14b-ef7c0d1e87df' },
    description: 'THE GRIMROOT TRIALS — LOOTGREM treasure', privateField
};
const readOptions = { suppressAuth: true, consistentRead: true };
const webSource = fs.readFileSync(require.resolve('../src/backend/rabbitReconciliation.web.js'), 'utf8');
const permissionsManifest = require('../src/backend/permissions.json');

// Execute the actual registration and callback with an offline substitute for the Wix loader.
function loadWebMethod(modules) {
    const executable = webSource
        .replace(/^import (.+) from '([^']+)';$/gm, (_, binding, name) => {
            assert.ok(Object.hasOwn(modules, name), `Unexpected web module dependency: ${name}`);
            return `const ${binding} = modules[${JSON.stringify(name)}];`;
        })
        .replace(/export const (\w+) =/g, 'exports.$1 =');
    const exports = {};
    vm.compileFunction(executable, ['modules', 'exports'])(modules, exports);
    assert.deepEqual(Object.keys(exports), ['previewRewardReconciliation']);
    return exports.previewRewardReconciliation;
}

// Filters, limits and consistent reads are asserted independently of the synthetic rows.
function fixture({
    role = 'admin', claims = [claim], transactions = [transaction],
    owner = memberId, moreTransactions = false, moreLedgerRows = false, providerError = false
} = {}) {
    const calls = [];
    const writes = [];
    const permissions = { Admin: 'admin', SiteMember: 'member', Anyone: 'anyone' };
    function write() {
        writes.push('write attempted');
        throw new Error('Unexpected write');
    }
    function query(source, rows, more) {
        let field, value, limit;
        return {
            eq(name, match) {
                field = name;
                value = match;
                return this;
            },
            limit(size) {
                limit = size;
                return this;
            },
            async find(options) {
                calls.push({ source, field, value, limit, options });
                if (source === 'provider' && providerError) throw new Error(privateField);
                const matches = rows.filter(row => row[field] === value);
                return { items: structuredClone(matches.slice(0, limit)), hasNext: () => more || matches.length > limit };
            }
        };
    }
    function getAccountBySecondaryId(options) {
        calls.push({ source: 'account', options });
        return { account: { _id: accountId, memberId: owner, privateField } };
    }
    function queryLoyaltyTransactions() {
        return query('provider', transactions, moreTransactions);
    }
    const preview = loadWebMethod({
        'wix-web-module': {
            Permissions: permissions,
            webMethod(permission, callback) {
                assert.equal(permission, permissions.Admin);
                return async (...args) => {
                    if (role !== permission) throw new Error('ACCESS_DENIED');
                    return callback(...args);
                };
            }
        },
        'wix-data': {
            query: collection => query(collection, claims, moreLedgerRows),
            insert: write, update: write, remove: write, save: write
        },
        'wix-loyalty.v2': {
            accounts: { getAccountBySecondaryId, earnPoints: write, adjustPoints: write },
            transactions: { queryLoyaltyTransactions }
        },
        'wix-auth': { elevate: fn => {
            assert.ok([getAccountBySecondaryId, queryLoyaltyTransactions].includes(fn));
            return fn;
        } },
        './rabbitClaimLedger': ledger, './rabbitReconciliation': reconciliation
    });
    return { preview, calls, writes };
}

test('the permissions manifest explicitly restricts the named reconciliation method', () => {
    assert.deepEqual(permissionsManifest['web-methods']['rabbitReconciliation.web'], {
        previewRewardReconciliation: {
            siteOwner: { invoke: true }, siteMember: { invoke: false }, anonymous: { invoke: false }
        }
    });
});

for (const role of ['anonymous', 'member']) {
    test(`Wix Admin registration denies simulated ${role} access before any claim or provider read`, async () => {
        const { preview, calls, writes } = fixture({ role });
        await assert.rejects(preview(memberId, { role: 'admin', apply: true }), /ACCESS_DENIED/);
        assert.deepEqual(calls, []);
        assert.deepEqual(writes, []);
    });
}

test('an admin gets a review record from scoped provider and consistent ledger reads', async () => {
    const { preview, calls, writes } = fixture();
    const audit = await preview(memberId);
    assert.equal(audit.mode, 'preview');
    assert.equal(audit.decision, 'review_record_award');
    assert.equal(audit.transactionId, transactionId);
    assert.equal(audit.claimantCountDelta, 0);
    assert.equal(audit.potentialClaimantCountDelta, 1);
    assert.ok(!JSON.stringify(audit).includes(privateField));
    const ledgerReads = calls.filter(call => call.source === 'RabbitHuntClaims');
    assert.ok(ledgerReads.some(call => call.field === '_id' && call.value === memberId && call.limit === 1));
    assert.ok(ledgerReads.some(call => call.field === 'transactionId' && call.value === transactionId && call.limit === 2));
    for (const call of ledgerReads) assert.deepEqual(call.options, readOptions);
    assert.deepEqual(calls.filter(call => call.source === 'account'), [{ source: 'account', options: { memberId } }]);
    assert.deepEqual(calls.filter(call => call.source === 'provider'), [
        { source: 'provider', field: 'idempotencyKey', value: key, limit: 2, options: undefined }
    ]);
    assert.ok(calls.every(call => ['RabbitHuntClaims', 'account', 'provider'].includes(call.source)));
    assert.deepEqual(writes, []);
});

test('caller-supplied proof and apply flags cannot manufacture an award', async () => {
    const { preview, calls, writes } = fixture({ transactions: [] });
    await assert.rejects(preview({ memberId, transaction, apply: true }), /INVALID_RECONCILIATION_MEMBER_ID/);
    assert.deepEqual(calls, []);
    const audit = await preview(memberId, { memberId, role: 'admin', transaction, apply: true });
    assert.equal(audit.decision, 'hold');
    assert.equal(audit.transactionId, null);
    assert.equal(audit.claimantCountDelta, 0);
    assert.equal(audit.potentialClaimantCountDelta, 0);
    assert.ok(calls.some(call => call.source === 'provider'));
    assert.deepEqual(writes, []);
});

for (const [label, options] of [
    ['account belongs to another member', { owner: 'other-synthetic-member' }],
    ['provider result has another page', { moreTransactions: true }],
    ['ledger transaction lookup has another page', { moreLedgerRows: true }],
    ['the loyalty reader fails', { providerError: true }],
    ['another ledger record already owns the transaction', {
        claims: [claim, { _id: 'other-synthetic-member', choice: 'loyalty_points', status: 'awarded', transactionId }]
    }]
]) {
    test(`admin preview holds the reservation when ${label}`, async () => {
        const { preview, writes } = fixture(options);
        const audit = await preview(memberId);
        assert.equal(audit.decision, 'hold');
        assert.equal(audit.claimantCountDelta, 0);
        assert.equal(audit.potentialClaimantCountDelta, 0);
        assert.ok(!JSON.stringify(audit).includes(privateField));
        assert.deepEqual(writes, []);
    });
}
