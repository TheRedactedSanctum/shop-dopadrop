const { previewClaim } = require('../src/backend/rabbitReconciliation.js');

// A fixed synthetic casebook. This runner accepts no site address, credentials or record input.
const cases = [
    'One matching earn after a lost response',
    'No transaction found',
    'Two earns with the same reservation key',
    'Earn belongs to a different loyalty account',
    'Earn predates the reservation',
    'Award already recorded',
    'Checkout code already issued',
    'Transaction ID already referenced by a different claim'
];
const created = '2026-12-02T10:00:00.000Z';
const earned = '2026-12-02T10:01:00.000Z';
const observed = new Date('2026-12-02T11:00:00.000Z');
const member = index => `fixture-member-${index}`;
const account = index => `00000000-0000-4000-a000-${String(index).padStart(12, '0')}`;
const receipt = index => `00000000-0000-4000-b000-${String(index).padStart(12, '0')}`;
const claims = cases.map((_, index) => ({
    _id: member(index), choice: 'loyalty_points', status: 'pending', _createdDate: created
}));
claims[5] = { ...claims[5], status: 'awarded', transactionId: receipt(5) };
claims[6] = { ...claims[6], status: 'code_issued', choice: 'checkout_code' };
const accountsByMember = new Map(claims.map((claim, index) => [claim._id, account(index)]));

function earn(memberIndex, receiptIndex = memberIndex) {
    return {
        _id: receipt(receiptIndex), _createdDate: earned, accountId: account(memberIndex),
        idempotencyKey: `rabbit-hole:${member(memberIndex)}`, amount: 500, transactionType: 'EARN',
        earnInfo: { appId: '553c79f3-5625-4f38-b14b-ef7c0d1e87df' }
    };
}
const transactions = [
    earn(0), earn(2), earn(2, 22), { ...earn(3), accountId: account(91) },
    { ...earn(4), _createdDate: '2026-12-01T10:00:00.000Z' }, earn(7, 5)
];
function page(items) {
    return { items: items.slice(0, 2), complete: items.length <= 2 };
}
const readers = {
    readClaim: id => claims.find(claim => claim._id === id),
    readAccountId: id => accountsByMember.get(id),
    readTransactions: key => page(transactions.filter(tx => tx.idempotencyKey === key)),
    readTransactionClaims: id => page(claims.filter(claim => claim.transactionId === id))
};

async function main() {
    if (process.argv.length !== 2) throw new Error('Run the fixed synthetic examples without arguments.');
    const records = [];
    for (const [index, scenario] of cases.entries()) {
        const audit = await previewClaim(member(index), readers, { now: observed, previewId: `fixture-preview-${index}` });
        records.push({ scenario, audit });
    }
    process.stdout.write(JSON.stringify({ evidenceSource: 'synthetic_offline', records }, null, 2) + '\n');
}
main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
