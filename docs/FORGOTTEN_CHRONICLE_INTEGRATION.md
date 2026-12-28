# The Forgotten Chronicle — current storyline reader candidate

## Recovered source and edition policy

Dylan’s saved **Shop-DopaDrop-Lore-Book(3).txt**, edition **UW-CHRONICLE-1.4** (27 November 2026), is the authoritative recovered manuscript. Original Part One (opening leaf, six chapters, closing leaf; 69 paragraphs), the seven secret leaves and three ending excerpts are preserved verbatim inside the backend-only content module. **UW-CHRONICLE-1.5** is the explicitly requested editorial alignment of the reader with the current storefront journey, not a claim to have recovered more prose. No original file or collection was changed. Real-world Fact Vault material and its cited records remain a separate system; no facts or sources were fabricated.

## Reconciliation with the current source

| Item | Current evidence | Reader edition 1.5 |
|---|---|---|
| Guardian identity | `rabbitContent.js`, `encounterDialogue.js`: Kaylix the Moth Keeper → Rootwhisper → Grumblebark (stunted dwarf oak of Lowwood; legacy Dwarf Elm identity) → Tanglebright the Loot Seeker/final antagonist | Same order, names, traits |
| Scene period | `rabbitJourneyGate.js`: Kaylix night; Rootwhisper day; other guardians night | Night and daylight explicitly named; no wall-clock requirement |
| Discovery order | `rabbitProgression.js`, `rabbitCore.js`, `rabbitHole.web.js`: sequential marks and forced guardian at 20/30/40, final Tanglebright at 50 | Bridge in Chapter One; one unique mark per ID; no unordered-run claim |
| Riddles | `rabbitCharacterRiddles.js`, `rabbitContent.js`: 30 optional character-gated riddles, separate from discovery progression | Chapter One notes thirty, separate ledger, no new mark or paid access |
| Age | Original 1.4 fixes 800 years… ish; current dialogue uses 843/812 “allegedly” and changes when challenged | Chapter Four and closing leaf updated to current variable-age joke; original text retained; age is never a gate |
| Cave route | `rabbitJourneyGate.js`, `rabbitTavern.js`: Tavern rest after Grumblebark, finish 50, Catacombs passage, undisclosed lair, Tanglebright, Last Ember | Bridge in Chapter Four; Chapter Five details intervening path |
| Catacombs | Current passage is a pre-finale physical location; original separate prestige leaderboard qualification remains planned | Does not hide ordinary passage behind prestige or claim leaderboard exists |
| Tanglebright's branch and endings | Original script has TB12 confirmed ending and three named endings; current backend has encounter and two reward routes, no trusted TB12 completion record | The three story endings remain reader passages, not claims of current live achievement. A required future trusted ending producer decides experienced labels. |
| Entitlement | 1.4 contract and saved later decision require exclusive original 500-point unclaimed reward, checkout LOOTGREM, or prestige. Prestige forfeits the unclaimed award; never debits an existing balance. `canPrestige` currently checks 500 account LP instead. | Chapter Six updated to describe all three paths; existing helper unchanged until full producer migration. New pure planning contract uses the canon's exclusive entitlement and zero balance delta. |
| Other prestige rules | Original 10 cycles and 24-hour cooldown; original unordered shuffled placements conflict with current forced sequence and need a run-aware registry migration | This reader does not implement or claim to shuffle the current hunt; direct book access reads only a committed first-prestige receipt. |
| Final 250 LP | Original is one award on confirmed completion of run started by prestige ten, not at reset; existing reward issuance disabled | Never issue or change points here; final award remains separate implementation. |

The original book's exact secret collection mechanics (including optional affinity and age challenges) are not recognised as completed by merely reading it. Only trusted recorded leaves expose their text. Other leaf titles are visible only after book unlock. The actual passage text and alternate endings are read-only and award nothing.

## What is implemented in this branch

- Backend-only original and revised manuscript in `rabbitChronicleContent.js`.
- SiteMember-only `getMyChronicle` endpoint. Server derives member ID via Wix; no caller-selected member, count, ending history, or prestige state. Every chapter, ending and secret request repeats the authoritative receipt lookup with consistent read. Signed-out, malformed, pending, wrong-owner, future-dated or incomplete records cannot reveal manuscript. No caching option, no writes or reward provider calls.
- The `RabbitHuntPrestigeReceipts` schema is a **proposed, owner-only** collection manifest. It is intentionally not created, seeded or read against production here. Valid committed records may only be produced by a future trusted, atomic first-prestige writer. Legacy profile counters and old hunt progress are intentionally not accepted. Access remains monotonic across later runs and zero discoveries.
- `rabbitPrestigeContract.js` prepares a pure, **noncommitted** first-prestige transaction plan using synthetic input. The plan cannot unlock the reader. It checks full 50-mark/ordered guardian/confirmed ending state, earned unselected entitlement, run identity/version, and 24-hour cooldown; it does not call any real LP or Wix mutation path.
- `forgotten-chronicle.html` is a keyboard-accessible, responsive closed-cover shell without private text. Contents, previous/next, ending archive, secret leaves and return navigation load on demand. Logout, account switch, focus and browser resume clear/recheck the displayed content. No chapter is added to a public bundle, local storage, or ordinary member profile. Last read is held only in page memory during reading; durable reading-position storage can be added after the owner-only member schema is verified.

## Wix staging/Preview binding

1. Verify the proposed owner-only collection permissions in an isolated Wix staging environment; no production data access or writes to manufacture receipts.
2. Verify actual page UW-13 and slug in Editor. Existing documentation identifies the page but does not establish a published route. Assign a coded HTML component `#chronicleFrame` and paste only `src/public/forgotten-chronicle.html`, **never** backend manuscript.
3. Bind actual page code (Wix page ID determined by Editor):
   ```js
   import { bindChronicleReader } from 'public/forgottenChroniclePage.js';
   $w.onReady(() => bindChronicleReader($w('#chronicleFrame')));
   ```
4. Verify closed cover signed out; secure sign-in returns to same page, no unqualified member chapters. Test keyboard reading in staging with synthetic, isolated completion receipts, not real member grants. Verify sign-out/account switch and back/forward clear content.
5. Add the map/Journal link to actual UW-13 route after verification. Do not guess a route or publish public manuscript.
6. Before enabling first prestige in production, implement persistent run IDs, confirmed ending (TB12) and immutable run version, exclusive shared entitlement reservation with existing 500-point/LOOTGREM claim ledger, atomic commit (freeze old run, consume unclaimed entitlement, create successor with selected sequence policy, permanently commit receipt), idempotent retries, and migration/reconciliation of prior reward records. Do not implement a writable Chronicle grant shortcut. The proposed pure plan emits a prepared receipt which remains locked until the actual producer commits atomically. Wix Data multi-record consistency and transaction strategy must be verified in staging first. Until then the live book is expected to remain locked.

No deployment, live collections, customer records, actual member grants, loyalty points, checkout codes or spending were changed by this candidate.
