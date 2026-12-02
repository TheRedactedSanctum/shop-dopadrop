# Shop-DopaDrop — member-access regression

Prepared 2 December 2026 (Australia/Sydney). Additive offline test package; no production code changes, publishing, remote repository writes or Wix mutations.

## Sources and scope

- Audit commit: https://github.com/TheRedactedSanctum/shop-dopadrop/commit/7891962825309eef6f561c776f1657066779ca3a
- Current audit: https://github.com/TheRedactedSanctum/shop-dopadrop/blob/main/docs/BUTTON_AUDIT_2026-11-27.md
- Earlier evidence: https://github.com/TheRedactedSanctum/shop-dopadrop/blob/main/docs/PATHWAY_AUDIT_2026-11-26.md
- Existing runner: https://github.com/TheRedactedSanctum/shop-dopadrop/blob/main/package.json (`node --test tests/*.test.cjs`).
- Route inventory corroborated by Home, pathway audit and `tests/rabbit-placements.test.cjs`. Confirm actual native menu URLs in Wix before recording live observations; if a route has changed, review the contract rather than silently accepting the mismatch.

The November 28 audit says that All members was enabled and saved on the four self-service pages, persisted after reload and rendered for the owner. Ordinary member checks remain pending. Earlier audit records signed-out gates for Account Settings and My Rewards, not a current four-page signed-out pass. Earlier audit also records an ordinary account denied before the correction. My Orders had a transient blank period. Events and existing Loyalty permission were outside the correction. Owner evidence is not evidence of non-owner administrator or ordinary member access.

## Install into a local checkout

Copy the `tests/`, `scripts/`, and `docs/` files from this package into the corresponding directories of a local Shop-DopaDrop checkout, checking for name collisions first. Do not overwrite existing work. The existing package.json need not change. Node 18+ required; tested on Node 22.16.0. No npm install, secrets, network, Wix CLI or Wix session required for the targeted suite.

```sh
node --test tests/member-access.test.cjs
npm test
# Only with existing local dependencies; no install is needed for targeted tests.
npm run lint
git diff --check
```

The targeted suite defaults to the checkout containing the test. `SDD_SOURCE_ROOT` can point at another trusted source snapshot. Do not point the VM runner at untrusted code: Node vm is not a security sandbox. It strips the Velo import statements and injects mocks, executes the actual page code, and asserts the navigation/output contract. It does not execute Wix native authorization, app rendering, order or loyalty APIs. The tests are deliberately independent of credentials and do not call Wix. Changes to Velo import patterns, headings or controller architecture may require test maintenance. The suite does not create a replacement authorization layer or modify page access settings.

## Native Wix verification runbook (not executed)

Use the existing published site read-only if approved, or an existing representative Wix preview/test environment; never publish to make the tests work. Preview and live are separate reports. Do not change production permission settings. Use pre-existing synthetic accounts only: A and B active ordinary members without custom roles, and a separate approved administrator test account with a valid storefront member session. Never use real customer accounts, create accounts or seed orders/rewards for this run. If no suitable test account exists, mark cases blocked and leave the report incomplete. Use separate browser profiles or isolated contexts, not just tabs; never put credentials or personal data in this report. An owner account is not a substitute for a non-owner administrator. If only owner available, record separately and mark admin cases blocked. Administrator should use storefront UI, not the dashboard customer database.

