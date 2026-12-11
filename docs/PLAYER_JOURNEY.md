# The Grimroot Trials: start to finish

Updated 27 November 2026, Australia/Sydney. This describes the implemented route and identifies the remaining differences from the intended full story.

## Arrival and the marks

A small invitation leads to member signup/login. All assigned marks on the current page then stay visible. The next required mark pulses yellow. Touch it once to wake it, then again to save it. It stays visible and dims. Out-of-order touches cannot advance progress. The member gem shows saved progress, the next page and earned display titles. All fifty marks use artwork and 44 by 44 CSS-pixel targets.

## Exact trail

| Mark | Page or collection |
| --- | --- |
| 1–4 | Home: hero artwork, featured products, collection trail, founder invitation |
| 5–7 | Shop All |
| 8–9 | Desk & Workspace Fidgets |
| 10–11 | Hand Fidgets & Spinners |
| 12–13 | Sensory Rings, Chains & Wearables |
| 14–15 | Chew & Oral Sensory |
| 16–17 | Tactile & Textured Sensory |
| 18–19 | Weighted & Deep Pressure |
| 20–21 | Visual & Light Stimulation |
| 22–23 | Auditory & Rhythm Tools |
| 24–25 | Focus & Calm Tools |
| 26–27 | Stim Toys & Squishies |
| 28–29 | Sensory Kits & Bundles |
| 30–31 | Movement & Balance |
| 32–34 | About |
| 35–37 | Contact |
| 38 | Shipping Policy |
| 39 | Refund Policy |
| 40 | Privacy Policy |
| 41 | Shipping Policy, second mark |
| 42 | Refund Policy, second mark |
| 43 | Privacy Policy, second mark |
| 44 | Accessibility Statement |
| 45 | The Grinning Wrongwoods |
| 46 | The Omens Retreat |
| 47 | Journal / Blog |
| 48 | Gift Card |
| 49 | Accessibility Statement, second mark |
| 50 | The Grinning Wrongwoods, final mark |

## The guardian visits

Return to The Grinning Wrongwoods at the following thresholds. A guardian cannot be completed before the preceding guardian, even when all fifty marks have already been found.

| Saved marks | Guardian | Canonical step | Fragment | Display title |
| ---: | --- | --- | --- | --- |
| 20 | Kaylix, the Moth Keeper | Let the lantern settle | Lantern Oath | Portal Peeper |
| 30 | Rootwhisper | Shield the tiny shoot | Seed Promise | Chaos Cartographer |
| 40 | Grumblebark | Listen without mentioning his height | Lowwood Echo | DopaDetective |
| 50 | Tanglebright | Approach the smiling disaster | Tanglebright Thread | The Grand Gremlin |

Each guardian offers optional sourced oddities, a conversation about the shop's backstage crew, and a reminder of the trail. Completed guardians can be revisited without collecting another mark or resetting anything. Grumblebark's age changes when challenged; his height remains a grievance. Tanglebright remains the final antagonist.

The supplied 253-fact CSV is retained with provenance. Its 190 source-checked whisper-eligible entries form four guardian pools; 63 learning-only entries stay outside the playful fact feed. The 289-row topic index supplies topic metadata, not additional invented facts. The older 761/805 count notes are historical references. All 17 named specialist roles appear across the four optional crew conversations. The autonomy notes supply themes of rest, saved footing, evidence and finishing one step at a time.

## The Omens Retreat

The thirty clues release on the established campaign calendar in Sydney time. A member starts with their first unfinished released clue, so late arrivals can catch up in order. A correct answer reveals an oddity with its source. If another clue is already released, Next released clue continues the trail. Wrong answers retain the existing attempt limit. These clues award no loyalty points and do not replace the fifty-mark sequence.

## The Last Ember

All fifty saved marks unlock the cave. Tanglebright receives the traveller at the fire. Optional sourced facts and crew conversations leave the saved reward dialogue alone. The player can ask who he is, hear the treasure offer, choose 500 Wix Loyalty points or the LOOTGREM checkout reward, change a choice before confirmation, or leave and return. Loading a page and reading a fact never claim a reward.

