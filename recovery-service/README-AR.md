# خدمة حسابات مخيم الأصدقاء الجلاء

شغّل الاختبارات الوهمية من داخل هذا المجلد عبر `node --test *.test.cjs`. اختبارات الخدمة تستبدل Firebase بنسخة اختبار في الذاكرة.

قبل تفعيل الربط في نسخة تجريبية، عيّن CAMP_FIREBASE_PROJECT لمشروع الاختبار، وCAMP_FIREBASE_WEB_API_KEY لمفتاح الويب الخاص به، وCAMP_PUBLIC_SERVICE_URL لعنوان HTTPS لخدمة الاختبار. احفظ CAMP_RECOVERY_SECRET واعتماد Firebase الخاص بالمشروع عند مزوّد الخدمة. اضبط HOST إذا تطلب مزوّد الاستضافة الاستماع خارجيًا.

رابط الخدمة في public/assets/camp-recovery-config.js فارغ حتى يجهز عنوان الاختبار. عند ضبطه أضف نفس الأصل إلى connect-src في صفحة العائلات. تحقّق من تطابق مشروع الخدمة والقواعد وإعادة التوجيه قبل النشر.

إظهار كلمات المرور المُدارة معطّل افتراضيًا. تفعيله يحتاج قرار الإدارة، ومفتاح CAMP_PASSWORD_ENCRYPTION_KEY جديد مستقل، وCAMP_ENABLE_PASSWORD_REVEAL في الخدمة والواجهة. سجلات خزنة الجلاء القديمة تبقى في مكانها ولا تنتقل إلى الخدمة.

## النشر على Render

يوجد ملف `render.yaml` في جذر المستودع جاهز للنشر على Render (`rootDir: recovery-service`، `healthCheckPath: /healthz`):
- حدّد `HOST=0.0.0.0` و`CAMP_FIREBASE_PROJECT=aljalacamp` (أو `aljalacamp-test` لبيئة الاختبار).
- أدخل `CAMP_FIREBASE_WEB_API_KEY`، و`CAMP_PUBLIC_SERVICE_URL` (رابط الخدمة الفعلي على Render مثل `https://aljalacamp-recovery.onrender.com`)، وملف حساب الخدمة في `/etc/secrets/firebase-service-account.json`.
- بعد تفعيل الخدمة والتأكد من استجابة `/healthz` وظهور صفحة التفعيل `/` بعنوان `مخيم الأصدقاء الجلاء` ورابط العودة الصحيح، ضع رابط الخدمة في `public/assets/camp-recovery-config.js` داخل `window.CAMP_RECOVERY_URL`.

اختبار الربط الفعلي محليًا متاح في tests/recovery-emulator.cjs من جذر نسخة المراجعة. يحتاج محاكي Auth على 19099 وRealtime Database على 19000 باسم demo-jala-audit. يرفض الخادم إعداد محاكاة مختلطًا مع مشروع حقيقي.
