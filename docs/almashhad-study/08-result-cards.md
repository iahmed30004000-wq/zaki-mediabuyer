# 08 — Result cards: one short card instead of a wall of text

Mock-up: `prototype/cards.html` (one file, offline, invented data, Arabic, right-to-left). Screenshots, in `prototype/screenshots/`:

| Picture | Shows |
|---|---|
| `cards-1280.jpg` | the wide screen: before and after side by side |
| `cards-390.jpg` | the phone, «بعد»: the Telegram cards and the site cards |
| `cards-390-before.jpg` | the phone, «قبل»: the wall of text as it arrives today |
| `cards-390-details.jpg` | the phone with the details sheet open |

This is the design for how the result of a task is shown, in Telegram and on the site. It changes no task and no setting.

In the mock-up the same supplier result is shown both ways: **today 1,490 characters over 55 lines (56 on a 390 px phone, where one
more line wraps); as a card 154 characters over 7 lines**, with the rest one tap away. The mock-up counts both itself, from the text
it draws.

## 1. What is wrong today

- **A result is a wall.** In the suppliers topic one message stacks several suppliers, each with about twelve lines: name and city,
  category, what they make, website, Facebook, phone and email, minimum order, certificates, export notes, price "not published", a
  rating, a warning. The reader must find the two lines that matter.
- **Nothing remembers.** The same supplier, competitor or product idea arrives again next week as if it were new.
- **No picture.** A product idea or a competitor's ad is described in words. A run on the site cannot hold a picture at all
  (`src/server/workflows.ts:109-112`).
- **The site's own line says nothing.** It posts the task's name, «خلصت» and a summary (`src/jobs/topic-feed.ts:201`).
- **The unread counts** in Ahmad's screenshots (46, 233) say the rest: nobody reads it all.

## 2. The card

**One card = one thing a person can act on.** Always the same parts, in the same order:

*Added 11/12 (the short face).* Ahmad's rule of that day: one number that matters, one state, the decision button, and the
details hidden until he asks. So the card's **face** now carries one of the three facts below, chosen per kind by a setting.
The other two, the warning, the tags and the last change open behind «التفاصيل» (`09-results-board.md` §17;
`10-production-machine.md` §14). The parts and their limits are unchanged; what changed is how many of them are on the face.

| Part | Rule |
|---|---|
| 1. Kind and state | a small icon and the kind in one word (مورد · منافس · فكرة منتج), and one state chip |
| 2. Title | one line, at most 60 characters: the name of the thing |
| 3. Picture | one picture or still, when the thing can be seen (a product, an ad, a video). None otherwise |
| 4. Facts | **three at most**: a label, a value, where the value came from. Which three is fixed per kind (§4), not chosen per card |
| 5. One warning | optional, one short line, only when something stands in the way of a decision («السعر مش منشور») |
| 6. One link | «التفاصيل». Everything else lives behind it |

Under them, one small grey line: who found it and when.

Rules that keep it short:

1. **Three facts, never four.** If a kind needs a different fact, the kind is changed for every card of that kind.
2. **No contact details on a card or in Telegram.** A supplier's phone and email are on the details page only, behind the site's
   sign-in.
3. **No customer data anywhere.** The site already refuses run text that carries it (`refuseIfPrivate`, `src/server/workflows.ts:160`);
   cards pass the same filter.
