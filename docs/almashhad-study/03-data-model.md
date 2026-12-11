# 03 — Data model of «المشهد»

This is the model for option C (`02-options.md`): «المشهد» owns the content, reads the numbers, and never touches Meta or a customer.
It is a design, not a migration: names can change when it is built, the rules below should not.

*Update 11/12 (the production machine and the bank).* `10-production-machine.md` builds on this model and adds to it: pieces
with stable numbers and their meaning tags (§5 and §6 there), scripts, paths and golden paths with their patterns (§7 to §10),
and the record of a finished video, which is now the bank itself (§13). The scene keeps the video's name, number, Drive id and
path, and the id Meta gave it in each ad account. Its state (جاهز · بإعلان · موقوف · مظلوم) is computed by the media buyer from
Meta's own ads and typed by nobody. The file stays on Drive, in one copy. The locks of this document are unchanged; the machine
counts the rule against a repeated combination as a fourth lock and tightens it (the same seconds of the same footage are a
repeat). Where the two documents differ, the later one is the design.

## 1. Seven rules the model keeps

1. **One home per thing.** A link, a video, a hook, a combination exists in exactly one row, with one id that every agent uses.
2. **The database refuses a duplicate, not a person.** Every "never twice" rule is a uniqueness constraint or a check inside the one
   write path. An agent that tries gets a refusal that names the original.
3. **No fixed business value in code.** Bank size, batch size, judging days, sample size, similarity limits: all are settings Ahmad can
   change (`06-decisions-for-ahmad.md`). Money thresholds are not copied here at all: they stay in the media buyer's rules reference.
4. **No customer, no token.** The model has no column that could hold a customer's name, phone or address, and the system holds no
   Meta token. Numbers arrive as totals per ad.
5. **Numbers are computed by code and carry their source.** A missing number is «—», never zero.
6. **Every write is an event.** Who, when, what, with which key. The event log is what the scene shows as pulses.
7. **The display only reads.** The scene has no write button. Writes come through the API with a system token.

## 2. Entities

```mermaid
erDiagram
  PRODUCT ||--o{ SELLING_POINT : has
  PRODUCT ||--o{ PATTERN : "is sold by"
  LINK ||--o| MEDIA : "was fetched as"
  MEDIA ||--o{ STILL : "shown by 2"
  MEDIA ||--o{ CLIP : "cut into"
  CLIP ||--o| HOOK : "can be"
  CLIP ||--o| ENDING : "can be"
  PATTERN }o--|| HOOK : uses
  PATTERN }o--o{ CLIP : "uses (B-roll, product video)"
  PATTERN }o--|| ENDING : uses
  PATTERN }o--|| CTA : uses
  PATTERN }o--o{ SELLING_POINT : says
  PATTERN }o--o| CELEBRITY : features
  PATTERN ||--o| MEDIA : "is produced as (final video)"
  PATTERN ||--o{ AD_REF : "runs as"
  AD_REF ||--o{ PERF_SNAPSHOT : measured
  BATCH ||--o{ PATTERN : groups
  WORK_ITEM }o--|| PRODUCT : about
```

