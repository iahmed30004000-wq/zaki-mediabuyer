# 10 — The production machine: from libraries to ad videos, path by path

«ماشينة التصنيع»: the part of «المشهد» that turns numbered pieces into finished ad videos, alone, and learns from real orders
which paths to make next.

> **Note of 11/12, after Ahmad approved the design.** He then asked for a working loop before any screen, and corrected four
> things. They are designed in `13-loop-build-order-ar.md`, and **where this document differs, file 13 wins**: (1) the build
> order (§19 here keeps each step's conditions; the order is file 13 §5); (2) how a batch is picked and how the machine learns
> (§8.4 and §8.6 here are replaced by file 13 §2: a written question for every video, a five-rung diagnosis of every loss, a
> confirm step before multiplying, and learning on attributes rather than on single pieces); (3) storage: nothing stays on the
> server, every piece is its own file on Drive and the scene keeps the map (file 13 §6.1); (4) Flow also generates product
> shots from a written description, as a kind of its own, and the voice is settled in file 13 §4 and §6.4 (evening of 11/12:
> the free Google AI Studio voice, or an open voice model on his own machine; no ElevenLabs, no Microsoft voice and no
> spending, so the Azure and ElevenLabs rows of §15.2 here are history). The
> model that understands and explains is his own local model (file 13 §6.5); every number still comes from code.

Mock-up: `prototype/machine.html` (one file, offline, invented data, Arabic, right-to-left; it is downloaded and opened in a
browser). Pictures of it are in `prototype/screenshots/`, listed in §20. Nothing here is built: this is a design, a mock-up and a
plan. No application code, no task and no setting was changed.

**How this document is laid out.** §1 says what was asked and what exists. §2 is the whole machine on one page, with the drawing.
§3 and §4 are the two sections Ahmad asked for by name, in Arabic: what the YUVA ads teach, and what must not be copied from
them. §5–§12 are the design of the machine. §13 and §14 are his orders of 11/12: the bank lives inside the scene, with the border
between the scene and the media buyer drawn; and every result is a short card, with an example before and after. §15 compares
the tools and their prices. §16 is what happens when something goes wrong. §17–§18 are the screens and the settings. §19 is the
build plan. §20 is the mock-up and what was checked on it. §21 lists what only Ahmad can decide. §22 is what could not be
verified, and the sources.

**Words, each with one meaning.**

| Word | Means |
|---|---|
| **Piece** «قطعة» | one numbered item in a library: a hook, a clip, an ending, a selling point, a script, a voice take, a music track |
| **Beat** «مقطع» | one unit of meaning in a script: its role, its line, its key word, and what must be seen while it is said |
| **Shape** «شكل» | the order of the beats' roles in a video (YUVA's shape: phenomenon, bridge, pain, product, proofs, dream, offer) |
| **Path** «مسار» | one exact choice of pieces for one video: this hook, this script, this clip for each beat, this ending, this voice, this music. One path is one video |
| **Render** | a file made from a path. A path can be rendered again after a fix; it stays the same path |
| **Pattern** «نمط» | what a path is *like*, without naming its pieces: its shape, angle, kind of hook, pace, kind of voice, mood of music, style of captions, kind of ending. §8.5 calls these its genes |
| **Golden path** «سيال ذهبي» | a path whose video won on real orders |
| **Golden pattern** «نمط ذهبي» | the genes of a golden path that the numbers say carried the win |

`03-data-model.md` called the recipe of one video a `pattern`. From here on that is a **path**, and `pattern` means the genes.
`03` carries a dated note that says so.

## 1. What Ahmad asked for, and what exists today

### 1.1 His flow (10/12, 22:28), kept as he said it

1. Per product, build the libraries: reference links, hooks (general viral, product viral, AI), «لقطات دخيلة», product videos,
   endings and calls to buy, selling points. **Every piece gets a stable number and name, knows its file, its Google Drive link
   and the link it came from.**
2. Agents feed it: Muse searches for links; Claude or Gemini downloads them to Drive; the machine cuts them into clips, pulls out
   «لقطات دخيلة», or generates the missing ones.
3. **Every clip is matched to the script and the product by meaning, never at random.** A hoodie scene never brings a clip that
   has nothing to do with the hoodie; for ماء الكمأة it brings truffle, desert and eye-care shots; for a product made from
   turmeric it brings the clip that talks about turmeric's benefits.
4. «المجمّع» counts what is possible (200 hooks × 200 clips × 200 endings) and **ranks** the combinations instead of making all.
5. A video is a **path**: hook 12 → clips 3 and 4 → ending 7 → voice-over → a rendered video with its own number → Drive. Every
   path is recorded. No two identical paths, no repeated combination.
6. A path that wins in the ads, decided on real OMS confirmed and delivered numbers through the media buyer, becomes a **golden
   path**: its pattern is learned and reused with new pieces. On the map a path is a nerve current, a golden path a golden one.
7. Claude is the brain that controls the machine through APIs, MCP and Chrome.

### 1.2 What he added the same evening

- **22:30 · «المشهد» is no longer view-only.** From inside the scene he, and Claude as the brain, can act: start a path, ask for
  more clips or links, approve a golden path, repeat a golden pattern with new pieces, retire a weak piece, open a result on
  Drive. Anything that spends money or launches ads stays a request for his approval, and the duplicate lock blocks every action
  that would repeat a combination. (§11)
- **22:30 · The work does not have to look like a brain.** The brain is the map and the identity. The work itself (lists of
  pieces, paths, renders, approvals) uses whatever is clearest and fastest: cards, lists, panels, opened from the map. (§17)
- **22:32 · The AI chooses the paths and does all the production by itself.** Ahmad does not pick paths. He watches the work on
  the map. The AI works through the full ranked set and never repeats a combination. His only decisions are spend and launching
  ads. (§8, §12)
- **23:23 · OpenMontage was used in real work**, on the YUVA hoodie ads, and is to be treated as a proven montage engine. (§15.1)
- **Late 10/12 · the YUVA files, with his warning:** «بدي يستخرج الباتن، ويروح التقليد الأعمى، أنا ما بحب». Take the pattern; do
  not copy the numbers and the templates. (§3, §4)

And on 11/12, after he sent the description of today's Sheets and Telegram topics «عشان ياخد فكرة»:

- **No Sheets, and nothing like them.** «أنا ما بدي شيتات لأنها معجوقة، بدناش عجقة بأي مكان». The libraries of every product live
  inside the scene, in place of the tabs that hold them today. (§17, `11-from-to-ar.md`)
- **The bank itself lives in the scene:** the videos, their names and numbers, and the possibilities. The media buyer only takes
  from it, «اعطيني 5 فيديوهات جاهزة لهالمنتج بهالبلد», and says what happened to them. There is no second bank. The scale log
  and the decisions on campaigns stay in the media buyer. (§13)
- **Not as a table.** Video cards inside the product's cluster, one simple filter, the details one tap away, and on a phone one
  clear decision a screen. (§13.5)
- **The file stays on Drive.** It is never copied to the scene or to the media buyer. One arrow: Drive (the file), the scene (the
  record and the possibilities), the media buyer (the link and the result). (§13.1)
- **Every result is a short card:** one number that matters, one state, the decision button, the details hidden until asked for.
  No long text, no second card for the same thing, and every source in the same shape. (§14)

### 1.3 What exists today

- **The team's line** (the file "how we make ad videos", read in full): links by Muse; transcription; a 30-second script in the
  Syrian dialect fitted to the product; a voice-over; pictures per scene; animation by people; montage; delivery to the product's
  Drive folder with a number, a row in a register and an upload to the ad account's library. A target of about fifty unused
  videos per running product, and strict rules against repeats: never the same link, never the same video under another link,
  never the same real footage in two ads, never the same combination. People carry these rules in their heads and in Sheets.
- **The YUVA build programs** (§3): one settings file per ad in, one finished ad out. They prove that a 30-second ad can be
  assembled by a program from a voice file, a list of shots and a list of lines.
- **In the media buyer:** a register of finished videos and its bank target (`BANK_TARGET`, `src/core/video-board.ts:16`), where
  the state of a video is a word somebody writes (`prisma/schema.prisma:1035-1036`) and a working copy of every video file is kept
  on the site's own disk (`src/jobs/creative-intake.ts:99-100`): §13 ends both; the
  numbers of every ad per day, with three-second views, complete views and the four quarter marks of watching
  (`prisma/schema.prisma:315-337`); the names of products by family (`src/core/product-family.ts:22-30`); the ad's name, which
  already has a place for a creative code, a hook code and an angle code (`src/core/naming.ts:7`); and a job that marks a winner
  as tired and asks for new hooks on the same body, once per video (`src/jobs/fatigue.ts:3-4`).
- **In this study:** the scene as its own system that owns all content (`02-options.md`, option C), its data model and three
  locks (`03-data-model.md`), its map (`04-scene-design.md`) and its build plan of 35 steps (`05-build-plan.md`). Steps 19–26
  of that plan say "combinations, learning, promotion" in one line each. **This document is those lines, designed.**

### 1.4 What changes in the earlier documents

| Earlier | Now |
|---|---|
| "The display only reads" (`03`, rule 7; the last line of the card in `04`) | the scene acts, through the action layer of §11. Every action is a recorded event, with a guard |
| `pattern` = the recipe of one video (`03`) | that is a **path**; `pattern` is the genes |
| a clip has a kind, a scene tag and an origin (`03`, step 12 of `05`) | a clip has a number, a name and a full sheet of meaning (§6) |
| "the planner spreads every piece evenly" (step 19 of `05`) | the assembler counts, ranks and picks a batch that is both the best and the different (§8) |
| a winner's children are "the same recipe with one piece changed" (step 26 of `05`) | three kinds of reuse, each with its lock (§10) |
| Ahmad adopts a winner (step 26 of `05`) | the numbers make a path golden by his rule; whether he also confirms it is decision 41 |
| a read-only Drive permission for a service account (step 9 of `05`) | a service account cannot hold the finished videos (§15.5) |
| the door "Bank v1" gives counts and the ready videos (step 29 of `05`) | it also takes a market and a count, holds what it hands, and the state of every video comes back computed from Meta's ads (§13.3, §13.4) |
| not noticed in `01`: the media buyer's intake keeps a working copy of every video for the upload job (`src/jobs/creative-intake.ts:99-100`) | the file stays on Drive and is read from there at the moment of the upload (§13.3) |
| a card has three facts (`08`, §2) and a run's Telegram message has seven lines (`08`, §5) | one number on the face, the rest behind a tap; Telegram is one line and a link (§14) |

## 2. The machine on one page

```mermaid
flowchart TD
  subgraph FEED["1 · Feed — the agents"]
    A1["Muse finds links"] --> A2{"Lock 1<br/>same link?"}
    A2 -->|new| A3["Gemini or Claude downloads to Drive"]
    A3 --> A4{"Lock 2<br/>same file?"}
  end
  subgraph READ["2 · Understand — automatic"]
    B1["Hear: every word with its time"] --> B2["Cut into shots"]
    B2 --> B3["See: tags, text on screen, clean frame"]
    B3 --> B4{"Lock 3<br/>same pictures?"}
    B4 -->|new| B5["Numbered pieces in their libraries"]
  end
  subgraph PLAN["3 · «المجمّع»"]
    C1["Count: all · meaningful · makeable"] --> C2["The bottleneck: ask for exactly what is missing"]
    C1 --> C3["Rank, then pick a batch: the best and the different"]
    C3 --> C4{"Lock 4<br/>same recipe? same seconds?"}
  end
  subgraph MAKE["4 · One path, one video — automatic"]
    D1["Script: a shape filled with lines"] --> D2["Voice take, and its word times"]
    D2 --> D3["A clip for every beat, by meaning, then checked"]
    D3 --> D4["Render sheet → montage"]
    D4 --> D5{"Exit checks"}
  end
  subgraph OUT["5 · Out"]
    E1["The file stays on Drive<br/>the scene writes its record: the bank"] --> E2["A request: test it?<br/>Ahmad answers in «بانتظارك»"]
    E2 -->|yes| E3["The media buyer takes the card and the link<br/>and runs the ad"]
  end
  subgraph LEARN["6 · Learn"]
    F1["What happened comes back: the state from Meta's ads<br/>the numbers: OMS confirmed and delivered"] --> F2{"Verdict<br/>after the waiting days<br/>and the minimum sample"}
    F2 -->|won| F3["Golden path, and its pattern"]
    F3 --> F4["Children: the same pattern with new pieces"]
    F2 -->|lost, ordinary or not yet| F5["Every piece's score moves a little"]
  end
  A4 -->|new| B1
  B5 --> C1
  C4 -->|new| D1
  D5 -->|pass| E1
  D5 -->|fail: back to the stage that failed| D1
  E3 --> F1
  F4 --> C3
  F5 --> C3
  C2 --> A1
```

**The thirteen rules of the machine.** Every later section is one of these, worked out.

1. **Every piece has a number, a name, a file, a Drive id and a source.** A number is never used again, even after the piece is
   retired.
2. **Nothing comes in twice and nothing is made twice.** Four locks: the same link, the same file, the same pictures, the same
   recipe (and inside it, the same seconds of the same footage).
3. **A clip is chosen by meaning, then checked, never at random.** The choice keeps its reason, and anyone can read it.
4. **The hook and the product are real footage.** A generated shot is a patch for a supporting moment, under a cap.
5. **The voice is the skeleton.** Every cut, caption and end-card step is placed from the times of the spoken words.
6. **The machine counts before it makes.** It knows how many different videos its libraries can still give, which piece runs out
   first, and it asks for that piece before the line stops.
7. **It ranks; it does not make everything.** Each batch is the best the numbers know of, plus a share of the untried.
8. **A video leaves only through the exit checks.** A failed check sends it back to the stage that failed.
9. **Only real orders make a path golden.** Watching numbers from Meta only steer what is tried next. Under the minimum sample
   the answer is "not yet".
10. **The machine makes videos alone; money is Ahmad's.** Spending on ads and launching them are requests in «بانتظارك». The
    tools' own cost runs under a monthly cap he sets.
11. **Every value is a setting, and every action is an event.** No number of this document is fixed in code. Every action has
    a name, a time, a doer and, where one exists, a way back.
12. **One bank, in the scene, and one arrow.** The file stays on Drive; the scene holds the record and the possibilities; the
    media buyer takes the link and returns the result. A video's state is computed from Meta's ads and typed by nobody.
13. **Every result is a short card.** One number that matters, one state, the decision button, the details behind a tap. One
    card per thing, whatever the source, and no table anywhere.

## 3. الأنماط المستخرجة من يوفا

*(هالقسم واللي بعده بالعربي لأنو أحمد طلب يقراهم بنفسه. قواعد المونتاج اللي بتطلع منهم مكتوبة للّي رح يبني بالقسم 9، وكل قاعدة هناك
بترجع لرقم مبدأ من هون.)*

**من وين الدليل:** سبع ملفات بعتهم أحمد 10/12: شرح الطريقة (`yuva-ads-pipeline.md`)، وبرامج البناء اللي طلّعت إعلانات الهودي
(`cfgs.py` · `gen.py` · `ad2.py` · `build7.py` · `build8.py` · `build9.py`). قريتهم كلهم سطر سطر، **وما شغّلتهم**: الفيديوهات
والأصوات والخطوط مش معهم. الأرقام اللي تحت معدودة من الملفات نفسها: فيهم خطة تمن إعلانات (من التالت للعاشر)، 83 لقطة، من 33 ملف
لقطات.

**كلمة صريحة قبل ما نبلّش:** الملفات بتقول **شو انعمل وليش اللي عملوه شافوه صح**. ما فيها ولا رقم من الإعلانات (كم طلب جاب كل
فيديو). فما بقدر أقول أي قرار من هدول هو اللي جاب الطلبات. عشان هيك كل مبدأ تحت بيدخل الماكينة **كفرضيّة بتتجرّب**، مش كقانون:
الماكينة بتغيّره من فيديو لفيديو، وطلبات الـ OMS المؤكدة هي اللي بتحكم إذا المبدأ صح لهالمنتج ولا لأ. هاد هو الفرق بين «نمط» و«تقليد».

**كيف تقرا كل مبدأ:** المبدأ ← ليش بيشتغل ← الدليل من الملفات ← كيف الماكينة بتطبّقه (وشو بتغيّر فيه).

### ن1 · أول ثواني: شي حقيقي وغريب بيوقّف الإصبع، وإله علاقة بالوجع

- **ليش بيشتغل:** الواحد بيقرّر بأول ثواني إذا بيكمّل. لقطة حقيقية وغريبة بتنصدّق وبتنشاف؛ اللقطة اللي مبيّنة معمولة بالذكاء
  الاصطناعي بتنحسّ كذب. والهوك مش أي غرابة: هو **وجع الزبون مكبّر لآخر حد** (برد سيبيريا ← برد بيتك)، فالجسر للمنتج بيصير جملة وحدة.
- **الدليل:** جدول القالب بالشرح (الهوك: «لقطة فيروسية غريبة بتوقّف السكرول») · قاعدة القسم 4: «الهوك دايماً لقطة حقيقية، والذكاء
  الاصطناعي للّقطات المساعدة القصيرة بس» · بـ `cfgs.py` أول مجموعة بكل إعلان من السادس للعاشر ملفاتها `hk_…` (لقطات حقيقية)، وصوتها
  الأصلي مسكّر. الاستثناء الوحيد الإعلان الخامس (`build9.py`): هوكه لقطة مولّدة (`V5_stove`)، وهو قبل ما تنكتب القاعدة. وجملة الجسر
  مكتوبة بالشرح: «مش لازم تروح لهناك لتحس بهالبرد… بيوتنا صارت هيك».
- **الماكينة:** خانة الهوك ما بتقبل إلا قطعة **أصلها حقيقي** (قفل، مش ذوق). كل هوك بينوسم بـ«الوجع أو الرغبة اللي بيكبّرها» (برد ·
  حكّة · طنين · نشفان…)، والمطابقة بتجيب لكل منتج الهوكات اللي بتكبّر **وجعه هو**. والجسر بينكتب جديد لكل هوك ولكل منتج من النمط
  «ظاهرة ← مش بعيدة عنك ← وجعك»، مش بنفس جملة يوفا. طول الهوك مدى بإعداد، والماكينة بتتعلّم الأحسن لكل منتج.