4. **A number names its source, and a missing number is «—»**, never zero and never a guess (the site's own rule). A score an agent
   gives («8/10») is an opinion: it carries the agent's name as its source, and no rule ever acts on it.
5. **A card never asks for a decision itself.** When Ahmad must decide, the chip says «بدّه قرارك» and the link opens the decision card
   in «بانتظارك», which is where every decision already lives. Money is never approved from Telegram.
6. **Colour follows the site's rule:** red only for danger, gold only for "this needs you". Everything else is quiet.

## 3. Six states

| Chip | Means | Sent to Telegram? |
|---|---|---|
| جديد | seen for the first time | yes |
| تغيّر | seen before, and one of its facts changed (the card says what: «+3 إعلانات من آخر مرة») | yes |
| شفناه قبل ×N | seen before, nothing changed | **no**: the card on the site only counts it |
| بدّه قرارك (gold) | waits for Ahmad | yes, once |
| خطر (red) | something broke or crossed a limit | yes, once; and once more when it is back to normal |
| للعلم | nothing to do | only inside a summary card |

*Added 10/12:* the board writes the gold state «بدها قرارك» (`09-results-board.md` §3), and the build uses that one spelling.
This document, `cards.html` and its pictures keep «بدّه قرارك» as they were drawn.

## 4. One thing, one card: the key

Every kind has a key that says "this is the same thing". A found thing is stored once. Finding it again updates its row (first seen,
last seen, times seen, what changed) instead of producing a new message. This is the no-duplicate rule for research: the system
remembers, not the agent.

| Kind | Key | Its three facts | Picture | Behind the link |
|---|---|---|---|---|
| مورد | the website's domain; else the name and city, normalised | minimum order · certificates · rating | a product photo, if any | what they make, contacts, export notes, price notes, every sighting |
| منافس | the platform and the page | ads running · age of the oldest ad · the offer | a still of the ad | every ad seen from that page; its videos, which are stored as reference links in «المشهد» |
| فكرة منتج | the product's normalised name | the evidence (how many sources) · score · times seen this week | the product photo | the sources, similar products, reference links in «المشهد», earlier verdicts, the expected price («—» until known) |
| روابط مرجعية | the product and the day | added · refused as repeats · bank now out of its target | two stills | opens «المشهد» on that product |
| مشهورة | the platform and the account | state of contact · product · what her videos brought | a still | her item in «المشهد» |
| تنبيه مراقبة | the task and its subject | what crossed the limit · since when · what was done | — | the run's page |
| جولة إعلانات | the task and its slot | paused · raised · waiting for you | — | the round's page |
| ملخص | the task and the day | three numbers of the day | — | the full report |

*Added 10/12:* the kind «مشهورة» is now «مشاهير», one card per page on the results board. Its key is the same. Its three facts
are المنتج · الرد · النتيجة, and behind its link is the page's record on the board, not an item in «المشهد»: Ahmad moved the talk
with well-known pages to the media buyer (`09-results-board.md` §13).

## 5. In Telegram

Telegram is the bell. **One message per run**, whatever the run found.

*Added 11/12:* the bell is now **one line and one link**, sent only when something needs somebody
(`09-results-board.md` §17). The longer message below is the shape of 10/12, kept as the record of it.

**As plain text it works from the first day**, because the site's adapter sends text only (`src/adapters/telegram.ts:47`). A run that
found three suppliers sends this, and nothing else:

```
3 موردين جداد · علب وعبوات
مصنع العبوات الأول · جديد
• أقل طلبية: 500 قطعة
• الشهادات: 2
• التقييم: 8/10
انتبه: السعر مش منشور
و2 كمان بالتفاصيل: رابط واحد
```

Seven lines at most: a head line, the best thing with its state, three facts, one optional warning, one link that also says how many
more there are.

**After step T6 of the plan** the same message arrives as a card with a picture and one button, and the other things of the run are
one line each under it (their title and their first fact).

**A watcher that found nothing sends nothing.** The four rules printed in the mock-up are the whole contract with Ahmad:
«رسالة وحدة لكل تشغيل · 3 حقائق بالكتير · رابط واحد للتفاصيل · السكوت = كله تمام».

## 6. On the site

*Added 10/12:* Ahmad approved the cards and asked for more around them: a board, history, filters, saved views, buttons and motion.
`09-results-board.md` is that design. The card described in this document is the card the board shows. The page layout and the four
filters of the first line below are replaced there by the board, its list view and its saved views.

- The results page becomes cards, newest first, one column on a phone and three on a wide screen, with filters: «الكل · بدّه قرارك ·
  جديد · تغيّر».
- Each fact shows where it came from as a small tag (موقع المورد · مكتبة الإعلانات · ميوز), the way every number on the site already
  carries its source.
- A card is built from parts the site's kit already has (`src/components/ui/card.tsx`, `chip.tsx`, `facts-table.tsx`, `sheet.tsx`), so
  it adds no new visual language and keeps the UI rules at zero.
- Tapping a card opens its details: every field, the source of each, the history of sightings and changes, the full text of the run
  (up to 6,000 characters, as today), and the links. This is where the long text lives. It is read when it is wanted, not pushed.
- A thing seen again with nothing new is one quiet line with «شفناه قبل ×3». Its old card is updated; no new card is made.

## 7. Three examples (invented data, the same as in the mock-up)

### A. Supplier

*Today:* about twelve lines per supplier, three suppliers in one message, every day.

| | |
|---|---|
| Kind and state | مورد · **جديد** |
| Title | مصنع العبوات الأول |
| Picture | a product photo |
| Facts | أقل طلبية: 500 قطعة (موقع المورد) · الشهادات: 2 (موقع المورد) · التقييم: 8/10 (ميوز) |
| Warning | السعر مش منشور |
| Behind the link | the city, the category, what they make, export notes, «السعر —», the contacts (on the site only), the source, the last update |

A week later the same factory is found again with a lower minimum order: no new supplier message. Its card becomes **تغيّر** and
says what changed.

### B. Competitor radar

*Today:* a daily text describing pages and ads.

| | |
|---|---|
| Kind and state | رادار المنافسين · **تغيّر** |
| Title | صفحة منافس أ · نفس المنتج |
| Picture | a still of the ad |
| Facts | إعلانات شغّالة: 7 (مكتبة الإعلانات) · أقدم إعلان: من 23 يوم (مكتبة الإعلانات) · العرض: 2 بسعر 1 (ميوز) |
| What changed | +3 إعلانات من آخر مرة |
| Behind the link | every ad seen from this page with its dates, «سعر المنافس —» until known; the videos are stored as reference links in «المشهد» and pass its no-duplicate door |

### C. Product idea

*Today:* ten tasks, eight topics, every day, with no memory of what was already proposed.

| | |
|---|---|
| Kind and state | فكرة منتج · **بدّه قرارك** |
| Title | منتج تجريبي: منظّم أسلاك مغناطيسي |
| Picture | the product photo |
| Facts | الدليل: 2 مصادر (ميوز) · العلامة: 8/10 (ميوز) · شفناه: 3 مرات بأسبوع (مكتبة الإعلانات) |
| Link | «التفاصيل والقرار» |
| Behind the link | the sources, «سعر البيع المتوقع —» until known, and the decision itself, which is taken on the site and not in Telegram |

## 8. The shape of a card (for the build)

`log_run` gains one optional field, `cards`, at most ten per run. Nothing else in the tool changes.

```json
{
  "kind": "supplier",
  "key": "supplier:example-packaging.test",
  "title": "مصنع العبوات الأول",
  "state": "new",
  "facts": [
    { "label": "أقل طلبية", "value": "500 قطعة", "source": "موقع المورد" },
    { "label": "الشهادات", "value": "2", "source": "موقع المورد" },
    { "label": "التقييم", "value": "8/10", "source": "ميوز" }
  ],
  "warn": "السعر مش منشور",
  "image": "https://…",
  "details": "https://…"
}
```

Checks on the way in: the kind and the state are from fixed lists; a title has at most 60 characters, a label 20, a value 60, a
warning 60; at most three facts; links start with `https://`, as a run's links already must; every text passes the customer-data
filter. `state` may be left out: from plan step T5 the site sets «جديد», «تغيّر» or «شفناه قبل» itself from the key, so an agent cannot
call an old thing new.

**Added 10/12 (results board).** Two rules that the board of `09-results-board.md` needs from this shape. The cards of a run
that has ended are not rewritten: a later `log_run` for the same run may not change them, so a request a person made from a
card keeps pointing at what that person saw (its §11, B10). And the browser never loads a picture from the address as it
stands (same section, B8).

## 9. Where the full detail lives

| The result is | The one link opens |
|---|---|
| a found thing (supplier, competitor, product idea) | its page on the site: all fields and its history |
| content (reference links, videos, hooks, a competitor's videos, an influencer) | «المشهد», on that product or item |
| a watcher's alert, an ad round, a summary | the run's page on the site, with the full report |
| a decision | its decision card in «بانتظارك» |

*Added 10/12:* an influencer is no longer content of «المشهد». Its link opens its card on the results board
(`09-results-board.md` §13).

So there is one place per kind of detail, and Telegram holds none of it.

## 10. What it changes

From `07-tasks-review.md` §6: about 75 to 270 messages a day become about 12 to 20, each one a card that can be read in a few
seconds, and none of them repeats what was already seen.

## 11. What the mock-up is, and is not

It shows the look and the wording at 390 px and 1280 px: the before and the after (side by side on a wide screen, behind a
«قبل / بعد» switch on a phone), the text card that works today, the card with a picture and a button, the site cards, and the details
sheet that every «التفاصيل» opens. It uses the site's own colours, type sizes and shapes (`src/app/themes.css`, `tailwind.config.ts`,
`src/components/ui/`) and the same two fonts as the scene prototype (licences in `prototype/FONTS-LICENSE.txt`).

What it does not do:

- It draws four of the six states (جديد · تغيّر · بدّه قرارك · شفناه قبل). «خطر» and «للعلم» are described in §3 and not drawn.
- The filter chips above the site cards are drawn, not working.
- The made-up paths in the wall and in the text card (`…/r/7f3a`) lead nowhere.
- It is not connected to anything: no task, no Telegram group and no real name is in it.
