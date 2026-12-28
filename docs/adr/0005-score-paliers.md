# ADR-0005 — Normalisation du score par paliers configurables

## Contexte

Le PRD §6 impose cinq piliers (Accès, Qualité, Satisfaction, Viabilité, Bien-être), une moyenne pondérée
20/25/20/20/15, une pénalité de négligence et une note A–E. Il interdit les formules opaques et les seuils
codés en dur. Le contrat `ScoreBreakdown` existe déjà depuis M0 et ne doit pas être renommé.

## Décision

- Les paliers de normalisation, les poids, les pénalités et les seuils de note vivent dans
  `src/domain/score/score.config.ts`.
- Chaque indicateur est converti en note 0–100 par interpolation linéaire entre des paliers explicites
  `[valeur, note]`.
- `computeScore` est une fonction pure : elle reçoit un `KpiView` et une configuration, et retourne un
  `ScoreBreakdown` complet.
- Les KPI sont accumulés au fil des faits (`recordKpiArrival`, `recordKpiConsultation`,
  `recordKpiAbandon`) puis dérivés par `computeKpis`, sans parcours de la liste des patients.
- La pénalité est appliquée après la moyenne pondérée : `0,8` si un pilier est sous 30, `0,6` s'il est
  sous 15.
- Le titre de fin de journée reste provisoire en M6 ; son attribution fine est prévue en M9.

## Conséquences

- L’équilibrage se fait en modifiant la configuration, pas le code de calcul.
- Les tests peuvent fixer des scénarios construits à la main et vérifier les bornes.
- Le HUD reçoit le détail par pilier sans transformation côté interface.
- Une modification de palier est une décision de game design : elle doit être consignée et testée.

## Alternatives écartées

- **Formule unique opaque** : impossible à expliquer au joueur et à équilibrer.
- **Seuils dans les fonctions** : viole la règle « pas de constante magique ».
- **Retrait direct de points par événement** : contraire au principe « un événement modifie l’état, le score suit ».
