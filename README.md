# Clinique sous pression

> Jeu sérieux de simulation et de gestion d'une **maison de santé pluriprofessionnelle**.
> Vous gérez une journée. Les imprévus s'enchaînent. Vous arbitrez.

Projet **4AFISE — Human-AI Co-development** · équipe **QASSI & HACHIM**

---

## Le concept

Une petite maison de santé, une journée, des patients qui arrivent et des événements qui bouleversent
l'organisation. À chaque instant vous décidez : **qui passe en priorité, où affecter le personnel,
comment utiliser les salles**. Accélérer la journée traite plus de patients mais allonge l'attente et
fatigue l'équipe ; garder du temps libre absorbe les imprévus mais réduit le débit.

Il n'y a pas de solution parfaite — c'est précisément le sujet.

**Une partie = une journée. Une campagne = cinq journées liées.**

## Ce que le jeu fait éprouver

L'accès aux soins, la qualité clinique, la satisfaction des patients, la viabilité économique et le
bien-être du personnel sont en **tension permanente**. Toute décision gagne quelque part et coûte ailleurs.

Le jeu **ne pose aucun diagnostic** : il simule des parcours et des arbitrages organisationnels.

## Les cinq piliers du score

| Pilier | Poids | Mesure |
|---|---|---|
| Accès | 20 % | délai de rendez-vous, attente en salle, patients partis sans consultation |
| Qualité | 25 % | erreurs évitables, suivi des pathologies chroniques |
| Satisfaction | 20 % | attente, durée de consultation, continuité |
| Viabilité | 20 % | marge, trésorerie |
| Bien-être | 15 % | charge, heures supplémentaires, fatigue, démissions |

Score final = moyenne pondérée × pénalité de négligence, avec **états d'échec** (faillite, démissions,
scandale, retrait d'agrément).

## Les cinq événements

- **La vague de grippe** — les arrivées explosent, les salles se remplissent.
- **La panne de l'ECG** — les consultations qui en dépendent sont bloquées.
- **Le médecin en retard** — ses patients attendent, il faut redistribuer l'équipe.
- **Le contrôle surprise** — l'inspection ne juge pas l'instant, mais les quatre heures précédentes.
- **Le patient mystère** — un parcours inhabituel à router correctement, sans diagnostic.

Ils se combinent : chaque partie est différente.

## Les titres

En fin de journée, le jeu attribue un titre selon **votre façon de gérer** :

| Titre | Récompense |
|---|---|
| Chef d'orchestre | équipe bien coordonnée |
| As de l'imprévu | crise maîtrisée |
| Champion des patients | attente et satisfaction bien gérées |
| Gardien de l'équipe | personnel préservé |
| Gestionnaire prudent | budget maîtrisé |

Les cinq titres se collectionnent au fil de la campagne.

---

## Démarrage

```bash
npm install
npm run dev          # http://localhost:3000
```

```bash
npm run test         # tests du domaine
npm run build        # build de production
docker compose up --build
```

> Le squelette applicatif est mis en place au milestone **M1**. À ce stade, le dépôt contient le cadrage,
> le modèle de domaine et les contrats.

## Structure

```
.
├── AGENTS.md                 contexte durable du projet (humains + agents)
├── docs/
│   ├── prd.md                spécification produit : règles, score, événements, titres
│   ├── domain-model.md       entités, processus, contraintes, leviers
│   └── adr/                  décisions d'architecture
├── src/
│   └── domain/contracts/     contrat partagé moteur ↔ interface
├── rapport/                  rapport de projet (PDF)
└── .github/                  CODEOWNERS, modèles de PR et d'issue
```

| Couche | Responsable | Règle |
|---|---|---|
| `src/domain/` + `src/engine/` | HACHIM | TypeScript pur, déterministe, sans React |
| `src/ui/` + `src/app/` | QASSI | ne lit que des `Snapshot`, n'émet que des `Action` |

## Documentation

- [`AGENTS.md`](AGENTS.md) — architecture, conventions, règles de co-développement, définition de « terminé »
- [`docs/prd.md`](docs/prd.md) — règles du jeu, système de score, événements
- [`docs/domain-model.md`](docs/domain-model.md) — le domaine simulé
- [`docs/adr/`](docs/adr/) — décisions et justifications

## Équipe

| Membre | Rôle |
|---|---|
| **QASSI** | Interface, rendu 2D, expérience de jeu, Docker |
| **HACHIM** | Modèle de domaine, moteur de simulation, score, tests |

## Calendrier

| Milestone | Échéance | Livrable |
|---|---|---|
| M0 — Cadrage & contrat | 5 déc. 2026 | PRD, modèle de domaine, ADR, contrat gelé |
| M1 — Moteur de simulation | 10 déc. 2026 | simulation headless déterministe |
| M2 — Tranche jouable | 14 déc. 2026 | une journée jouable de bout en bout |
| M3 — Profondeur | 21 déc. 2026 | campagne 5 jours, événements, titres, équilibrage |
| M4 — Livrables | 28 déc. 2026 | version finale, rapport, vidéo |
