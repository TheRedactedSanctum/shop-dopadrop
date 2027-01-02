# PR #12 signup welcome launcher correction

Review date: 2 January 2027 (Australia/Sydney).

## Result

Minimising the signup welcome now acknowledges the welcome, then reopens the hunt dashboard and focuses its close control. The welcome's restore gem remains available. The dashboard can subsequently close to its launcher and reopen without navigation or reload.

Applied to both the legacy/shell widget and the active native tracker, in source and staged GitHub Pages copies. No backend, stored member progress, reward entitlement, receipt, prestige or issuance settings are changed by this correction.

## Review and CI evidence

- Finding: https://github.com/TheRedactedSanctum/shop-dopadrop/pull/12#discussion_r5121391954
- Original PR head: `af2d2d72cba5312c84299b8eaf7fc6d0de564848`.
- Failed PR run: https://github.com/TheRedactedSanctum/shop-dopadrop/actions/runs/52226020087/job/164972342307
- Earlier run is marked cancelled, but its downloaded job log also completed npm test with the same six failures: https://github.com/TheRedactedSanctum/shop-dopadrop/actions/runs/52226001076/job/164964949968
- Original-head reproduction: 356 tests, 350 passed, 6 failed.

| Original CI failure | Cause |
| --- | --- |
| rabbit-decoys test module | Unescaped apostrophe in test title caused a parse error. |
| shared header owns single launcher | Assertion still required the old direct html2 declaration. |
| compact widget document | Expected three served scripts after shell support added a fourth. |
| browser status-string regression | VM lacked URLSearchParams and location. |
| Sydney-day journal regression | Isolated script fixture lacked shellMode. |
| signed-in gem regression | Master-page fixture lacked the imported currentRoute dependency. |

The original-head fixes were validated locally (367/367). Current main already contains their newer equivalents; reconciliation retains those versions.

## Current-main reconciliation

Reconciled against `fe8f4824a78d370826b0ecf8f0073f0dcf0639ef`. PR #12's original goals have newer implementations on main, including the safe `/blank-1` discovery 48 route, native tracker transport, drag positioning, decorative decoy ledger, per-cycle/session identity guards and private achievement cabinet. Preserve those implementations rather than restoring the old draft shell.

The reconciled tree differs from that main commit only in the four widget/tracker HTML copies, the new signup regression tests, and this report. No earlier main improvement is removed. Publication status is verified separately after merge; this report is implementation evidence, not a publication receipt.

## Validation

`npm test` on Node 24: **499 passed, 0 failed, 0 skipped**.

Fourteen new synthetic regressions exercise actual widget scripts, PopupGems and current shell code: click and Escape minimisation, legacy and shell modes, active native tracker, source/served parity, welcome restoration, focus, launcher close/reopen, and master-page acknowledgement followed by dashboard refresh. The eight widget regressions failed on the uncorrected current-main code and pass with the fix.

Two synthetic member fixtures preserve discoveries, XP, prestige, chosen rewards and receipts while recording only the member-scoped welcome-seen preference. Existing session-isolation, replay, receipt and reward tests also pass. No real member or reward service was used for validation.

Synthetic DOM tests do not establish signed-in Wix visual behaviour; live smoke verification after publication must be reported separately.
