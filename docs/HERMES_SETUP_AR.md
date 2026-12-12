# ربط هيرمز بالموقع (D241)

**لمين:** أحمد. **المدة:** عشر دقايق. **ليش:** بدل ما Claude يكتب بنافذة هيرمز على لابتوبك (بيعلّق اللابتوب وبيطلب موافقات كل مرة)، الموقع بيحط شغل الفيديو بطابور، وهيرمز — اللي على سيرفرك — بيسحبه لحاله بمفتاحه، بيخلّصه، وبيرجّع رابط درايف كإثبات.

## شو بيقدر هيرمز يعمل بمفتاحه

تسع أدوات بس:

| الأداة | شو بتعمل |
|---|---|
| `get_video_requests` · `claim_video_request` · `complete_video_request` | طلبات الفيديو: يقراها، يمسك واحد، يجاوبه (مع الفيديوهات الجديدة) |
| `get_handoffs` · `claim_handoff` · `complete_handoff` · `create_handoff` | التسليمات: يقراها، يمسك واحدة، يجاوبها، أو يسلّم شغلة وقفت |
| `log_run` | يسجّل التشغيلة |
| `notify` | يبلّغك لما يخلص شي أو يوقف |

**ولا شي** عن ميتا ولا الفلوس ولا الموافقات ولا القواعد ولا بيانات الزباين — مش بس "ممنوع": الأدوات هاي مش موجودة عند مفتاحه. أي أداة تانية بيناديها بترجع "هالأداة مش منها". المفتاح إلو صلاحية خاصة (`mcp:hermes`) ما بيقدر يحملها ولا مفتاح تاني، وهو ما بيقدر يحمل غيرها. كل نداء منو مسجّل باسم «هيرمز».

## الخطوات

1. **المفتاح:** «الإعدادات ← الربط ← ربط متقدّم ← ربط هيرمز» ← **اعمل مفتاح لهيرمز**. المفتاح بيطلع مرة وحدة بس، انسخه (الموقع بيخزّن بصمته بس). وقّفه من نفس المكان بأي وقت.
2. **ملف الإعداد:** على السيرفر افتح `~/.hermes/config.yaml` وضيف هالكتلة (بدّل `mbm_PUT_THE_HERMES_KEY_HERE` بالمفتاح):

```yaml
mcp_servers:
  mediabuyer:
    url: "https://mediabuyer.zakiai.io/mcp"
    headers:
      Authorization: "Bearer mbm_PUT_THE_HERMES_KEY_HERE"  # scan-secrets:ignore
```

   (العنوان بالموقع نفسه بيطلع جاهز بنفس البطاقة.) بعدين أعد تشغيل هيرمز.
3. **المهمة المجدولة:** اعمل لهيرمز مهمة كل دقيقتين (`*/2 * * * *`) بمجدوله الداخلي، ونصها هاد **بالإنجليزي متل ما هو** (هو اللي بيقراه هيرمز؛ نفس النص بيطلع بالبطاقة وبيتنسخ بزر):

```text
You are Hermes, the server agent of Zaki Media Buyer. Every 2 minutes do the following, then stop. You work ONLY through the MCP server "mediabuyer" (config.yaml). Never type into any desktop window.
1. Call get_video_requests (it returns the requests waiting for you: asked, with_hermes) and get_handoffs (it returns the handoffs assigned to you, hermes).
2. If both are empty, stop quietly. Do not invent work and do not send any message.
3. Take the items one at a time, oldest first:
   a. FIRST claim it: claim_video_request {id} or claim_handoff {id} (keep the `claim` code a handoff gives you). If the answer says someone else took it, skip it.
   b. Do the work on this server: download the source from the Drive file named in the request, write the scenario, make the voice, do the montage — exactly what the request asks.
   c. Put every result file on Drive (the folder named in the request) and take the Drive link.
   d. Complete it with the Drive link as proof: complete_video_request {id, note: "<one line>: <Drive link>", new_videos: [{job, v_name, drive_file_id}]} for a video request, or complete_handoff {id, claim, note: "<one line>: <Drive link>", run_status: "ok"} for a handoff.
   e. For a handoff, also record the run with log_run, using the job and ref the claim answer gives you: {job, ref, status: "ok", scheduled_for, summary, artifacts: [{label: "Drive", url: "<Drive link>"}]}.
4. If you cannot finish an item, never leave it silent: create_handoff {workflow, title, need} saying exactly what is missing, and notify {title, urgency: "orange"} so the owner sees it. Use notify only for something finished late or stuck.
5. You hold nine tools only (the ones above). There is nothing here about Meta, money, approvals, rules or customers: do not look for them, and never send a customer's name, phone or address anywhere.
```

4. **جرّب:** بالبطاقة دوس «جرّب الاتصال». أول ما هيرمز ينادي الموقع بيقلك «حكى مع الموقع»، وأول تسليم بيسجّله بيصير «مربوط». هالفحص قراءة بس.

## بعد الربط

- طلب فيديو جديد من الموقع (هوكات، سيناريو، تيست…) بينزل بالطابور، وهيرمز بياخده بحدود دقيقتين.
- مفتاح هيرمز القديم (طابور التسليمات عبر REST) ما انلمس وبيضل يشتغل.
- مفتاح ميوز (وكل مفتاح قديم) ما تغيّر شي فيه.