| Entity | What it is | Key fields | Uniqueness (enforced) |
|---|---|---|---|
| `product` | a product, by the OMS code | `code`, `name`, `kind` (must-be-exact-product or fit-able), `active` | `code` |
| `source_account` | an outside page or channel | `platform`, `handle`, `is_own`, `blocked_reason` | (`platform`, `handle`) |
| `link` | one address on the internet | `platform`, `platform_video_id`, `canonical_url`, `raw_url`, `account_id`, `state`, `found_by`, `found_for_product` | (`platform`, `platform_video_id`); and `canonical_url` when no id exists |
| `media` | one video file (reference, clip source, or final video) | `sha256`, `md5`, `bytes`, `seconds`, `width`, `height`, `storage_ref` (Drive id), `role` | `sha256` |
| `still` | a frame of a media or of a link preview | `media_id` or `link_id`, `at_ms`, `image_ref`, `phash` | (`owner`, `ordinal`): exactly 2 required |
| `fingerprint` | picture fingerprints of a media | `media_id`, `frame_no`, `hash256`, `quality` | (`media_id`, `frame_no`) |
| `clip` | a cut of a media: the unit the montage uses | `media_id`, `from_ms`, `to_ms`, `kind` (hook, b-roll, product, ending), `scene_tag`, `origin` (internet or generated) | (`media_id`, `from_ms`, `to_ms`) |
| `hook` | an opening: a clip, a line, or both | `scope` (general, product, generated), `product_id?`, `text?`, `clip_id?`, `style_tag` | normalised `text` per scope; `clip_id` |
| `ending` | a closing clip | `clip_id`, `style_tag` | `clip_id` |
| `cta` | a call to buy | `text`, `style_tag` | normalised `text` |
| `selling_point` | a reason to buy, per product | `product_id`, `text`, `proof?` | (`product_id`, normalised `text`) |
| `celebrity` | a person who appears or is contacted | `display_name`, `platform`, `handle`, `state`, `cost_note` | (`platform`, `handle`) |
| `pattern` | a combination: the recipe of one video | `product_id`, component ids, `recipe_key`, `state`, `batch_id`, `based_on_pattern_id?` | (`product_id`, `recipe_key`) |
| `batch` | a group of patterns judged together (its size is a setting) | `product_id`, `opened_at`, `judge_after`, `state` | — |
| `ad_ref` | "this pattern ran as this ad" | `pattern_id`, `ad_id`, `adset_id`, `campaign_id`, `country`, `started_at` | `ad_id` |
| `perf_snapshot` | numbers of one ad on one day, as received | `ad_id`, `day`, `spend`, `results`, `pixel_cost`, `real_cost`, `confirmed`, `delivered`, `received_at`, `source_version` | (`ad_id`, `day`) |
| `work_item` | a piece of work an agent can take | `kind`, `product_id`, `payload`, `state`, `claimed_by`, `lease_until`, `attempts`, `idempotency_key` | `idempotency_key` |
| `event` | append-only record of every write | `at`, `actor`, `verb`, `entity`, `entity_id`, `summary` | — |
| `setting` | every adjustable value | `key`, `value`, `changed_by`, `changed_at` | `key` |

Ids are made by the server, never by an agent. Each row also has a short code a person can read aloud (a letter for the kind and a
number), because Ahmad and the editors need to say "use hook 214".

`celebrity` is the only entity about a person. It holds public account names only. Contact details and agreed prices stay out of what
any model reads: `cost_note` is free text typed by the owner, shown to the owner.

*Update 10/12:* Ahmad moved the talk with well-known pages out of «المشهد». It is a task of the media buyer, with one card per
page on the results board (`09-results-board.md` §13). The contact side of the `celebrity` row above (the state of a talk, the
cost note) is therefore no longer part of this model; where the amount of a deal is written is decision 37 in
`06-decisions-for-ahmad.md`. The table is left as it was written, so that the first study still reads whole.

## 3. No duplicate: three locks, in order

A new link or file passes three checks inside one transaction. The first that fires ends the story.

### Lock 1 — the link, reduced to what it points at

1. Follow redirects, so short share links become the real address (short links of the big platforms resolve only by a network call).
2. Read the platform and the platform's own video id from the address (the id shapes are stable per platform: 11 characters on one,
   digits on another, a short code on a third). The same reduction `yt-dlp` uses for its own "already downloaded" archive: extractor
   name + id.
3. If there is no id, normalise the address (lower-case host, remove tracking parameters such as `utm_*`, `fbclid`, `igshid`, `si`).
4. Insert. `UNIQUE (platform, platform_video_id)` decides.

```sql
insert into link (platform, platform_video_id, canonical_url, raw_url, found_by)
values ($1, $2, $3, $4, $5)
on conflict (platform, platform_video_id) do nothing
returning id;                      -- no row back = it exists: answer 409 with the original's id and its two stills
```

Two more refusals happen in the same step, before the insert:

