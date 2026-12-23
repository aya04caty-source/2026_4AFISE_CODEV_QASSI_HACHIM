# Synthèse d’équilibrage M10

Généré par `npm run balance` — 20 graines × 3 stratégies, campagne de 5 journées.

Graines : 20261222 à 22251073 (pas 104729).

## Résultats par stratégie

| Stratégie | Campagnes | Terminées | Échecs | Taux d’échec | IPC moyen | Note finale moy. | Patients vus / j | Abandons / j | Attente moy. | Taux d’erreur | Non-conformités moy. | Fatigue moy. | Trésorerie moy. | Actions / campagne |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Passive | 20 | 15 | 5 | 25,0 % | 16,6 | 16,6 | 0,0 | 35,3 | 95,2 min | 0,0 % | 0,9 | 7,0 | 10 000 € | 0,0 |
| Active | 20 | 18 | 2 | 10,0 % | 82,8 | 82,9 | 38,3 | 0,8 | 17,2 min | 5,0 % | 0,8 | 23,8 | 13 038 € | 218,9 |
| Prudente | 20 | 19 | 1 | 5,0 % | 83,7 | 83,5 | 38,9 | 0,5 | 14,8 min | 5,0 % | 0,5 | 19,6 | 12 161 € | 223,0 |

## Échecs de campagne

| Stratégie | Faillite | Effondrement d’équipe | Scandale | Retrait d’agrément |
|---|---:|---:|---:|---:|
| Passive | 0 | 0 | 0 | 5 |
| Active | 0 | 2 | 0 | 0 |
| Prudente | 0 | 0 | 0 | 1 |

## Piliers moyens

| Stratégie | Accès | Qualité | Satisfaction | Viabilité | Bien-être |
|---|---:|---:|---:|---:|---:|
| Passive | 0,0 | 0,0 | 0,0 | 65,0 | 97,6 |
| Active | 85,1 | 74,8 | 84,0 | 87,3 | 90,2 |
| Prudente | 88,7 | 76,4 | 86,0 | 80,1 | 93,1 |

Meilleurs par pilier :

| Pilier | Meilleure(s) stratégie(s) |
|---|---|
| acces | Prudente |
| qualite | Prudente |
| satisfaction | Prudente |
| viabilite | Active |
| bien_etre | Passive |

## IPC moyen par journée

| Stratégie | J1 | J2 | J3 | J4 | J5 |
|---|---:|---:|---:|---:|---:|
| Passive | 16,7 | 16,7 | 16,6 | 16,5 | 16,4 |
| Active | 90,5 | 82,8 | 81,4 | 84,3 | 75,4 |
| Prudente | 90,5 | 81,7 | 83,3 | 84,6 | 78,7 |

Meilleure stratégie par journée :

| Journée | Meilleure(s) stratégie(s) |
|---|---|
| J1 | Active / Prudente |
| J2 | Active |
| J3 | Prudente |
| J4 | Prudente |
| J5 | Prudente |

## Titres attribués

| Stratégie | Chef d’orchestre | As de l’imprévu | Champion des patients | Gardien de l’équipe | Gestionnaire prudent | Journée noire |
|---|---:|---:|---:|---:|---:|---:|
| Passive | 0 | 0 | 0 | 0 | 0 | 100 |
| Active | 64 | 24 | 2 | 0 | 10 | 0 |
| Prudente | 26 | 38 | 4 | 31 | 1 | 0 |

## Métriques de titres (PRD §8.1)

| Stratégie | Coordination | Résilience | Prudence |
|---|---:|---:|---:|
| Passive | 40,5 | 7,6 | 75,1 |
| Active | 97,8 | 59,1 | 87,2 |
| Prudente | 94,8 | 64,8 | 80,6 |

## Vérifications PRD §11.2–11.3

- Stratégie passive clairement perdante (écart d’IPC ≥ 10 points face à toutes les autres) : **OUI**.
- Aucune stratégie ne domine toutes les autres sur tous les piliers : **OUI**.
- Aucune stratégie n’est en tête sur toutes les journées (PRD §11.3) : **OUI**.
- Meilleures stratégies par pilier : acces=Prudente, qualite=Prudente, satisfaction=Prudente, viabilite=Active, bien_etre=Passive.
- Meilleures stratégies par journée : J1=Active / Prudente, J2=Active, J3=Prudente, J4=Prudente, J5=Prudente.

> Équilibre conforme : la passivité est perdante, aucune stratégie ne domine sur les cinq piliers et aucune n’est en tête sur toutes les journées.

## Détail des stratégies

> Titres attribués par les métriques PRD §8.1 (coordination, résilience, prudence) comparées au profil de référence de `TITLE_CONFIG` (ADR-0009).

- **Passive** : démarre les journées et avance le temps, sans aucune action.
- **Active** : affecte les patients en attente aux professionnels disponibles, repriorise les patients dont la patience est critique, sans dépense exceptionnelle.
- **Prudente** : comme Active, avec rotation au-delà de 65 de fatigue, réparations payantes des équipements en panne et renfort appelé dès 5 patients en file.

## Fichiers générés

- `docs/balance/resultats-m10.csv` : une ligne par campagne × journée.
- `docs/balance/synthese-m10.md` : ce document.