### ن2 · فكرة وحدة بكل لقطة، والقصّ على الكلمة مش عالساعة

- **ليش بيشتغل:** لما الصورة بتتغيّر مع أول كلمة من الفكرة الجديدة، العين والأذن بيوصلهم نفس الشي بنفس اللحظة، والفيديو بيمشي
  بسرعة بلا ما يضيّع.
- **الدليل:** بـ `cfgs.py` كل إعلان مقسوم «مجموعات»، وكل مجموعة بتبلّش عند كلمة من النص (`groups=['بسيبيريا','بس مش لازم','جرّب',…]`).
  بـ `gen.py` (السطر 66) القصّة بتنحط قبل الكلمة بـ0.08 ثانية. والنتيجة: من 9 لـ12 لقطة بكل إعلان قبل بطاقة النهاية، يعني لقطة
  كل ثانيتين ونص تقريباً. ولما في تعداد («قدّام التلفزيون · وقت الدراسة · وبالنوم») المجموعة بتنقسم تلات لقطات (`build8.py`).
- **الماكينة:** النص بينخزّن «مقاطع معنى»، وكل مقطع إله سطره وإله «شو لازم ينشاف». القصّات بتنحسب من توقيت الكلمات الحقيقي
  بالتعليق الصوتي، فكل قصّة بتيجي قبل أول كلمة من مقطعها بشعرة (والشعرة إعداد). عدد اللقطات بالمقطع وسرعة الإيقاع **متغيّرات**
  بتتجرّب، مش ثوابت.

### ن3 · الصوت أول: توقيت التعليق هو الهيكل، وكل شي تاني بيتعلّق عليه

- **ليش بيشتغل:** الإعلان بالآخر بيّاع عم يحكي، والصور بتشرح كلامه. لما الصورة بتلحق الكلام ما بيصير في لقطة «معلّقة» بلا معنى.
- **الدليل:** `gen.py` ببني كل شي من ملف الصوت: السكتات ← بداية كل جملة ← الصوت المشدود ← مواعيد القصّات ← طول كل لقطة ← مواعيد
  خطوات الطلب ← طول بطاقة النهاية (السطور 36–78). ونصوص الإعلانات من السادس للعاشر بين 57 و68 كلمة، وبتطلع 29–30 ثانية.
- **الماكينة:** ترتيب تصنيع المسار ثابت: نص ← صوت ← توقيت ← صورة ← مكس. وعدد كلمات النص بينحسب من الطول المطلوب ومن **سرعة
  الصوت المختار مقيوسة** (كم كلمة بالثانية)، مش من رقم محفوظ. هيك الماكينة بتعمل إعلان 20 ثانية أو 40 بنفس الطريقة.

### ن4 · كلام مشدود بلا هوا ميّت، ونفَس قبل العرض

- **ليش بيشتغل:** السكتة الطويلة بتطفّي الحماس. بس سكتة صغيرة قبل العرض بتخلّي العرض «يوقع». والتسريع الزايد بيخرّب اللفظ.
- **الدليل:** `gen.py` (السطور 39–50): الفراغ بين العبارات 0.06 ثانية، بعد آخر الجملة 0.13، وقبل «اطلب» 0.26؛ والصوت بيبلّش عند
  0.25؛ وإذا الإعلان لسا أطول من 28.4 ثانية بيتسرّع، وأبداً مش أكتر من 1.15. بالبرامج الأقدم الفراغات كانت مكتوبة بالإيد (`build7.py`).
- **الماكينة:** الفراغ بيتحدّد حسب **دور المكان** (جوّا الجملة · آخر الجملة · قبل ظهور المنتج · قبل العرض)، وكل واحد مدى بإعداد.
  ولكل صوت سقف سرعة طبيعية. وإذا النص ما بيساع، الماكينة **بتقصّر النص** قبل ما تسرّع الصوت.

### ن5 · ظهور المنتج «حدث»، وبيجي بكّير

- **ليش بيشتغل:** لحظة دخول المنتج هي الانتقال من المشكلة للحل؛ لازم تنحسّ بالعين وبالأذن، وتيجي قبل ما الزبون يفلت.
- **الدليل:** بكل الإعلانات التمانية المجموعة التالتة (ظهور المنتج) عليها وميض أبيض وضربة صوت (`BOOM` بـ `cfgs.py`: `'tr':'fadewhite'`
  و`'sfx':'boom'`) · والشرح: «ظهور المنتج 6–8 ثواني… مع ضربة صوت» و«دايماً وميض أبيض وضربة».
- **الماكينة:** كل شكل فيديو فيه مقطع «ظهور» واحد وعليه **علامة** (وميض · تقريب مفاجئ · ضربة صوت · سكتة وبعدها ضربة…). نوع العلامة
  وموعدها (كنسبة من طول الفيديو) متغيّرات بتتجرّب. ولقطة الظهور لازم تبيّن **المنتج نفسه** واضح (قفل).

### ن6 · الدليل لقمات صغيرة ومحسوسة، وكل ادّعاء معه صورته

- **ليش بيشتغل:** «كيلو و150 غرام» و«فرو أبيض كثيف» بينصدّقوا أكتر من «ممتاز وفخم». ولما الصورة بتفرجي نفس اللي عم ينقال، الادّعاء بيثبت.
- **الدليل:** مقطع الأدلة بالقالب (الوزن · الفرو · البطانة · الخيوط · المقاس)، وبـ `cfgs.py` كل ادّعاء إله لقطته وسطره (لقطة الفرو
  `tk2006` ومعها صوت خشخشة `rustle`) · والكلمات الإلزامية بتنفحص ببرنامج قبل التسليم (القسم 6 من الشرح).
- **الماكينة:** نقطة البيع قطعة فيها: الادّعاء، الرقم أو التفصيل المحسوس، «شو لازم ينشاف»، وصوت مساعد إذا في. والمطابقة لازم تلاقي
  لقطة **بتفرجي نفس الادّعاء**؛ إذا ما في، الادّعاء بيطلع من هالمسار أو بينطلب إله لقطة. والكلمات الإلزامية لكل منتج إعداد، والفحص
  بيسمعها بالصوت النهائي.

### ن7 · سطر قصير عالشاشة، وكلمة وحدة ملوّنة

- **ليش بيشتغل:** كتير ناس بتشوف بلا صوت. السطر القصير بينقرا بلمحة، والكلمة الملوّنة بتقول للعين «هاي المهمة».
- **الدليل:** بـ `cfgs.py` كل لقطة إلها سطر واحد: من كلمتين لسبع كلمات، وسطرين بالكتير، والكلمة المفتاح بين نجمتين بتطلع ذهبية
  (`line()` و`GOLD` بـ `ad2.py`). 82 لقطة من 83 فيها كلمة ملوّنة. والنص بيدخل بحركة «نطّة» صغيرة (السطر 172). وملاحظة أحمد
  بملف طريقة الشغل: الكتابة لازم تيجي **على الكلمة المنطوقة بالزبط**.
- **الماكينة:** الكلمة الملوّنة مش عشوائية: هي «الكلمة المفتاح» تبع المقطع (الفايدة أو الرقم)، وبتنخزّن مع النص. وطريقة الكتابة
  متغيّر بنوعين (سطر لكل لقطة · كلمة كلمة مع الصوت). واللون من ألوان المنتج نفسه، مش ذهبي يوفا. وأقصى كلمات بالسطر إعداد.

### ن8 · الصوت طبقات: التعليق فوق، الموسيقى محسوسة وتحته، وأصوات صغيرة بتعلّم اللحظات

- **ليش بيشتغل:** إذا الكلام ما انفهم، ما في بيع. الموسيقى بتعطي الجو وبتعلى بالسكتات لحالها، والأصوات الصغيرة بتخلّي القصّة
  واللحظة المهمة «تنحسّ».
- **الدليل:** `gen.py` (السطر 79): الموسيقى 0.13، والتعليق 1.6، وصوت القصّة 0.14 · `ad2.py`: الموسيقى بتوطى تحت الصوت لحالها
  (السطر 216)، التعليق منضّف ومضغوط خفيف (214)، صوت «هوا» على كل قصّة (229)، ضربة عند الظهور، ورنّة وطقّة عند بطاقة النهاية (231)،
  وعلوّ الصوت النهائي −14 (السطر 236) · صوت اللقطات الأصلي مسكّر من الخامس وطالع، وكان مخلّى واطي بهوكات التالت والرابع.
- **الماكينة:** المكس بينكتب **كعلاقة** مش كرقم: «الموسيقى أوطى من التعليق بهالقد وهو عم يحكي، وبترجع تعلى بالسكتات». الماكينة
  بتقيس علوّ التعليق وعلوّ الموسيقى وبتظبّط الصوت لحتى تتحقّق العلاقة، وبتفحصها بعد التصدير. الـ13% هي اللي طلعت لموسيقى وحدة وصوت
  واحد؛ موسيقى تانية بدها رقم تاني. و«صوت الهوك الأصلي» متغيّر: بينخلّى لما الصوت نفسه جزء من الغرابة.

### ن9 · كل لقطة فيها حركة، ولا شي واقف

- **ليش بيشتغل:** الحركة الخفيفة بتمسك العين. اللقطة الجامدة بتبيّن رخيصة أو معطّلة.
- **الدليل:** `ad2.py`: كل لقطة عليها تقريب خفيف 1.10 وسحبة بطيئة بتتبدّل جهتها من لقطة للتانية (السطور 126–129) · اللقطة الأقصر
  من مكانها بتتبطّأ بنعومة، وما بتتسرّع إلا إذا انطلب (`gen.py` السطر 75) · فحص «ولا لقطة جامدة» بالشرح · والانتقالات 0.22 ثانية
  من قائمة ترتيبها غير بكل إعلان (`trans` بـ `cfgs.py`).
- **الماكينة:** لكل لقطة حركة بتنختار حسب **وين الشي المهم بالصورة** (تقريب عليه أو سحبة باتجاهه). فحص اللقطة الجامدة بيصير مرتين:
  لما القطعة بتدخل المكتبة، وعلى الفيديو النهائي. والتبطيء إله حد جودة؛ إذا اللقطة قصيرة كتير الماكينة بتاخد غيرها.

### ن10 · كادر نضيف: ولا كتابة غريبة، ولا علامة منافس، والمنتج الصح

- **ليش بيشتغل:** كتابة منافس أو منتج غلط بلقطة وحدة بيكسروا الثقة بالإعلان كله. وإعادة التأطير بتنقذ لقطة حلوة.
- **الدليل:** جدول الفحص بالشرح (الهودي مسكّر وسادة · ولا نص عالشاشة · ولا لقطة جامدة · مش مكرّرة) · لقطة «الروب المفتوح»
  (`tk2015`) انشالت وانحطّت بقائمة الممنوع · بـ `cfgs.py` تقريب 1.25 و1.34 و1.4 ولحد 1.5 عشان الكتابة تطلع برّا الكادر
  (`T1` · `LOGO` · `PATCH`).
- **الماكينة:** لما القطعة بتدخل، قراءة الكتابة وكشف العلامات بيعطوها «أكبر كادر نضيف» وكم تقريب بدها. إذا التقريب أكتر من الحد
  (إعداد) القطعة ما بتنفع. وفحص «هاد منتجنا بالزبط؟» بيصير مقابل صور المنتج المثبّتة. ولكل منتج قائمة ممنوع ومعها السبب.

### ن11 · تنويع مقصود بين الإعلانات

- **ليش بيشتغل:** الإعلانات اللي بتشبه بعض بتتعب بسرعة، والزبون بيحسّ إنو شافها.
- **الدليل:** الشرح: «صوت **مختلف** لكل إعلان عشان ما يتشابهوا» · قائمة الانتقالات ترتيبها غير بكل إعلان · وكل هوك بإعلان واحد
  بس (معدود من الملفات: ولا ملف هوك تكرّر بإعلانين).
- **الماكينة:** التنويع **بينقاس**: مسافة بين كل مسارين (القطع، الصوت، الموسيقى، الشكل، الإيقاع)، وحد أدنى للمسافة جوّا الدفعة
  الوحدة، وسقف لكم مرة لقطة بتطلع. المجمّع ما بيرتّب عالأحسن بس، بيرتّب عالأحسن **والمختلف**.

### ن12 · النهاية بتقول شو تعمل خطوة خطوة، مع الصوت، وبتشيل الخوف

- **ليش بيشتغل:** زبون الدفع عند الاستلام بدّه يعرف الطريق بالزبط وإنو ما في مخاطرة. والخطوات اللي بتطلع عالشاشة مع الصوت بتوصل مرتين.
- **الدليل:** `ad2.py` (`cta2`، السطور 75–104): تلات خطوات مرقّمة، كل وحدة بتطلع لحظة ما الصوت بيقولها (`cta_times` بـ `gen.py`
  السطر 78)، وزر بينبض، وأسهم نازلة لزر المنصّة · بطاقة النهاية بتبلّش عند كلمة «والتوصيل» وبتضل لبعد آخر الصوت بـ0.6 ثانية.
- **الماكينة:** النهاية قطعة مركّبة: العرض، الطمأنة، الخطوات، الدفشة. **نص العرض من إعدادات المنتج والبلد** (العرض قرار أحمد،
  الماكينة ما بتخترع عرض). بطاقة النهاية بتنبنى من ألوان وشعار المنتج نفسه. ومواعيد الخطوات من توقيت الكلمات. والنهايات مكتبة
  بتتجرّب متل الهوكات.

### ن13 · المولّد رقعة مش قماشة

- **ليش بيشتغل:** اللقطة المولّدة بتمشي للحظة عامة (رجلين بردانة، شبّاك عليه تلج)، وبتفضح الإعلان إذا كانت هي المنتج أو الهوك.
- **الدليل:** القسم 4 من الشرح: التوليد بس لما ما في لقطة حقيقية؛ كل لقطة مولّدة بتنفحص (أصابع غريبة، أشيا بتسيح، كتابة بلا
  معنى)؛ «فشلت مرتين = غيّر الفكرة» · معدود من الملفات: 8 لقطات مولّدة من 83، كلها بمقطع الوجع (وبالخامس الهوك كمان)، وولا
  وحدة للمنتج. ودرس أحمد بملف طريقة الشغل: إعلانات الهودي اللي كلها ذكاء اصطناعي كانت سيئة.
- **الماكينة:** كل قطعة مكتوب أصلها (حقيقي · مولّد). الهوك ومقاطع المنتج: حقيقي بس. المقاطع المساعدة: مولّد مسموح لحد سقف بالفيديو
  (إعداد). وكل لقطة مولّدة بتمرّ على فحص عيوب آلي وعيّنة لبني آدم.

### ن14 · ولا فيديو بيطلع بلا فحص بينقاس

- **ليش بيشتغل:** المصنع بدّه باب خروج. فحوص رخيصة بتمسك الغلطات المحرجة قبل ما يشوفها زبون.
- **الدليل:** القسم 6 من الشرح: المدة 28–30 ثانية · علوّ الصوت −14 · ولا لقطة جامدة · صورة من نص كل لقطة بتنراجع · الكلمات
  الإلزامية كلها موجودة.
- **الماكينة:** الفحوص كود، وكل فحص إله حد بالإعدادات ونتيجته بتنكتب عالفيديو. الفيديو اللي بيسقط بيرجع **للمرحلة الصح**
  (الصوت · المطابقة · المونتاج)، وما بيطلع ساكت.

### ن15 · شكل الحكاية: ظاهرة ← «مش بعيدة عنك» ← وجع ← منتج ← أدلة ← حلم ← عرض

- **ليش بيشتغل:** هاد ترتيب اقتناع البني آدم: انتباه ← «هاد أنا» ← أمل ← تصديق ← رغبة ← حركة. والزاوية بتتغيّر والترتيب بيضل.
- **الدليل:** جدول القالب بالشرح · والنصوص الخمسة بـ `cfgs.py` كلها عليه، بس كل واحد بزاوية: شهادة («من يوم ما لبست…»، السابع) ·
  العيلة («وولادك؟»، التاسع) · مقارنة («الحل ما بدو مدفأة»، العاشر) · قلب الفكرة («دفّي حالك مش الغرفة»، الخامس).
- **الماكينة:** «الشكل» = ترتيب أدوار المقاطع، وكل دور إله مدى (حصّته من الوقت، عدد كلماته). والزاوية متغيّر. وشكل يوفا **بذرة
  وحدة**: الماكينة بتجرّب كمان أشكال تانية (الدليل أول · العرض أول…) وبتتعلّم أي شكل بيربح لكل منتج.

### ن16 · الفكرة اللي بتفشل بتتغيّر، ما بتنغصب

- **ليش بيشتغل:** الإصرار على لقطة ما عم تزبط بيحرق وقت وبيطلّع شي نص نص.
- **الدليل:** الشرح: التوليد عطى مطرقة بدل الموزة مرتين ← تغيّر الهوك كله · «لقطة فشلت مرتين بتنشال».
- **الماكينة:** لكل خطوة عدد محاولات (إعداد). بعدها الماكينة بتغيّر الفكرة وبتكتب السبب، وما بتعيد نفس الطلب.

## 4. شو ما لازم ننسخه

النمط بينّاخد، والقالب لأ. هدول الأشيا موجودين بملفات يوفا، **وما لازم ينتقلوا متل ما هم** لأي منتج تاني، ولا حتى ليوفا نفسه
بالدفعة الجاية:

