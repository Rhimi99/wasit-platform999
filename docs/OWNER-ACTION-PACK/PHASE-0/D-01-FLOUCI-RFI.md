# D-01 — RFI: Flouci

> **الإجراء**: `D-01` — إرسال RFI إلى Flouci.
> **الحالة**: `EXTERNAL_ACTION_REQUIRED` — الطلب **PREPARED**، **لم يُرسل**، ولم يُنشأ أي حساب.
> **ما نعرفه من المستودع**: Adapter منفَّذ (`generate_payment` / `verify_payment` / `refund_payment`)، مصادقة
> `Bearer <PUBLIC>:<PRIVATE>`، مبالغ بالمليم، Sandbox TEST APP بعد RNE، **لا توقيع HMAC موثّق** للـwebhook.

---

## 1. نصّ الطلب (يُلصق كما هو)

```
Objet : Demande d'offre technique et commerciale — passerelle de paiement pour une place de marché

Bonjour,

Nous préparons le lancement d'une place de marché B2B/B2C en Tunisie. La plateforme met en relation
acheteurs et vendeurs ; elle ne détient ni les marchandises ni les fonds. La commission de la
plateforme est de 4 % de la commande (2 % vendeur, 2 % acheteur), facturée séparément des frais
de paiement.

Nous avons déjà développé une intégration technique à votre API (génération de paiement, vérification,
remboursement). Nous souhaitons maintenant une offre et des réponses écrites aux points ci-dessous.

1. Acceptez-vous le modèle « marketplace » (la plateforme perçoit une commission sans détenir les fonds) ?
2. Conditions contractuelles : durée, résiliation, limitation de responsabilité, statut (commerçant / place de marché).
3. Tarifs par transaction : cartes nationales, cartes internationales, wallet — frais fixes éventuels, abonnement.
4. Frais de remboursement, d'annulation et de chargeback, et qui les supporte.
5. Conditions de règlement : périodicité (T+?), montant minimum, devise, virement vers un compte tunisien.
6. Split / sous-commerçant : répartition commission / prix des biens, conditions contractuelles.
7. API et webhooks : documentation officielle, mécanisme de signature (HMAC ou autre), rejeu, idempotence.
8. Accès sandbox (procédure, délai) et production (après KYB).
9. Documents KYC/KYB requis et délai de validation.
10. Délai effectif de règlement, du paiement au solde disponible.
11. Conditions d'activité : autorisations requises, acceptation de vendeurs non-résidents, catégories exclues.

Merci de préciser ce qui relève d'un engagement contractuel et ce qui reste indicatif.
[Signature]
```

---

## 2. أسئلة خاصة بـFlouci (لا تُنسى)

| # | السؤال | السبب |
| --- | --- | --- |
| F1 | هل يوجد **توقيع HMAC** على الـwebhook؟ إن نعم، ما الخوارزمية والترويسة؟ | الكود يعيد التحقق من الحالة لأن التوقيع غير موثّق — نريد إغلاق هذه الفجوة |
| F2 | ما الفرق التعاقدي بين `type=card` و`type=wallet`، وأيّهما مناسب لعمولة منصة؟ | الـadapter يدعم الاثنين |
| F3 | هل تُقبل **بطاقات أجنبية** للتحصيل بعملة TND؟ وما حدود التحويل؟ | يحدد قابلية التصدير |
| F4 | ما معاني `settlement_status` (PROCESSING / AVAILABLE / IN_PAYOUT / PAID) بدقة؟ | يحدد متى يُعدّ المال مسوّى |
| F5 | هل يمكن تحصيل العمولة على حساب المنصة وثمن السلعة على حساب البائع (تسوية منفصلة)؟ | جوهر نموذج الوساطة |
| F6 | هل يُمنح Sandbox TEST APP فوراً بعد رفع RNE، وما الوثائق المطلوبة؟ | يحدد زمن البدء |

---

## 3. شكل الردّ المطلوب

| البند | المطلوب |
| --- | --- |
| التسعير | جدول واضح (نسبة + رسم ثابت + اشتراك) لكل نوع بطاقة |
| الشروط | مسودّة عقد أو ملخّص ملزم |
| التقني | رابط الوثائق + مواصفة التوقيع + بيئة اختبار |
| المدة | تاريخ متوقع للـsandbox وللإنتاج |
| الصيغة | بريد رسمي + PDF للعرض |

---

## 4. ما نوفّره عند فتح الملف

- مستخرج RNE + بطاقة المعرّف الجبائي (بعد `A-01`) — عبر قناتكم الرسمية فقط.
- وصف النشاط (وسيط، لا حيازة أموال).
- **لا** نوفّر بيانات مستخدمين ولا مفاتيح إنتاج.

---

## 5. دليل الإغلاق

| الشرط | الحالة |
| --- | --- |
| الطلب جاهز | ☑ PREPARED |
| إرسال + إيصال | ☐ ينتظر المالك |
| عرض مكتوب محفوظ في `docs/payments/offers/` | ☐ ينتظر Flouci |
| قرار قبول النموذج مكتوب | ☐ ينتظر Flouci |
