# WASIT BUSINESS GLOBAL — Synthèse exécutive (FR)

**Document institutionnel, juridique et technique** · Version 1.0 · 2026-11-20
**Branche** : `feature/wasit-institutional-dossier-01` · **Périmètre** : S3 — B2B + B2C en Tunisie (`OD-01`)

> Ce document décrit l'état réel de la plateforme. Il **n'est ni un avis juridique ni une attestation de
> conformité**. Les questions marquées `LEGAL_REVIEW_REQUIRED` ou `TAX_ADVICE_REQUIRED` exigent un avis écrit.

---

## 1. Ce qu'est WASIT

WASIT est un **intermédiaire commercial numérique** : la plateforme met en relation acheteurs et
vendeurs/fournisseurs/sociétés, documente la négociation et la commande, et perçoit une **commission de 2 %
par partie (4 % au total)** via un prestataire de paiement agréé.

**WASIT ne vend pas, n'achète pas, ne détient ni marchandises ni fonds, n'offre ni wallet ni escrow, et
n'assure pas la livraison.** Ces limites sont **imposées dans le code** (`assertIntermediaryOnly`), pas
seulement déclarées.

---

## 2. Chiffres clés (vérifiés dans le dépôt)

| Indicateur | Valeur |
| --- | --- |
| Modules serveur | 42 |
| Points de terminaison (définitions de routes) | 600 |
| Tables PostgreSQL | 125 |
| Migrations | 53 |
| Fichiers de test | 189 |
| Pages web | 55 |
| Rôles / permissions | 10 / 119 |
| Agents IA | 20 spécialisés + superviseur |
| Documents juridiques | 9 — **0 approuvé** |
| Règles fiscales TN `ACTIVE` | **0** |
| Commission | 4 % = 2 % + 2 % |

---

## 3. Ce qui fonctionne aujourd'hui

- Inscription, connexion, sessions, MFA (TOTP), récupération de mot de passe.
- Catalogue, catégories, recherche, comparaison de prix.
- Commandes avec calcul de commission et de frais, gestion des états.
- RFQ (appels d'offres), devis, comparaison, négociation.
- Stock atomique (réservation/vente/retour), notifications.
- Confiance, vérification, risque, litiges avec piste d'audit.
- 20 agents IA sous gouvernance (périmètre, plafonds de coût, kill switch, audit).
- Centre de défense cybernétique (WCDC) : 16 règles, réponse graduée.

## 4. Ce qui ne fonctionne pas (et ne sera pas présenté comme tel)

- Encaissement réel, règlement et décaissement auprès d'un prestataire.
- Vérification d'identité via un fournisseur KYC.
- Contrôle AML automatisé.
- Facturation électronique (TEIF / TTN El Fatoora).
- Marché ouvert au public (mode `browse`, portes fermées).

---

## 5. Les cinq verrous de lancement

| # | Verrou | Qui décide |
| --- | --- | --- |
| 1 | Licence de services de paiement | Avocat + BCT |
| 2 | Contrat prestataire de paiement | Propriétaire + prestataire |
| 3 | Traitement fiscal de la commission | Conseiller fiscal |
| 4 | Documents juridiques approuvés (0/9) | Avocat |
| 5 | Protection des données (INPDP) | Avocat + INPDP |

**Conclusion : la plateforme est techniquement prête, mais juridiquement et bancairement non prête.
Aucune transaction réelle ne doit être traitée avant la levée de ces verrous.**

---

## 6. Points d'attention juridiques (Tunisie)

| Texte | Pertinence pour WASIT |
| --- | --- |
| Loi 2000-83 (commerce électronique) | Obligations d'information de la plateforme |
| Loi organique 2004-63 (données personnelles) | Déclaration/autorisation, transferts, droits |
| Loi 2016-48 (banques) art. 20-21 | Vise les établissements de paiement — pas WASIT a priori |
| Loi 2005-51 (transfert électronique de fonds) | Délimite le transfert de fonds |
| Loi 2015-26 (AML/CFT) | Classification de WASIT à déterminer |
| Décret-loi 2023-17 (cybersécurité) | ANCS ; signalement d'incidents (art. 17) |
| Loi 92-117 (consommation) | Volet B2C : qualification de la plateforme |
| Loi de finances 2026 (2025-17) art. 53 | Facturation électronique des services depuis le 01/01/2026 |
| Circulaire BCT 2026-10 (25/09/2026) | Partenariats des établissements de paiement — **texte à vérifier** |

> Les références non vérifiées sont marquées `SOURCE_NOT_VERIFIED` dans le registre des sources (fichier 15).

---

## 7. Demande aux autorités

1. **Avocat** : la licence de paiement est-elle requise pour ce modèle ? Quel régime de responsabilité en B2C ?
2. **Conseiller fiscal** : traitement TVA de la commission, qualité de « deemed supplier », TEIF.
3. **BCT** : le partenariat avec un prestataire relève-t-il de l'autorisation préalable (circulaire 2026-10) ?
4. **INPDP** : déclaration ou autorisation ? Transferts hors Tunisie ? Délais de notification.
5. **ANCS** : WASIT relève-t-elle de l'article 6 du décret-loi 2023-17 ?

---

## 8. Feuille de route

| Étape | Contenu | Condition |
| --- | --- | --- |
| 0 | Décisions du propriétaire, données de l'entité | Partiel (`A-03` clos) |
| 1 | Avis juridiques et fiscaux + documents approuvés | Bloque le lancement |
| 2 | Prestataire de paiement + KYC/AML | Bloque le lancement |
| 3 | Domaine/DNS + hébergement | Bloque le lancement |
| 4 | Pilote encadré (30 commandes / 14 jours) | Après 1–3 |
| 5 | Ouverture B2B/B2C complète | Après pilote |
| 6 | Export (reporté) | Nouvelle décision du propriétaire |

---

## 9. Avertissement

Ce document ne constitue pas une opinion juridique, ni une certification de sécurité, ni une preuve de
conformité. Aucune certification ISO 27001, SOC 2 ou équivalente n'a été obtenue. Aucun test d'intrusion
externe n'a été réalisé. Aucun contrat avec un prestataire de paiement n'a été signé.
