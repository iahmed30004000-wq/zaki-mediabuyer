/**
 * «ليش؟» — every number on a screen can say what it is, how it is computed and where it comes from
 * (spec 6.1–6.3, written for the owner). The source badge (ميتا · حقيقي · تقدير) opens this.
 */
import { SET_LABEL_AR } from "@/core/set-labels";

export type Source = "meta" | "truth" | "estimate" | "pushed" | "hand" | "log";

export const SOURCE_AR: Record<Source, string> = { meta: "ميتا", truth: "حقيقي", estimate: "تقدير", pushed: "من Claude", hand: "مكتوب", log: "من السجل" };
export const SOURCE_HINT: Record<Source, string> = {
  meta: "من أرقام ميتا نفسها — للتشغيل اللحظي وقواعد الأمان بس.",
  truth: "من الـ OMS: طلبات حقيقية مؤكدة ومُسلَّمة. هاد الرقم اللي بنقرر عليه.",
  estimate: "تقدير من أرقام المنتج لحد ما يصير في 50 شحنة حقيقية.",
  pushed: "الصرف بعتتو Claude بجولة الليل، مش مسحوب من ميتا مباشرة. بيتبدّل بأرقام ميتا لما ينربط مفتاحها.",
  hand: "رقم انكتب بإيدك أو بإيد Claude: الموقع ما بيخمّن مدة.",
  log: "من سجل تشغيلات الموقع نفسه: وقت بداية التشغيل ونهايته.",
};

export interface Term {
  name: string;
  formula: string;
  /** One line on what to do with it. */
  meaning: string;
  source: Source;
}

