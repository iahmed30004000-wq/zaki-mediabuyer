# 02 — Options and the recommendation

Facts used here come from `01-current-state.md` (with file paths) and from the research list at the end of `04-scene-design.md`.
Time figures are estimates for small pull requests done one after another, not promises.

## The four options

### A — Keep what exists and clean it

Keep the videos board in the media buyer, the Sheets and the Drive folders. Remove dead parts, fix the documents, add a link column and a
uniqueness check to the bank.

- **Good:** cheapest (2–3 weeks). No new system. Nothing moves.
- **Bad:** the libraries Ahmad describes still do not exist (no hook, clip, ending, selling point, celebrity or combination as data),
  so "a combination never repeats" and "adopt the winning pattern" stay impossible. Sheets stay a second store. The display stays a table.
- **Risk:** low. **Value:** low. It tidies the room and solves none of the three real problems.

### B — «المشهد» inside the media buyer (one database, one login)

Add the libraries as tables in the media buyer and add the 3D scene as a place in the same site.

- **Good:** one login. The numbers per ad are in the same database, so joining a video to its numbers is a query, not a contract.
  Sign-in, agent tools, worker and Telegram are already there. Fastest way to the *numbers*.
- **Bad:**
  - It makes the crowded system more crowded: about 80 → 93 tables, 48 → 55 pages, 30 → 42 agent tools.
  - The site's own rule says four places and **«ولا مكان خامس»** (`CLAUDE.md`). The scene would either break that rule or be buried as a
    tab three levels down.
  - "Never the same video twice, even re-uploaded under another name" needs a media pipeline (fetch, cut two stills, compute picture
    fingerprints). That heavy work would run inside the container that changes ad budgets.
  - Every merge to `main` deploys the whole media buyer (`.github/workflows/release.yml`). Building the scene takes about 35 small pull
    requests (`05-build-plan.md`): 35 redeploys of the system that runs the ad rounds, for changes that have nothing to do with ads.
  - Muse, Gemini and Hermes would get write access to the same application that holds the ad tokens. The tokens still never reach a
    model, but the door is wider for no benefit.
- **Risk:** medium-high for the running ad workflows. **Time:** 7–9 weeks.

### C — «المشهد» as its own system

Its own repo, database and site. It **owns** every content library, every link, every fingerprint, every combination and the claims of
the agents. It reads performance from the media buyer through one new written contract. The media buyer reads the bank from it through a
second small contract. It never talks to Meta and never sees a customer.

- **Good:**
  - One source of truth per kind of data: content in «المشهد», ads and numbers in the media buyer, orders in the OMS. This is the
    ecosystem's own rule (separate systems, written versioned contracts).
  - The no-duplicate rule is enforced by its own database, and the heavy media work runs in its own worker.
  - Agents get one small door for content (about 12 tools, each with a narrow permission) instead of 30 mixed tools.
  - No ad token exists in this system at all, and no customer data can reach it: it only ever receives totals per ad.
  - It deploys alone. Building it cannot stop an ad round.
  - The scene gets a full screen and its own address, which is what a 3D brain needs on a phone.
- **Bad:**
  - One more system to host, back up and watch (one more small database and one more container on the same server).
  - Two contracts to write and keep (performance in, bank out).
  - Ahmad has two icons instead of one. Sign-in is the same method, but it is a second site.
  - About 1–2 weeks of set-up before the first real feature (repo, sign-in, deploy, backups, system tokens).
- **Risk:** medium, mostly contract drift; lowered by the versioning rule the ecosystem already uses (a contract only grows, never changes).
  **Time:** 9–11 weeks, with the first thing Ahmad can open in the first days.

### D — Other shapes that were considered

- **D1: put the scene inside Zaki Command.** Command already reads every system, but it is a read-only overview by design and carries no
  per-ad data (`01-current-state.md` §7). Making it own libraries and accept agent writes would break what it is.
- **D2: a hidden library service, displayed inside the media buyer.** The data in one system and its face in another: two places to
  change for every feature, and the media buyer still gets heavier.