Reward issuance is currently disabled. Confirming records/checks the chosen route but does not issue points or reveal a checkout code. Rewards cannot honestly be described as live until the provider path is enabled and verified.

## Remaining story systems

The intended continuation is prestige, The Forgotten Chronicle after the first prestige, and 250 LP at the end of the final prestige. These are established story requirements, not completed runtime features in the current code.

Guardian thresholds currently unlock encounters; the mark sequence itself is not stopped at 20/30/40 until a guardian is completed. Cave entry currently checks fifty marks, rather than requiring all four encounters too. Milestone titles are automatic display achievements, not assigned Wix security roles/badges. Forced softgates, actual role/badge assignment, live reward issuance and the prestige/Chronicle finale remain to be implemented and tested separately.

The obsolete Home - portal goblin page is retired. The public /home-1 address has a server-side redirect to the canonical homepage.

## Publication checks

The dialogue release and final overlay cleanup were published on 27 November 2026. The Forest guardian hub, a completed Grumblebark revisit, a sourced oddity and crew dialogue were verified live without changing progress. Old Forest prototype overlays were removed. Final automated checks: 183 passing tests and ESLint. The current member’s Daily visit redirects to Access Restricted; its live interaction test remains blocked by that existing rule. The eligible Cave branch was not exercised because the member has 45 of 50 marks. The old /home-1 address was verified to resolve to the canonical homepage.

## Unpublished integration checkpoint (30 November 2026)

The current branch keeps the 50 saved-mark IDs and routes, the signup gate, the four guardian milestones and the 30 character riddles. Cave sign-in and the Back option use the saved journey stage to return to the correct scene.

Eight optional whispers appear through the existing hunt gem on Home, Hand Fidgets, Weighted, Visual, Auditory, About, Events and the Cave. The server checks the member's saved discovery count, route, and Sydney calendar day. The Cave also requires the lair journey. A member can collect one fragment each day across all eight scenes. The gem shows the most recent 30 entries. Whispers award zero loyalty points.

The cave displays the lifetime points claimant count from confirmed awards in `RabbitHuntClaims`, plus any prior baseline in `RabbitHuntGlobal/global`. One reservation per member serializes competing reward requests before contacting Wix Loyalty. Ambiguous outcomes remain reserved for reconciliation. An administrator should verify the corresponding Wix Loyalty transaction before changing a reserved record. Checkout codes and incomplete claims do not count as points claims.

The two administrator-only collections, `RabbitHuntClaims` and `RabbitHuntEncounters`, were created on Shop-DopaDrop and their permissions and empty state were verified. The existing aggregate check found zero historical awarded records and zero pending or uncertain records. The source still disables reward issuance.

Wix Preview needs an authenticated ordinary-member run through discoveries 45–50, the guardians and the cave on desktop and mobile. The hosted gem uses the GitHub Pages widget. The matching widget revision needs to be served in the test environment to verify the new whispers end to end.

### Release check (2 December 2026)

GitHub main is still at `7891962` from 28 November. The member achievements and copyright branches are separate from that release. The hosted widget still serves the previous asset. The production Forest and Cave returned HTTP 403 to the automated request, so this check did not establish their current ordinary-member behavior.

Disabling issuance now preserves previously confirmed ledger-based rewards and the lifetime claimant count for members who have completed the hunt. The full local suite passes 207 tests. The Wix Preview device sign-in from 30 November has expired and needs fresh authorization before the interactive walkthrough.

### Administrator reconciliation preview (local patch, 5 December 2026)

The preview compares one reserved points claim with Wix Loyalty evidence and returns a review record. A matching earn can explain a lost response. Missing or conflicting evidence keeps the reservation locked. The offline examples use invented members, accounts and transactions. [Reconciliation guide and verification commands](GRIMROOT_RECONCILIATION.md)
