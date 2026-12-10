# 04 — طلب عرض فني وتجاري: مزوّدو الدفع (Flouci · ClicToPay · Paymee)

> **الحالة**: مسودّة **للإرسال فقط**. لم يُرسل شيء، ولم يُتصل بأي مزوّد باسم المالك.
> **قاعدة**: كل ما في §1 مأخوذ من وثائق المستودع؛ وكل ما في §2 **سؤال** لا افتراض. أي رقم لم يقدّمه المزوّد
> كتابةً يبقى `—`.

---

## 1. ما نعرفه اليوم (من داخل المستودع فقط)

| المزوّد | التكامل في الكود | ما هو موثّق | ما هو **غير** موثّق (سبب السؤال) |
| --- | --- | --- | --- |
| **Flouci** | ✅ Adapter كامل: `generate_payment` / `verify_payment` / `refund_payment` (`lib/payments/flouci.ts`) | مصادقة `Bearer <PUBLIC>:<PRIVATE>`، مبالغ بالمليم، `settlement_status`، صفحة أدوات TEST APP بعد RNE | **توقيع الـwebhook (HMAC)** — الوثائق تذكر الحقل فقط؛ رسوم ملزمة؛ قبول نموذج الوساطة؛ شروط split |
| **ClicToPay (SPS)** | ✅ Adapter: `register.do` / `getOrderStatus.do` (`lib/payments/clictopay.ts`) | host + اعتمادات تُمنح من SPS/البنك؛ أكواد حالة 0/1/3/4/5/6 | **لا webhook موقّع** موثّق؛ **الاسترداد غير موثّق** (الكود يرمي 503)؛ جدول الحالات الرسمي؛ التسوية |
| **Paymee** | ❌ **لا adapter** — غير مدمج | تعرفة منشورة (1.9% بطاقات وطنية، 2.9% دولية، بلا اشتراك) بتاريخ 2022-10-28، مصدرها موقع المزوّد | كل شيء تشغيلي: العقد، التسوية، الاسترداد، الـAPI، الـwebhooks، الوساطة، sandbox |

**ملاحظة تقنية**: إضافة Paymee لاحقاً = مهمة تقنية منفصلة (adapter جديد + اختبارات + قدرات `settlementEvidence`
و`payout`). **لا يُفترض** أن Paymee يطابق Flouci في القدرات.

---

## 2. النقاط الإحدى عشرة المطلوبة من كل مزوّد

| # | السؤال | لماذا يهمّنا تحديداً |
| --- | --- | --- |
| P1 | هل تقبلون **نموذج الوساطة (marketplace)** حيث المنصة تحصّل عمولة 4% (2% بائع + 2% مشتري) ولا تحوز السلعة ولا الأموال؟ | إذا رُفض النموذج، لا حاجة لأي تكامل |
| P2 | شروط التعاقد: المدة، الإنهاء، حدود المسؤولية، هل تُدرج المنصة كتاجر أم كمنصة؟ | يحدد قابلية التعاقد من عدمها |
| P3 | **رسوم المعاملة** لكل نوع بطاقة (وطنية/دولية) + أي رسم ثابت + اشتراك شهري | يدخل مباشرة في `payment_fee_policies` |
| P4 | **رسوم الاسترداد والإلغاء** (refund/void/chargeback) ومن يتحمّلها | يدخل في سياسة النزاعات والتسعير |
| P5 | **شروط التسوية**: دورية (T+?), الحد الأدنى، العملة، هل تُحوّل إلى حساب بنكي تونسي بالدينار | يحدد التدفق النقدي |
| P6 | **split / sub-merchant**: هل تدعمون تقسيم الدفعة (للعمولة مقابل السلعة) أو حساباً فرعياً للبائع؟ وما شروطه التعاقدية؟ | يحدد إن كان النموذج يحتاج حاملاً واحداً فقط |
| P7 | **API و webhooks**: توثيق رسمي، آلة توقيع (HMAC/غيره)، إعادة الإرسال، بيئة اختبار | الكود يعيد التحقق من الحالة لأن التوقيع غير موثّق؛ نريد إغلاق هذه الثغرة |
| P8 | **مفاتيح sandbox** (كيف تُطلب، مدة التسليم) و**الإنتاج** (بعد KYB) | يحوّل الكود من جاهز إلى عامل |
| P9 | **KYC/KYB المطلوب**: وثائق الشركة، RNE، المستفيدون الحقيقيون، الحساب البنكي، مدة المراجعة | يحدد المسار الزمني |
| P10 | **مدة التسوية الفعلية** من الدفع إلى الرصيد القابل للسحب | يدخل في خطة التدفق النقدي |
| P11 | **متطلبات النشاط والوثائق**: هل تحتاجون ترخيصاً/تصريحاً؟ هل تقبلون بائعاً غير مقيم؟ ما المحظور في شروطكم؟ | قد يفرض قيوداً على الكتالوج |