- **Own pages.** If the link's account is a `source_account` with `is_own = true`, refuse. The list of own pages is a setting screen,
  filled once.
- **Blocked sources.** An account or a region tag marked blocked is refused the same way (this is how "no Indian content" is enforced
  as far as a machine can: by source and by detected language; see the open decision in `06`). The rule as written in the live tasks
  has one product exception, so the block is a setting per product, not one global switch.

### Lock 2 — the same file

`UNIQUE (sha256)` on `media`. This catches the same download arriving through two different links, and the same file uploaded twice.
(SHA-256 replaces the MD5 the media buyer uses today; MD5 is kept as a column only to match old rows.)

### Lock 3 — the same pictures under another name

A re-upload is re-encoded, resized or watermarked, so its bytes differ. The worker therefore:

1. samples frames (for example one per second) and computes a 256-bit picture hash per frame;
2. compares them with stored hashes by counting differing bits (in PostgreSQL: `bit_count(a # b)`; an index for this exists);
3. decides by two settings:
   - at or under the **strict limit** on most frames → **refused** as the same video;
   - between the strict and the **loose limit** → **parked** as "maybe the same": it cannot be used until a person looks at the two
     pairs of stills side by side and chooses;
   - above → accepted.

Honest limits of this lock, from the published tests of these hashes: they survive re-encoding, resizing and small watermarks; they are
weak against mirroring, heavy cropping and rotation. So mirrored copies are also checked (hash of the flipped frame), and anything
doubtful goes to the "maybe" pile instead of passing silently. An audio fingerprint can be added later for "same voice-over, different
picture"; it is not needed for the first version.

### Always: two stills

A `link` or `media` row cannot leave the state `incoming` until it has exactly two `still` rows. The scene, the cards and every refusal
message show them. This is a database check, not a habit.

### Combinations

`recipe_key` is a hash of the sorted component ids. `UNIQUE (product_id, recipe_key)` means the same combination cannot be planned,
made or uploaded twice for a product. Planning the bank (below) inserts planned rows, so a place is taken before any editing starts.

## 4. The bank, the batch and the winning pattern

All numbers in this section are settings. The brief, the code and the task map disagree on some of them (`06`).

1. **Plan the bank.** For a product, the planner creates planned `pattern` rows up to the bank size. It does not pick at random: it
   spreads every hook, clip and ending evenly across the bank (a balanced design), so that later the numbers can say *which piece*
   helped, not only which video.
2. **Make.** Each planned pattern becomes a `work_item` for the montage. The finished file comes back as `media` and passes the three
   locks like anything else.
3. **Run.** When the media buyer launches an ad for it, an `ad_ref` row ties the pattern to the ad id. The ad name already carries the
   creative code (`src/core/naming.ts` in the media buyer), so the tie can be checked from both sides.
4. **Read.** A sync job pulls `perf_snapshot` rows from the media buyer's performance door. Real order cost is computed there, by the
   owner's rule (pixel cost × the factor, a setting that is 1.16 today; confirmed on 10/12 as multiplication); the scene shows it and
   never recomputes it differently.
5. **Judge.** A batch is judged when its `judge_after` time passes **and** it has the minimum sample. Under the minimum sample the
   verdict is "not yet", shown grey. The verdict compares real order cost with the product's break-even, both read from the media buyer.
6. **Learn.** Results roll up from the pattern to each of its pieces. A piece's score is pulled toward the average when its sample is
   small (so 4 of 10 does not outrank 300 of 1,000).
7. **Promote.** A winning pattern is marked adopted, and the planner creates its children: the same recipe with one piece changed
   (a new hook on the winning body, the winning hook on a new body). Children carry `based_on_pattern_id`, which is what the scene
   draws as a gold thread.
8. **Retire.** A piece that tires (the media buyer already computes tiredness) is marked tired and the planner stops using it.

States of a pattern: `planned → in production → ready → in test → judged (winner | ordinary | loser) → tired → retired`.

## 5. Agents: how they work without stepping on each other