| شو بالملفات | ليش ما بننسخه | شو بتعمل الماكينة بداله |
|---|---|---|
| **الأرقام نفسها:** الموسيقى 13% · الانتقال 0.22 ثانية · القصّ قبل الكلمة بـ0.08 · التقريب 1.10 · الطول 28.4 · السرعة لحد 1.15 · سبع مجموعات | انظبطوا لمنتج واحد وموسيقى وحدة وصوت واحد. نقلهم لمنتج تاني هو التقليد الأعمى بعينه | كل رقم **إعداد إله مدى**، بيبلّش من قيمة يوفا ومكتوب جنبه «من يوفا، لسا ما انثبت لغيره». والماكينة بتجرّب حواليه والطلبات بتحكم |
| **القالب الواحد:** نفس السبع أجزاء بنفس الترتيب بالعشر إعلانات | عشر إعلانات بنفس الهيكل بيتشابهوا وبيتعبوا سوا | شكل يوفا واحد من عدة أشكال، والمجمّع بيوزّع الدفعة على أكتر من شكل |
| **الجمل نفسها:** «جرّب…» · «مش لازم تروح لهناك…» · جملة النهاية الثابتة | هاي كلمات منتج واحد وبلد واحد | الماكينة بتكتب جمل جديدة من **نمط الجملة** لكل منتج وبلهجة بلده. جملة يوفا ما بتنحط لمنتج تاني |
| **عيلة الهوك:** كلها ظواهر برد وتلج | زابطة لهودي شتوي. لقطرة عين أو كريم ما إلها معنى | لكل منتج الماكينة بتدوّر على الظاهرة اللي بتكبّر **وجعه هو** |
| **موسيقى وحدة** لكل الإعلانات (`yuva_m3.m4a`) | نفس اللحن بعشر إعلانات = نفس الإحساس | مكتبة موسيقى حسب الجو، والمجمّع بيدوّر عليها |
| **نفس لقطات المنتج بكل إعلان:** 12 ملف من 33 طلعوا بأكتر من إعلان، ولقطة وحدة (`tk2018`) بسبع إعلانات من تمانية، وحوالي 43 مرة نفس الثواني تقريباً رجعت بإعلان تاني | بيخالف قاعدة الفريق نفسها («نفس اللقطة بإعلانين بتحرق الإعلان»). والشرح نفسه كاتب: «لقطات الهودي النضيفة خلصت» | سقف لكم مرة اللقطة (ونفس ثوانيها) بتطلع، والمجمّع بيعدّ قدّيش المكتبة بتطلّع فيديوهات مختلفة عن جد، **وبيطلب لقطات قبل ما يصنّع** مش بعد |
| **ربط المجموعات بكلمات محفوظة** («جرّب» · «اطلب» · «والتوصيل») | بيتعطّل أول ما النص يتغيّر | الربط برقم المقطع، مش بكلمته |
| **توقيت الجمل بالتقدير** (`gen.py`: الوقت موزّع حسب عدد الحروف) | تقريب مشي مع صوت واحد | توقيت كل كلمة من الصوت نفسه |
| **ثواني اللقطات مختارة بالإيد**، وقوائم السكتات مكتوبة بالإيد (`build7.py`–`build9.py`) | شغل إيد لكل إعلان، ما بيكبر لمية فيديو | الماكينة بتختار أحسن ثواني جوّا القطعة من الوسوم والجودة |
| **هوية يوفا:** البطاقة الخمرية · الأربع نقط ألوان · الخط · علامة «YUVA يوفا» بالزاوية · شارة «التوصيل مجاني» | هاي هوية منتج واحد وعرضه | «عدّة هوية» لكل منتج (ألوانه، شعاره، أصنافه)، والشارة بتطلع بس إذا العرض صحيح لهالمنتج بهالبلد |
| **صوت «هوا» على كل قصّة** وبنفس العلوّ | بيصير آلي ومزعج | أصوات اللحظات مكتبة بتتنوّع، وممكن قصّة بلا صوت |
| **التسريع لحتى يساع النص** | بيخرّب اللفظ الشامي إذا زاد | تقصير النص أول، والتسريع آخر حل وبسقف |
| **الفحص بالعين** (صورة من نص كل لقطة) | ما بيكبر لمية فيديو | فحص آلي لكل فيديو، وعيّنة لبني آدم |
| **التسليم بالإيد** (نسخ عالكمبيوتر وبعدين تيليجرام) | بيوقف على شخص وعلى حجم الملف | الماكينة بترفع على درايف وبتسجّل بالبنك لحالها |
| **الممنوعات كقانون عام** (السعر · اسم مدينة أو محل) | ممكن تكون قاعدتك لكل المنتجات وممكن لأ: هاد قرارك | إعداد لكل منتج، وقيمته العامة **قرار لأحمد** (القرار 46) |

**وشو بناخد من يوفا عن جد؟** الستّعشر مبدأ فوق، ومعهم تلات دروس من المشاكل المكتوبة بآخر الشرح:

1. **البنك قبل الدفعة.** يوفا وقف عند عشر إعلانات لأنو لقطات المنتج النضيفة خلصت. الماكينة بتعدّ أول، وبتطلب الناقص أول.
2. **الفكرة اللي بتفشل مرتين بتتغيّر.** مش بس للتوليد: لأي خطوة.
3. **التصدير الطويل بينراقب للآخر.** التصدير وقف لحاله مرة بالخلفية؛ بالماكينة كل تصنيع إله مهلة وإله «رجع ولا ما رجع».

## 5. Pieces: a number, a name, a file, a Drive id, a source

### 5.1 The number

`{PRODUCT}-{KIND}{four digits}`. The product part is the media buyer's own product code (three letters and two digits,
`src/core/naming.ts:25`). A piece that belongs to no product, such as a general viral hook or a music track, carries `GEN`.

| Kind | Code | Said aloud | Its place on the map (`04-scene-design.md`) |
|---|---|---|---|
| reference link | `LK` | «رابط 214» | الروابط |
| downloaded file, before it is cut | `FL` | «ملف 88» | behind its link |
| hook | `HK` | «هوك 12» | الهوكات |
| «لقطة دخيلة» | `BR` | «دخيلة 3» | اللقطات الدخيلة |
| product clip | `PR` | «لقطة منتج 4» | فيديوهات المنتج |
| selling point | `SP` | «نقطة بيع 5» | نقاط البيع |
| ending, with its call to buy | `EN` | «نهاية 7» | النهايات والدعوة للشراء |
| script | `SC` | «نص 31» | التركيبات |
| voice take | `VO` | «صوت 9» | الأصوات والموسيقى (the place the celebrities left) |
| music track | `MU` | «موسيقى 2» | الأصوات والموسيقى |
| path | `PA` | «مسار 1» | التركيبات |
| finished video | the bank's own name, `{PRODUCT}_V{three digits}` | «فيديو 31» | the end of its path |

Rules of the number:

- The database gives it, from one counter per product and kind, in the same write that stores the piece. Two agents adding at
  the same second cannot get the same number.
- It is never used again. A retired piece keeps its number, and the number stays dead.
- The finished video keeps the team's own naming, which the bank and the ads already use. The path's number is the machine's;
  the video's number is the bank's; the ad's creative code stays with the media buyer, as `05-build-plan.md` left it.
- The format itself is decision 49. One thing there cannot wait: the ad's name has room for a **two-digit** hook code
  (`H\d{2}`, `src/core/naming.ts:27`), and a product's hooks will pass ninety-nine.

### 5.2 The five facts every piece knows

| Fact | Stored as | Why this way |
|---|---|---|
| its number and name | the number above; a short Arabic name written from what is seen («فقاعة صابون بتتجمّد»), which a person may correct | the number is what people say; the name is what they remember |
| its file | the file's hash (lock 2 of `03`) | the same file under another name is the same piece |
| its place in Drive | the Drive file **id**, not the address | an id survives a rename and a move (§15.5); the link is built from it when shown |
| the link it came from | the number of its link, which holds the reduced address (lock 1) | "where did this come from?" is one tap, and a link from an own page is refused at the door |
| the seconds, if it is a cut | its file's number, from and to, in thousandths of a second | two cuts of the same seconds are one piece (§8.2) |

A generated piece has no source link: it stores the tool, the prompt and the picture it was made from. A script or a voice
take stores the pieces it was made from.

### 5.3 What is added to the data model of `03`

`03-data-model.md` already has `product`, `link`, `media`, `still`, `fingerprint`, `clip`, `hook`, `ending`, `cta`,
`selling_point`, `pattern`, `batch`, `ad_ref`, `perf_snapshot`, `work_item`, `event` and `setting`. The machine adds:

| Table | Holds | Key rules |
|---|---|---|
| `piece` | the common head of every library item: product, kind, number, name, state, origin, whose it is, file, link, parent piece, from and to | unique (product, kind, number); the number comes from a counter and never goes back. `clip`, `hook`, `ending`, `selling_point` of `03` become the detail rows of a piece |
| `piece_meaning` | the sheet of meaning of §6.1, the version of the reader that wrote it, who checked it | one current row per piece; older rows are kept |
| `product_card` | what a product means: §6.3 | one per product and market |
| `shape` | an order of beat roles with a range for each | a row, not code: a new shape is added on a screen |
| `script` | a shape filled for one product, one hook, one angle: its beats, lines and key words | every proof line names the selling point it says (§7.3) |
| `voice` | an engine, a voice, a style, its measured speed, its spelling hints | — |
| `voice_take` | one spoken script: file, length, the time of every word, the result of the hearing check | — |
| `music` | a track: mood, tempo, where its beats fall, whose it is | — |
| `look` | a named set of montage settings: captions, motion, transitions, colour, sounds | a row; the first one is seeded from YUVA (§4) |
| `path` (the `pattern` of `03`) | number, the pieces of each slot, the recipe key, the genes, the score it was picked with and its parts, the batch, the parent path | unique (product, recipe key): lock 4 |
| `path_slot` | for each beat: the piece, the seconds, the match score, the reason, who checked | the seconds feed the use count of §8.2 |
| `render` | one file made from a path: the render sheet, the engine, the file, the result of every exit check, its cost | the same sheet gives the same video |
| `gene_pattern` | a golden pattern: the genes, which of them carried the win, the path it came from | §10 |
| `piece_score`, `gene_score` | the running numbers of §8.3: orders, spend, watching counts, by piece and by gene value | rebuilt from `perf_snapshot`; never typed by hand |
| `ask` (a kind of `work_item`) | what the machine asked for, from whom, why, and which paths wait for it | claimed with a lease, as in `03` |

Migrations are in the scene's own database, which does not exist yet. None touches the media buyer.

### 5.4 The states of a piece

`candidate` (read, not yet checked) → `ready` → `resting` (at its use cap, §8.2) → `retired` (weak, tired, reported or wrong),
with two side rooms: `maybe` (a lock or the reader is unsure: a person decides) and `refused` (it failed a lock or a gate; the
reason and the original are kept). A retired piece can come back («رجّعها»); a refused one cannot be used at all.

### 5.5 Where it came from, and whose it is

Two separate facts, because they answer two different questions.

- **Origin**: `real` (somebody filmed it) · `generated` (a model made it) · `ours` (a script, a voice take, an end card).
  The hook slot and the product slots accept `real` only (ن1, ن13).