**أسئلة إضافية خاصة**:
- **Flouci**: هل يوجد HMAC على الـwebhook؟ ما الفرق التعاقدي بين `wallet` و`card`؟ هل تُقبل عمولة على بطاقة أجنبية؟
- **ClicToPay**: هل يوجد endpoint استرداد موثّق؟ ما جدول `orderStatus` الرسمي؟ من يمنح الـhost (البنك أم SPS)؟
- **Paymee**: هل تدعمون تحصيل عمولة منصة؟ هل لديكم webhook موقّع؟ هل التسوية T+? وما الحد الأدنى؟

---

## 3. قالب البريد (فرنسي — لغة العمل مع المزوّدين التونسيين)

```
Objet : Demande d'offre technique et commerciale — intégration passerelle de paiement

Bonjour,

Nous préparons le lancement d'une place de marché B2B/B2C en Tunisie. La plateforme met en
relation acheteurs et vendeurs ; elle ne détient ni les marchandises ni les fonds des clients.
La commission de la plateforme est de 4 % de la valeur de la commande (2 % vendeur, 2 % acheteur),
facturée séparément des frais de paiement.

Nous souhaitons recevoir une offre technique et commerciale couvrant les points suivants :

1. Acceptation du modèle « marketplace » (la plateforme perçoit une commission, sans détenir les fonds).
2. Conditions contractuelles : durée, résiliation, limitation de responsabilité, statut (commerçant ou place de marché).
3. Tarifs par transaction (cartes nationales / internationales), frais fixes éventuels, abonnement.
4. Frais de remboursement, d'annulation et de chargeback, et qui les supporte.
5. Conditions de règlement : périodicité (T+?), montant minimum, devise, virement vers un compte tunisien.
6. Capacité de split / sous-commerçant (répartition commission / prix des biens), et conditions.
7. API et webhooks : documentation officielle, mécanisme de signature (HMAC ou autre), rejeu, environnement de test.
8. Accès sandbox (procédure et délai) et production (après KYB).
9. Documents KYC/KYB requis, et délai de validation.
10. Délai effectif de règlement, du paiement au solde disponible.
11. Conditions d'activité : autorisations requises, acceptation de vendeurs non-résidents, catégories exclues.

Merci de préciser ce qui relève d'un engagement contractuel et ce qui reste indicatif.
Nous pouvons fournir les documents de la société dès que le dossier est ouvert.

Cordialement,
[Nom] — [Fonction] — [Courriel] — [Téléphone]
```

**نسخة عربية مختصرة** (إن فُضّلت): نفس النقاط الإحدى عشرة، بلا أي التزام مسبق من المالك.

---

## 4. شبكة التقييم الداخلي (تُملأ بعد وصول العروض)

| المعيار | الوزن | Flouci | ClicToPay | Paymee |
| --- | --- | --- | --- | --- |
| قبول نموذج الوساطة (P1) | **حاسم** (رفض = استبعاد) | — | — | — |
| توقيع webhook موثّق (P7) | عالٍ | — | — | — |
| رسوم كلية على سلة نموذجية 100 د.ت | عالٍ | — | — | — |
| دعم الاسترداد (P4) | عالٍ | — | — | — |
| split/sub-merchant (P6) | متوسط | — | — | — |
| مدة التسوية (P10) | متوسط | — | — | — |
| جاهزية sandbox (P8) | متوسط | — | — | — |
| متطلبات KYB (P9) | متوسط | — | — | — |

**قاعدة القبول**: لا يُعتمد مزوّد للإنتاج قبل: (1) قبول النموذج كتابةً، (2) مفاتيح sandbox مُختبرة على كودنا،
(3) عقد موقّع، (4) إدخال رسومه في `payment_fee_policies` من DB (لا Hardcode).

---

## 5. ما يفعله المالك عند وصول الردّ

1. يحفظ العرض في `docs/payments/offers/<provider>-<date>.md` (لا أسرار، لا مفاتيح).
2. يعبّئ شبكة §4 ويقرر.
3. يطلب مفاتيح sandbox ويشغّل سيناريو اختبار حقيقي (`tests/payment-adapters.test.ts` + سيناريو يدوي).
4. **لا** يضع مفاتيح الإنتاج في المستودع — عبر متغيّرات البيئة فقط.
5. عند التوقيع: يُحدَّث `docs/PAYMENT_PROVIDERS.md` بالرسوم والشروط الفعلية، وتُضاف السياسة إلى DB.

---

## 6. تحذيرات

- **لا ترسل هذه الطلبات من حسابك الشخصي دون مراجعة**: هي مسودّة، وتحتوي وصفاً تجارياً يجب أن يوافق عليه المالك.
- **لا تشارك** بيانات مستخدمين أو بيانات مالية حقيقية مع أي مزوّد قبل التعاقد.
- **لا تفترض** أن مزوّداً يقبل النموذج لأن منافسه يقبله.
- **Paymee ليس مدمجاً**: أي عرض منه يبدأ بمهمة تقنية جديدة، لا بإعداد.