| Need | Mechanism |
|---|---|
| "What should I do next?" | `work_item` rows. An agent asks for the next item of a kind it is allowed to do |
| Two agents never take the same item | the claim is one statement: `update … where id = (select id … where state='open' for update skip locked limit 1)` setting `claimed_by` and `lease_until` |
| An agent that dies does not block the item | the lease ends by itself; the item reopens; `attempts` counts |
| A retry never writes twice | every write carries an `idempotency_key`; the same key returns the first answer |
| Two edits never overwrite silently | every row has a `version`; an update must name the version it read, else it is refused |
| Each agent can do only its job | system tokens with narrow permissions (the pattern the OMS already uses) |
| Everyone reads the same map first | one read tool returns the state of a product: bank count, what is missing, open items, what is forbidden |

Permissions by actor:

| Actor | May write | May not |
|---|---|---|
| Muse (browser) | links, source accounts | anything else |
| Hermes (server) | hook lines, scripts, transcriptions | links, patterns |
| Gemini with the editors | finished media for a claimed pattern, clips | plan patterns |
| Claude | plan and promote patterns, selling points, review "maybe" cases it is asked to prepare | write performance |
| n8n | create work items on a schedule | write content |
| The sync job (code) | `ad_ref`, `perf_snapshot` | everything else |
| Ahmad | settings, decisions on "maybe" cases, celebrity notes | — |

The tool list for agents stays small (about 12): read the map, find, add a link, add media, add a clip, add a hook or line, take work,
renew a claim, hand work back, finish work, plan patterns, mark a decision. Read tools are marked read-only on the server, not only by
a hint: the protocol's own text says hints from a server are not a security boundary.

## 6. Contracts with the other systems

All follow the ecosystem's rule: versioned, a version only grows, system tokens with scopes.

| Contract | Direction | Carries | Never carries |
|---|---|---|---|
| Creative performance v1 (**new**, in the media buyer) | media buyer → scene | per ad and day: ad, ad set and campaign ids, ad name, country, spend, results, pixel cost, real cost, confirmed, delivered; per product: break-even and the judging settings | customer data, tokens |
| Bank v1 (**new**, in the scene) | scene → media buyer | per product: bank count, ready count, list of ready final videos with file reference and code | — |
| Command snapshot v1 (existing shape) | scene → Command | counts only: links, media, patterns by state, refusals | per-item data |
| Files | Drive ↔ scene | the scene stores the Drive file id and the hashes; files stay in Drive | — |

The scene has no contract with the OMS and none with Meta. Order truth reaches it already joined, through the media buyer.

"Creative performance v1" is not built from nothing. The media buyer already serves the montage studio one row per ad and day with
spend, orders, delivered and three-second views (`GET /api/vidpattern/ad-performance`, built by `performanceRows` in
`src/core/studio-contract.ts`, read in `src/jobs/studio-performance.ts`). That door covers only ads tied to a studio script and is keyed
on the ad's name. The new door is its sibling: every ad, keyed on the ad id and the creative code, with pixel cost, real cost and the
confirmed count added. Where a combination came from a studio script, its studio id (`VP-…`) is kept on the pattern as an outside code,
so nothing is renamed.

## 7. Size

Per product: a bank of 50–90 patterns, a few hundred clips and hooks, a few thousand links. For ten products that is tens of thousands
of rows and about twice that in fingerprints per video second sampled. This is small for PostgreSQL. Stills are the only growing
storage (two small pictures per item).

## 8. What moves here from where

| Today | Becomes |
|---|---|
| Sheet tabs with links, bank, production follow-up | `link`, `media`, `pattern`, `work_item` (one import, then archive) |
| `VideoBankItem` (media buyer) | `pattern` + `media`; the media buyer reads Bank v1 |
| `CreativeAsset` intake by MD5 (media buyer) | the three locks in the scene |
| `VideoRequest`, `CreativeRequest` (media buyer) | `work_item` |
| "lessons" written and never read (`Lesson`) | the roll-up of §4, visible in the scene |
| Rules as sentences in tasks (own pages, no repeats) | constraints and settings |
