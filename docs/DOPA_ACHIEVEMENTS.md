# Member identity and achievement backend

The workbook's verified Roles & Badges sheet supplies stable ROLE IDs. The registry also assigns stable IDs to established achievement names from the legacy role engine. Keep IDs when changing display copy. Rarity is display metadata. Content suitability describes the associated experience or product and is never an account eligibility check. No age or diagnosis is inferred or stored.

| System | Authority |
| --- | --- |
| Collectible titles | Member selection for sensory titles, server facts for earned identity titles |
| Permanent badges | Trusted backend activity and saved hunt progress |
| XP ranks | Existing non-spendable progression data. New XP progression and leaderboard scoring are deferred. |
| Spendable LP | Wix Loyalty and the existing reward paths |
| Staff permissions | Wix roles and collaborator permissions. Staff registry entries document names and have no executable grants. |

## Storage and migration

Apply the private DopaMemberAchievements collection manifest alongside the existing private profiles and hunt collections before enabling the code. The Wix Data API uses ADMIN for all four operations. The memberId index supports history queries.

Each unlock uses an insert-only CMS item with a deterministic primary key derived from the member and the stable achievement ID. The logical idempotency key, source, timestamp, registry version and schema version are stored on the same item as the award. A retry resolves to the saved receipt only if the ownership and award match. An unsuccessful write without a matching receipt propagates the error and can be retried.

The authenticated history endpoint reconciles stored profile facts and persisted hunt progress on demand. It also imports an existing sensory identity. For imports, the timestamp records reconciliation time because the legacy aggregate did not record individual unlock dates. Existing display selections remain supported by the legacy profile methods. Reconciliation never rewrites an existing award or the hunt and loyalty records.

The first trusted hunt find already records entry. Existing button milestone alternatives remain eligible for the affected badges. Prestige awards remain pending until a trusted producer records completed prestige cycles. Shopping, events, community, loyalty and learning awards require their corresponding trusted facts. The registry does not imply those event producers are all wired.

## Member methods

| Method | Return or effect |
| --- | --- |
| getMyAchievements | Own history and preferences, plus the collectible registry |
| selectMyCollectibleTitle | Idempotently unlock one elective sensory title |
| setMyAchievementPreferences | Replace up to four owned equipped title IDs and both visibility flags |
| getVisibleAchievementProfile | For a signed-in viewer, show equipped display titles only when the target opted in |

Both visibility flags default to false. Public achievement profiles expose no private history or activity. Leaderboard participation is stored as an independent opt-in for a future ranking consumer. There is no leaderboard writer or ranking endpoint in this change.

## Staging verification

Before release, exercise the methods in the staging Wix runtime with a signed-out visitor and two distinct test members. Verify concurrent fetches converge to one receipt per award, one member cannot equip a title held only by another, collectible selection rejects staff and badge IDs, and changing visibility takes effect on the next read. The Node suite uses a mocked Wix store for service-level concurrency tests.
