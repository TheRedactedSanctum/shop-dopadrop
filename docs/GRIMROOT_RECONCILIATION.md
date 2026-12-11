# Grimroot reward reconciliation preview

A provider can credit 500 points even when the response or the following ledger update fails. In that case the member already has a reservation. Use the preview to investigate whether Wix recorded the earn. Every preview leaves that reservation in place.

## Repository checkpoint

The patch targets `17bfd44f256f262a07a2641b24c446c58ef284d7`, the 2 December integration of PR #4. As of 5 December 2026, that commit was still the tip of `main`. The six visible branch tips and four pull requests showed no later reconciliation implementation. The release note referring to `7891962` describes the pre-merge state. Its historical aggregate figures do not establish the current site's claim count. [Integration](https://github.com/TheRedactedSanctum/shop-dopadrop/pull/4) · [Ledger at the patch base](https://github.com/TheRedactedSanctum/shop-dopadrop/blob/17bfd44f256f262a07a2641b24c446c58ef284d7/src/backend/rabbitClaimLedger.js) · [Player journey at the patch base](https://github.com/TheRedactedSanctum/shop-dopadrop/blob/17bfd44f256f262a07a2641b24c446c58ef284d7/docs/PLAYER_JOURNEY.md)

## Run the synthetic preview

With the patch applied to a local checkout, run these commands from the repository root. The fixture runner and tests use Node's built-in modules. They need no Wix session. This patch was tested with Node 24.22.3.

```sh
node scripts/preview-grimroot-fixtures.cjs
node --test tests/rabbit-reconciliation.test.cjs tests/rabbit-reconciliation-web.test.cjs
npm test
```

The first command prints eight reproducible JSON audit records. The example labelled “One matching earn after a lost response” proposes recording an existing transaction. “Transaction ID already referenced by a different claim” exposes conflicting ledger ownership. Both return zero points to issue and zero change to the current count.

## Administrator entry point

The backend exports `previewRewardReconciliation(memberId)` from `backend/rabbitReconciliation.web`. The single argument is the member ID stored in `RabbitHuntClaims._id`. Wix checks `Permissions.Admin` at the web-method boundary. The named entry in the repository's permissions manifest also denies member and anonymous invocation. The method reads one claim at a time. A caller supplies no roles, transactions, account IDs, audit overrides or write options. [Wix web-method permissions](https://dev.wix.com/docs/velo/apis/wix-web-module/web-method)

An authorized admin surface can call the method directly.

```js
import { previewRewardReconciliation } from 'backend/rabbitReconciliation.web';

async function reviewReservation(memberId) {
    return previewRewardReconciliation(memberId);
}
```

The synthetic runner operates entirely in memory. The web method, if installed and invoked, reads the site's claim and Wix Loyalty data. There is no storefront control, bulk scan, background job or apply method.

## How to read a decision

| Decision | Evidence | Interpretation |
| --- | --- | --- |
| `review_record_award` | One complete, attributable earn and no conflicting claim reference | Review recording the existing transaction ID on this reservation. |
| `hold` | Missing, incomplete, conflicting or stale evidence, or a pending checkout-code claim | Leave the reservation locked. The reason identifies the next piece of evidence to investigate. |
| `no_action` | Missing reservation, a points award already recorded, or a checkout code already issued | The preview has no correction to propose. A completed ledger row is reported as recorded without querying Loyalty. |

For a review candidate, the claim must be a `pending` or `reconciliation_required` points reservation. Look up the separate loyalty account by member ID and verify that Wix returns the same member as its owner. Query transactions by the exact `rabbit-hole:<memberId>` key across accounts so a second transaction with the same key stays visible. The result must contain exactly one earn for that account, the issuing app, and 500 points. Its creation time must be between reservation creation and preview start, inclusive. Its ID must be a Wix transaction GUID. [Account lookup](https://dev.wix.com/docs/velo/apis/wix-loyalty-v2/accounts/get-account-by-secondary-id) · [Transaction query](https://dev.wix.com/docs/velo/apis/wix-loyalty-v2/transactions/query-loyalty-transactions)

The second ledger query finds references to the transaction ID across all claim statuses. Both searches read up to two matches. Any additional page, uncertain page status, duplicate transaction, or another claim referencing that ID blocks the proposal. The final consistent read must still match the original reservation's identity, choice, status, receipt and timestamps. Provider and ledger errors return a hold with the failed read identified.

## Count and audit records

The count displayed in the cave remains the historical baseline in `RabbitHuntGlobal/global` plus the number of `RabbitHuntClaims` rows with status `awarded`. The preview has no write path to either collection. The field `claimantCountDelta` describes its actual effect and is always zero. For a review candidate, `potentialClaimantCountDelta: 1` describes the arithmetic effect of a later, separate correction to that row with a fixed baseline. Checkout codes contribute zero.

Each returned record includes a preview ID, UTC observation time, claim ID, observed state, available timestamps, the number of evidence rows examined, the decision and its reason. A null evidence count means that no usable page was observed. A field mismatch identifies the failing checks. Matching candidates include the existing transaction ID. The response omits raw provider errors, account profiles and checkout codes. The preview returns the record to the admin and performs no audit-table write. A reviewer retaining a record for a case can attach their identity in the restricted case notes.

Before any separately authorized correction, independently verify the identified earn and claim ownership, establish that the original request has finished, re-read the current reservation, and account for any historical baseline overlap. The provider and CMS reads cannot lock one another. A missing transaction, provider outage or stale preview leaves the original claim unresolved and supplies no grounds to retry an earn. A correction would record a previously issued reward. It would require its own concurrency controls and approval.

## Local verification

The unmodified base passed 271 tests. The patched suite passed 326, comprising the original 271, 45 reconciliation-service tests and 10 web-boundary tests. The count regression starts with a baseline of seven, one awarded row, a pending reservation and a checkout code. After two simultaneous previews and a third repeat, the total is still eight, the data snapshot is identical, and both reward choices remain locked on the pending reservation. The boundary tests exercise the real module registration and callback with simulated Wix permissions, CMS and Loyalty services. Hosted Wix authorization and provider behavior require separate environment verification.