export const GLOSSARY = {
  spend: { name: "الصرف الفعلي", formula: "صرف ميتا × (1 + رسوم البطاقة 1%)", meaning: "اللي طلع فعلاً من جيبتك.", source: "meta" },
  cpm: { name: "CPM", formula: "الصرف ÷ الظهور × 1000", meaning: "غلا الظهور. إذا عالي: جمهور ضيق أو إبداع ضعيف.", source: "meta" },
  ctr: { name: "CTR (رابط)", formula: "نقرات الرابط ÷ الظهور × 100", meaning: "أقل من 1% ضعيف · فوق 2% منيح.", source: "meta" },
  hook: { name: "Hook", formula: "مشاهدات 3 ثواني ÷ الظهور × 100", meaning: "هل أول 3 ثواني بتوقّف الناس؟ فوق 30% منيح.", source: "meta" },
  hold: { name: "Hold", formula: "ThruPlays ÷ مشاهدات 3 ثواني × 100", meaning: "هل القصة بتمسك الناس لآخرها؟", source: "meta" },
  cpaPixel: { name: "CPA بكسل", formula: "الصرف ÷ Purchase ميتا", meaning: "رقم ميتا — ما منقرر عليه لحاله.", source: "meta" },
  orders: { name: "الطلبات", formula: "طلبات الـ OMS برقم الإعلان", meaning: "كل الطلبات، حتى الي لسا ما تأكدت.", source: "truth" },
  sourceCards: { name: "بطاقات المصدر", formula: "عدد البطاقات اللي جابها المصدر بآخر 30 يوم (مرة لكل بطاقة، ومصدر إضافي لنفس الشي بيعدّ لحالو)", meaning: "شوف أي مصدر بيجيب وأي واحد ساكت قبل ما تغيّر نص المهمة.", source: "log" },
  sourcePresses: { name: "قرارات المصدر", formula: "عدد الأزرار اللي انضغطت على بطاقات المصدر بآخر 30 يوم", meaning: "مصدر بيجيب كتير وما حدا بيقرر عليه = بيجيب شي ما بيهمّك.", source: "log" },
  teamConfirmRate: { name: "نسبة تأكيد الموظف", formula: "المؤكد ÷ الممسوك (مسكات) بنفس الأيام المختارة × 100", meaning: "كم من الطلبات اللي مسكها تأكدت. ما مسك شي = «—» مش صفر.", source: "pushed" },
  confirmRate: { name: "نسبة التأكيد", formula: "المؤكد ÷ الطلبات الناضجة × 100", meaning: "الناضج = مرّ عليه 24 ساعة، عشان طلبات الليل ما تظلم الإعلان.", source: "truth" },
  costPerConfirmed: { name: "تكلفة المؤكد (من طلبات الفترة)", formula: "الصرف الفعلي ÷ المؤكد من الطلبات اللي إجت بنفس الفترة (حسب يوم الطلب)", meaning: "الرقم الأهم للمنتج. لازم يكون تحت سقف التكبير.", source: "truth" },
  confirmedOrdersDay: { name: "الطلبات المؤكدة باليوم", formula: "طلبات الـ OMS اللي تأكدت بأيام الفترة (حسب يوم التأكيد، وما زالت مؤكدة أو انشحنت أو تسلّمت) ÷ عدد أيام الفترة", meaning: "كم طلب أكّدتو فعلاً باليوم، حتى لو إجا من قبل. المؤكد عنده مو تاريخ تأكيد (طلب مدفوع من Claude) بينحسب بيوم طلبه.", source: "truth" },
  costPerConfirmedDay: { name: "تكلفة الطلب المؤكد", formula: "الصرف الفعلي (مع رسوم البطاقة) ÷ الطلبات المؤكدة بأيام الفترة (حسب يوم التأكيد)", meaning: "كم كلّفنا كل طلب تأكّد بالفترة. ناقص إذا صرف ميتا مش كامل لأيام الفترة.", source: "truth" },
  deliveryRate: { name: "نسبة التسليم", formula: "المُسلَّم ÷ الشحنات × 100", meaning: "كم من الي انشحن وصل وندفع حقه.", source: "truth" },
  returnRate: { name: "نسبة المرتجع", formula: "المرتجعات ÷ الشحنات × 100", meaning: "فوق 32% بأول 50 شحنة = وقف الاختبار.", source: "truth" },
  ceiling: { name: "سقف التكبير", formula: "(الصافي المحصّل − تكلفة البضاعة) ÷ الشحنات × 0.60", meaning: "إذا تكلفة المؤكد تحته 3 أيام: مؤهّل للتكبير.", source: "truth" },
  profitDelivered: { name: "ربح الطلب المُسلَّم", formula: "(الصافي − البضاعة − الصرف) × 0.97 ÷ المُسلَّم", meaning: "موجب = المنتج رابح فعلاً.", source: "truth" },
  roas: { name: "العائد الحقيقي", formula: "الصافي المحصّل ÷ الصرف الفعلي", meaning: "كل دولار إعلان رجّع كم دولار مصاري.", source: "truth" },
  tOrder: { name: "هدف تكلفة الطلب (T)", formula: "min(M − ربح أدنى، 0.6 × M)", meaning: "قبل 50 شحنة: من سعر المنتج وتكاليفه.", source: "estimate" },
  realOrders: { name: "الطلبات الجديدة", formula: "طلبات الـ OMS الجديدة بيوم الطلب ÷ عدد أيام الفترة (بدون الملغي المكرر وبدون الوهمي)", meaning: "كل طلب إجا جديد، حتى لو لسا ما تأكد. مش المؤكد. الطلب الملغي لأنو نسخة عن طلب تاني ما بيتعدّ (بتغيّرها من القواعد ← شو بنعدّ طلب جديد؟).", source: "truth" },
  costPerOrder: { name: "تكلفة الطلب الجديد", formula: "الصرف الفعلي (مع رسوم البطاقة) ÷ الطلبات الجديدة", meaning: "الرقم اللي بنقارنه بنقطة التعادل. أرقام ميتا للتسليم بس.", source: "truth" },
  profitEst: { name: "الربح التقديري", formula: "الطلبات × هامش الطلب المتوقع للمنتج − الصرف الفعلي", meaning: "تقدير لحد ما تتسلّم الشحنات؛ بعدها بيصير حقيقي.", source: "estimate" },
  testShare: { name: "حصة الاختبارات", formula: "صرف حملات الاختبار ÷ كل صرف اليوم", meaning: "الحد 20%: فوقه الاختبارات بتاكل الصرف وتكلفة الحساب بتطلع.", source: "meta" },
  pixelPurchases: { name: "Purchase بالبكسل", formula: "عدد أحداث الشراء اللي سجّلها بكسل ميتا", meaning: "رقم ميتا — بنقارنه بالطلبات الحقيقية، وما بنقرر عليه.", source: "meta" },
  uniqueCustomers: { name: "عملاء فريدين", formula: "عدد الأرقام (الهواتف) المختلفة بين طلبات الفترة", meaning: "نفس الزبون لو طلب مرتين بيتعدّ مرة.", source: "truth" },
  duplicates: { name: "تكرار انحذف", formula: "الطلبات − العملاء الفريدين", meaning: "طلبات مكررة من نفس الزبون — ما بتنحسب بالتكلفة.", source: "truth" },
  costPerDelivered: { name: "تكلفة الطلب المُسلَّم", formula: "الصرف الفعلي ÷ الطلبات المُسلَّمة", meaning: "الكلفة الفعلية لما الطلب يوصل ويندفع.", source: "truth" },
  confirmedN: { name: "المؤكد", formula: "عدد طلبات الفترة اللي اتأكدت", meaning: "طلب اتأكد = الزبون رد وأكّد.", source: "truth" },
  rejectedN: { name: "المرفوض", formula: "عدد طلبات الفترة اللي انرفضت", meaning: "أسبابه الأكتر بتبيّن تحته.", source: "truth" },
  refusedAd: { name: "رفض بسبب الإعلان", formula: "طلبات الفترة (بيوم دخولها) اللي انلغت أو رجعت وسببها المسجّل بنظام الطلبات: طلب وهمي أو مكرر أو رقم غلط", meaning: "الإعلان جاب طلب ما ينفع. تصنيف السبب قاعدة بتتعدّل من الإعدادات ← متقدّم ← أسباب الرفض.", source: "truth" },
  refusedOffer: { name: "رفض بسبب العرض والتأكيد", formula: "طلبات الفترة اللي انلغت أو رجعت وسببها: غيّر رأيه، ما بدّه المنتج، السعر غالي، ما ردّ، أو استرجاع بلا رد", meaning: "الزبون ما اقتنع بالعرض أو بمكالمة التأكيد.", source: "truth" },
  refusedShipping: { name: "رفض بسبب الشحن", formula: "طلبات الفترة اللي انلغت أو رجعت وسببها: برّا التغطية، المخزون خلص، فشل التوصيل، أو مرتجع", meaning: "المشكلة بالشحن مش بالإعلان ولا بالعرض.", source: "truth" },
  refusedOther: { name: "رفض بسبب غير محدد", formula: "طلبات الفترة اللي انلغت أو رجعت بسبب آخر، أو بلا سبب مسجّل بنظام الطلبات", meaning: "كل ما زاد صار التصنيف أقل فايدة: لازم الموظف يسجّل السبب.", source: "truth" },
  cancelledN: { name: "الملغي", formula: "عدد طلبات الفترة اللي انلغت", meaning: "ملغي ≠ مرفوض: ما بدخل بنسبة التأكيد.", source: "truth" },
  waitingN: { name: "بانتظار التأكيد", formula: "طلبات لسا ما انحسمت وقت القراءة", meaning: "حالة، مش تدفق: آخر قراءة بالفترة.", source: "truth" },
  confirmRateDay: { name: "نسبة التأكيد", formula: "المؤكد ÷ (المؤكد + المرفوض) × 100", meaning: "بتبيّن كم من اللي انحسم اتأكد. (الملغي والمنتظر برّا).", source: "truth" },
  upsell: { name: "نسبة الزيادة (Upsell)", formula: "طلبات العروض اللي فيها قطعتين أو أكتر ÷ كل طلبات العروض × 100", meaning: "كم زبون أخد أكتر من قطعة. بتحتاج تفصيل العروض بعدد القطع.", source: "truth" },
  aov: { name: "متوسط قيمة الطلب", formula: "مجموع قيمة الطلبات ÷ عددها", meaning: "كل ما زاد، تكلفة الطلب المقبولة بتزيد.", source: "truth" },
  shippedOrders: { name: "طلبات انشحنت", formula: "عدد الطلبات اللي خرجت بالشحن بالفترة", meaning: "بيوم شحنها، مش يوم إجتها.", source: "truth" },
  shippedPieces: { name: "قطع انشحنت", formula: "مجموع الكمية (quantity) للطلبات اللي انشحنت", meaning: "اللي طلع من المخزن فعلاً.", source: "truth" },
  outForDelivery: { name: "خارجة للتوصيل", formula: "طلبات مع المندوب وقت القراءة", meaning: "حالة: كيف هي هلق (أو آخر قراءة انبعتت بالفترة).", source: "truth" },
  deliveredN: { name: "المُسلَّم", formula: "عدد الطلبات اللي وصلت وانتحصّلت بالفترة", meaning: "بيوم التسليم.", source: "truth" },
  returnedN: { name: "المرتجع", formula: "عدد الطلبات اللي رجعت بالفترة", meaning: "بيوم رجوعها.", source: "truth" },
  stuckWould: { name: "خطوات واقفة كانت رح تروح لـClaude", formula: "عدد الخطوات اللي وقفت اليوم (مهمة + خطوة) وكانت القاعدة رح تفتح طلب عنها. نفس الخطوة بتنعدّ مرة وحدة مهما تكرر وقوفها", meaning: "بتعرف كم مرة القاعدة رح تشتغل قبل ما تشغّلها.", source: "log" },
  stuckOpened: { name: "طلبات Claude للخطوات الواقفة اليوم", formula: "عدد الطلبات اللي فتحها الموقع اليوم لخطوات واقفة. لما توصل لرقمك بيوقف وبيعلّمك مرة وحدة", meaning: "بتشوف قديش استهلكت من السقف اللي كتبته.", source: "log" },
  stuckN: { name: "عالق أكتر من 7 أيام", formula: "طلبات انشحنت من أكتر من 7 أيام وما انحسمت (لا تسليم ولا مرتجع)", meaning: "كل واحد منهم بدو متابعة مع الشحن.", source: "truth" },
  deliveryRate30: { name: "نسبة التسليم (30 يوم)", formula: "المُسلَّم ÷ (المُسلَّم + المرتجع) آخر 30 يوم للمنتج × 100", meaning: "نسبة اللي وصل من اللي انحسم. اللي لسا بالطريق برّا.", source: "truth" },
  expectedRevenue: { name: "الإيراد المتوقع", formula: "مجموع totalAmount للطلبات اللي انشحنت × نسبة تسليم المنتج آخر 30 يوم", meaning: "كم رح ينحصّل من شحنات الفترة لو انسلّم بنفس النسبة.", source: "estimate" },
  expectedShipping: { name: "الشحن المتوقع", formula: "طلبات الشحن × أجرة التوصيل + طلبات الشحن × (1 − نسبة التسليم) × أجرة الإرجاع", meaning: "من أرقام المنتج بالإعدادات.", source: "estimate" },
  expectedProfit: { name: "الربح المتوقع", formula: "الإيراد المتوقع − (القطع المشحونة × نسبة التسليم × تكلفة القطعة) − الشحن المتوقع − الصرف الفعلي", meaning: "ربح شحنات الفترة بعد الإعلان. تقدير لحد ما تنحسم.", source: "estimate" },
  stockUnits: { name: "القطع الباقية", formula: "المخزون وقت آخر قراءة", meaning: "من آخر ما انبعت.", source: "truth" },
  stockCover: { name: "أيام التغطية", formula: "القطع الباقية ÷ متوسط القطع المشحونة باليوم (آخر 7 أيام)", meaning: "🔴 أقل من 7 · 🟠 7–10 · 🟡 10–14 (القواعد).", source: "estimate" },
  gap: { name: "فرق ميتا/حقيقي", formula: "(Purchase ميتا − طلبات OMS) ÷ طلبات OMS", meaning: "فوق 20% = في مشكلة تتبع أو إسناد.", source: "truth" },
  // the ads table (v3 · C)
  pageCode: { name: "الصفحة", formula: "رمز صفحة الهبوط من اسم المجموعة (SP · VP · AJ…) — للحملة: رموز مجموعاتها", meaning: "أي صفحة بتنزّل عليها الإعلانات.", source: "meta" },
  daysRunning: { name: "أيام التشغيل", formula: "من يوم بداية الصرف (start_time) لليوم؛ اليوم الأول بيحسب يوم 1 (توقيت عمّان)", meaning: "قاعدة الاختبار: ما منحكم على اليوم الأول، وبعد 3 أيام بيجي القرار.", source: "meta" },
  budgetDaily: { name: "الميزانية اليومية", formula: "ميزانية المجموعة بالدولار (أو الحملة إذا كانت CBO)", meaning: "السقف اليومي اللي حاطه ميتا للعنصر. أي زيادة عليه بموافقتك.", source: "meta" },
  spendTY: { name: "الصرف اليوم / أمس", formula: "صرف ميتا × (1 + رسوم البطاقة 1%) ليوم عمّان الحالي ثم لليوم اللي قبله", meaning: "بيبيّن إذا الصرف عم يتسارع أو يتباطأ مقابل أمس.", source: "meta" },
  frequency: { name: "التكرار", formula: "معدّل مرات ما شاف الشخص الواحد الإعلان — مرجّح بالظهور على أيام الفترة", meaning: "لما يعلى (حدّ تعب الإبداع بالقواعد) الجمهور بدأ يملّ.", source: "meta" },
  adsCount: { name: "عدد الإعلانات", formula: "الإعلانات تحت العنصر (للحملة: إعلانات كل مجموعاتها)", meaning: "إعلانات كتيرة بمجموعة وحدة بتوزّع الصرف وبتأخّر الحكم.", source: "meta" },
  // the videos board (v3 · D)
  bankCount: { name: "البنك", formula: "عدد فيديوهات المنتج اللي مش مستبعدة (بالبنك · جاهز · مرفوع · بالتجربة · رابح · تعبان) مقابل الهدف 50", meaning: "تحت 50: المنتج بدو فيديوهات جديدة — هوكات على الرابحين وسيناريوهات.", source: "truth" },
  // the bank table «البنك» (D270): display only — no round, ChangeSet or agent decision reads these
  bankUp: { name: "ينفع يطلع", formula: "فيديوهات جديدة + اللي انظلمت مرة وحدة (حالتها من الشيت، وعدد مرات الظلم من تشغيلات الإعلان)", meaning: "مرجع للعرض بس: ما بنقرر عليه جولة ولا تغيير. القرار بيعتمد على طلبات الـOMS المؤكدة.", source: "hand" },
  bankRunning: { name: "شغّال هلأ", formula: "فيديو إلو إعلان شغّال بميتا الحين، أو الشيت بيقول شغّال", meaning: "عدّ للعرض، مش قرار.", source: "meta" },
  bankDone: { name: "خلصت (نجحت · فشلت · انظلمت مرتين)", formula: "نجحت: صرف أكبر من حد «المظلوم» وتكلفة الطلب الحقيقي (طلبات البكسل ÷ المعامل) تحت أو عند حد «النجاح» · فشلت: فوقو · انظلمت مرتين: ميتا صرفت أقل من حد «المظلوم» بعدد المرات اللي كتبتو", meaning: "تعريف المالك الخاص بهالجدول، مش حقيقة تانية. الحدود والمعامل بتكتبها إنت بالإعدادات؛ وطول ما هي فاضية الخانة «—».", source: "hand" },
  bankUses: { name: "كم مرة انستعمل", formula: "عدد الإعلانات اللي استعملت رمز الفيديو (منتج_رقم) وإلها أيام صرف، لحد آخر مرة ضغطت «حدّث الحالات»", meaning: "عدّ للعرض. «—» لحد ما تضغط «حدّث الحالات» أول مرة.", source: "meta" },
  bankOrders: { name: "مبيعات الفيديو", formula: "طلبات البكسل على كل إعلانات الفيديو طول عمره ÷ المعامل اللي كتبتو بالإعدادات (نفس العدّ اللي بيحكم عليه البنك)", meaning: "نفس رقم الحكم: تقدير من البكسل، مش طلبات الـOMS المؤكدة. «—» لو المعامل فاضي أو ما في عدّ.", source: "estimate" },
  // «تفاصيل الأرقام» of a bank video (D347): the sums of its ads' daily numbers over its whole life, Meta's own (no fee added)
  bankSpend: { name: "صرف الفيديو (ميتا)", formula: "مجموع صرف كل إعلانات الفيديو طول عمره، بالدولار حسب أسعارك، من غير رسوم البطاقة", meaning: "رقم ميتا الخام. «—» لو ما في إعلان أو عملة بلا سعر.", source: "meta" },
  bankImpressions: { name: "الظهور", formula: "مجموع ظهور إعلانات الفيديو طول عمره", meaning: "كم مرة انعرض الإعلان.", source: "meta" },
  bankClicks: { name: "النقرات", formula: "مجموع نقرات الرابط على إعلانات الفيديو", meaning: "نقرات الرابط مش كل النقرات.", source: "meta" },
  bankCpc: { name: "تكلفة النقرة", formula: "صرف الفيديو ÷ نقرات الرابط", meaning: "«—» لو ما في نقرات.", source: "meta" },
  bankFinish: { name: "كمّلوا للآخر", formula: "اللي شافوا الفيديو للآخر ÷ الظهور × 100", meaning: "«—» لو ما في ظهور.", source: "meta" },
  bankMetaOrders: { name: "طلبات ميتا", formula: "Purchase البكسل على كل إعلانات الفيديو", meaning: "عدّ ميتا مش المؤكد؛ المبيعات فوق هي تقدير بالمعامل اللي كتبتو.", source: "meta" },
  bankShare: { name: "حصّته من صرف المجموعة", formula: "صرف الفيديو ÷ صرف كل إعلانات نفس المجموعات × 100", meaning: "كم أخد الفيديو من الميزانية. «—» لو الصرف مش كله بالدولار.", source: "meta" },
  // «طابق الأرقام» (D348): the three sides of the same days
  metaSpendRaw: { name: "صرف ميتا (خام)", formula: "صرف مدير الإعلانات للفترة بالدولار حسب أسعارك، من غير رسوم البطاقة", meaning: "نفس الرقم اللي بتشوفو بميتا. «—» لو ما انسحب أو في عملة بلا سعر.", source: "meta" },
  siteAccountSpend: { name: "صرف الموقع للحساب", formula: "مجموع أرقام إعلانات الحساب بالفترة اللي سحبها الموقع، مع الجزء اللي ما حدا فسّروه بإعلان", meaning: "بيتقارن برقم ميتا نفسو للحساب. «—» لو عملة الحساب بلا سعر.", source: "log" },
  pixelOrders: { name: "شراء البكسل", formula: "عدد أحداث Purchase اللي عدّها بكسل ميتا بالفترة", meaning: "عدّ ميتا، بيعدّ المكرر وما بيعرف اللي انلغى.", source: "meta" },
  bankCost: { name: "تكلفة الطلب (طول العمر)", formula: "صرف الفيديو كله بالدولار ÷ مبيعاته (نفس العدّ فوق)", meaning: "اللي بيقرر ناجح أو فاشل. «—» لو ما في مبيعة أو الصرف ناقص.", source: "estimate" },
  minSpend: { name: "حد الترتيب", formula: "اللي كتبته إنت بالدولار؛ وإذا فاضي: ضعف هدف تكلفة الطلب للمنتج", meaning: "فيديو صرف أقل منه بآخر 7 أيام ما بيتصنّف رابح — طلب رخيص من صرف قليل حظ مش نتيجة.", source: "estimate" },
  sheetExpected: { name: "المدة المتوقعة", formula: "الرقم اللي كتبته بالدقايق للخطوة أو للمهمة. وإذا ما كتبت للمهمة: الرقم المقاس من آخر تشغيلاتها (3 على الأقل)", meaning: "للمقارنة، وحد السكوت بيتبع طول المهمة منها. الرقم اللي بتكتبه إنت بيغلب المقاس.", source: "hand" },
  taskGrace: { name: "مهلة التأخير", formula: "الدقايق اللي بيستناها الموقع بعد موعد المهمة قبل ما يكتب «فاتت»", meaning: "بتبلّش من مهلة نوع المنفّذ (الإعدادات ← متقدّم ← الأتمتة)، وبتعدّلها هون لهالمهمة.", source: "hand" },
  taskSilence: { name: "حد السكوت", formula: "الدقايق بدون أي خبر من تشغيل بدأ قبل ما يصير «انقطع»: اللي كتبته إنت، وإلا مضروب طول المهمة بالرقم اللي بالإعدادات، وإلا رقم المنفّذ", meaning: "مهمة بتاخد دقيقتين ما لازم تستنى 90 دقيقة. اكتب رقمك وبيغلب.", source: "hand" },
  sheetExpectedSum: { name: "مجموع مدة الخطوات", formula: "جمع المدة المتوقعة للخطوات المشغّلة (الموقع بيجمعها)", meaning: "إذا في خطوات ما انكتبت مدتها فهو «على الأقل»: ما بنحسبها صفر.", source: "hand" },
  sheetActual: { name: "الفعلي", formula: "متوسط آخر 7 تشغيلات خلصت تمام (من بدايتها لنهايتها)", meaning: "كم أخدت فعلاً. قارنه بالمتوقعة: إذا الفرق كبير غيّر الرقم أو اسأل ليش.", source: "log" },
  missedWeek: { name: "فاتت هالأسبوع", formula: "المواعيد اللي الساعة كتبت إلها «فاتت» بآخر 7 أيام (موعد واحد = مرة وحدة)", meaning: "كل موعد لحاله. إذا انعمل بعدين بتشغيل تاني بيتحسب بالرقم التاني.", source: "log" },
  missedWeekDoneLater: { name: "منهم انعملت بعدين", formula: "من «فاتت هالأسبوع»: المواعيد اللي إلها تشغيل تاني بنفس الموعد", meaning: "لازم يكون صفر للمواعيد الجديدة: التشغيل المتأخر بيصلّح نفس السجل وبيصير «تمّت · متأخرة».", source: "log" },
  messagingOrders: { name: "طلبات الرسائل", formula: "طلبات آخر 7 أيام اللي إجت من واتساب أو مسنجر أو إنستغرام (مش من صفحة هبوط)، من غير الطلبات المسجّلة من تجميع Claude", meaning: "الإسناد تبعها عند نظام الردود (مش مربوط لسا)، فهي برّا نسبة الإسناد وما بتنعدّ ضايعة. في حملة رسائل شغّالة، يعني مش كلها عضوية.", source: "truth" },
  endedNoDecisionWeek: { name: "انتهت بلا قرار", formula: "المواعيد اللي طلب قرارها انتهى بيومه أو بوقته من غير ما حدا يقرر، بآخر 7 أيام", meaning: "ما انعمل شي ولا انبعت شي. مش «فاتت» ولا «تعطّلت»: الموعد وقف عند قرارك وما إجا.", source: "log" },
  oldRequests: { name: "طلبات قديمة", formula: "طلبات قرار انفتحت لموعد مهمة قبل ما يصير للطلب نهاية، وانتهى يومها (أو وقتها) حسب اختيار المهمة", meaning: "ولا واحد منهم بينسكّر لحاله. «سكّرها كلها» بيقفلهم بلا موافقة على شي، و«خلّيها» بيخليهم مفتوحين.", source: "log" },
  sheetActualStep: { name: "الفعلي للخطوة", formula: "متوسط وقت الخطوة بآخر 7 تشغيلات خلصت تمام، من وقت تبليغ المنفّذ ببدايتها ونهايتها", meaning: "بيظهر بس إذا الخطوة اتسجّل وقتها بتشغيلين على الأقل؛ غير هيك «—».", source: "log" },
} satisfies Record<string, Term>;