- **Whose**: `ours` (the team filmed it, or it is the product's own material) · `permitted` (its owner agreed) · `bought` ·
  `generated` · `not ours` (somebody else's, no permission). Which of these may go inside an ad is a rule on the product card,
  and it is Ahmad's (decision 43). Until he answers, the machine records the fact and blocks nothing on it, which is how the
  team works today.

## 6. Meaning: how a clip is understood, and how a beat finds its clip

Ahmad's rule: never random. A hoodie scene brings a hoodie clip; ماء الكمأة brings truffle, desert and eye care; a turmeric
product brings the clip that talks about turmeric. For a machine that means three things: every clip has a written meaning,
every beat says what it needs, and a choice is checked before it is used.

### 6.1 The sheet of meaning

Written once when a piece comes in, and again when the reader improves. Every field takes values from a list kept in settings,
so two clips of the same thing get the same words.

| Field | Values | Used for |
|---|---|---|
| what it is | one line, in Arabic | the name, and reading by a person |
| scene type | ظاهرة غريبة · وجع · المنتج بطل · المنتج بالاستعمال · تفصيل قريب · مكوّن أو أصل · نتيجة · ناس وحياة · شهادة · فتح علبة · عرض | fitting a clip to a beat's role |
| ideas | words from the product cards: an ingredient (كمأة، كركم), a pain (برد، طنين، حكّة), a benefit, a place (صحرا), an object | the heart of matching by meaning |
| the product in it | none · ours (which variant) · another of ours · somebody else's | "is this exactly our product?" |
| people | none · hands · an adult · a child · a face | the policy sheet (§7.4) |
| text on screen | none, or the boxes where it is | the clean frame (ن10) |
| the clean frame | the largest upright frame with no text or mark in it, and the zoom it needs | whether the clip can fill the screen |
| feeling and motion | calm · warm · surprising · funny …; still · slow · fast | fitting the pace and the mood |
| sound | speech (which language and dialect) · music · a natural sound worth keeping · silent | the "no Indian" rule, the Arabic share, the hook's own sound (ن8) |
| what is said | the words with their times | search, and cutting on a sentence |
| segments | inside a long clip: from, to, and what happens | choosing the seconds (§6.4) |
| quality | size, sharpness, shake, frozen frames, length | the gates |
| policy marks | before and after · a close body part · a child · a medical claim in speech | the policy sheet |
| the meaning as numbers | one vector of the text above | search by nearness |

### 6.2 How the sheet is filled

Four programs in a row, each taking the work of the one before. No person in the row.

1. **Hear.** The file's speech becomes words with their times (§15.3).
2. **Cut.** The file becomes shots; a frozen stretch is marked; a shot shorter than a setting is dropped.
3. **See.** A video-reading model answers the fields of §6.1 in a fixed shape. An answer outside the lists is refused and
   asked again. A word the lists do not have goes to a **new words** list that the brain or a person admits, so the vocabulary
   grows on purpose and not by accident. A separate text reader gives the boxes for the clean frame.
4. **Number the meaning.** The description, ideas and speech become one vector and are stored for search (§15.3).

Then lock 3 of `03` (the same pictures under another name) runs, and the piece gets its number and enters its library as
`ready`, or goes to `maybe`.

A model reads frames here, not people's data: a reference video is public footage and carries no customer. The rule "no
customer data to any model" is kept by what the scene is: it has no customers in it at all.

### 6.3 The product card: where a product's meaning lives

One sheet per product and market, filled by Ahmad or the team and helped by the brain. It is what turns "by meaning" from a
wish into a search.

| On the card | Example of the kind of thing | Used by |
|---|---|---|
| kind | must be this exact product (clothes, devices) · may be fitted (oils, creams, drops) — the team's own rule | the product gate |
| ideas | its ingredients, the pains it answers, its benefits, its places and objects | the search widens from a beat's line to these words |
| the pain, enlarged | what an extreme form of its pain looks like | finding hooks (ن1) |
| words that must be heard · words that must never be | — | the script check and the exit check |
| the offer, per market, with its dates | — | the ending and the end card (ن12). The machine never invents an offer |
| the look of the brand | colours, mark, variants | captions and the end card |
| the policy sheet | §7.4 | the script and picture checks |
| which footage may go in an ad | by "whose it is" (§5.5) | the rights gate |
| dialect per market | — | the script and the voice |
| locked product photos | the real photos two people of the team confirmed | "is this our product?" |

### 6.4 Matching, in four moves

For one beat of one script. The beat brings its role, its line, its key word, and **what must be seen** (written by the script
writer: «تفصيل قريب للفرو»).

**Move 1 · the gates.** A clip is a candidate only if all of these hold. A gate is a yes or a no, never a score.

- its kind fits the role: a hook beat takes a hook; a product beat takes a product clip;
- the product rule: for an exact-product item the clip shows *this* product; for a fitted one, the same kind of thing;
- it is `ready`, not banned for this product, and under its use cap (§8.2);
- whose it is is allowed by the card; its source is not blocked, not Indian, not an own page;
- its policy marks are allowed by the policy sheet;
- its clean frame needs no more zoom than the limit (a setting);
- it is long enough for the beat, or can be slowed within the limit (a setting);
- it is not from the same file as the beat before it, and its seconds were not already used in this path.

**Move 2 · the score.** Among the candidates:

`match = w1 · nearness + w2 · ideas + w3 · role + w4 · quality + w5 · freshness`

- *nearness*: how close the clip's vector is to the vector of (the line + what must be seen + the card's ideas for that line);
- *ideas*: the share of the beat's must-have ideas that the clip carries. A proof beat about turmeric with no "كركم" on the clip
  scores nothing here, however near it looks;
- *role*: how well the scene type fits the role (the product's entrance wants «المنتج بطل»);
- *quality*, and *freshness* (how far it is from its use cap).

The five weights are settings.

**Move 3 · the check.** The best few (a setting) are shown, as three stills each, to a model that sees pictures, with the line.
It answers fixed questions: does it show what the line says? is it our exact product? is there text on the screen? is anything
strange? The first that passes is chosen. An answer in the grey zone goes to `maybe`, for a person.

**Move 4 · the seconds.** Inside the chosen clip, the window is the segment whose description fits best, not yet used, with
the subject inside the clean frame.

What is stored with the choice: the candidates that were looked at, the score and its five parts, the check's answers. On the
path's sheet this is the line «ليش هاللقطة؟».

### 6.5 When no clip passes

In this order:

1. If the role allows a generated shot and the video is under its cap: generate one, twice at most (ن13, ن16).
2. Otherwise rewrite the beat around another selling point that has clips.
3. Otherwise shelve the path and record the need: «تفصيل قريب للفرو · 6 مسارات ناطرة». The need becomes an ask to whoever can
   answer it (§11), and the machine moves to the next path.

### 6.6 How we know it works

- **A test set per kind of product**: a hundred beat-and-clip pairs marked by a person as right or wrong. The matcher's first
  choice is compared with it, and the rate is written down. Automation is trusted as far as that number, and no further.
- **A person's eye, by sample**: on a product's first batch every match is seen by a person; after that a share (decision 40).
- **Every correction teaches.** «مش لهالمنتج» on a clip stores the pair as a wrong example and fixes the sheet, so the same
  mistake is not made twice.

What it cannot do: nearness finds what is *related*, not what is *right*. The gates, the check and the sample exist because of
that. In the first weeks of a product more will go to `maybe` than later.

## 7. The script

### 7.1 A shape is data

A shape is an ordered list of roles, each with a range for its share of the time and its words. Shape 1 is YUVA's (ن15):

| Beat | Role | Share of the time |
|---|---|---|
| 1 | phenomenon (the hook) | a range, seeded from YUVA |
| 2 | bridge: "not far from you" | |
| 3 | pain | |
| 4 | the product enters (marked, ن5) | |
| 5–7 | proofs, one claim each (ن6) | |
| 8 | the dream | |
| 9 | the offer and the steps (ن12) | |

Other shapes are other rows: proof first, offer first, a question and its answer, a testimony from start to end. The machine
does not believe any shape in advance; it gives each a share of a batch and lets orders decide (§8).

### 7.2 A beat

`{ role, line, key word, what must be seen, the selling point it says (for a proof), the sound it wants (if any) }`

### 7.3 Who writes it, and from what

The brain writes. It does not write freely:

- the hook's line comes from the hook piece, and the bridge is written new for this hook and this product (ن1);
- **every proof line says one selling point, by its number.** The writer cannot invent a claim: a line with no selling point
  behind it is refused. Ahmad and the team own the selling points; the machine only words them;
- the ending is an ending piece, and the offer inside it is the card's;
- the words that must be heard are all there; the words that must never be are not; the dialect is the market's;
- its length is counted from the target time and the chosen voice's measured speed (ن3);
- it passes the policy sheet (§7.4).

A script that fails any of these is not stored. One that passes is a piece with a number.

### 7.4 The policy sheet

Lines the script and the pictures are checked against, per product, editable by Ahmad. Seeded from Meta's rules (§15.8) and
from the team's own (for the scar cream: no acne, no children, no text over faces, no single body part, no faked before and
after):

- no line that tells the viewer he has a condition;
- no promise of a result within a set time;
- no claim to treat or cure, for a product that is not a medicine;
- no before-and-after, until a person has read the rule in force;
- the picture marks that are forbidden for this product.

The check is two questions to a model, with the sheet in front of it: does any line break a rule, and does any chosen clip
carry a forbidden mark. A "yes" stops the path and shows the line. **It is a filter, not a verdict**: the team's rule that
policy judgement is Ahmad's stays, and it happens where he approves a launch.

### 7.5 The angle

The same shape can be told as a testimony, to a family, as a contrast with what people use now, or by turning the idea over
(ن15). The angle is one of the path's genes. The ad's name already has a three-letter place for it
(`src/core/naming.ts:7`).

## 8. «المجمّع»: count, rank, never repeat

> **11/12:** §8.4 (what a path is worth) and §8.6 (picking a batch) are replaced by `13-loop-build-order-ar.md` §2. The
> counts (§8.1), the caps (§8.2), the genes (§8.5), the need (§8.7) and the rule that watching numbers never judge (§8.8)
> stand; the shrinking formula of §8.3 stands and is applied to attribute values.

### 8.1 Three numbers, not one

For every product the assembler shows three counts. Ahmad's 200 × 200 × 200 is the first of them.

| Count | What it is | What it is for |
|---|---|---|
| **كل الاحتمالات** | every way to fill the slots: the plain multiplication | to show how large the space is. Nobody makes these |
| **اللي إلها معنى** | only the ways in which every beat has a clip that passed the gates and the match | the honest size of the choice |
| **اللي بتنعمل بلا تكرار** | how many videos can still be made before a piece would have to be used past its cap | the number that matters: the bank's real ceiling |

### 8.2 The use caps, and the count that matters

The fourth lock has three depths. How strict each is, is decision 39; the names are fixed.

| Depth | Locks | Seeded from |
|---|---|---|
| **the recipe** | the same set of pieces is never planned twice. The recipe key is the hash of the sorted piece numbers; the database refuses a second one | `03`, step 19 of `05` |
| **the seconds** | a cut whose seconds overlap an earlier use by more than a setting *is* that earlier piece. Each moment has a use cap | the team's rule "the same footage in two ads burns the ad"; the YUVA count in §4 |
| **the neighbour** | two paths must differ in at least a set number of pieces, and a hook is used a set number of times per product | YUVA: no hook file appears in two ads |

With caps, the third count is a packing sum, and it names its own bottleneck:

`makeable ≤ the smallest, over every kind of slot, of (the uses left in that kind ÷ the uses one video takes of it)`

A worked example, with invented numbers:

| Library | Ready | Cap per piece | Uses left | One video takes | Videos it allows |
|---|---|---|---|---|---|
| hooks | 40 | 1 | 40 | 1 | **40** |
| product clips (moments) | 240 | 2 | 480 | 4 | 120 |
| «لقطات دخيلة» | 60 | 3 | 180 | 2 | 90 |
| endings | 12 | 10 | 120 | 1 | 120 |

- كل الاحتمالات: 40 hooks × 8 clips for each of 6 beats × 12 endings × 6 voices × 5 tracks × 3 shapes ≈ **11 billion**.
- اللي إلها معنى: with about 3 clips passing per beat ≈ **31 million**.
- اللي بتنعمل بلا تكرار: **40**. The bottleneck is hooks.

So this product does not need more clips. It needs hooks, and the machine says so by name and asks Muse for them (§11) before
the fortieth video, not after. The same sum runs per *need*: if only nine clips show «تفصيل قريب للفرو», that proof can be said
in eighteen videos, and the writer must rotate proofs or the machine asks for that very shot.

The sum is an upper bound: the exact maximum is a matching problem, and the bound is what a person can check by hand. The
planner confirms it by actually reserving the paths.

### 8.3 What a piece is worth

For a piece *i*, from the judged videos it was in: *O* = their confirmed orders (OMS, through the media buyer's door), *S* = their
spend. Its group *G* is the pieces of its kind for the same product that share its main tag; the group's rate is
*r* = *O*G ÷ *S*G.

`worth of i = (r · κ + O) ÷ (κ + S)`

*κ* is how much spend it takes before a piece's own numbers weigh as much as its group's. It is a setting. With little spend
the piece is worth about what its group is worth; with much, what its own numbers say. This is the "small sample is pulled
toward the average" of step 25 in `05`, written out. The belief around that worth is wide when *S* is small and narrow when it
is large (a gamma distribution with shape *r·κ + O* and rate *κ + S*).

A piece's **lift** is its worth ÷ the product's overall rate. Above one, it helps.

Delivered orders arrive later than confirmed ones. They are counted the same way in a second pair of numbers, and a piece's
worth is multiplied by its delivered share once that is known. A hook that brings orders nobody receives sinks.

Two honest notes. A video's orders are credited to *all* its pieces alike, so two pieces that always travel together cannot be
told apart; §8.6 mixes them on purpose. And these are ranks for choosing what to make next, not accounting: the media buyer's
numbers stay the only numbers of record.

### 8.4 What a path is worth

One draw from each belief, not the average:

`value = Π over its slots (a draw of that piece's lift) ^ w_slot × Π over its genes (a draw of that gene value's lift) ^ w_gene`

`score = value × match ^ α × freshness ^ β`

*match* is the mean of its beats' match scores (§6.4); *freshness* is how far its pieces are from their caps. The weights and
the two powers are settings.

Why a draw: a piece nobody tried has a wide belief, so now and then it draws high and gets its chance. A proven piece draws
high almost every time. A piece proven bad draws low. Trying the new and using the known come out of one rule instead of two
(this is Thompson sampling; the references are at the end of `04-scene-design.md`).

### 8.5 The genes of a path

What a path is like, written as a short list of values:

| Gene | Example values |
|---|---|
| shape | shape 1 · proof first · offer first |
| angle | testimony · family · contrast · turned over · curiosity |
| kind of hook | a strange phenomenon · a question · a shock · a story |
| where the hook is from | general viral · this product's · another product's |
| pace | shots per ten seconds, in three bands |
| length | in bands |
| when the product enters | early · middle |
| how its entrance is marked | flash · sudden zoom · a hit · a silence then a hit |
| voice | which voice; man or woman; calm or lively |
| mood of the music | — |
| captions | a line per shot · word by word |
| kind of ending | steps · offer only · a question |
| generated share | none · a little |
| the hook's own sound | kept · muted |
| dialect | per market |

Genes are how the machine learns a **pattern** and not a **copy**. A hook may be used once (§8.2), so "hook 12 is good" is
knowledge that dies with its use. "For this product, a strange phenomenon told to the family at a fast pace wins" is knowledge
that makes the next forty videos. Each gene value has its own worth, counted exactly as a piece's.

### 8.6 Picking a batch: the best and the different

1. **Candidates without counting billions.** For each fresh hook, the planner builds the body beat by beat, keeping the few
   best partial paths at each step (the width is a setting), then picks the ending, the voice and the music. That gives a few
   candidates per hook.
2. **Pick.** Take the highest score. Then repeat: take the candidate with the highest
   `score − w · likeness to those already picked`, where likeness is the share of pieces and genes in common.
3. **Hard rules on the batch:** no two paths closer than the neighbour lock; no shape, angle or voice in more than a set share
   of the batch, so that after the batch their results can be compared; a set share of the batch goes to pieces and shapes
   never tried (the exploration share).
4. **Reserve.** Each picked path is stored as `planned`, which locks its recipe and counts its uses. A planned path that has
   not started may be replaced when the scores move.

### 8.7 How many, and for whom

The machine makes to a need; it does not push.

- need of a product = its bank target − its ready, unused videos. The target, the floor under which a product takes the whole
  line, and the count a test product gets are the settings of decision 2 in `06`; today's constant is `BANK_TARGET`
  (`src/core/video-board.ts:16`).
- products are served in order of how empty their bank is; one under its floor comes first.
- a day has caps: renders, voice takes, generated shots, and the tools budget (decision 44).
- **"The full ranked set":** the machine keeps taking the next path the locks allow until the product's makeable count is
  used up or its ceiling (a setting) is reached. Then it does not stop to ask permission; it asks for pieces.

### 8.8 Watching numbers: fast, and never the judge

Orders are few and slow. Watching is plentiful and fast: for every ad and day the media buyer already stores impressions,
three-second views, complete views and the four quarter marks of watching (`prisma/schema.prisma:323-337`).

- **Stopping power** of a hook = three-second views ÷ impressions (the media buyer already computes this rate for the montage
  studio, `src/core/studio-contract.ts:99`). A day of an ad is thousands of impressions, so a hook's stopping power is known
  long before its orders.
- **Where people leave.** Each quarter mark falls inside one beat of that path. A path that loses half its viewers in the
  product's entrance says something about that beat's clip and that mark.

These numbers do two things only: they order the *untried* hooks of a kind by the kind's stopping power, and they point the
brain at a beat to study. Their weight is a setting and it fades as orders arrive. **They never make a winner and never make
a path golden** (rule 9): a video can be watched to the end by people who do not buy.

One note for step 22 of `05`: the door "Creative performance v1" lists three-second views. Impressions, complete views and the
quarter marks sit in the same table and should be in the contract before it is built.

### 8.9 What this math cannot do

- With ten or twenty videos a batch, the first weeks of a product say little. The group worth and "not yet" are there so the
  machine does not learn from noise.
- It ranks what the libraries hold. It cannot rank a hook nobody found.
- It finds what goes with orders, not why. The brain reads the golden paths and writes the *why* as a note a person can argue
  with (§10).

## 9. One path, one video: the making, step by step

### 9.1 The stations, in the order that never changes

Script, then voice, then times, then pictures, then mix (ن3). A station hands on only what passed its own check.

| # | Station | Who does it | What comes out | Its check | When the check fails |
|---|---|---|---|---|---|
| 1 | **Reserve** | «المجمّع» | a planned path: its pieces are named and its recipe key is stored (lock 4) | the database refuses a recipe it already holds | the planner takes the next candidate |
| 2 | **Script** | the brain, as writer | a script piece: the shape filled with lines for this hook, this product, this angle | the refusals of §7.3: a proof line with no selling point, a forbidden word, a missing must-hear word, a wrong length, a line the policy sheet stops | rewritten, a set number of times; then another selling point; then the path is shelved |
| 3 | **Voice take** | the voice engine, called by its API | one spoken file | **the hearing check:** the take is transcribed and compared with the script word by word; every must-hear word is heard | said again with a spelling hint from that voice's list; after the tries, another voice of the same kind |
| 4 | **Times** | an aligner on the server | the time of every word, and from them the skeleton: where each beat starts, the gap for each kind of place (ن4), a cut a hair before each beat's first word (ن2), the whole length | the length is inside the look's range | the script is shortened (back to 2). Speeding the voice is the last resort, under that voice's cap |
| 5 | **Clips** | the matcher | for every beat: a clip, its seconds, its score and the reason (§6.4) | the gates, the check by a model that sees pictures | the order of §6.5: a generated patch, another selling point, the shelf and an ask |
| 6 | **Render sheet** | the assembler | one data file that says every shot, cut, line, sound and level (§9.2) | the sheet is complete: no beat without a shot, no time outside the voice | back to the station whose part is missing |
| 7 | **Render** | the factory lane (§15.1): a worker on the server | a video file | it finished inside its time limit, and its sign of life never stopped | run again once; then shelved with its log. A render is never left "probably still running" (the third lesson of §4) |
| 8 | **Exit checks** | code, and two questions to a model | a pass or a fail for each check, written on the render | §9.3 | back to the station that the failed check names |
| 9 | **Out** | the worker | the file in the product's Drive folder, where it stays: it is never copied to either site (§13). The scene writes the video's record: its number, its name, its Drive id, its path. That record is the bank | the upload was confirmed by Drive; the file's hash is new (lock 2) | the upload is continued or repeated; a number is given only after the upload is confirmed |
| 10 | **The test request** | the machine asks; **Ahmad answers** | a request in «بانتظارك» of the media buyer: "test this video?" (or this batch, decision 47), carrying the card and the Drive link | — | no answer: the video waits in the bank and reads «ناطر جوابك». Nothing is launched |

Stations 1–9 need nobody. Station 10 is Ahmad's, because it is the first that spends money.

### 9.2 The render sheet

A path is the *choice*. The render sheet is the choice with every time and level worked out, so that a program can make the
video without thinking. The same sheet gives the same video, today or in a month. Shortened, with invented values:

```json
{
  "path": "ABC01-PA0031", "render": 1, "look": "LOOK-2", "frame": "1080x1920",
  "voice": { "take": "ABC01-VO0044", "starts_at": 0.25 },
  "music": { "track": "GEN-MU0003", "rule": "under the voice by the look's ratio; rises in the gaps" },
  "beats": [
    { "n": 1, "role": "phenomenon", "from": 0.00, "to": 3.40,
      "shots": [ { "piece": "GEN-HK0012", "in": 2.10, "out": 5.50, "motion": "push in on the subject", "own_sound": "muted" } ],
      "caption": { "line": "…", "key_word": "…", "appears_with_word": 1 } },
    { "n": 4, "role": "product enters", "from": 7.90, "to": 10.60,
      "shots": [ { "piece": "ABC01-PR0004", "in": 0.80, "out": 3.50, "motion": "slow pan" } ],
      "mark": { "kind": "flash", "sound": "hit" },
      "caption": { "line": "…", "key_word": "…", "appears_with_word": 19 } }
  ],
  "end_card": { "ending": "ABC01-EN0007", "starts_with_word": 52, "steps_with_words": [55, 58, 61] }
}
```

What the sheet makes possible:

- **A fix is small.** A wrong clip in beat 5 changes one line of the sheet and gives render 2 of the same path. The path, its
  number and its place in the learning stay.
- **The reason travels with the video.** Each shot keeps the number of its piece, so "which videos used this clip?" is one read
  (needed in §16 when a clip is reported).
- **No model works during the render.** The models did their part before the sheet was written. That is why a hundred sheets
  can be rendered in a night with nobody watching, and why a render costs no model fee.

### 9.3 The exit checks

Every check is code with a limit kept in settings; its result is written on the render. None of the limits below is a number
in this document on purpose.

| Check | How it is measured | A failure goes back to |
|---|---|---|
| the length is inside the look's range | the file itself | the script or the voice |
| the loudness is at the look's target; while the voice speaks the music is under it by the look's ratio (ن8) | measured on the final sound, not assumed from the levels that were asked for | the mix |
| every must-hear word is heard, and no word that must never be said | the final sound is transcribed again | the voice |
| each caption appears with its spoken word | caption times against word times | the render sheet |
| no frozen shot, no black or empty frame (ن9) | frame differences across each shot | the clips (the shot is swapped) |
| no foreign text and no other brand's mark in the frame (ن10) | a text reader on frames from the middle of every shot | the clips |
| the product beats show *our* product | a model compares frames with the product's locked photos | the clips |
| the hook is real footage; the generated share is under its cap (ن13) | from the pieces' origin | the plan |
| the recipe is new, and no seconds are used past their cap | the locks, asked once more at the door out | the plan |
| the offer on the end card is still valid today | the dates on the product card | the ending |
| the file plays: right frame, right size, sound present | the file itself | the render |

After the automatic checks a person's eye sees a share of the videos (decision 40): all of a product's first batch, then a
sample. A person's "no" is stored with its reason, exactly as a failed check is.

**The shelf.** A path that used up its tries is shelved, with the reason and the ask it waits for. Its recipe stays reserved
while the ask is open and comes back to the line when the ask is answered. A path that is dropped keeps its reason, so the
planner does not choose it again for the same cause.

### 9.4 What a path costs and how long it takes

The tools' prices are in §15.6: a video with no generated shot costs cents; a generated patch is most of a video's cost. How
many renders an hour the server gives is not known: it is measured in step M9, on the server the machine will run on, before
any promise of "videos per night" is made.

## 10. Golden paths

### 10.1 What makes a path golden

Only this: **its video won on real orders.** The media buyer already judges a video on confirmed and delivered orders from the
OMS, with the owner's factor and his thresholds; the scene reads that verdict through the door of step 22 of `05`
(`05-build-plan.md`) and never works one out from Meta's own purchase count.

| The verdict the door gives | What the machine does |
|---|---|
| **won**, after the waiting days and over the minimum sample | the path turns golden (or waits for Ahmad's word, decision 41); its pattern is written (§10.2) |
| **not yet** (too few days or too small a sample) | nothing is learned yet; the path's current on the map stays plain |
| **ordinary** | every piece's and gene's numbers move a little (§8.3) |
| **lost** | the same, downward. A piece or a gene value that keeps losing is planned less, and at a floor (a setting) it is rested |
| **no verdict possible** (the ad could not be tied to its path, or the door did not answer) | listed for a person; never guessed |

The waiting days, the minimum sample and what "won" means are the media buyer's settings and Ahmad's rules (decisions 3 and 4 in
`06`). This document adds no threshold of its own.

A golden mark is not for ever. If delivered orders later pull the result under the line, the mark is removed, with an event
that says why. Videos already made from its pattern stay; no new ones are planned from it.

### 10.2 What is learned: the pattern, not the copy

When a path turns golden the machine writes a `gene_pattern` row:

- **its genes** (§8.5): shape, angle, kind of hook, pace, when and how the product enters, kind of voice, mood of music, style
  of captions, kind of ending;
- **which of them the numbers point at.** For each gene value the machine already keeps a worth (§8.3). The genes whose value
  in this path stands clearly above the product's average are marked as "carried the win"; the others are marked "along for the
  ride". With few golden paths this is a weak signal, and the row says how many videos it rests on;
- **the brain's note:** two or three plain sentences on *why* it may have worked, written for a person to argue with («هوك
  ظاهرة غريبة + زاوية العيلة + دخول المنتج بكّير»). A note is an opinion and is labelled as one.

### 10.3 Three ways a golden path is used again, each with its lock

| Reuse | What is made | The lock that guards it |
|---|---|---|
| **Children** «كرّر النمط بقطع جديدة» | new paths with the genes that carried the win and **new pieces**: a new hook of the same kind, other clips for the same needs, another ending of the same kind | each child differs from its parent and from its siblings by at least the neighbour lock's count of pieces (§8.2); a hook is never the parent's. The number of children per golden path is a setting |
| **New hooks for a tired winner** | the team's own rule: when a winner tires, three new hooks on the same body, **once**. The three count as one video of the bank, and a video made this way gets no hooks of its own | the machine keeps "hooks were added" on the path, so a second request is refused. The media buyer already asks for this once per video (`src/jobs/fatigue.ts:3-4`); step 32 of `05` routes that request here |
| **A head start for a sibling product** | no video is made. The golden genes become the starting belief for a product of the same family (`src/core/product-family.ts:22-30`), with a weight that is a setting and fades as the sibling gets numbers of its own | pieces never cross: an exact-product clip belongs to its product. Whether patterns may cross at all is decision 51 |

What is never done: the same recipe again. A golden path cannot be "made once more"; the lock refuses it like any other, and
the refusal names the path that already holds the recipe.

### 10.4 On the map

A path is a current that runs from its hook, through its clips, to its ending. While it is being made the current moves; when
its video is in the bank the current rests as a thin line. A golden path's current is gold, and its children hang from it by a
gold thread (the thread of step 26 in `05`). Gold on the map means one thing only: real orders said so.

## 11. The action layer: the scene acts

Until 10/12 the scene only showed. Now Ahmad, and Claude as the brain, act from inside it. Four rules hold for every action:

1. **An action is an event.** It has a name, a doer, a time, the thing it touched, and where one exists a way back. The record
   shows all of them.
2. **One door for everybody.** The brain presses the same actions through the machine's tools that a person presses on the
   screen. There is no second, quieter way in, so a guard cannot be walked around.
3. **Money and launching are requests.** An action that would spend on ads, launch an ad or change anything in Meta makes a
   request in «بانتظارك» of the media buyer and does nothing else. The scene holds no key to Meta at all.
4. **The duplicate lock is asked before every action that makes or plans something,** and its refusal names what already
   exists.

### 11.1 The actions, by the thing they are pressed on

| On | Action | What it really does | Guard | Way back |
|---|---|---|---|---|
| **A product** (a cluster on the map) | «ابدأ دفعة» | the assembler plans a batch for this product and the line starts on it | the makeable count is above zero; the day's caps and the tools budget have room; the product is not paused | planned paths that have not started are cancelled |
| | «اطلب روابط» · «اطلب لقطات» | an **ask**: a work item for whoever feeds that library (Muse for links, the download tool, the team for filmed product clips), with its Workspace card. It says exactly what is missing: «هوكات ظاهرة برد · ناقص 12» | one open ask per need: a second press shows the first | the ask is cancelled; its card is closed with it |
| | «وقّف الإنتاج» · «كمّل» | the line skips this product; nothing planned for it starts | — | the other button |
| | «افتح مجلد الدرايف» | opens the product's folder | a link; changes nothing | — |
| **A library** (a lobe) | «اطلب أكتر» | the same ask, for this kind | as above | as above |
| | «شو الناقص؟» | shows the bottleneck of §8.2 for this kind and the paths that wait | reads only | — |
| **A piece** | «اسحبها» | the piece is retired, with a reason from a short list (weak · tired · wrong product · reported · bad quality). Planned paths that hold it are planned again without it | a reason is required. Reason "reported" also opens the list of videos that used it (§16) | «رجّعها», except after "reported" |
| | «مش لهالمنتج» · «صحّح الوصف» | corrects its sheet of meaning; the pair is stored as a wrong example for the matcher (§6.6) | — | the older sheet is kept and can be restored |
| | «من وين إجت؟» · «افتحها بالدرايف» | its link, its file, its place in Drive | links | — |
| **A path** | «قدّم دوره» | moves a planned path to the front of the line. The machine would make it anyway, in its own order: this is an option, never a step that waits for anybody | it is still planned; the caps have room | it goes back to its place |
| | «أعد التصنيع» | a new render of the same path after a fix (a clip swapped, a line corrected) | it is the same recipe, so the lock allows it; the old render is kept | the older render is chosen again |
| | «وقّفه» | a planned or shelved path is dropped, with a reason | it has no video in an ad | planned again by the assembler if it still ranks |
| | «ليش هالمسار؟» · «ليش هاللقطة؟» | shows the score and its parts, and for each beat the candidates and the check's answers | reads only | — |
| | «اطلب تيست» | **a request for Ahmad's approval** in «بانتظارك»: test this video. Nothing is launched by the press | one open request per video; the exit checks passed; the offer is valid today | the request is withdrawn |
| | «افتح الفيديو» | opens the render in Drive | a link | — |
| **A video** (a card in the bank, §13.5) | «اطلب تيست» | the same request, from the video's card. The one decision of a ready video | as above; the card then reads «ناطر جوابك» | «اسحب الطلب» |
| | «وين الفيديو» | shows where it is: the Drive link, its id in Meta once it went up, the ads that carry it and whether each is on | reads only; what is in Meta is read through the door, never by the scene itself | — |
| | «افتحه عالدرايف» | opens the file where it lives | a link; the file is not copied | — |
| | the second chance of a «مظلوم» video | it is offered again with the ready ones, once | once per video, kept by the code, not by a count somebody writes; whether it goes by itself or by Ahmad's press is decision 61 | — |
| **A golden path** | «ثبّته ذهبي» · «شيل الذهبي» | sets or removes the mark by hand, with a note (only if decision 41 gives people that word) | the numbers' verdict is shown beside the button; a mark against the numbers needs the note | the other button |
| | «كرّر النمط بقطع جديدة» | plans its children (§10.3) | the neighbour lock; the makeable count; the cap on children | planned children that have not started are cancelled |
| | «هوكات جديدة لهالفيديو» | plans the new-hook versions for a tired winner. On the screen it is a door under the main button, not a second button | once per video; never on a video that is itself a hooks version | the planned versions are cancelled |
| | «جرّب النمط على منتج قريب» | gives the pattern to a sibling product as a head start | decision 51; same family only | the head start is removed |
| **A request the machine sent** | «اسحب الطلب» | withdraws a test request that Ahmad has not answered | — | asked again |

**One main button a screen.** Each thing shows the one action that fits its state as its main button (the table of §14.1), and
the rest as doors under it. A golden path's main button is «كرّر النمط بقطع جديدة».

Who may press which action is a setting, by role (decision 52). Until Ahmad answers, the actions that make or retire something
are the owner's and the brain's; the rest of the team reads, corrects a sheet of meaning and answers asks.

### 11.2 What the brain may do alone, and what it may not

| Alone, inside the caps | Never alone |
|---|---|
| plan batches, write scripts, order voice takes, match clips, render, upload, number, ask for pieces, retire a piece on the numbers, plan children of a golden path | spend on ads · launch or change an ad · raise a cap or the tools budget · change a product card's offer, selling points or policy sheet · admit a kind of footage that the product's rule forbids · mark gold against the numbers |

The caps (renders a day, voice takes, generated shots, the month's tools budget) are settings that only the owner changes. When
one is reached the line stops the paid steps, keeps the free ones going, and says so once.

## 12. Who does which step

Ahmad's decision of 10/12: Claude is the brain and controls the machine through APIs, MCP and Chrome. The table says which
hands do each step, what runs with nobody, and where a person must look.

| Step | Who | Runs alone? | Where a person must check |
|---|---|---|---|
| Find reference links | Muse, on the product card's ideas and the sources rule (no Indian content, the Arabic share, no own pages, the length limit: all settings) | yes; lock 1 refuses repeats at the door | — |
| Download to Drive | the download tool (Gemini) or the brain; where the downloads run is decision 48 | yes; lock 2 | whose footage may go inside an ad (decision 43) |
| Hear, cut, see, number the meaning | the machine's workers on the server; the reading models are called by API | yes | the `maybe` room; new words for the lists |
| The product card, the selling points, the offer | **Ahmad and the team.** The brain may draft; a person confirms | no | always: this is what every script is checked against |
| The product's locked photos | two people of the team confirm them | no | once per product and variant |
| Films of the product itself | the team: real footage of the exact product is what the bank is made of | no | — |
| A generated supporting shot | the image and video models by API; by hand in the Flow app while no official door to it exists (§15.4) | by API, yes, under the cap | a sample of generated shots (ن13) |
| Scripts, the angle, the bridge | the brain | yes, inside the refusals of §7.3 | a share, with the batch's sample (decision 40) |
| Voice takes | the voice engine by API; the hearing check on the server | yes | the blind listening test before a new voice is admitted (decision 45) |
| Matching clips to beats | the matcher, then a model that sees pictures | yes | every match of a product's first batch, then a share; the `maybe` room |
| Rendering | the factory lane on the server (Hermes' machine runs the workers) | yes | — |
| A new look (captions, end card, motion) | the brain with OpenMontage, in the workshop lane | no: a look is admitted to the factory by a person | every new look, once |
| Exit checks | code | yes | the sample |
| Upload, number, the bank | the worker, acting as the Drive account's owner with his consent (§15.5) | yes | — |
| **Testing a video in ads** | the machine asks; **Ahmad answers in «بانتظارك»**; the media buyer launches by its own rules | never | always |
| Judging | the media buyer's numbers, read through the door | yes | — |
| Golden mark | the numbers; or the numbers and Ahmad (decision 41) | — | — |
| Reading the winners, the "why" note, the next batch | the brain | yes | Ahmad watches on the map; he does not pick paths |

**Chrome is the last tool, not the first.** The brain uses an API or an MCP tool wherever one exists, because a page can
change under a robot and a vendor's terms may forbid it (§15.4, §15.7). Chrome is for what has no other door: looking at a
result as a person would, and the Flow app while it has no official door. Every step done through a page is marked as such in
the record.

**Hermes** runs on Ahmad's server, where the workers live: transcription, cutting, alignment, rendering and the search index
are programs there. **Muse** keeps the search for links and the checks of Drive names it does today. **Gemini** is two things
here: the download tool Ahmad asked for on 9/12, and a reading model called by API. **The team** stops being the line and
becomes its eyes: confirming what a product is, filming it, sampling what the machine made, and answering its asks.

## 13. The bank lives in the scene, and where the media buyer begins

Ahmad, 11/12, in three sentences: «البنك تنظيم، بدي يحطّو الفيديوهات والأسماء والأرقام والاحتمالات للمشهد». «بس يكون بطريقة
منظّمة مش معجوقة زي جوجل شيت». «الفيديو كفيديو على جوجل درايف، ورابطه على الميديا باير جاي من المشهد».

### 13.1 One arrow

```mermaid
flowchart LR
  D["<b>Google Drive</b><br/>the video file<br/>it stays where it is"]
  S["<b>«المشهد»</b><br/>the record of every video<br/>and the possibilities"]
  M["<b>الميديا باير</b><br/>the link, the ads<br/>and the result"]
  D -->|"its id and its link"| S
  S -->|"the card, with the Drive link"| M
  M -.->|"what happened to it"| S
```

Three places, and every thing is in one of them only.

- **Drive holds the file.** One copy, in the product's folder. Neither site stores the video.
- **The scene holds the record and the possibilities.** There is one bank, and it is here.
- **The media buyer holds the ads.** It takes a card with a Drive link, runs it with Ahmad's approval, and says what happened.

The mock-up shows this as the strip «مين بيملك شو» (`prototype/screenshots/machine-390-02-who-owns-what.jpg`).

### 13.2 Who owns what

| Thing | Owned by | What the other side has |
|---|---|---|
| The video file | Drive: Ahmad's account, the product's folder | the scene keeps its id, its hash and its link; the media buyer is given the link. Neither keeps the file |
| The record of a video: name, number, product, market, Drive id, the path it was made from | the scene | the media buyer reads it through the door and keeps only what ties an ad to it |
| The possibilities: every path, what was made, what is left to make, the golden ones and their patterns | the scene | nothing: the media buyer is handed finished videos, never recipes |
| The video's id in an ad account's library | Meta gives it at upload, and the media buyer does the upload | returned through the door and written on the record, one per ad account |
| The state of a video: جاهز · بإعلان · موقوف · مظلوم | **computed** by the media buyer from Meta's own ads, because only it holds a key to Meta | the scene shows it. Nobody types it, on either side (§13.4) |
| Campaigns, ad sets, ads, budgets, the scale log, every decision on a campaign, the campaign rules | the media buyer | the scene shows none of them, except what came back about one video |
| Whether a video won | the media buyer: confirmed and delivered orders from the OMS, by its own rules | the scene reads the verdict and marks the path (§10) |
| The bank's target and floor, per product and market | a setting of the scene (decision 2 in `06`) | the media buyer reads the count and the target; its own constant goes (`BANK_TARGET`, `src/core/video-board.ts:16`) |

**A video belongs to one product and one market.** Jordan has its own bank. The same idea for the other market is another
path, because the dialect, the offer and the end card are other pieces (§6.3), so it is another video with its own number.

### 13.3 What crosses the border, and nothing else

Four exchanges, each a versioned contract with tests on both sides, as `05-build-plan.md` already asks of every door.

| # | Who speaks | What is said | What it is today |
|---|---|---|---|
| 1 | the media buyer asks, the scene answers | **«اعطيني 5 فيديوهات جاهزة لهالمنتج بهالبلد».** The answer is that many cards: name, number, Drive link, length, the kind of hook and the angle, and whether this is a second chance (§13.4). The scene chooses them by the assembler's order (§8.6: the best and the different), so a test never gets five alike. Each card it hands is **held** for that ask, so two asks never get the same video | the door "Bank v1", step 29 of `05`, with the market, the count and the hold added |
| 2 | the media buyer tells the scene | **"This one went up."** The id Meta gave, and the ad account | today the upload job writes both beside its own copy of the video (`src/jobs/creative-upload.ts:62`) |
| 3 | the media buyer tells the scene | **"What happened to each."** The computed state; its numbers by day; the verdict when there is one | the door of step M16 (§19), with the state added |
| 4 | the scene asks the media buyer | **"Stop this one."** A video found wrong or reported (§16) | a request; the media buyer treats it by its own safety rules |

An ask can start from either side and ends the same way. From the scene: «اطلب تيست» on a video or a batch (station 10 of
§9.1). From the media buyer: its own builder, when it prepares a test or replaces a stopped ad set, asks for videos. In both, the
videos go into an ad only through the media buyer's own change set with Ahmad's approval on the site; everything is created
paused and switched on after the settings check. While that approval is open the card reads «ناطر جوابك». A refused or expired
ask releases its videos: they read «جاهز» again and the record keeps the refusal. How long a hold may last is a setting (decision 63).

**What never crosses.** A customer's name, phone or address, in either direction: the door carries counts of orders, never an
order. A token. A call from the scene to Meta. A write by the media buyer into the scene's libraries.

**The file does not travel either.** When an approved test is built, the media buyer's upload step reads the file from Drive by
its id and passes it to Meta's library (`uploadVideo`, `src/meta/video-upload.ts:35`); what it wrote to disk for the transfer is
removed when Meta confirms, the way the intake job already removes its download (`src/jobs/creative-intake.ts:158`). **This is a
change:** today the intake keeps a working copy of every video on the media buyer's own disk for the upload job
(`src/jobs/creative-intake.ts:99-100`, read at `src/jobs/creative-upload.ts:45`). Ahmad's sentence of 11/12 ends that copy; step
M24 of §19 is where. The small stills the site cuts for its own pages are pictures, not the video, and stay.

### 13.4 The state is computed, never typed

Today the state of a bank row is a word that whoever pushes the row writes (`prisma/schema.prisma:1035-1036`,
`src/core/push-rows.ts:300`), and in the Sheets it is a cell. That is how, on the night of 11/12, a register said «جاهز» on sixty
videos that had already been used. In the design nobody can write a state, because there is no field to write it in.

| State | Means | Computed from |
|---|---|---|
| **جاهز** | finished, checked, on Drive, and never in an ad | the record is complete (§9.3 passed, Drive confirmed the file), and the media buyer finds no ad that carries it |
| **بإعلان** | an ad that carries it is on, or was just created and has not run yet | the ads' own status as the media buyer already syncs it (`prisma/schema.prisma:289`) and the daily rows (`prisma/schema.prisma:315-320`) |
| **موقوف** | it ran, and none of its ads is on now | the same two |
| **مظلوم** | it was stopped before it had a fair chance: it took less than the set share of its ad set's spend | the spend of the ad and of its ad set in the same daily rows (`level`, `prisma/schema.prisma:317`) |

Two more words can stand in the same place on a card, because they are more exact than the three: «رابح» and «ذهبي» are verdicts
(§10), and «ناطر جوابك» is an ask that waits for Ahmad. A card always shows one word: the most exact one that is true.

**How an ad is tied to a video.** As the media buyer's board does it today (`linkAds`, `src/core/video-board.ts:197`): the
creative code in the ad's name, else the video's own name as a whole word of it. An ad that follows neither stays untied and is
listed for a person (§16); until then its video can still read «جاهز», which is the old mistake in a smaller size. The stronger
tie is the video's id on the ad itself. The media buyer's ad table does not keep it today (`prisma/schema.prisma:283-295`);
adding it is step M23, and the Meta field it reads must be confirmed against the documentation of the API version in use before
a line is written (the media buyer's own rule). This document names no Meta field.

**«مظلوم».** Ahmad's written rule: a video paused while it had taken under a small share of its ad set's spend goes back to the
bank, **once only**. In the design it is a mark the media buyer computes on a «موقوف» video. The share is a row of the campaign
rules, where his other rules already live as data (D21 in `docs/DECISIONS.md`: no value is written in this repository). A
«مظلوم» video is offered again with the ready ones, marked as a second chance; after its second run it is «موقوف» whatever it
took. The media buyer computes nothing like this today (`src/core` was searched for it): it is new, in step M23. Whether the
second chance goes out by itself with the next ask or waits for his press is decision 61.

### 13.5 The bank on the screen: cards, not a table

«بطريقة منظّمة مش معجوقة زي جوجل شيت». The bank never appears as rows and columns.

- **Where.** Inside the product's cluster. The heart of the cluster says «البنك 12 من 50»; one tap opens the product's card, and
  its first door is «البنك».
- **What.** One card per video: a still, «فيديو 32», **one number**, **one state**. One filter of four words: الكل · جاهز · بإعلان ·
  موقوف, each with its count. A long bank opens with its first cards and «كمان» brings the next; the counts come from the server,
  not from the cards on the screen.
- **One tap** opens the video: its one decision for its state (§11.1), and four doors: التركيبة (the recipe, beat by beat, with «ليش
  هاللقطة؟») · وين الفيديو (the Drive link, the id in Meta, the ads that carry it) · الأرقام (each with its source) · السجل.
- **One decision a screen.** On a phone a screen never carries two main buttons. A video that waits for nothing shows no button.

Pictures: `prototype/screenshots/machine-390-05-bank.jpg`, `machine-390-06-bank-stopped.jpg`, `machine-390-07-video-won.jpg`,
`machine-390-10-where-the-video-is.jpg`.

**The summary of the bank is not written by anybody.** Per product and market: ready, of the target; in ads; stopped; and how
many more the libraries can still give (§8.2). It is counted when it is asked for. The daily tab and the daily message that carry
it today are not needed (`11-from-to-ar.md`).

## 14. Every result is a short card

Ahmad's verdict on today's Sheets and Telegram results, 11/12: «مش منظمة وعشوائية وكلام كثير». His rule, for the board of `09`
and for the scene alike: every result is a short card.

### 14.1 The six rules

1. **One number that matters.** One, with its source; «—» when it is not known yet. Which number is fixed per kind of card and
   state (the table below), not chosen by whoever writes the card.
2. **One state.** One word from a closed list, computed.
3. **The decision button.** One at most. A card that waits for no decision has no button.
4. **The details are hidden until asked for.** Behind doors, one tap away. The history is behind «السجل».
5. **No paragraphs.** A card's face is a title and one line. Its fields are typed data with a length limit, so a long text has
   nowhere to go. The brain's "why" is behind a door, and it has a limit too.
6. **One card per thing, and one shape for every source.** A card's key is the thing itself (this video, this product in this
   market, this path, this ask). A second source that says something about the same thing updates that card; it cannot make
   another. Whatever wrote it (the machine, an agent, a person, the media buyer's door), a kind of card has one shape.

| Card | State | Its one number | Its one decision |
|---|---|---|---|
| A video | جاهز | days in the bank | «اطلب تيست» |
| | ناطر جوابك | days in the bank | «اسحب الطلب» (the answer itself is given in «بانتظارك») |
| | بإعلان · موقوف | confirmed orders, from the OMS | — |
| | مظلوم | the share it took of its ad set's spend | — (decision 61) |
| | رابح | confirmed orders | «ثبّته ذهبي», only if decision 41 gives people that word |
| | ذهبي | confirmed orders | «كرّر النمط بقطع جديدة» |
| A product | — | the bank, of its target | the one thing it is short of, when there is one: «اطلب لقطات» |
| A library | — | how many more videos it can still give | «اطلب أكتر», when it is the bottleneck |
| A piece | جاهزة · مرتاحة · مسحوبة | uses left | «اسحبها» or «رجّعها» |
| An ask | مفتوح · انجاب | how many are missing | — for Ahmad; whoever feeds the library answers it |

Which number stands on each card is a setting, and the table is the proposal (decision 62).

### 14.2 How the rules are kept, not promised

- A card is a row with fixed fields: kind, key, the number (value, unit, source), the state, at most one action, and the doors.
  The key is unique in the database, so a second card for the same thing is refused there, not by anybody's care.
- Text fields have a length limit in the schema, the way the media buyer's own rows already do (`text(60)`,
  `src/core/push-rows.ts:295`). There is no free-text field on the face of a card.
- A source does not send a card; it sends facts about a thing, and the code places them on that thing's card.
- A check in the build counts the main buttons on every screen and fails on two. The mock-up's check script already asserts it
  for the screens it opens: a ready video, a waiting one, a winner, a golden one and a stopped one each show exactly the one
  decision of the table, or none (§20).

### 14.3 Before and after

The shapes below are the real ones: the columns are those of the bank tab as Ahmad's file of 11/12 lists them, and the message
carries what the daily bank task is told to write. **Every value is invented**, because this repository is public and holds no
real name, link or id. This session cannot read the Telegram group, so the layout of the message is an illustration of its
content, not a copy.

**Before · one video is one row of fifteen columns.** A phone shows about three of them at a time.

| المنتج | اسم ميتا | JOB | الحالة | المجموعة | عدد مرات السحب | مسار الملف | معرّف فيديو ميتا | معرّف الدرايف | md5 | تاريخ الرفع | حالة الرفع | ملاحظة الاستخدام | تصنيف السياسة | مكرر من |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| وسادة رقبة | NeckRest_V032 | JOB-07 | جاهز | — | 0 | (مسار طويل) | (رقم طويل) | (معرّف طويل) | (بصمة) | 02/12 | مرفوع | — | أخضر | — |

The cell «الحالة» says «جاهز» until a person changes it. That night the video was already in two ads.

**After · the same video is one card.**

```
┌────────────────────────────────────┐
│ [صورة]  فيديو 32          ( بإعلان ) │
│         طلبات مؤكدة: 14 · من الطلبات │
└────────────────────────────────────┘
   لمسة وحدة: التركيبة · وين الفيديو · الأرقام · السجل
```

| Column of the tab | Where it went |
|---|---|
| المنتج | the cluster the card sits in |
| اسم ميتا · JOB · معرّف فيديو ميتا · معرّف الدرايف · مسار الملف | on the record, behind «وين الفيديو»; the path is one button, «افتحه عالدرايف» |
| الحالة | the chip, computed from Meta's ads (§13.4) |
| المجموعة · عدد مرات السحب · ملاحظة الاستخدام | computed: the ads that carry it, read through the door, behind «وين الفيديو» |
| تاريخ الرفع · حالة الرفع | events in «السجل» |
| تصنيف السياسة | the results of the exit checks, behind «السجل»; a video that fails them never gets a number |
| md5 · مكرر من | kept by the locks. A repeat is refused at the door, so it never becomes a row |

**Before · the bank's daily message.** One line per running product in each country, every day, whether anything changed or not:

```
بنك المقاطع · 10/12
سوريا
وسادة رقبة: 12 من 50 · من V021 لـ V032 · بالإعلانات 9 · الفرق عن مبارح −3
سيروم للشعر: 5 من 50 · من V008 لـ V012 · بالإعلانات 4 · الفرق −1 · بدّه مقاطع
مصباح قراءة: 31 من 50 · من V040 لـ V070 · بالإعلانات 6 · الفرق +2
(وكمان تلات منتجات)
الأردن
(منتجين)
منتجات التيست: (سطر مجمّع)
```

**After.** The same facts are the one number on each product's card, counted when the card is opened. Telegram is the bell: one
line and one link, and only when a product reaches its floor. A day on which nothing needs anybody sends nothing.

```
سيروم للشعر: البنك نزل لـ 5 · افتح البطاقة
```

The same pair for a research result (a long report against a «نجرّبه؟» card) and for the problems topic is in
`09-results-board.md` §15 and §16. All four pairs are drawn in `prototype/before-after.html` (§20.4); the two of this section are
`prototype/screenshots/before-after-390-01-video.jpg` and `before-after-390-02-bank.jpg`.

## 15. The tools compared, with costs

**How to read the prices.** They are the vendors' own list prices as found on 10/12/2026. This session could open GitHub pages
directly and nothing else, so each line carries one of two marks: **[D]** the page was read directly; **[S]** the vendor's page as
quoted by a search tool, not opened directly. An **[S]** price must be opened and read again before any money is committed. "≈" is
arithmetic done here from the stated unit price. None of these is Ahmad's own number: they are public price lists, and what to
spend on tools is his decision (decision 44).

### 15.1 The montage engine

| Option | What it is | Price as stated | What stands in the way | Source |
|---|---|---|---|---|
| **OpenMontage** [D, read twice] | "The first open-source, agentic video production system": pipelines, skills and Python tools that an AI coding assistant runs. Its README: "There is no code orchestrator. Your AI coding assistant IS the orchestrator" (it names Claude Code among them). It renders through Remotion, HyperFrames or FFmpeg (FFmpeg for "encoding, subtitle burn-in, audio mixing, color grading"); lists "TikTok-style word-level captions", an audio mixer with "multi-track mixing, ducking, fades", and a hybrid pipeline: "source footage + AI-generated support visuals". Eleven pipelines are listed; none is named for product ads | free, AGPL-3.0; the cost is the providers it calls (its own example video: 1.33 dollars) | nothing in its README or guide about running without an assistant, on a server or in a container; "Human approval gates are enforced, not suggested", and how to switch them off is not stated; Arabic and right-to-left are not mentioned; 108 open issues and 278 open pull requests on 10/12/2026 | github.com/OpenMontageInc/OpenMontage |
| **ffmpeg, driven by our own programs** [D] | the route the YUVA files show: one settings file in, one finished video out (`ad2.py`). Arabic shaping through libass (`shaping=complex`), ducking through `sidechaincompress`, loudness through `loudnorm` | free, LGPL 2.1+ | every look is a program somebody writes; rich motion graphics are hard | FFmpeg `doc/filters.texi` |
| Remotion [D] | videos written as web pages and rendered by a headless browser; ready word-by-word captions | free for people and organisations of up to 3; above that 25 dollars a month per person, or 0.01 dollars per render with a 100-dollar monthly minimum | a licence fee once the organisation is larger than three; needs glibc 2.35 on the server | `remotion-dev/remotion` licence FAQ |
| MoviePy [D] | a Python editing library | free, MIT | "Maintainers wanted"; last release May 2025 | github.com/Zulko/moviepy |
| Editly [D] | a declarative editor on ffmpeg, with automatic ducking | free, MIT | last release December 2022 | github.com/mifi/editly |
| Shotstack [S] | a hosted render service, JSON in | 0.20 dollars per rendered minute pay-as-you-go; plans from 39 dollars a month | the footage leaves for a third party; its two pages disagree on credits | shotstack.io/pricing |
| Creatomate [S] | a hosted template renderer | from 45 dollars a month billed yearly | credits do not carry over | creatomate.com/pricing |
| JSON2Video [S] | a hosted render service | 49.95 dollars a month for 12,000 seconds | — | json2video.com/pricing |

**What this means for the machine.** Ahmad's word is that the YUVA ads were edited with OpenMontage; the files he sent are two
Python programs that drive ffmpeg, and they do not name OpenMontage. Both can be true, because OpenMontage by its own description
*is* an assistant working with tools, and ffmpeg is one of its three render routes. What the files prove beyond doubt is the
ffmpeg composition: ten ads came out of it. So the design is:

- **The path is rendered from a render sheet** (§9): one data file that says every shot, cut, line, sound and level. Same sheet
  in, same video out. No model is in the loop while it renders. This is what lets the machine run a hundred paths unattended and
  render one again a month later.
- **Lane 1, the factory:** a worker on the server executes the render sheet with ffmpeg. It is the YUVA composition with every
  number turned into a setting. This is step M9 of the build plan and needs nothing bought.
- **Lane 2, the workshop:** Claude, as the brain, works with OpenMontage to make a new *look* (a caption style, an end card, a
  kind of motion graphics that ffmpeg alone does badly), judges it, and when it is good it becomes a look the factory lane can
  render. OpenMontage's approval gates suit a workshop; they do not suit a line that must run alone at night.
- Remotion inside OpenMontage is the one route with a licence fee, and only if the organisation counts more than three people.
  That is a cost question for Ahmad (decision 44), not a technical one.

### 15.2 The voice

A 30-second script is about 60–70 words, about 400 characters.

| Option | Arabic it documents | Word timings | Price as stated | ≈ one 30-second take | Source |
|---|---|---|---|---|---|
| **Gemini speech generation** (the engine behind the page Ahmad approved by ear) [S] | Standard and Egyptian Arabic rows; no Levantine row; the accent comes from the voice and the style from the prompt; 30 ready voices | none documented | audio out 9 dollars per million tokens until 31/12/2026, then 18; 25 tokens per second | ≈ 0.007 dollars, then ≈ 0.014 | ai.google.dev speech-generation, pricing |
| Azure AI Speech [S] | **Syrian voices exist:** `ar-SY-AmanyNeural`, `ar-SY-LaithNeural` (no style roles) | yes, a `WordBoundary` event per word | the pricing page did not show; a Microsoft example uses 15 dollars per million characters | ≈ 0.006 dollars | learn.microsoft.com language-support |
| ElevenLabs [S] | Arabic in several models; no Levantine named; voice cloning from the Creator plan, with consent checks | per character, and a separate alignment service | 0.08 dollars per 1,000 characters (another page says 0.10) | ≈ 0.03–0.04 dollars | elevenlabs.io/pricing/api |
| Google Cloud TTS, Chirp 3 HD [S] | generic Arabic only | no | 30 dollars per million characters | ≈ 0.012 dollars | cloud.google.com/text-to-speech/pricing |
| OpenAI speech [S] | Arabic listed, voices tuned for English | none found | — | — | **its three speech models shut down on 6/1/2027**: not a choice |

Free aligners that give word timings for any voice file: **WhisperX** [D] (BSD-2, runs on a processor without a graphics card,
has a default Arabic model; digits and symbols get no timing) and ctc-forced-aligner [D] (its default model is not for commercial
use and would have to be swapped).

**What this means for the machine.** Every option costs cents per take, so the ear decides, not the price. The suggestion:
keep the engine Ahmad already approved, call it through its API instead of its page (the brain needs no browser for it), and get
the word timings from WhisperX on the server. Before a second engine is added, a **blind listening test**: the same five scripts
on the approved engine, on the Syrian Azure voices and on ElevenLabs; the team marks pronunciation and selling energy without
knowing which is which. Nobody could tell from documents whether any of them sounds Levantine and lively: that needs ears.

### 15.3 Hearing and seeing the references

| Job | Option | What it gives | Price as stated | Source |
|---|---|---|---|---|
| Transcription with word timings | Google Cloud Speech V2, `chirp_3` [S] | lists `ar-SY`, `ar-JO`, `ar-LB`, `ar-EG` | 0.016 dollars a minute; 0.003 in the slow batch (up to 24 hours) | cloud.google.com/speech-to-text/pricing |
| | Deepgram Nova-3 [S] | lists `ar-SY`, `ar-LB`, `ar-JO` | 0.0043 dollars a minute | deepgram.com/pricing |
| | Gemini transcribe [S] | lists Egyptian Arabic only; 30 minutes per file with word timings | ≈ 0.005 dollars a minute | ai.google.dev transcribe |
| | ElevenLabs Scribe [S] | Arabic | 0.20–0.22 dollars an hour | elevenlabs.io/pricing/api |
| | faster-whisper, large-v3, on our server [D] | multilingual, word timings | free (MIT); speed of the large model on a processor: not found | github.com/SYSTRAN/faster-whisper |
| Cutting into shots | **PySceneDetect** [D] | cut, fade and fast-motion detectors; splits the file and saves stills | free, BSD-3 | github.com/Breakthrough/PySceneDetect |
| | ffmpeg `scdet` [S] | a scene score per frame | free | ffmpeg.org/ffmpeg-filters.html |
| | TransNetV2 [D] | a neural detector | free, MIT; shown with a graphics card only | github.com/soCzech/TransNetV2 |
| Understanding a clip | **Gemini video understanding** [S] | reads one frame a second plus the sound; answers in a fixed shape | ≈ 0.005–0.014 dollars per minute of video on the Flash model | ai.google.dev video-understanding |
| | Twelve Labs [S] | video search, Arabic queries | plans 29 and 99 dollars a month; per-minute price not found | twelvelabs.io/pricing |
| Text on screen | **PaddleOCR** (PP-OCRv5 multilingual) [D] · EasyOCR [D] | Arabic script, runs on a processor | free, Apache 2.0 | github.com/PaddlePaddle/PaddleOCR |
| Meaning as numbers | **BGE-M3** on our server [D] | 100+ languages, 1,024 numbers per text | free, MIT | github.com/FlagOpen/FlagEmbedding |
| | `gemini-embedding-2` [S] | text, picture, sound and video in one space | 0.20 dollars per million text tokens; 0.00079 per video frame | ai.google.dev embeddings |
| Searching them | **pgvector** [D] | exact search, or an index (HNSW) when the table grows | free | github.com/pgvector/pgvector |

No vendor publishes its accuracy on Syrian speech. A small test set (twenty reference clips with the text typed by a person)
decides between them in step M3.

### 15.4 Making a missing shot

| Option | What it is | Price as stated | What stands in the way | Source |
|---|---|---|---|---|
| The Flow app (what the team uses today) [S] | a web tool paid in monthly credits | 19.99 dollars a month for 1,000 credits, 99.99 for 10,000; a fast video 20 credits, a quality 8-second video 100 | **no official Flow API was found**; sites that sell one are third parties. Google's terms bar automated access that breaks a page's machine-readable instructions, so a robot clicking through Flow is a risk nobody has cleared | support.google.com/flow |
| The Gemini API video model [S] | 3–15 seconds, vertical, from a picture or from text | ≈ 0.07 dollars a second at 720p | the pricing page and the deprecations page disagree about which video models are live | ai.google.dev pricing, deprecations |
| Veo on Vertex AI [S] | generally available | 0.40 (fast 0.10, lite 0.05), unit unclear in the extract | — | docs.cloud.google.com/vertex-ai pricing |
| Picture models [S] | a still from a reference frame | ≈ 0.03–0.13 dollars a picture | names differed between extracts | ai.google.dev pricing |

**What this means for the machine.** A generated shot is a patch (ن13): one or two short ones in a video, never the hook, never
the product. Through the API a four-second patch costs ≈ 0.28 dollars. The machine asks for one only when the matcher found no
real clip, and the month's total stays under the tools budget Ahmad set (decision 44). Animation by people in the Flow app stays
as it is until Ahmad says otherwise.

### 15.5 Google Drive

- **A file's id never changes**, even when the file is renamed or moved [S]. So a piece stores the Drive *id*, and its link is
  built from it: renaming a folder breaks nothing.
- Uploads over 5 MB use the resumable method; a started upload can be continued for a week [S].
- A Workspace account can upload 750 GB a day; whether the same cap holds for a personal account was not found [S].
- **A robot account ("service account") has no storage of its own and cannot own files, and a personal Gmail account cannot
  create shared drives** [S]. So if the bank lives in a personal Google account, the machine must act *as that account* with the
  owner's consent (the narrow `drive.file` permission covers files the machine itself creates). An app left in "testing" loses
  that consent every seven days; it has to be published. This corrects step 9 of `05-build-plan.md`, which assumed a service
  account could do the reading: it can read folders shared with it, but it cannot be where finished videos are written.
- From 1/4/2027 Google bills very heavy use of the Drive API; at this machine's size the free tier is far from reached [S].

### 15.6 What one video and one library cost in tools

≈, from the unit prices above, with the voice Ahmad approved, the analysis on Gemini and the render on our own server:

| What | Made of | ≈ cost |
|---|---|---|
| One finished 30-second video with no generated shot | three voice takes, one check by transcription, one check of the final frames | under 0.10 dollars |
| The same with one generated 4-second shot | plus the patch | ≈ 0.30–0.50 dollars |
| Reading one product's library once | 200 references of three minutes: transcription and tags | ≈ 6–18 dollars |
| The server | renders, cutting, alignment, search | no fee per video; its capacity is measured in step M9 |

These are tool costs. They are not ad spend, and they are small next to it; they still pass under one monthly cap that Ahmad sets.

### 15.7 Where the reference videos come from, and whose they are

This part is not about price.

- **No platform's terms allow a tool to download other people's videos** [S]: Meta and Instagram forbid automated collection
  without permission, TikTok forbids downloading without written consent, YouTube forbids it "except as expressly authorized".
- The official doors do not hand over the files either [S]: Meta's Ad Library API returns a link that *displays* an ad, and only
  for ads delivered in the EU; TikTok's commercial content API covers ads in Europe only; YouTube's API gives descriptions, not
  video.
- **Meta's ad rules** [S]: "Ads may not contain content that violates the intellectual property rights of any third party". Rights
  holders can report an ad, and repeat infringers lose their accounts, ad accounts included.
- yt-dlp [D], the tool the downloads run on today, is free to use; its licence covers the tool, not the videos.

So using somebody else's clip as a reference to *study* is one thing, and putting that clip *inside a paid ad* is another, with a
real risk to the ad account. This study does not give legal advice and does not decide it. What the machine does is make the risk
visible and controllable: every piece records where it came from and **whose it is** (ours · permitted · bought · generated ·
somebody else's, no permission), every product has a rule on which kinds may go into an ad, and a reported clip can be pulled
from every video that used it with one action (§16). Which kinds may be used is decision 43.

### 15.8 Meta's rules that the script and the picture must pass

[S], from Meta's advertising standards as found on 10/12/2026:

- **No personal attributes.** An ad must not say or imply that the viewer has a condition. Meta's own example: "Do you have
  diabetes?" is rejected, "New diabetes treatment available" is accepted. A hook that speaks to the viewer's own illness is the
  commonest way to fail.
- **Health and wellness:** no negative self-perception; no promise of a specific result within a set time without a qualifier.
- **Before and after:** Meta's pages disagree between versions. The machine takes the stricter reading until a person checks
  the page in force.
- **No claim to treat, cure or prevent a disease** for a product that is not a medicine.
- **Made with AI:** Meta itself adds an "AI info" label to ads made or heavily edited with AI tools, and from June 2026 detects
  it automatically. An advertiser must declare it himself only for political ads. So the machine does not hide a generated shot;
  it records it.

These become the **policy sheet** of a product (§7.4): lines the script check and the picture check run against, per product,
editable by Ahmad. They do not replace his judgement at launch: they catch the obvious before a video reaches him.

## 16. When something goes wrong

A machine that runs alone must fail in the open. For each case: how the machine notices, what it does by itself, and who is
told. Nothing in this table needs a person to be watching at the moment it happens.

| What goes wrong | How it is noticed | What the machine does | Who hears |
|---|---|---|---|
| **A clip is missing:** no clip passes the gates for a beat | move 1 of §6.4 returns nobody | the order of §6.5: a generated patch if the role allows it (twice at most); another selling point; then the shelf and an **ask** that names the shot and how many paths wait for it | whoever feeds that library, through the ask and its Workspace card |
| **A bad match:** the clip is of another product, or has nothing to do with the line | the check of move 3; the product check at the exit; a person's sample; anyone's «مش لهالمنتج» | the shot is swapped and the path rendered again; the wrong pair is stored as an example; the clip's sheet is corrected. Three wrong matches from one piece (a setting) send the piece to `maybe` | nobody, unless the video is already in an ad: then the row below |
| **A video already in an ad turns out wrong** (wrong product, a bad shot, a wrong word) | a person's report, or a check added later and run on the bank | the video is marked; a **request to stop its ads** goes to the media buyer, which treats it by its own rules; the path is not golden material | Ahmad, in «بانتظارك» |
| **A rights report:** somebody says a clip is theirs | a person marks the piece "reported" | the piece is refused for good; one read lists every path and video that used it (the render sheets hold the piece numbers); for each video in an ad, a request to stop it; its source page is blocked for the product | Ahmad, once, with the list |
| **A policy stop before the video:** a line or a picture breaks the product's policy sheet | the two questions of §7.4 | the line is rewritten, a set number of times; then the path is shelved with the line shown | the sample's reader |
| **Meta refuses the ad** | the media buyer learns it and the scene reads it through the door | the path is marked "refused" with the reason; the element named in the reason (a line, a kind of picture) is added to that product's policy sheet **as a proposal** for a person to confirm; the video is never sent again as it is | Ahmad: policy judgement is his |
| **A repeat at the door:** the same link, the same file, the same pictures | locks 1, 2 and 3 of `03` | refused, and the refusal names the piece that already holds it. A near match goes to `maybe` with the two side by side | the agent that brought it, in the tool's answer |
| **A repeat in the plan:** the same recipe, the same seconds, a path too close to another | lock 4, at its three depths | the planner cannot reserve it and takes the next candidate. A person's action that would repeat is refused with the number of the path that holds the recipe | whoever pressed |
| **The voice says a word wrong** | the hearing check | said again with a spelling hint; the hint is kept for that voice. After the tries: another voice, or the line is reworded | nobody |
| **The script does not fit the time** | the times station | the script is shortened. The voice is sped up only as the last step and under its cap | nobody |
| **A generated shot has a flaw** (strange hands, melting things, letters that mean nothing) | an automatic flaw check, and a person's sample of generated shots | made again once; a second failure changes the idea (ن16), it does not ask a third time | nobody |
| **A render hangs or dies** | its time limit, or its sign of life stops | run again once; then the path is shelved with the log | the line's health line on the screen |
| **Drive does not take the file** (the connection, the day's limit, the consent ran out) | the upload is not confirmed | the file waits in a queue and is tried again; no number is given before the confirmation. A lost consent stops every upload and says so | Ahmad, if it is the consent: only he can give it again |
| **The tools budget or a day's cap is reached** | the counter of §15.6 | the paid steps stop; reading, planning and rendering on the server go on | Ahmad, once, with what was spent on what |
| **A model answers outside the lists** | the answer's fixed shape | refused and asked again; a new word goes to the "new words" list | nobody |
| **A vendor changes a price, a model or its terms** | a call fails, or a person reads the news | the engine is a row of the settings, so another is chosen there; pieces read by an older reader keep their old sheet until read again | Ahmad, if it changes a cost |
| **The numbers are late or the door is down** | the sync gets no answer or an old one | the verdict stays "not yet". Nothing turns golden and nothing is retired on old numbers | the line's health line |
| **An ad cannot be tied to its path** | the creative code in its name matches no video | it is listed for a person and never guessed (step 23 of `05`) | whoever keeps the bank |
| **The offer changed while videos wait in the bank** | the dates on the product card, checked again when a test is asked for | videos whose end card carries the old offer cannot be sent to test; their paths can be rendered again with the new ending, which is the same recipe only if the ending piece is the same | whoever asked for the test |
| **Two agents write the same thing at once** | the database: the unique keys and the counter in the same write | one wins, the other is told what exists | the second agent |
| **A piece is retired while paths wait on it** | the action itself | those paths are planned again without it; videos already made stay, unless the reason is a report | nobody |
| **The machine learned something wrong** (a small sample looked like a win) | later numbers | the worth of §8.3 moves back by itself as numbers arrive; a golden mark is removed when delivered orders pull it under the line | the record |

Two things the machine never does when something fails: it never sends a video out quietly without its checks, and it never
tries the same failed thing a third time.

## 17. The screens

Ahmad's word of 10/12: the brain is the map and the identity; the work uses whatever is clearest and fastest. And of 11/12:
«بدناش عجقة بأي مكان», and on a phone one clear decision a screen. So the scene has one map and a handful of plain work
surfaces, each opened from the map, each a short list of cards. No surface is a table.

| Surface | Opens from | What is on it | What he can do there |
|---|---|---|---|
| **The map** | the scene's address | the brain: a cluster per product, a lobe per library, a moving current for each path being made, thin lines for the videos in the bank, gold for the golden ones. In the heart of a cluster: «البنك 12 من 50» | turn, enter a product, tap a thing to open its surface |
| **مين بيملك شو** | a strip on the map, always there | the one arrow of §13.1: درايف (الملف) · المشهد (السجل والاحتمالات) · الميديا باير (الرابط والنتيجة), and an example of what the two sites say to each other | read |
| **الخط** (the line) | a strip under the map, always there | six stations (تغذية · فهم · تجميع · تصنيع · خروج · تعلّم), a count at each, and the one that is stuck, in orange | tap a station to see what stands in it and why |
| **اليوم** | one line of words under the strip | what was made today, what waits for him, what is stuck | tap to open the three as short lists |
| **المنتج** | a cluster, or its heart | one line about the product now, and five doors: البنك · الاحتمالات · المسارات · المكتبات · السجل | the one thing the product is short of, when there is one |
| **البنك** | the product's first door | the arrow strip, one filter (الكل · جاهز · بإعلان · موقوف) with counts, and a card per video: a still, its number, one number, one state (§13.5) | open a video |
| **الفيديو / المسار** | a card, a current or a row | its state, its one number with its source, its **one decision** (§14.1), and doors: التركيبة · وين الفيديو · الأرقام · النمط | the decision; the doors |
| **التركيبة** | a door of the path | the recipe in numbers (هوك 12 ← لقطة 3 ← لقطة 4 ← نهاية 7), each beat with its still and «ليش هاللقطة؟» | read why; ask the lock whether a change would repeat an existing path |
| **الاحتمالات** | a door of the product | the three counts of §8.1, and the piece that runs out first | ask for exactly that piece |
| **المكتبة** | a lobe, or a door of the product | its pieces as cards: number, name, a still, state, uses left | filter, search by number or by meaning, open a piece |
| **القطعة** | a card or a neuron | its five facts (§5.2), its sheet of meaning, the paths that used it and how they did | correct, retire, open in Drive |
| **بدها حدا** | a badge on the strip | the `maybe` room, the sample to look at, the asks waiting for a person, the new words | answer; each is one tap |

**What he sees first, on the phone.** The map, the two strips, and the line «اليوم». Everything else is one tap away. A surface
shows what is needed now; its history is behind «السجل», where every event of that thing is listed with who and when. Nothing is
deleted from the record, and nothing of it is shown until it is asked for.

**What these surfaces replace.** Today the same facts are rows in five tabs and one Telegram topic: the bank of videos, the
test links, the production follow-up, the shots list, the bank's daily summary, and the topic that counts each product's
videos. `11-from-to-ar.md` lists each of them and where it went. §14.3 shows one of them before and after.

**The summary of the bank is computed** (§13.5), and so is every state on a video's card (§13.4). On the night of 11/12 a
hand-kept register said «جاهز» on sixty videos that were already used: this is the fix.

The work surfaces follow the media buyer's own interface rules where the two meet (the kit's sizes and heights, red for danger
only, every number with its source, «—» for a missing one), so that a person moving between the two sites reads one language.
One difference is on purpose: in the media buyer gold is the signal colour (the chip «بدها قرارك» is gold); in the scene gold
means a golden path and nothing else, and "needs somebody" is orange.

## 18. Everything is a setting

Rule 11 of §2. A value is a row with a name, a unit, who may change it, and its earlier versions; changing one needs no
deploy (step 4 of `05`). A value seeded from the YUVA files says so beside it: «من يوفا، لسا ما انثبت لغيره».

| Group | Settings (each a row; none is a number in code) |
|---|---|
| Numbers and names | the format of a piece's number; the kinds and their codes |
| Sources | blocked sources; the "no Indian content" rule and how it is detected; the Arabic share of references, per product; the longest reference; own pages |
| The locks | how alike two frames are "the same" (strict and loose); the overlap of seconds that makes two cuts one piece; the use cap of each kind; how many pieces two paths must differ by; how many times a hook is used per product |
| Meaning | the lists of scene types, ideas, feelings and policy marks; the version of each reader; the five weights of the match; how many candidates the check sees; the grey zone that sends a choice to `maybe` |
| The gates | the largest zoom for a clean frame; the shortest shot; the most a shot may be slowed; which kinds of footage may go into an ad, per product |
| Script | the shapes and each role's range; the length range; words per second of each voice (measured, not typed); must-hear and never words, per product; the policy sheet, per product; the tries before a rewrite gives up |
| Voice | the engines and voices in use; spelling hints per voice; the speed cap per voice; the gaps for each kind of place |
| The look | per look: captions (style, words a line, colour taken from the product), motion, transitions, the mark of the product's entrance, sounds, the loudness target and the ratio of music to voice |
| Exit checks | the limit of every check of §9.3; the share a person sees |
| «المجمّع» | κ; the weights of the slots and the genes; the two powers; the width of the search; the share for the untried; the likeness penalty; the largest share one shape, angle or voice may take of a batch; the size of a batch |
| The bank | per product and market: the target, the floor and the count for a test product (decision 2 in `06`); the ceiling; how long a handed video is held for an ask before it is ready again (decision 63); whether a «مظلوم» video's second chance goes out by itself (decision 61) |
| The border | which of the four exchanges of §13.3 are switched on; how often the state and the numbers are read back; what the scene shows when the media buyer does not answer (the last state, with its hour) |
| Cards | the one number of each kind of card and state (decision 62); the longest title and the longest line of a card; the words of the filter; which Telegram bells exist (one line and a link, §14.3) and to whom |
| Learning | the weight of watching numbers and how fast it fades; the floor at which a piece or a gene value rests; children per golden path; the weight of a head start for a sibling product |
| Caps and budget | renders a day; voice takes a day; generated shots a day and per video; the month's tools budget; the time limit of a render |
| People | who may press which action; who answers which ask; who sees the sample |
| The screen | motion on or off (and it follows the phone's "less motion" setting); what the strip shows; how many rows a list opens with |

The waiting days, the minimum sample, what "won" means and the share that makes a video «مظلوم» are not in this table: they are
the media buyer's campaign rules, and the scene reads their results through the door.

## 19. Build plan

For a Sonnet session, one step a pull request, in the scene's own repository. These steps are the working-out of steps 12–27 of
`05-build-plan.md`: where a step here replaces one there, the last column says which. Steps 1–11 of `05` (the skeleton, the
settings, the first three locks, the agents' door) come first and are unchanged, except step 9's Drive permission (§15.5).

Every migration is in the scene's own database, with one exception that is named where it stands (M26: one added column in the
media buyer). The steps that touch the media buyer's code are marked **MB**; each is a pull request in the media buyer's own
repository, under its own rules and its own review. Each step is finished only when its "done when" was shown.

| # | Step | Done when | Files (scene repo) | Migration | Way back | Replaces in `05` |
|---|---|---|---|---|---|---|
| M0 | **Numbers and names.** The `piece` head, one counter per product and kind, the states, origin and whose | two writers at once get two different numbers (test); a retired number is never given again (test) | schema; `core/piece-number` | yes, additive | the table is new: drop it | the base of 12–15 |
| M1 | **The product card.** Ideas, the enlarged pain, must-hear and never words, the offer per market with dates, the look, the policy sheet, the dialect, the locked photos, the footage rule | a script check and an end card both read the card (tests); an offer past its date is refused | schema; the card's screen | yes, additive | the card is new | part of 5 and 15 |
| M2 | **The lists of meaning** as settings, and the "new words" list | an answer outside a list is refused (test); a new word waits for a person | settings rows; `core/vocabulary` | rows only | remove the rows | — |
| M3 | **Hear.** Speech to words with their times. A test set of twenty reference clips typed by a person picks the engine | the error rate of each candidate engine on the test set is written in the repo; the chosen one is a setting | a worker; `core/transcript` | yes, additive | the engine is a setting: switch it | part of 13 |
| M4 | **Cut.** Shots, frozen stretches, the shortest shot, segments inside a long clip | on a test set of clips with known cuts the found cuts are within a set distance (test) | a worker | yes, additive | re-run with the old cutter's version | 12 |
| M5 | **See.** The sheet of meaning in a fixed shape; the text boxes and the clean frame | fifty clips marked by a person: the share of fields the reader got right is written down | a worker; `core/meaning` | yes, additive | older sheets are kept: restore | 12 |
| M6 | **Search by meaning, the gates and the score** (moves 1 and 2 of §6.4) | a beat about one ingredient never gets a clip without it (test); the weights change the order with no deploy | `core/match`; the vector index | yes, additive (an index) | drop the index | — |
| M7 | **The check, the seconds, and «ليش هاللقطة؟»** (moves 3 and 4), with the hundred-pair test set per kind of product | the first-choice rate on the test set is written down; a grey answer lands in `maybe` (test) | `core/match-check` | yes, additive | the check can be switched off: the score alone decides, and every match goes to a person | — |
| M8 | **Shapes and scripts.** Shape rows; the writer with its refusals | a proof line with no selling point is refused; a never word is refused; the length follows the voice's measured speed (tests) | `core/script`; the brain's tool | yes, additive | scripts are pieces: retire them | 13–15, in part |
| M9 | **The factory lane.** The render sheet and the worker that executes it; every number of the composition a setting | the same sheet rendered twice gives the same file; ten sheets rendered unattended; renders an hour on this server written down | a worker; `core/render-sheet` | yes, additive | the lane is a worker: stop it | 21, in part |
| M10 | **Voice.** The engine's call, the hearing check, the word times. The blind listening test before a second engine | a take with a wrong word fails the check (test, with a recorded example); the test's marks are in the repo | a worker; `core/voice` | yes, additive | the engine is a setting | — |
| M11 | **Exit checks and the way back** to the station that failed | each check of §9.3 has a failing example that it catches (tests); a failed video is never numbered | `core/exit-checks` | yes, additive | a check has a switch; off means "a person looks" | 21, in part |
| M12 | **«المجمّع», part one:** the three counts, lock 4 at its three depths, the bottleneck, the asks | the worked example of §8.2 gives its three numbers (test); a second reservation of one recipe is refused by the database | `core/assembler-count`; schema | yes, additive | — | 19 |
| M13 | **«المجمّع», part two:** worth, draws, the batch | a piece with little spend ranks near its group; a batch never holds two paths closer than the lock; the untried share is met (tests on fixed examples) | `core/assembler-rank` | yes, additive | the planner can fall back to "spread evenly" (step 19 of `05`) by a setting | 19, 25 |
| M14 | **One path, end to end,** on the pilot product (decision 50): plan, script, voice, clips, render, checks | ten videos pass the exit checks and a person's eye; the cost of each is written from the real bills | the line's runner | no | stop the runner | 21 |
| M15 | **Out.** Drive as the owner's account, the video's record (its number, name, Drive id and path: the bank), and the test request to «بانتظارك» | a file is uploaded, confirmed and numbered; the scene holds no copy of it (test: the worker's folder is empty after the confirmation); a request appears in the media buyer and its answer comes back; a "no" launches nothing | a worker; the door's client | no | uploads stop; videos wait | 21, 29 |
| M16 | **MB · the numbers back.** The door "Creative performance v1" also gives impressions, complete views and the four quarter marks (§8.8); the sync; the verdict read, not computed | the door's numbers equal the media buyer's page for the same ads and days; under the sample the verdict is "not yet" (test) | media buyer: the door's builder and contract; scene: the sync | **no** in the media buyer (it reads tables it has) | the door is read-only: remove the three fields | 22–24 |
| M17 | **Watching numbers:** stopping power and where people leave | they order only untried hooks, and a test proves they cannot make a path golden | `core/watching` | no | the weight is a setting: zero | — |
| M18 | **Golden.** The mark, the pattern row, the note, the children | a golden path's children differ from it by the lock's count (test); the same recipe again is refused and names the parent | `core/golden`; schema | yes, additive | the mark is removed by its action | 26 |
| M19 | **MB · the two other reuses:** three hooks once for a tired winner (the request arrives from the media buyer's job); a head start for a sibling product | a second request for hooks on the same video is refused (test); a head start fades as the sibling's own numbers grow (test) | scene: `core/reuse`; media buyer: the job's call, as step 32 of `05` | no | the switch of step 32 | 26, 32 |
| M20 | **The action layer.** Every action an event with its guard and its way back; who may press what; the brain's tools with the same guards | each action of §11.1 has a test of its guard; an action through a tool and the same through the screen leave the same event | `server/actions`; the tools | yes, additive (events) | an action is a row of the setting: switch it off | — |
| M21 | **The work surfaces** of §17, phone first, and the card's shape of §14.2 | on a phone 390 wide every surface opens from the map in one tap, with no sideways scroll; nothing a finger presses is under the kit's smallest height; no surface is a table; a check counts the main buttons of every screen and fails on two; a second card for the same thing is refused by the database (test) | the screens | no | — | 18, in part |
| M22 | **The currents on the map, and the workshop lane.** A path being made moves; a golden one is gold; motion stops under "less motion". A new look made with OpenMontage is admitted to the factory by a person | the map shows a real path from its hook to its ending; one look made in the workshop renders in the factory from a sheet | the map; `core/look` | rows only | the look is a row: retire it | 26, 27 |
| M23 | **MB · the state comes back, computed.** A pure function in the media buyer's `src/core` gives every handed video its state (جاهز · بإعلان · موقوف) and the «مظلوم» mark, from the ads' own status and the daily rows it already keeps; the share is a row of the campaign rules. The door "Creative performance v1" returns it. No call to Meta is added | fixed examples: an ad that is on, an ad created and not run yet, all ads off, a video stopped under the share, the same video after its second run (tests); the scene's card changes with no hand touching it | media buyer: `src/core` (a new pure file), the door's builder and contract; scene: the sync, the card | **no** in the media buyer | the door stops sending the field; the card then shows «—» for the state, never an old word | 22–24, with M16 |
| M24 | **MB · the file stays on Drive.** The upload reads the file from Drive at the moment it is needed, into a temporary file that is removed when Meta confirms; the intake stops keeping its working copy (`src/jobs/creative-intake.ts:99-100`). The copies already on the disk are not deleted by this step: that is Ahmad's word | an upload succeeds with an empty videos folder (test with fakes); the stills are still served; a failed upload leaves no file behind (test) | media buyer: `src/jobs/creative-upload.ts`, `src/jobs/creative-intake.ts`, `src/adapters/drive.ts` | no | a switch keeps the copy as today | — |
| M25 | **The bank's door: "ready videos for this product in this market".** The ask carries the product, the market and a count; the answer follows the assembler's order; what is handed is held; a hold that leads to no ad is released; a «مظلوم» video is offered once more, and only once. **MB:** the media buyer's builder asks this door where it reads its own bank today | two asks at the same moment never receive the same video (test); a released hold reads «جاهز» again (test); an ask for more than there is gets what there is and the count that is missing; a third offer of a «مظلوم» video is refused by the code (test) | scene: the door, `core/bank-ask`; media buyer: as steps 30 and 31 of `05` | yes, additive (holds), in the scene | the switch of step 30 of `05`: the media buyer reads its old count | 29–31 |
| M26 | **MB · the stronger tie.** An ad is tied to its video by the video's id on the ad itself, not only by its name. **First** the field that carries it is confirmed in Meta's documentation for the API version in use; this document names none | an ad whose name follows no rule is still tied to its video (test on recorded answers); an ad that cannot be tied is listed, never guessed | media buyer: the sync, `linkAds` (`src/core/video-board.ts:197`) | **yes, in the media buyer:** one added column on the ad | the name-based tie stays as the fallback | — |

**In what order.** M0–M2 first. Then two lines that can be built side by side: reading (M3–M7) and making (M8–M11). They meet in
M12–M14. Everything after M14 needs real videos in real ads, so it also needs decisions 47 and 50. M23 and M25 come with M16,
because they are the same door. M24 stands alone and can be built at any time. M26 is last, and only if untied ads turn out to be
many.

**What Ahmad sees, and when.** After M5: his libraries, read and numbered, searchable by meaning. After M9: one video rendered
from a sheet. After M14: ten videos the machine made alone for one product, in his Drive. After M16: their numbers on their
paths. After M18: the first gold current. After M23: every video's card says where the video really is, from Meta's own ads.
After M25: the media buyer has no bank of its own.

## 20. The mock-ups, and what was checked on them

### 20.1 `prototype/machine.html`

One file of about 284 KB that works offline: its own content rule forbids every outside request, its fonts are inside it, and it
saves nothing on the device. Arabic, right to left. **All of its data is invented:** three invented products, no person's name,
no contact, no amount, no real link. No button in it does anything real.

What it shows:

- **The map:** the products as clusters; inside a product its libraries as lobes and its paths as currents; the heart «البنك 31
  من 50»; the strip «مين بيملك شو» (§13.1); the line of six stations with the one that is stuck; the line «اليوم».
- **The bank as cards** (§13.5): the arrow strip, the filter with its counts, one card per video with one number and one state.
- **One video, from "won" to golden:** the recipe with «ليش هاللقطة؟»; the lock refusing a change that would repeat an existing
  path, and naming it; «وين الفيديو»; the numbers with their sources; the pattern; the children planned with new pieces.
- **The rest of the work:** the three counts and the bottleneck; a library; a piece (its five facts, «اسحبها» with a reason,
  «رجّعها»); an ask; a station; the record.
- **The show:** about half a minute, from the count of what is possible to a path turning golden, in twelve short lines.
- **What happens outside the scene** (Ahmad's answer in «بانتظارك», the first numbers, the verdict) is pressed by hand in a box
  marked «للتجربة بالنموذج بس», so nobody takes it for a button of the real thing.
- **Motion** has a button, and it follows the device's own "less motion" setting.

### 20.2 What its check script asserted

367 assertions, all passing: 181 at 390 wide (a phone) and 186 at 1280 wide. The script was run on the built file and again on
the copy in this repository.

| Group | What it walks through |
|---|---|
| A | the map, a product, the bank, one video from "won" to golden |
| B | a ready video to a test request and through its numbers; a planned path moved up; no two paths share a recipe |
| C | the libraries, a piece, the asks, the day, a station, who owns what, the record |
| D | the show from start to gold, and stopping it |
| E | motion: the button, and the device's own setting |
| F | the keyboard: every screen can be left with Escape, and the keyboard returns to where it was |

And on every screen it opens: everything pressable is at least 44 by 44 and has a name; no Latin word outside an identifier; no
long number, handle, link or amount; no sideways scroll; gold only on golden things and red only on danger; no console error; no
outside request.

It found one real fault, now fixed: under "less motion" the first frame was drawn before the layout existed, and the labels
never appeared.

### 20.3 Its pictures and videos

In `prototype/screenshots/`, 29 pictures.

| On a phone (390 wide) | |
|---|---|
| `machine-390-01-products.jpg` · `-02-who-owns-what.jpg` · `-03-product-map.jpg` · `-04-product-card.jpg` | the map, the border, one product, its card |
| `machine-390-05-bank.jpg` · `-06-bank-stopped.jpg` | the bank as cards, and filtered |
| `machine-390-07-video-won.jpg` · `-08-recipe-why.jpg` · `-09-lock-refuses.jpg` · `-10-where-the-video-is.jpg` · `-11-numbers.jpg` | one video: its decision, its recipe, the lock, where it is, its numbers |
| `machine-390-12-golden.jpg` · `-13-pattern.jpg` · `-14-map-after-gold.jpg` | the golden path, its pattern, the map after it |
| `machine-390-15-possibilities.jpg` · `-16-library.jpg` · `-17-piece.jpg` · `-18-today.jpg` · `-19-station.jpg` | the counts, a library, a piece, the day, a station |
| `machine-390-20-show-making.jpg` · `-21-show-golden.jpg` | two moments of the show |

Wide (1280): `machine-1280-01-products.jpg` · `-02-bank.jpg` · `-03-video-won.jpg` · `-04-golden-and-children.jpg` ·
`-05-recipe.jpg` · `-06-where-the-video-is.jpg` · `-07-today.jpg` · `-08-show-golden.jpg`.

Two screen videos of under a minute each, in `prototype/video/`: `machine-390.mp4` and `machine-1280.mp4`. Each plays the show
from the count to a golden path, then opens the bank, one video, «وين الفيديو» and the recipe with «ليش هاللقطة؟».

### 20.4 `prototype/before-after.html`

One file, offline, with no script at all. Four pairs, each the same information twice: as it arrives today, and as a short card
(§14): a video of the bank; the bank's daily summary; a product idea (the «نجرّبه؟» card of `09`); a problem. The values are
invented; the shapes of the "before" are the real ones (§14.3). It shows one amount, an invented supplier's price, because
Ahmad asked for that fact on the «نجرّبه؟» card.

Its check asserted 36 things, 18 at each of the two sizes, all passing: every card shows exactly one number and exactly one
state; no card has two main buttons; the details are closed until asked for and open with one tap; the face of a card is 140
characters at most; four text sizes only; everything pressable is at least 44 by 44; no Latin word outside an identifier; no
link and no long number; the page does not scroll sideways, while the sheet row of the "before" does, which is its point; no
console error and no outside request.

Ten pictures: `prototype/screenshots/before-after-390-01-video.jpg` · `-02-bank.jpg` · `-03-hunting.jpg` · `-04-problem.jpg` ·
`-05-details-open.jpg`, and the same five at 1280.

### 20.5 What the mock-ups are not

- **Nothing is built.** There is no server, no database and no door behind them. Every number and every state is typed in the
  file; in the design both are computed.
- **The lists are short.** The largest bank in the mock-up holds 54 videos; a real one holds hundreds. How a real list behaves on
  a cheap phone is the "done when" of step M21, not something these pages show.
- **Not everything designed is drawn.** «بدها حدا», the search by meaning and the settings screens are in §17 and §18 only.
- **Not tried on a real phone, and not with a screen reader.** Both pages were run in a headless browser at the two sizes.
- **The board's own mock-up was not redrawn.** `prototype/results-board.html` and its pictures are of 10/12, before the
  short-card rule: its cards still show three facts on their face. `before-after.html` shows the new face.

## 21. What only Ahmad can decide

Each is written out in Arabic with its options in `06-decisions-for-ahmad.md`. This document fixes none of them: where a value
appears here, it is a setting with a first value, and the first value is marked as a proposal.

| # | The question | Where it arises here |
|---|---|---|
| 2 | the bank's target and floor, per product and market | §8.7, §13.2, §18 |
| 3 · 4 | the size of a batch, the waiting days, and when a video "won" (the media buyer's rules) | §10.1 |
| 39 | how tight the duplicate lock is | §8.2 |
| 40 | how many videos a person looks at before they go out | §6.6, §9.3, §12 |
| 41 | who says that a path is golden: the numbers alone, or the numbers and Ahmad | §10.1, §11.1 |
| 42 | the cap on generated shots | §6.5, §9.3, ن13 |
| 43 | other people's footage inside an ad | §5.5, §12, §15.7 |
| 44 | what the tools may cost a month | §8.7, §15 |
| 45 | the listening test before a new voice | §12, §15.2 |
| 46 | must-hear and never words: general, or per product | §6.3, §7.3 |
| 47 | the test request: per video, or per batch | §9.1, §19 |
| 48 | where the reference videos are downloaded | §12 |
| 49 | the shape of a number, and the hook's number in the ad's name | §5.1 |
| 50 | the first product the machine works on | §19 |
| 51 | learning between products | §10.3 |
| 52 | who may press what inside the scene | §11.1 |
| 61 | «مظلوم»: the share, and whether the second chance goes out by itself | §11.1, §13.4, §18 |
| 62 | the one number on each kind of card | §14.1, §18 |
| 63 | how long a handed video is held, and what a "no" to a test means for it | §13.3, §18 |

His standing decisions are not asked again: the AI chooses the paths and makes the videos alone; spend and launching are his;
the scene acts; the pattern is taken from YUVA and the template is not; the bank lives in the scene; the file stays on Drive;
every result is a short card; no Sheets.

## 22. What could not be verified, and the sources

**Not verified.** Each of these is a thing a builder must check before leaning on it.

- **The YUVA write-up as an artifact page** could not be opened from this session. Its English copy inside the attached archive,
  and the build programs themselves, were read in full; §3 and §4 are drawn from those.
- **Prices marked [S]** in §15 are a vendor's page as quoted by a search tool. Each must be opened and read before money is
  committed.
- **No vendor states its accuracy on Syrian speech.** It is measured in step M3 on a test set, and for the voices in the blind
  test of decision 45.
- **OpenMontage running unattended on Ahmad's server** was read from its repository's pages, not run. Step M9 and the workshop
  lane of M22 are where it is first run.
- **Google's Flow app** had no documented door for programs when this was written (§15.4). That can change; it is checked again
  before the first generated shot is ordered by a program.
- **The Sheets and the Telegram group were not read.** Only Ahmad's description of them of 11/12 was. The "before" examples of
  §14.3 use invented values, and the layout of the daily message is an illustration of what its task is told to write.
- **The rule of «مظلوم»** comes from the team's own file. It is in no code of this repository today.
- **No Meta field is named in this document.** Step M26 names its field only after reading Meta's documentation for the API
  version in use.
- **The code facts** (every path and line) were read on `main` at commit `78bcd53`. Lines move; the names of the functions are
  given so that a moved line can be found again.
- **The team's cheapest phone** is not known. The assumption is a middle or low Android phone of 2021 with 4 GB of memory.
- **The mock-ups** were not tried on a real phone or with a screen reader (§20.5).

**Sources.**

- Ahmad's own words, relayed on 10/12 and 11/12; each is quoted where it is used (§1.1, §1.2, §13, §14).
- The team's file "how we make ad videos": the line as it runs today, its rules against repeats, the bank's target, the rule of
  «مظلوم», and the lessons Ahmad gave.
- The YUVA build programs and their English description: the evidence column of §3.
- Ahmad's two files of 11/12: today's Sheets and Telegram topics, and the list of the 54 tasks. `11-from-to-ar.md` is built on
  them. No customer's name, phone or address was in what was sent, and the old order tabs were not read.
- This repository's code at `78bcd53`, cited by path and line.
- The earlier documents of this study, `01` to `09`.
- The vendors' own pages, named in the Source column of each table of §15, with the mark [D] or [S].
