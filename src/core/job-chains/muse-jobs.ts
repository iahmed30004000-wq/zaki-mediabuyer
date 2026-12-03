import { MUSE, SITE, type ChainStep, type JobChain } from "../job-chains";

/**
 * THE MUSE JOBS (#50–73) as chains of pieces (T8 · D161). Their real step titles live in production only (names, figures): the jobs are matched by the SHA-256 of the original titles and the chain text here is generic —
 * no name, no figure, no price. What Muse researches, judges and writes stays Muse's handoff; what the site can read about itself (the day's numbers, the run table, the replies capacity) the site reads for real; every
 * «ناقص» step the owner wrote in the original job is a stop with its own sentence (nobody invented it); anything that publishes or messages people waits behind the owner's approval and goes only where he types.
 * A job with nothing defined but «what is missing» (#63, #70) is that one stop and nothing else.
 */
const J = (key: string, fromHash: string, steps: readonly ChainStep[], undef: readonly string[]): JobChain => ({ key, fromHash, steps, undefined: undef });

export const museChains: readonly JobChain[] = [
  // #50 — صيد أفكار المنتجات: ثلاث دفعات بحث، والجمعة حصاد (مطفّى).
  J("muse-product-ideas", "2a84eecb53a70856a9e1aacf9f108b651a5a7a62a06ffe916fa57894b2fb057b", [
    { id: "s4", piece: "read", doer: SITE, gap: "مصادر البحث ومعايير الفكرة ومكان التسجيل" },
    { id: "s1", piece: "search", slots: {"sys": "web", "what": "أفكار منتجات"}, doer: MUSE, desc: "دفعة بحث وقراءة بس، بلا نشر ولا تعليق ولا رسالة. كمّل من وين وقفت الدفعة اللي قبلها." },
    { id: "s2", piece: "sum", slots: {"size": "تقرير كامل"}, doer: MUSE, desc: "الجمعة: احصد أحسن أفكار الأسبوع. المالك مطفّيها، وبتضل مطفّاية.", disabled: true },
    { id: "s3", piece: "rows", slots: {"sys": "sheets", "what": "الأفكار مرقّمة"}, doer: MUSE, desc: "سجّل الأفكار مرقّمة بدون تكرار." },
  ], ["مصادر البحث ومعايير الفكرة ومكان تسجيل الأفكار"]),
  // #51 — الموجز الصباحي: أرقام مبارح (الموقع) + المهام اللي فاتت (الموقع) + المخزون (ميوز) + التقرير.
  J("muse-morning-brief", "d8debd9dcc094a8403b7a1ae223c039b970c3859980e20f2cbe6076bb4031730", [
    { id: "s1", piece: "read", slots: {"sys": "mediabuyer", "what": "أرقام مبارح"}, doer: SITE },
    { id: "s2", piece: "read", slots: {"sys": "mediabuyer", "what": "جدول تشغيل مهام مبارح"}, doer: SITE },
    { id: "s3", piece: "read", slots: {"sys": "orders", "what": "المنتجات اللي مخزونها تحت حد التنبيه"}, doer: MUSE, desc: "الحد من «مرجع القواعد»، مش من راسك. أرقام بس." },
    { id: "s4", piece: "write", slots: {"kind": "تقرير قصير"}, doer: MUSE, desc: "موجز صباحي قصير. قراءة بس: ما بتغيّر شي." },
    { id: "s4b", piece: "notify", slots: {"how": "برنّة"}, doer: SITE, desc: "الموجز الصباحي." },
  ], ["حد المخزون (بالأيام) لازم يكون مكتوب بـ«مرجع القواعد»"]),
  // #52 — بطاقة إنتاج الفيديوهات: عدّ البنك، مقارنة، كتابة، والنشر بعد موافقة.
  J("muse-laith-production-card", "50cf99a5929c508b3b96c253b3ceeb15ef45c0ab58182f60409564aadf88b217", [
    { id: "s1", piece: "read", slots: {"sys": "videobank", "what": "عدد فيديوهات البنك لكل منتج"}, doer: MUSE },
    { id: "s2", piece: "compare", slots: {"with": "مرجع القواعد"}, doer: MUSE, desc: "المنتج اللي بنكه تحت الحد بدّه دفعة، نصها من المراجعين ونصها من الرابحين. الأرقام من القواعد." },
    { id: "s3", piece: "write", slots: {"kind": "قائمة"}, doer: MUSE, desc: "بطاقة الإنتاج: شو المطلوب لكل منتج." },
    { id: "s3b", piece: "approve", slots: {"text": "نشر بطاقة الإنتاج للفريق"}, otherwise: "وقّف" },
    { id: "s4", piece: "post", doer: SITE, gap: "إنشاء أو تحديث الكرت بالـWorkspace (الموقع لسا ما بيعمله، واكتب وين ينزل)" },
  ], ["إنشاء أو تحديث كرت الإنتاج بالـWorkspace (الموقع لسا ما بيعملها)", "حد البنك لكل منتج وحجم الدفعة بـ«مرجع القواعد»"]),
  // #53 — بحث مكتبة إعلانات ميتا: الدول والكلمات والمعيار ناقصين.
  J("muse-meta-library-research", "5593651d0e0f3f118266172c80dc057addc8b062c58560b3845255ce2bb7642c", [
    { id: "s3", piece: "read", doer: SITE, gap: "الدول وكلمات البحث ومعيار المرشح ومكان تسجيل المرشحين" },
    { id: "s1", piece: "search", slots: {"sys": "adlibrary", "what": "منتجات إعلاناتها شغّالة"}, doer: MUSE, desc: "بحث وقراءة بس، بلا تفاعل." },
    { id: "s2", piece: "rows", slots: {"sys": "sheets", "what": "المرشحين بالرابط"}, doer: MUSE },
  ], ["الدول وكلمات البحث ومعيار المرشح ومكان تسجيل المرشحين"]),
  // #54 — ملخص الليل: ميوز بيقرا ويكتب والموقع بيبلّغ.
  J("muse-night-summary", "db54265e5760df310451fdceb279397518c25ec88d2cb7726649c89681829171", [
    { id: "s1", piece: "read", slots: {"sys": "mediabuyer", "what": "تشغيلات المهام من مبارح المسا لهلق"}, doer: MUSE },
    { id: "s2", piece: "read", slots: {"sys": "mediabuyer", "what": "التغييرات والقرارات اللي صارت بالليل"}, doer: MUSE },
    { id: "s3", piece: "write", slots: {"kind": "تقرير قصير"}, doer: MUSE, desc: "ملخص الليل: شو انعمل، شو تعطّل، شو بدّه قرارك." },
    { id: "s3b", piece: "notify", slots: {"how": "برنّة"}, doer: SITE, desc: "ملخص الليل." },
  ], []),
  // #55 — ترندات انستغرام: الحسابات والهاشتاغات ومكان التسجيل ناقصين.
  J("muse-insta-trends", "94e307cc12584a43a5747689b89948d7a9800d5f4b989e2b78c6871903ed75f0", [
    { id: "s3", piece: "read", doer: SITE, gap: "الحسابات أو الهاشتاغات ومكان التسجيل" },
    { id: "s1", piece: "search", slots: {"sys": "instagram", "what": "ترندات اليوم"}, doer: MUSE, desc: "بحث وقراءة بس، بلا تفاعل." },
    { id: "s2", piece: "rows", slots: {"sys": "sheets", "what": "المناسب لمنتجاتنا بالرابط"}, doer: MUSE },
  ], ["الحسابات أو الهاشتاغات ومكان التسجيل"]),
  // #56 — أحسن إعلانات تيكتوك: الدولة والفئة ومكان التسجيل ناقصين.
  J("muse-tiktok-top-ads", "9a4093e210d80edc00adcf332b7d262845e645891e9655c42373a8026edd69dd", [
    { id: "s3", piece: "read", doer: SITE, gap: "الدولة والفئة ومكان التسجيل" },
    { id: "s1", piece: "search", slots: {"sys": "tiktok", "what": "أحسن الإعلانات (Top Ads)"}, doer: MUSE, desc: "بحث وقراءة بس." },
    { id: "s2", piece: "rows", slots: {"sys": "sheets", "what": "أحسن الإعلانات بالرابط والفكرة"}, doer: MUSE },
  ], ["الدولة والفئة ومكان التسجيل"]),
  // #57 — متابعة فريق التأكيد: أرقام اليوم (الموقع) ثم مقارنة وملاحظات (ميوز) والإرسال ناقص.
  J("muse-confirm-team-followup", "f718728c3867a2c75df2bd91c7852b6b0696a5075676e4f8871705aefe5343ab", [
    { id: "s1", piece: "read", slots: {"sys": "mediabuyer", "what": "أرقام اليوم"}, doer: SITE },
    { id: "s2", piece: "compare", slots: {"with": "آخر 7 أيام"}, doer: MUSE, desc: "طلبات اليوم والمؤكد ونسبة التأكيد مقابل معدّل الأسبوع." },
    { id: "s3", piece: "write", slots: {"kind": "قائمة"}, doer: MUSE, desc: "ملاحظات المتابعة للفريق من الأرقام اللي قدامك بس، بلا أسماء زبائن." },
    { id: "s4", piece: "msg", doer: SITE, gap: "لمين بتنبعت الملاحظات وعلى أي تطبيق (وأرقام كل موظفة ما بتجي من بوابة الـOMS)" },
  ], ["أرقام كل موظفة (بوابة الـOMS ما فيها أرقام لكل واحدة)", "لمين وعلى أي تطبيق بتنبعت ملاحظات المتابعة"]),
  // #58 — تواصل المؤثرات: القائمة والنص والسقف ناقصين، وأي اتفاق مالي بموافقة.
  J("muse-vara-influencers", "dd9363374867f2914ddab84ef67aba5fcdf8c1bad58e49ca93b5a5341370dc74", [
    { id: "s5", piece: "read", doer: SITE, gap: "قائمة المرشحات ونص الرسالة وسقف العرض" },
    { id: "s1", piece: "ask", slots: {"actor": "muse", "text": "ردود المرشحات الجديدة"}, doer: MUSE, desc: "اقرا الردود من القناة المعتمدة بس." },
    { id: "s2", piece: "write", slots: {"kind": "رسالة"}, doer: MUSE, desc: "جهّز المتابعة للمرشحات من النص المعتمد بس. الإرسال بإيد ميوز وبالقائمة المحددة بس." },
    { id: "s3", piece: "approve", slots: {"text": "أي اتفاق مالي أو عرض"}, otherwise: "وقّف" },
    { id: "s4", piece: "sum", slots: {"size": "سطرين"}, doer: MUSE, desc: "وين وصلت كل وحدة." },
    { id: "s4b", piece: "notify", slots: {"how": "برنّة"}, doer: SITE, desc: "وين وصلت كل مرشحة." },
  ], ["قائمة المرشحات ونص الرسالة وسقف العرض", "من وين بتيجي ردود المرشحات (القناة)"]),
  // #59 — صيد منتجات صينية من ميتا: الكلمات والصفحات والمعيار ناقصين.
  J("muse-china-meta-hunt", "e72364a4ec2108100304e49a7a159a214471dabfc5b5cd986ee0f09237988b20", [
    { id: "s3", piece: "read", doer: SITE, gap: "الكلمات والصفحات ومعيار المرشح ومكان تسجيل المرشحين" },
    { id: "s1", piece: "search", slots: {"sys": "adlibrary", "what": "إعلانات منتجات صينية على ميتا"}, doer: MUSE, desc: "بحث وقراءة بس." },
    { id: "s2", piece: "rows", slots: {"sys": "sheets", "what": "المرشحين بالرابط"}, doer: MUSE },
  ], ["الكلمات والصفحات ومعيار المرشح ومكان التسجيل"]),
  // #60 — محتوى صفحات فيسبوك: الصفحات ونوع المحتوى ناقصين، والنشر بموافقة.
  J("muse-facebook-pages-content", "fd6af5b412a32c444b9097f032b1a999ee64dea2183d415d22171f60422b8416", [
    { id: "s4", piece: "read", doer: SITE, gap: "الصفحات ونوع المحتوى لكل وحدة" },
    { id: "s1", piece: "write", slots: {"kind": "منشور"}, doer: MUSE, desc: "جهّز محتوى اليوم لكل صفحة. تجهيز بس، ما بتنشر." },
    { id: "s2", piece: "approve", slots: {"text": "نشر محتوى اليوم على الصفحات"}, otherwise: "وقّف" },
    { id: "s3", piece: "notify", slots: {"how": "برنّة"}, doer: SITE, desc: "شو تجهّز." },
  ], ["الصفحات ونوع المحتوى لكل وحدة", "النشر نفسه ما إله خطوة بالمهمة الأصلية"]),
  // #61 — متابعة الشحن: عدّ ميوز + تقرير، والمسودة بتجهّز بس والإرسال للمالك.
  J("muse-shipping-followup", "2f79b2b72902d25f4e5ef3a9dcc9f884cd8d37877cdecc1c87ab3aece3f5cad6", [
    { id: "s1", piece: "read", slots: {"sys": "orders", "what": "المشحون وعند المندوب والعالق والمرتجع لكل منتج"}, doer: MUSE, desc: "عدّ بس. بلا أسماء ولا هواتف ولا عناوين." },
    { id: "s2", piece: "read", slots: {"sys": "orders", "what": "الملغي والمتأخر"}, doer: MUSE, desc: "عدّ بس لكل منتج. أسماء الملغي ما بتنعرض لأي موديل." },
    { id: "s3", piece: "write", slots: {"kind": "تقرير قصير"}, doer: MUSE, desc: "تقرير المتابعة بالأعداد." },
    { id: "s3b", piece: "notify", slots: {"how": "برنّة"}, doer: SITE, desc: "تقرير المتابعة." },
    { id: "s5", piece: "read", doer: SITE, gap: "حالة كل طرد من شركة الشحن (مش عند الموقع)، واسم جروب الشركة وعلى أي تطبيق" },
    { id: "s4", piece: "draft", slots: {"actor": "owner", "where": "واتساب"}, doer: MUSE, desc: "جهّز مسودة رسالة جروب شركة الشحن. الإرسال بإيدك بأمرك." },
  ], ["حالة كل طرد من شركة الشحن (مش عند الموقع)", "قائمة الملغي بالأسماء: ما بتنعرض لأي موديل", "اسم جروب شركة الشحن وعلى أي تطبيق"]),
  // #62 — فيديو تدريب فريق التأكيد: المصدر والجدول ناقصين.
  J("muse-girls-training-video", "adb14bebebd0613f4c390e2d75c9a4d740bca99426f1929e327e6d30b154a877", [
    { id: "s4", piece: "read", doer: SITE, gap: "مصدر فيديو التدريب وجدول المواضيع" },
    { id: "s1", piece: "hand", slots: {"actor": "muse", "dur": "eod"}, doer: MUSE, desc: "ابعت فيديو التدريب اليومي لفريق التأكيد من المصدر المحدد." },
    { id: "s2", piece: "ask", slots: {"actor": "muse", "text": "أسئلة الفريق على الفيديو"}, doer: MUSE, desc: "رد على أسئلتهن بالمعلومات المعتمدة بس." },
    { id: "s3", piece: "sum", slots: {"size": "سطرين"}, doer: MUSE, desc: "مين شاف ومين سأل." },
    { id: "s3b", piece: "notify", slots: {"how": "برنّة"}, doer: SITE, desc: "مين شاف ومين سأل." },
  ], ["مصدر فيديو التدريب وجدول المواضيع"]),
  // #63 — متابعة الموردين: ما إلها تعريف أصلاً.
  J("muse-suppliers-factories", "d9b43b133c7d3b9e2293aae2826136937eff6600212ec27a6457be95c9b02a08", [
    { id: "s1", piece: "read", doer: SITE, gap: "المطلوب من متابعة الموردين والمصانع (مين، وشو بينسأل، ووين بينسجّل)" },
  ], ["المطلوب من متابعة الموردين والمصانع (مين، وشو بينسأل، ووين بينسجّل)"]),
  // #64 — فحص ردود الفريق: العيّنة والمعيار ناقصين، والفحص بأرقام السرعة (الموقع) مش نص المحادثات.
  J("muse-girls-replies-check", "dfeca863cb5b1940056aad561b8a0401d9a091e7ab607aa93314784a57ecfbe9", [
    { id: "s4", piece: "read", doer: SITE, gap: "حجم العيّنة ومعيار الرد المقبول" },
    { id: "s1", piece: "read", slots: {"sys": "mediabuyer", "what": "قدرة الرد"}, doer: SITE },
    { id: "s2", piece: "compare", slots: {"with": "مرجع القواعد"}, doer: MUSE, desc: "قيّم السرعة من الأرقام اللي قدامك. الصحة ما بتتقيّم من نص المحادثة (فيه بيانات زبائن)." },
    { id: "s3", piece: "write", slots: {"kind": "تقرير قصير"}, doer: MUSE, desc: "الملاحظات." },
    { id: "s3b", piece: "notify", slots: {"how": "برنّة"}, doer: SITE, desc: "ملاحظات ردود الفريق." },
  ], ["حجم العيّنة ومعيار الرد المقبول", "نص ردود المحادثات فيه بيانات زبائن فما بينعرض لأي موديل؛ الفحص بأرقام السرعة بس"]),
  // #65 — نشرة السوق: المواضيع والمصادر ومكان النشر ناقصين، والنشر بموافقة.
  J("muse-market-bulletin", "fcfab514dbe211cc53ebb1e30b81c57629cc0daeb8c65e7067de26025062cdea", [
    { id: "s3", piece: "read", doer: SITE, gap: "المواضيع والمصادر" },
    { id: "s1", piece: "search", slots: {"sys": "web", "what": "أخبار السوق اليوم"}, doer: MUSE, desc: "بحث وقراءة بس، والمصدر مع كل خبر." },
    { id: "s2", piece: "write", slots: {"kind": "تقرير قصير"}, doer: MUSE, desc: "نشرة قصيرة." },
    { id: "s2b", piece: "approve", slots: {"text": "نشر نشرة السوق"}, otherwise: "وقّف" },
    { id: "s2c", piece: "post", doer: SITE, gap: "مكان نشر النشرة (أي نظام وأي موضوع)" },
  ], ["المواضيع والمصادر", "مكان نشر النشرة"]),
  // #66 — قياس جروب صحي: المقاييس ومكان التسجيل ناقصين.
  J("muse-seha-plus-group", "bac032e745e18ba927a8a31e9e16a33d5ea86396b7df28304af4a6a447b68d12", [
    { id: "s3", piece: "read", doer: SITE, gap: "المقاييس المطلوبة ومكان التسجيل" },
    { id: "s1", piece: "search", slots: {"sys": "fbgroups", "what": "الأعضاء والتفاعل بالجروب"}, doer: MUSE, desc: "قراءة بس." },
    { id: "s2", piece: "rows", slots: {"sys": "sheets", "what": "قياس الجروب"}, doer: MUSE },
    { id: "s2b", piece: "compare", slots: {"with": "مبارح"}, doer: MUSE, desc: "قارن القياس بقياس مبارح." },
  ], ["المقاييس المطلوبة ومكان التسجيل"]),
  // #67 — مراقبة ردود الفريق: قراءة الموقع، والمقارنة والكتابة ميوز.
  J("muse-replies-team-watch", "8e80e754b79471dd9ae089ffa058f97d1686a6192c9c0cbd0f7f5517700ddd15", [
    { id: "s1", piece: "read", slots: {"sys": "mediabuyer", "what": "قدرة الرد"}, doer: SITE },
    { id: "s2", piece: "compare", slots: {"with": "مرجع القواعد"}, doer: MUSE, desc: "قارن بالحدّين اللي بالقواعد: عدد المنتظرين ووقت أول رد." },
    { id: "s3", piece: "write", slots: {"kind": "تقرير قصير"}, doer: MUSE, desc: "مين الصندوق المتأخر وشو المطلوب." },
    { id: "s3b", piece: "notify", slots: {"how": "برنّة"}, doer: SITE, desc: "مين متأخر وشو المطلوب." },
  ], ["أداء كل موظفة (العدّ بالصندوق بس)", "القراءة لكل صندوق لحاله مش عند الموقع (الموقع بيقرا الإجمالي)"]),
  // #68 — رسالة المسا للفريق: القناة ناقصة، والموافقة كل يوم.
  J("muse-girls-evening-message", "7fd5c2ebf5d07510d82ac04223fd3125f71d40c83cf4f663cdefbfc7a52dbc96", [
    { id: "s1", piece: "read", slots: {"sys": "mediabuyer", "what": "أرقام اليوم"}, doer: SITE },
    { id: "s2", piece: "write", slots: {"kind": "رسالة"}, doer: MUSE, desc: "رسالة موحّدة للفريق من ملاحظات اليوم وأرقام التأكيد. بلا أسماء زبائن." },
    { id: "s3", piece: "approve", slots: {"text": "إرسال الرسالة للفريق"}, otherwise: "وقّف" },
    { id: "s4", piece: "msg", doer: SITE, gap: "القناة اللي بتنبعت عليها الرسالة (أي تطبيق ولمين)" },
  ], ["القناة اللي بتنبعت عليها الرسالة وهل الموافقة كل يوم (مفروض نعم)"]),
  // #69 — تقرير المؤثرات: الحقول والمكان ناقصين.
  J("muse-influencers-report", "12842d6db5c4c15edbfcd34e343865b480c72022155a47713c078d4e8a926541", [
    { id: "s3", piece: "read", doer: SITE, gap: "حقول التقرير ومكانه" },
    { id: "s1", piece: "ask", slots: {"actor": "muse", "text": "وضع المؤثرات اليوم: وين وصلت كل وحدة"}, doer: MUSE },
    { id: "s2", piece: "write", slots: {"kind": "تقرير قصير"}, doer: MUSE, desc: "تقرير المؤثرات." },
    { id: "s2b", piece: "notify", slots: {"how": "برنّة"}, doer: SITE, desc: "تقرير المؤثرات." },
  ], ["حقول التقرير ومكانه"]),
  // #70 — متابعة طلبات الفريق: ما إلها تعريف أصلاً.
  J("muse-girls-orders-followup", "afef66092684a2b01687de4c314fc46daac80bc8b2a698a4e324359e4ba09e74", [
    { id: "s1", piece: "read", doer: SITE, gap: "أي طلبات بتتابع، وشو بيتعمل لما طلب يتأخر" },
  ], ["أي طلبات بتتابع وشو بيتعمل لما طلب يتأخر"]),
  // #71 — حملات الرسائل والردود: قراءة وتنبيه بس.
  J("muse-messages-campaign-replies", "9c48eba0b5366d71f438fb2fb63c72425ffda527b4e458f81e5316a1a0a07622", [
    { id: "s1", piece: "read", slots: {"sys": "mediabuyer", "what": "حملات الرسائل: الصرف والنتائج"}, doer: MUSE, desc: "قراءة بس." },
    { id: "s2", piece: "read", slots: {"sys": "mediabuyer", "what": "قدرة الرد"}, doer: SITE },
    { id: "s3", piece: "compare", slots: {"with": "مرجع القواعد"}, doer: MUSE, desc: "الحملة اللي رسائلها كتيرة وردّها متأخر، بحدود القواعد." },
    { id: "s4", piece: "notify", slots: {"how": "برنّة"}, doer: SITE, desc: "تنبيه إذا في تأخير. بلا أي تغيير على الحملات." },
  ], ["حد التأخير بالرد وحد كثرة الرسائل بـ«مرجع القواعد»"]),
  // #72 — روابط فيديوهات التيست: المصدر والمكان ناقصين، والنشر بموافقة.
  J("muse-test-video-links", "0fdae19702b1a1a18b0c7b6198fa6739d0550b51655895337b8a119590151af3", [
    { id: "s4", piece: "read", doer: SITE, gap: "من وين فيديوهات التيست" },
    { id: "s1", piece: "watch", slots: {"sys": "drive", "what": "فيديوهات التيست الجديدة"}, doer: MUSE, desc: "قراءة بس." },
    { id: "s2", piece: "extract", slots: {"what": "الروابط"}, doer: MUSE, desc: "رابط كل فيديو ورقمه." },
    { id: "s3b", piece: "approve", slots: {"text": "نشر روابط فيديوهات التيست"}, otherwise: "وقّف" },
    { id: "s3", piece: "post", doer: SITE, gap: "وين بتنتشر الروابط (أي نظام وأي موضوع)" },
  ], ["من وين فيديوهات التيست", "وين بتنتشر الروابط"]),
  // #73 — نبض جلسة Google: ميوز بيتأكد والموقع بيخبّر.
  J("muse-google-session-pulse", "13e939b308d815a6ddbdd83b4a2123b799cf12d6f6b0b3ed7be132c333ff6300", [
    { id: "s1", piece: "read", slots: {"sys": "web", "what": "جلسة Google شغّالة ولا لأ"}, doer: MUSE, desc: "افتح Google وتأكد إن الجلسة داخلة." },
    { id: "s2", piece: "notify", slots: {"how": "برنّة"}, doer: SITE, desc: "خبّر بس إذا طلعت الجلسة. وإذا شغّالة ما في إشعار." },
  ], ["كيف بيتأكد ميوز إن جلسة Google شغّالة (الموقع ما بيفتح Google)"]),
];
