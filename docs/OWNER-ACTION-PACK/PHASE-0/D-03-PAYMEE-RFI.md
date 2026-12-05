# D-03 — RFI: Paymee

> **الإجراء**: `D-03` — إرسال RFI إلى Paymee.
> **الحالة**: `EXTERNAL_ACTION_REQUIRED` — الطلب **PREPARED**، **لم يُرسل**، ولم يُنشأ حساب.
> **تحذير تقني حاسم**: Paymee **غير مدمج** في المستودع — لا adapter، لا اختبارات، لا قدرات معلنة.
> أي عرض منه يفتح **مهمة تقنية جديدة** (adapter + اختبارات + إقرار قدرات)، وليس «إعداداً».

---

## 1. ما نعرفه (وما لا نعرفه)

| البند | المعلوم | المصدر | الحالة |
| --- | --- | --- | --- |
| تعرفة منشورة | 1.9% بطاقات وطنية، 2.9% دولية، بلا اشتراك | موقع المزوّد (`paymee.tn/tarifs`) بتاريخ 2022-10-28 | **قد تكون قديمة** — نطلب تأكيداً كتابياً |
| API / webhooks | غير موثّق لدينا | — | مجهول |
| التسوية | غير معروفة | — | مجهول |
| الاسترداد | غير معروف | — | مجهول |
| قبول نموذج الوساطة | غير معروف | — | مجهول |
| التكامل في الكود | **لا يوجد** | `lib/payments/*` | مؤكد |

---

## 2. نصّ الطلب (يُلصق كما هو)

```
Objet : Demande d'offre technique et commerciale — passerelle de paiement (place de marché)

Bonjour,

Nous étudions plusieurs passerelles pour une place de marché B2B/B2C en Tunisie. La plateforme met
en relation acheteurs et vendeurs ; elle ne détient ni les marchandises ni les fonds. La commission
est de 4 % de la commande (2 % vendeur, 2 % acheteur), facturée séparément des frais de paiement.

Nous n'avons pas encore d'intégration à votre plateforme. Nous souhaitons donc une offre complète
couvrant :

1. Acceptation du modèle « marketplace » (commission perçue par la plateforme, sans détention des fonds).
2. Conditions contractuelles : durée, résiliation, responsabilité, statut (commerçant / place de marché).
3. Tarifs actuels par transaction : cartes nationales, cartes internationales, frais fixes, abonnement
   (merci de confirmer ou corriger les tarifs publiés en 2022 : 1,9 % / 2,9 %, sans abonnement).
4. Remboursement, annulation et chargeback : procédure, coûts, qui les supporte.
5. Conditions de règlement : périodicité (T+?), montant minimum, devise, virement vers un compte tunisien.
6. Split / sous-commerçant : possible ? conditions ?
7. API et webhooks : documentation officielle, mécanisme de signature, rejeu, idempotence, bibliothèques.
8. Sandbox : procédure, délai, identifiants ; production : conditions.
9. Documents KYC/KYB requis et délai de validation.
10. Délai effectif de règlement.
11. Conditions d'activité : autorisations, vendeurs non-résidents, catégories exclues.

Merci de préciser ce qui relève d'un engagement contractuel et ce qui reste indicatif.
[Signature]
```

---

## 3. ما يجب أن يعرفه المالك قبل الاختيار

| # | النقطة | الأثر |
| --- | --- | --- |
| 1 | **لا adapter** | تكلفة تطوير إضافية (Flouci وClicToPay جاهزان) |
| 2 | تعرفة 2022 | لا تُبنى عليها أي مقارنة قبل التأكيد |
| 3 | غياب وثائق API | لا يمكن تقدير الجهد قبل استلامها |
| 4 | قبول الوساطة | إن رُفض، لا حاجة لأي تكامل |

**الخلاصة**: Paymee بديل **محتمل**، لا خيار جاهز. مقارنته مع Flouci/ClicToPay يجب أن تُخصّص بند «جهد التكامل».

---

## 4. دليل الإغلاق

| الشرط | الحالة |
| --- | --- |
| الطلب جاهز | ☑ PREPARED |
| إرسال + إيصال | ☐ ينتظر المالك |
| عرض + وثائق API | ☐ ينتظر Paymee |
| قرار «نستثمر في adapter أم لا» | ☐ ينتظر المالك بعد العرض |
