import { randomBytes } from 'crypto';
import { REWARD_POINTS } from './rabbitContent.js';
import { GRIMROOT_LOYALTY_APP_ID, rewardIdempotencyKey } from './rabbitReward.js';

const REVIEWABLE = ['pending', 'reconciliation_required'];
const STATUSES = [...REVIEWABLE, 'awarded', 'code_issued', 'prestiged'];
const CHOICES = ['loyalty_points', 'checkout_code', 'prestige'];

function validId(value) {
    return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

function providerGuid(value) {
    return typeof value === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value);
}

function timestamp(value) {
    if (value == null) return null;
    if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString() : 'invalid';
    if (typeof value !== 'string') return 'invalid';
    const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,3}))?Z$/.exec(value);
    if (!match) return 'invalid';
    const canonical = `${match[1]}.${(match[2] || '').padEnd(3, '0')}Z`;
    const date = new Date(canonical);
    return Number.isFinite(date.getTime()) && date.toISOString() === canonical ? canonical : 'invalid';
}

function completePage(page) {
    return page?.complete === true && Array.isArray(page.items);
}

function transactionMismatches(transaction, key, accountId) {
    const failed = [];
    if (!providerGuid(transaction?._id)) failed.push('transaction_id');
    if (transaction?.accountId !== accountId) failed.push('account_id');
    if (transaction?.idempotencyKey !== key) failed.push('idempotency_key');
    if (transaction?.transactionType !== 'EARN') failed.push('transaction_type');
    if (transaction?.amount !== REWARD_POINTS) failed.push('amount');
    if (transaction?.earnInfo?.appId !== GRIMROOT_LOYALTY_APP_ID) failed.push('earn_app_id');
    return failed;
}

// The web method supplies the readers. Neither evidence nor audit metadata comes from its caller.
export async function previewClaim(memberId, readers, context = {}) {
    if (!validId(memberId)) throw new Error('INVALID_RECONCILIATION_MEMBER_ID');
    const audit = {
        schemaVersion: 1,
        mode: 'preview',
        previewId: context.previewId ?? randomBytes(16).toString('hex'),
        observedAt: (context.now ?? new Date()).toISOString(),
        claimId: memberId,
        observedStatus: null,
        observedChoice: null,
        claimCreatedAt: null,
        claimUpdatedAt: null,
        transactionId: null,
        transactionCreatedAt: null,
        providerRowsObserved: null,
        ledgerReferencesObserved: null,
        failedChecks: [],
        claimantCountDelta: 0,
        pointsToIssue: 0
    };
    function result(decision, reason) {
        const candidate = decision === 'review_record_award';
        return {
            ...audit, decision, reason,
            proposedStatus: candidate ? 'awarded' : null,
            potentialClaimantCountDelta: candidate ? 1 : 0
        };
    }
    const hold = reason => result('hold', reason);

    let readFailure = 'claim_read_unavailable';
    try {
        const claim = await readers.readClaim(memberId);
        if (claim == null) return result('no_action', 'claim_missing');
        if (claim._id !== memberId) return hold('claim_identity_mismatch');
        audit.observedStatus = STATUSES.includes(claim.status) ? claim.status : 'unknown';
        audit.observedChoice = CHOICES.includes(claim.choice) ? claim.choice : 'unknown';
        audit.claimCreatedAt = timestamp(claim._createdDate);
        audit.claimUpdatedAt = timestamp(claim._updatedDate);
        const recordedId = claim.transactionId ?? null;
        if ((recordedId !== null && !validId(recordedId)) || audit.claimUpdatedAt === 'invalid') {
            return hold('invalid_claim_fields');
        }
        if (claim.choice === 'prestige') return hold('prestige_requires_receipt_review');
        if (claim.status === 'code_issued' && claim.choice === 'checkout_code' && recordedId === null) {
            return result('no_action', 'code_already_issued');
        }
        if (claim.status === 'awarded' && claim.choice === 'loyalty_points' && recordedId !== null) {
            audit.transactionId = recordedId;
            return result('no_action', 'already_recorded');
        }
        if (!REVIEWABLE.includes(claim.status)) return hold('unexpected_claim_state');
        if (claim.choice === 'checkout_code') return hold('checkout_requires_separate_review');
        if (claim.choice !== 'loyalty_points') return hold('unknown_reward_choice');
        if (!audit.claimCreatedAt || audit.claimCreatedAt === 'invalid') return hold('reservation_time_unverified');

        readFailure = 'account_lookup_unavailable';
        const accountId = await readers.readAccountId(memberId);
        if (!providerGuid(accountId)) return hold('account_binding_unverified');

        const key = rewardIdempotencyKey(memberId);
        readFailure = 'transaction_lookup_unavailable';
        const provider = await readers.readTransactions(key);
        audit.providerRowsObserved = Array.isArray(provider?.items) ? provider.items.length : null;
        if (!completePage(provider)) return hold('incomplete_provider_evidence');
        if (provider.items.length === 0) return hold('no_matching_transaction');
        if (provider.items.length !== 1) return hold('multiple_provider_transactions');
        const transaction = provider.items[0];
        audit.failedChecks = transactionMismatches(transaction, key, accountId);
        if (audit.failedChecks.length) return hold('transaction_mismatch');
        audit.transactionCreatedAt = timestamp(transaction._createdDate);
        if (!audit.transactionCreatedAt || audit.transactionCreatedAt === 'invalid') return hold('earn_time_unverified');
        if (Date.parse(audit.transactionCreatedAt) < Date.parse(audit.claimCreatedAt)) return hold('earn_predates_reservation');
        if (Date.parse(audit.transactionCreatedAt) > Date.parse(audit.observedAt)) return hold('earn_after_preview_start');
        const transactionId = transaction._id;
        if (recordedId !== null && recordedId !== transactionId) return hold('claim_transaction_conflict');

        readFailure = 'ledger_reference_lookup_unavailable';
        const references = await readers.readTransactionClaims(transactionId);
        audit.ledgerReferencesObserved = Array.isArray(references?.items) ? references.items.length : null;
        if (!completePage(references)) return hold('incomplete_ledger_evidence');
        // The only permissible reference is this same row if it already carries the candidate ID.
        if (references.items.some(row => row?._id !== memberId)) return hold('transaction_used_elsewhere');
        if (references.items.length !== (recordedId ? 1 : 0) ||
            references.items.some(row => row.transactionId !== recordedId)) return hold('ledger_reference_conflict');

        readFailure = 'claim_recheck_unavailable';
        const current = await readers.readClaim(memberId);
        if (current?._id !== memberId || current.status !== audit.observedStatus ||
            current.choice !== audit.observedChoice || (current.transactionId ?? null) !== recordedId ||
            timestamp(current._createdDate) !== audit.claimCreatedAt ||
            timestamp(current._updatedDate) !== audit.claimUpdatedAt) return hold('claim_changed_during_preview');

        audit.transactionId = transactionId;
        return result('review_record_award', 'single_matching_earn');
    } catch {
        // Provider and CMS errors may include customer data. Retain only the failed read's category.
        return hold(readFailure);
    }
}
