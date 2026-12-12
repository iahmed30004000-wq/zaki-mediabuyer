# BACKLOG — شغل جاهز ومأجّل

كل بند هون: شو، ليش، وشو بيستنّى. ما بيدخل الكود لحد ما يوافق صاحب القرار.

## بانتظار أحمد (migration)

- **فهرس `AttributedOrder.createdAtOms`** (`@@index([createdAtOms])`، migration إضافي). **ليش:** قراءة الطلبات بالفترة (صفحة «الإعلانات» `realSource` وباب `creative-performance` D240) بتفلتر على `createdAtOms` + `isFake=false` + `adId != null`، وفهارس الجدول (`adId` و`productCode + createdAtOms` و`courierCode + status`) ما بتبدأ بـ`createdAtOms`، فكل قراءة مسح كامل للجدول (10 آلاف+ طلب بالشهر). **القرار:** المنسّق (12/12/2026): مش بـPR 298؛ يستنى موافقة أحمد. **قبل الكتابة:** `node scripts/release-guard.mjs migrations` لازم يقول additive، وشغّل `EXPLAIN` على نسخة من الإنتاج.
