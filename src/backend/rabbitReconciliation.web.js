import { webMethod, Permissions } from 'wix-web-module';
import { elevate } from 'wix-auth';
import wixData from 'wix-data';
import { accounts, transactions } from 'wix-loyalty.v2';
import { CLAIMS_COLLECTION, loadRewardClaim } from './rabbitClaimLedger';
import { previewClaim } from './rabbitReconciliation';

const READ = { suppressAuth: true, consistentRead: true };
const getAccount = elevate(accounts.getAccountBySecondaryId);
const queryTransactions = elevate(transactions.queryLoyaltyTransactions);

async function readAccountId(memberId) {
    const response = await getAccount({ memberId });
    const account = response?.account;
    return account?.memberId === memberId ? account._id : undefined;
}

// Two rows already disprove uniqueness. A partial or unknown page never proves it.
function evidencePage(page) {
    return { items: page.items, complete: page.hasNext() === false };
}

async function readTransactions(key) {
    const page = await queryTransactions().eq('idempotencyKey', key).limit(2).find();
    return evidencePage(page);
}

async function readTransactionClaims(id) {
    const page = await wixData.query(CLAIMS_COLLECTION).eq('transactionId', id).limit(2).find(READ);
    return evidencePage(page);
}

const readers = {
    readClaim: memberId => loadRewardClaim(wixData, memberId),
    readAccountId,
    readTransactions,
    readTransactionClaims
};

export const previewRewardReconciliation = webMethod(Permissions.Admin, async (memberId) => {
    return previewClaim(memberId, readers);
});