1. In the Wix Member Pages Access panel, inspect Account Settings, My Orders, My Rewards, Notifications. Confirm All members remains enabled, signed-out access isn't public, and settings still show the same state after reload. Compare Events, existing Loyalty and other restricted areas to approved baseline; if baseline is unavailable leave the corresponding check unconfirmed. Do not click Save or toggle permissions.
2. For each of the 12 role/page combinations, collect three observations (36 total): direct navigation to canonical route, refresh while on the route/gate (including navigating again if login-gate URL differs), and actual storefront navigation. Use Home Account entry and native menu for signed-in sessions; use available public link/gate for visitor navigation. If the private menu entry is intentionally hidden, `entry-hidden` is allowed only for signed-out navigation, never direct/refresh. Confirm the signed-in Account entry does not prompt again. Cancel sign-in as a visitor rather than entering real credentials in visitor cases. Do not submit forms.
3. Wait for native apps to settle. Use a bounded 30-second observation window as a starting point, with a single documented 60-second retry for a slow native app. A loading screen is neither pass nor proof of denial; unresolved blank content, access-restricted screens for signed-in users, repeated login or error pages fail. Use the actual native content, not just a heading or HTTP 200. Account Settings: form visible, no save. My Orders: history or explicit empty state; My Rewards: native loyalty panel/explicit empty state, no redeem or claim; Notifications: list/explicit empty state, no marking read or deletion. If native notification rendering itself causes an unavoidable read-state change, stop and report as blocked or failed; do not proceed with further mutations.
4. For every visitor case, check no private content flashes before the gate and none remains visible after the gate. For signed-in cases, confirm the view belongs to the synthetic current account; no foreign member data displayed. Use only approved, already-existing distinguishable synthetic fixtures for ownership checks. With both accounts empty/indistinguishable, do not infer isolation from empty states; leave own-scope or two-account checks unconfirmed until meaningful fixtures exist. Do not guess customer IDs or probe real customers. Check account A and B independently. Record redacted evidence references (e.g., local screenshot labels), not the screenshot contents, account identifiers, cookies, URLs containing secrets, payment details or personal data. Do not collect raw network logs with credentials or customer information.
5. Log out from the synthetic test session, use browser Back and attempt a direct revisit of all four routes, confirming no private data is shown or retained. Repeat after signing in as the other synthetic test member. Confirm no orders, checkout actions, rewards or changes to points, preferences, customer records, hunt progress or unrelated permissions. Never claim or redeem anything. If a data change cannot be ruled out, leave the check incomplete. Session login/logout is expected; business-data changes are not.
6. Fill a *copy* of `docs/member-access-evidence.template.json`. Keep the original pending template. Set environment to actual `wix-preview` or `wix-live`, checkedAt to timestamp with offset, and siteRevision to observable published/draft revision or recorded site identifier and date. `state` must be `observed` only after the case was actually observed; leave blocked/pending cases unobserved. For `outcome` use exact values in `scripts/member-access-evidence.cjs`: `login-gate`, `access-denied`, `entry-hidden` (visitor navigation only), `account-form`, `orders-history-or-empty`, `loyalty-panel-or-empty`, `notifications-list-or-empty`. Record `settled`, authentication, role status, repeatLogin, ownScopeConfirmed, foreign/private data visibility, businessDataChanged and evidenceRef according to actual observations. Do not assume null fields are false. `customRoleCount` is zero for ordinary members. `adminPrivilege` true only for verified admins. All overall checks require actual evidence; note evidence references separately for these in a redacted local log.

```sh
node scripts/member-access-evidence.cjs docs/member-access-evidence.completed.json
```

The validator rejects pending, missing and duplicate cases, wrong role/gate, blank/loading screens, repeated login, data leaks and missing overall checks. A complete report labelled `wix-live` is operator-attested evidence, not independently authenticated by this offline script. A simulation can never qualify as operator-attested live. Do not manually relabel simulated observations as live. Keep the site unpublished/unchanged regardless of results. Report and investigate defects separately.

## Actual local execution

Source files retrieved from default branch through GitHub and reconstructed in a temporary directory. Each Git blob hash matched the connector's returned hash:

| Source | Git blob SHA |
|---|---|
| `src/pages/Home.c1dmp.js` | `145a26a0eda029eddacc4cf4b78d6377c2a817b0` |
| `src/pages/Account Settings.e3juj.js` | `596916d4e27d76e6a9fec11f32621cadd87c80b1` |
| `src/pages/My Orders.ofgf2.js` | `1b598348086e84d37dda5f946e7396bdc03eaca5` |
| `src/pages/Notifications.u2bgt.js` | `6da861597c9575257fb11fc971a27ff4abd98b11` |
| `src/pages/Profile.nqcgq.js` | `394fb3a6b440a1998c5a922ab2c1baac77da6ade` |

`SDD_SOURCE_ROOT=/tmp/sdd-member-snapshot node --test tests/member-access.test.cjs`: 64 passed, 0 failed, 0 skipped (15 actual source controller tests with Wix mocks, 49 simulated/offline validator tests). Syntax checks for both new .cjs files passed. Pending report correctly returned exit code 1, 0/36 observations passed, operatorAttestedLive false. See TAP log. Source snapshots are not included; use your checkout to run again. Full repository suite/lint not run: full checkout and installed Wix dependencies not available in this session. The actual live Wix test matrix was not executed in this session. No new production verification and no publishing. Neither role assignments nor customer data were accessed or altered.
