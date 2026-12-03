# الورك سبيس W2 — التسليم (مهمة الشخص هي كرته)

العقد: `docs/contracts/workspace-door.v1.md` القسم 12 بمستودع الورك سبيس. التعليمات: `docs/restructure/ordered-prompts/zaki-mediabuyer-W2.md` هناك.

## 1. المفتاح
نفس خانة `WORKSPACE_API_TOKEN` («الإعدادات ← الربط»): مشفّر، ما بينكتب بسجل ولا برد. المالك بيعمل مفتاح جديد بالورك سبيس (نظام «الميديا باير»)، بيلصقه، وبيلغي القديم.
بالمفتاح القديم النقاط الجديدة بترد 403: بتنقرا «لسا مش مربوط»، والشغل القديم (إرسال المهمة وقراءة «خلصت») بيضل متل ما هو.

## 2. وين محفوظ كل شي
| الشي | مكانه |
|---|---|
| رقم الكرت لمهمة الشخص | `Task.wsId` (فريد) |
| رقم شخص الورك سبيس | `Actor.wsUserId` — المالك بيطابقه بإيده، مش بالاسم |
| خريطة المرحلة ← العمود | الإعداد `workspace.map` = `{ boardId, columns: { new, doing, waiting_approval, stalled, done } }` |
| وين وصلت قراءة التغييرات | صف `Setting` اسمه `workspace.cursor` = `{ lastAt, seen[] }` |
| سجل الكرت وأرقام الناس | **ولا مكان**: بينقروا وقت العرض (الأرقام كاش 5 دقايق بالذاكرة) |

## 3. المدة
التغييرات بتنقرا كل **5 دقايق** (شغلة `workspace.sync` الموجودة)، بعد ما تنحفظ خريطة الأعمدة.

## 4. تبادل مسجّل لكل نداء (أرقام مخترعة)

**أرقام الناس**
```
GET /api/v1/people/stats
200 {"data":{"window":{"from":"2026-11-17","to":"2026-11-30"},"people":[{"id":"wsUser1","name":"Person One","completed":3,"open":2,"overdue":1,"completedOnTimePercent":null,"link":"https://workspace.example/owner/people/wsUser1"}]}}
```

**كروت اللوح**
```
GET /api/v1/boards/board1/tasks?limit=100
200 {"data":[{"id":"card1","number":7,"status":"open","column":{"id":"colDoing","name":"Doing"}}],"nextCursor":null}
```

**النقل**
```
POST /api/v1/tasks/card1/move
Idempotency-Key: mb:move:00000000-0000-4000-8000-000000000001
{"columnId":"colDoing","actorUserId":"wsUser1"}
200 {"data":{"id":"card1","status":"open","column":{"id":"colDoing","name":"Doing"}}}
```

**التغييرات**
```
GET /api/v1/tasks/changes?since=2026-11-30T10%3A59%3A00.000Z&limit=100
200 {"data":[{"id":"l1","at":"2026-11-30T11:00:00.000Z","event":"task.completed","task":{"id":"card1","status":"done","column":{"id":"colDone","name":"Done"}}}],"nextCursor":null}
```

**السجل**
```
GET /api/v1/tasks/card1/activity?limit=50
200 {"data":[{"id":"a1","event":"task.moved","at":"2026-11-30T10:00:00.000Z","actor":{"id":"wsUser1","name":"Person One"},"from":{"id":"colTodo","name":"To do"},"to":{"id":"colDone","name":"Done"}}],"nextCursor":null}
```

## 5. قواعد النقل
طلب واحد. 5xx بتنعاد فوراً مرة بنفس المفتاح، وإذا ضلّت: المهمة ما بتنتقل هون وبينقال للشخص. أي 4xx تاني نهائي: ما بينعاد، وما بينبعت بلا اسم الشخص. 429 بيوقّف النداءات مدة `Retry-After`. السجل تبعنا فيه الرقم والرمز بس، بلا عنوان ولا اسم.

## 6. اللي ما بيغطيه العقد
- **ما في نقطة تعليق على كرت (لحد 3/12، D168).** التعليق على كرت المهمة بعد كل تشغيل بدو نقطة جديدة بالورك سبيس: `POST /api/v1/tasks/{id}/comments` (نص قصير، `actorUserId` اختياري). الموقع صار بيطلبها (`commentJobRuns`، مفتاح `mb:comment:run-<id>`) ومسجّلة بالعقد `ADD`؛ إذا ردّ الباب 404/405/501 بينقال بحالة الربط ومنسأل بعد 6 ساعات. **ما اتأكدنا إنها موجودة بعد.**
- نقل كرت **المهمة المتكررة** مع تشغيلها انعمل بقاعدة المالك (D134)، مش من W2.
- أعمدة اللوح بتنقرا من كروته: العمود الفاضي ما بيطلع بقائمة الاختيار.
- بيانات الكرت ما فيها رابط، فالشاشة بتربط بصفحة الشخص بس.
