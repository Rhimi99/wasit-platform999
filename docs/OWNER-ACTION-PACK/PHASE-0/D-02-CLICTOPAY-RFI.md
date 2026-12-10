# D-02 — RFI: ClicToPay (عبر البنك / SPS)

> **الإجراء**: `D-02` — إرسال RFI إلى ClicToPay **عبر البنك**.
> **الحالة**: `EXTERNAL_ACTION_REQUIRED` — الطلب **PREPARED**، **لم يُرسل**، ولم يُتصل بالبنك.
> **ما نعرفه من المستودع**: Adapter منفَّذ (`register.do` / `getOrderStatus.do`)، الـhost والاعتمادات تُمنح من
> SPS/البنك، **لا webhook موقّع موثّق**، **الاسترداد غير موثّق** (الكود يرمي 503 عمداً).

---

## 1. نصّ الطلب إلى البنك (يُلصق كما هو)

```
Objet : Demande d'ouverture de dossier monétique + offre technique (ClicToPay / SPS)

Madame, Monsieur,

Nous préparons le lancement d'une place de marché B2B/B2C en Tunisie. La plateforme met en relation
acheteurs et vendeurs ; elle ne détient ni les marchandises ni les fonds. La commission est de 4 %
de la commande (2 % vendeur, 2 % acheteur), facturée séparément des frais de paiement.

Nous souhaitons ouvrir un dossier monétique et recevoir une offre couvrant :

1. Acceptation du modèle « marketplace » (commission perçue par la plateforme, sans détention des fonds).
2. Conditions contractuelles : convention commerçant, durée, résiliation, responsabilité.
3. Tarifs : cartes nationales (CIB), cartes internationales (Visa/Mastercard), frais fixes, abonnement.
4. Remboursement, annulation et chargeback : procédure, coûts, qui les supporte.
5. Conditions de règlement : périodicité, montant minimum, devise, compte de règlement.
6. Split / sous-commerçant : possible ? conditions ? ou compte unique avec reversement séparé ?
7. Intégration technique : host ClicToPay/SPS, identifiants, documentation register.do / getOrderStatus.do,
   mécanisme de notification (returnUrl/failUrl), et existence d'un webhook signé.
8. Environnement de test : procédure et délai d'obtention des identifiants.
9. Documents KYC/KYB requis et délai de validation.
10. Délai effectif de règlement.
11. Conditions d'activité : autorisations, vendeurs non-résidents, catégories exclues.

Merci de préciser ce qui relève d'un engagement contractuel et ce qui reste indicatif.
[Signature]
```

---

## 2. أسئلة خاصة بـClicToPay (يجب ألا تُنسى)

| # | السؤال | السبب |
| --- | --- | --- |
| C1 | هل يوجد **endpoint استرداد موثّق**؟ ما اسمه ومعاملاته؟ | الكود الحالي لا يسترد — يرمي 503 |
| C2 | ما **جدول أكواد الحالة** الرسمي (`orderStatus`) ومعانيها (0/1/3/4/5/6)؟ | لا يوجد جدول رسمي منشور |
| C3 | من يمنح **الـhost** (البنك أم SPS) وما صيغته (test/prod)؟ | مطلوب لضبط `CLICTOPAY_BASE_URL` |
| C4 | هل يوجد **webhook موقّع** أم فقط `returnUrl`/`failUrl`؟ | يحدد آلية تأكيد الدفع |
| C5 | هل تدعم **CIB** وVisa/Mastercard معاً، وما حدود المبالغ؟ | السوق التونسي |
| C6 | هل يمكن **تسوية منفصلة** لثمن السلعة والعمولة؟ | جوهر نموذج الوساطة |
| C7 | ما مدة التعاقد من فتح الملف إلى أول عملية إنتاج؟ | يحدد المسار الزمني |

---

## 3. ملاحظة على المسار

ClicToPay لا يبيع مباشرة للتاجر: **البنك هو نقطة الدخول**. لذلك:
1. يُفتح الملف لدى البنك (وليس عبر موقع).
2. البنك يمرّر الطلب إلى SPS ويُعيد الـhost والاعتمادات.
3. **لا** تُرسل هذه الوثيقة إلى SPS قبل موافقة البنك على فتح الملف.

---

## 4. دليل الإغلاق

| الشرط | الحالة |
| --- | --- |
| الطلب جاهز | ☑ PREPARED |
| إرسال إلى البنك + إيصال | ☐ ينتظر المالك |
| host + اعتمادات test | ☐ ينتظر البنك/SPS |
| جدول حالات + سياسة استرداد مكتوبة | ☐ ينتظر SPS |