- **D3: C, delivered in thin slices.** The first slice is the scene as a read-only display fed by one import; ownership then moves one
  library at a time, and the old store of each library is switched off in the same step. This is not a different option: it is the
  only sensible way to build C, and it is how the build plan is written.

## Side by side

| Judged on | A | B | C |
|---|---|---|---|
| No duplicate, enforced by the system | No | Yes | Yes |
| One source of truth for content | No (Sheets stay) | Yes | Yes |
| The six libraries and winning combinations exist as data | No | Yes | Yes |
| Speed for agents (clear door, claims) | as today | 42 tools in one door | 12 content tools in their own door |
| Ease for Ahmad on the phone | a table | a tab inside a crowded site | its own full-screen site |
| No customer data to any model | kept | kept | kept, and structurally impossible to break |
| Ad tokens never reach a model | kept | kept, wider door | no ad token in the system |
| Separate systems with written contracts | — | weakened | respected |
| Danger to running ad workflows while building | low | medium-high (35 redeploys) | low (deploys alone; 6 small changes on the media buyer side) |
| Makes the media buyer lighter | a little | no, heavier | yes: two video registers and the Sheets leave it |
| Time | 2–3 weeks | 7–9 weeks | 9–11 weeks |

## Recommendation: option C, built the D3 way

**Build «المشهد» as its own small system that owns all content, and let the media buyer go back to being only the ad buyer.**

The reasons, with the facts behind each:

1. **The crowding is the main complaint, and B adds to it.** The media buyer already has 48 pages, 80 tables, 30 agent tools and 19
   kinds of "work item" (`01-current-state.md` §3–4), and its own rule forbids a fifth place. C is the only option that makes it lighter.
2. **The no-duplicate rule needs machinery that does not belong next to ad budgets.** A link must be reduced to its platform and video
   id, two stills must be cut, and a picture fingerprint must be computed and compared (`03-data-model.md` §3). That is a media
   pipeline. In C it runs in its own worker and can fail without touching an ad.
3. **Building must not shake what runs.** Each merge redeploys the media buyer. With C, 29 of the 35 steps change no code in it, and the
   six that do are small, late and each has a way back (`05-build-plan.md`).
4. **The two safety rules become structural.** In C there is no ad token to leak and no path for customer data: the scene receives
   totals per ad from the media buyer, which already strips customers at the OMS door.
5. **The join that B gets for free is small.** It is one read: "for these ads, give spend, results, pixel cost, confirmed, delivered".
   The media buyer already holds exactly these numbers per ad per day (`InsightDaily`, `AttributedOrder`, `TruthDaily`), and it already
   serves a door of this very kind to the montage studio: one row per ad and day with spend, orders, delivered and three-second views
   (`src/app/api/vidpattern/ad-performance/route.ts`, `src/core/studio-contract.ts`). The new contract is a sibling of that door.
6. **The extra cost is honest and bounded:** 1–2 weeks of set-up and one more small service. Videos themselves stay where they are
   (Drive); the scene keeps two stills and the fingerprints, so its storage stays small.

### What happens to the Google Sheets

They stop being a place where truth lives.

1. One import brings their rows into the scene (step 6 of the plan). Rows that fail the no-duplicate check are listed for Ahmad, not
   silently dropped.
2. Two steps later (step 8) the agents write to the scene, not to the Sheet. The Sheet tabs for content are renamed as archive and
   left read-only. Nothing is deleted.
3. If a person wants a table, the scene exports one. A Sheet can be an *output*; it is never again an *input*.

### What the media buyer loses and keeps

- **Loses:** `VideoBankItem`, the content half of `CreativeAsset`, `VideoRequest`, `CreativeRequest` and the videos board. They are
  replaced by a read of the scene. This happens late in the plan, one piece at a time, each with a way back.
- **Keeps:** everything about ads, rules, change sets, numbers and order truth. And the task clock (see `07-tasks-review.md` §7).

### What stays open

Every business rule (bank size, when a batch is judged, what counts as a winner, how close two videos must be to count as the same)
is listed for Ahmad in `06-decisions-for-ahmad.md`. None is decided here, and none is written as a fixed number in code: they are
settings he can change.