export type TermKey = keyof typeof GLOSSARY;

/**
 * THE OWNER'S WORD FOR A NUMBER OF A RUN (v6 · P3, docs/rebuild-v6/02-screens.md §3.6). An agent reports its numbers under keys it chose (`orders_read`, `ads_paused` …);
 * a run page shows them in a table with these names. A key that is not here is shown as it is (with the `_` as a space) and is written in `docs/rebuild-v6/NOTES.md`,
 * so the next phase can name it — the site never invents a name for a number it does not know.
 */
export const METRIC_AR: Readonly<Record<string, string>> = {
  spend: "الصرف",
  spend_usd: "الصرف بالدولار",
  orders: "الطلبات",
  orders_read: "طلبات انقرت",
  orders_confirmed: "طلبات مؤكدة",
  confirmed: "مؤكدة",
  delivered: "مُسلَّمة",
  shipped: "انشحنت",
  returned: "مرتجعة",
  alerts: "تنبيهات",
  alerts_raised: "تنبيهات انرفعت",
  checked: "انفحصوا",
  products: "منتجات",
  products_checked: "منتجات انفحصت",
  campaigns: "حملات",
  campaigns_checked: "حملات انفحصت",
  ads: "إعلانات",
  ads_paused: "إعلانات موقوفة",
  ads_scaled: "إعلانات اتكبّرت",
  ads_reduced: "إعلانات انخفضت",
  videos: "فيديوهات",
  videos_found: "فيديوهات انلقت",
  videos_uploaded: "فيديوهات انرفعت",
  videos_ready: "فيديوهات جاهزة",
  proposals: "اقتراحات",
  changes_proposed: "تغييرات انقترحت",
  tasks: "مهام",
  tasks_created: "مهام انعملت",
  messages: "رسائل",
  messages_sent: "رسائل انبعتت",
  stock_red: "منتجات مخزونها أحمر",
  stock_orange: "منتجات مخزونها برتقالي",
  errors: "أخطاء",
  warnings: "تنبيهات خفيفة",
  duration_sec: "المدة بالثواني",
  duration_min: "المدة بالدقائق",
  day: "اليوم",
  rows: "صفوف",
};

/** The word for a metric key: the owner's, else the key as it is with `_` as a space. */
export const metricLabel = (key: string): string => METRIC_AR[key] ?? (SET_LABEL_AR as Record<string, string>)[key] ?? key.replace(/[_-]+/g, " ").trim();
/** Which of these keys have no word yet (what goes to NOTES.md). */
export const unnamedMetrics = (keys: readonly string[]): string[] => [...new Set(keys.filter((k) => !(k in METRIC_AR)))];
