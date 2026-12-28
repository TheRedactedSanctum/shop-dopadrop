# Grimroot finale — staged synthetic review only

Base: TheRedactedSanctum/shop-dopadrop c5c17c0f0a3578931337f945e5c605694f39dd68. All original fetched blobs verified against Git hashes. This is not a deployable live payment or grant activation. The review patch deliberately sets both production feature flags false.

## Confirmed user sequence

- At the initial finale: two reward choices only. **50% off one eligible order, maximum A$50, one redemption** OR **500 loyalty points**, worth A$50 in Wix Flexible Reward redemption.
- Choose points first, then choose **keep 500 LP** or **prestige/replay**. Both require separate confirmation. Prestige relinquishes only this unclaimed entitlement; no wallet debit and no transient award.
- Changing choice or leaving does not issue anything. Once reservation or award is durable, conflicting choices cannot replace it. An uncertain provider result locks for manual reconciliation.
- Finale requires all 50 distinct discoveries, all four canonical guardians in order, Tavern checkpoint, Catacombs crossing, cave entry, and server-authorized reward dialogue. Existing pre-gate completed member records remain intact, but newly claiming members with missing evidence need explicit reconciliation rather than fabricated markers.

## Evidence

Wix read-only List Rewards response for Shop--DopaDrop (AUD) returned active Flexible reward with `amount:1, costInPoints:10`, confirming 500 LP is A$50 in configured flexible redemption. No member balances, coupons, codes, settings or real rewards were accessed or changed.

Wix Coupons V2 specification exposes `usageLimit`, `limitPerCustomer`, `percentOffRate` and fixed discount as alternative behaviours, not a maximum monetary cap for percentage discounts. Therefore no native uncapped 50% coupon is created or returned. Provider contract requires a member-bound, one-redemption, eligible-order AUD code with server-enforced cap and verified readback; custom checkout discount/validation must be implemented and verified before any activation. Integer-cent calculator: A$60→A$30; A$100→A$50; A$150→A$50. This formula is not a real checkout discount.

Provider adapter uses original lifetime member reservation key; points take the existing idempotency key. Coupon requires readback of cap, currency, percentage, scope, unique member binding and one-use limit. If provider lacks proof, no code is returned, terminal state is not recorded, and no retry is allowed without reconciliation.

Prestige stage preserves ten-cycle cap and existing 24-hour cooldown. On the first valid initial entitlement, the synthetic adapter reserves lifetime choice, conditionally saves exactly one replay successor with run-local discoveries/guardians/challenge state reset while retaining notebook/account data, marks terminal claim `prestiged`, and only then inserts owner-only Chronicle receipt. Full receipt agrees with PR #13's producer contract: `prestige_commit_v1`, `committed`, `PRESTIGE`, member ID, first ending/timestamp, successor and original run IDs, count, and first prestige timestamp. The admin QA preview grant is never a substitute. If any write or verification is uncertain, return reconciliation required and do not retry or grant Chronicle access.

The current live c5 source lacks confirmed-ending and run identity producers, and Wix Velo's existing `save` implementation does not prove the compare-and-swap guarantee required here. Production activation must verify the durable true ending producer and owner-only receipt schema (PR #13), conditional member write, crash recovery, and duplicate handling on synthetic staging. Do not invent an ending or run ID from browser input. The initial reward is lifetime-limited; later prestige rounds/250-point terminal award remain the separate established canon and are NOT activated or changed by this patch.

## Verification

Run in the isolated review snapshot (Node v22+):

```sh
node --test tests/rabbit-finale-choice.test.cjs tests/rabbit-reward.test.cjs tests/rabbit-postgame.test.cjs tests/rabbit-reconciliation.test.cjs
```

74 passing tests: 17 new choice, UI, gate, cap, replay, receipt, failed/uncertain and concurrency tests plus 57 existing reward/postgame/reconciliation tests. Includes a full 50-discovery simulation using real hunt core and journey gates. No real provider code executed, no production access beyond read-only site reward configuration.
