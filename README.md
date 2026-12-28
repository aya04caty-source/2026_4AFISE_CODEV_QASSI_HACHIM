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

Les cinq titres se collectionnent au fil de la campagne ; le bilan de campagne affiche les badges
obtenus et ceux qui manquent (le titre d'échec « Journée noire » n'est pas un badge).

---

## Démarrage

Prérequis : Node.js 22 (ou Docker pour la livraison).

```bash
npm install
npm run dev          # http://localhost:3000
```

### Vérifications

```bash
npm run lint
npm run typecheck
npm run test         # tests du domaine
npm run build        # build de production
npm run test:e2e     # parcours Playwright
npm run balance      # équilibrage batch 20 graines × 3 stratégies → docs/balance/
```

La CI GitHub Actions (`.github/workflows/ci.yml`) rejoue ces vérifications, les parcours Playwright et le
démarrage Docker sur chaque PR vers `develop` ou `main`.

### Équilibrage

`npm run balance` simule la campagne complète J1→J5 sur 20 graines (pas déterministe) avec trois
stratégies — passive, active, prudente — et écrit :

- [`docs/balance/resultats-m10.csv`](docs/balance/resultats-m10.csv) : une ligne par campagne × journée ;
- [`docs/balance/synthese-m10.md`](docs/balance/synthese-m10.md) : IPC, échecs, piliers, journées et titres.

Résultats de référence (300 journées) : passive **16,6** d'IPC moyen (0 patient vu, 35,3 abandons/jour,
5 retraits d'agrément sur 20), active **82,8** (2 effondrements d'équipe), prudente **83,7**
(1 retrait d'agrément). La passive est clairement perdante ; aucune stratégie ne domine sur tous les
piliers (accès, qualité, satisfaction : prudente ; viabilité : active ; bien-être : passive) ni n'est
en tête sur toutes les journées (J1 à égalité, J2 active, J3–J5 prudente) — critère PRD §11.3 respecté.
Les leviers ne sont pas gratuits : réparation 200 €, renfort 500 €, fatigue accrue (ADR-0009).

### Livraison Docker

```bash
docker compose up --build   # http://localhost:3000
docker compose down         # arrêter la stack
```

L'image de production est une sortie Next.js `standalone`, exécutée par un utilisateur non-root (UID 1001).
Aucune variable d'environnement ni secret n'est requis.

### Livrables M10

- **Rapport de projet** (PDF 3 pages A4) : [`rapport/rapport-m10.pdf`](rapport/rapport-m10.pdf)
  (source : [`rapport/rapport-m10.html`](rapport/rapport-m10.html), capture :
  [`rapport/capture-jeu.png`](rapport/capture-jeu.png)).
- **Vidéo de démonstration** (1 min 57, voix des deux membres, sans sous-titres) :
  <https://drive.google.com/file/d/1PDqJctI8ucLRJiPhS6o8NB-sq7f7RCXe/view?usp=sharing>.
- **Vérification finale M10** (commandes, résultats, PRD §11.2–11.3, écarts) :
  [`docs/verification-m10.md`](docs/verification-m10.md).
- **Équilibrage** : [`docs/balance/synthese-m10.md`](docs/balance/synthese-m10.md),
  [`docs/balance/resultats-m10.csv`](docs/balance/resultats-m10.csv), ADR-0009.

## Structure

```
.
├── AGENTS.md                 contexte durable du projet (humains + agents)
├── docs/
│   ├── prd.md                spécification produit : règles, score, événements, titres
│   ├── domain-model.md       entités, processus, contraintes, leviers
│   ├── verification-m10.md   vérification finale M10 et écarts
│   ├── balance/              CSV et synthèse d'équilibrage (npm run balance)
│   ├── adr/                  décisions d'architecture (ADR-0001 à 0009)
│   └── prompts/              prompts structurés archivés
├── scripts/balance.ts        harnais batch headless (npm run balance)
├── src/
│   ├── domain/               modèle métier pur (contrat dans domain/contracts)
│   ├── engine/               boucle, store Zustand, persistance
│   ├── ui/                   Canvas, HUD, écrans
│   └── app/                  routes Next.js
├── tests/unit/               tests du domaine
├── e2e/                      parcours Playwright
├── Dockerfile                image de production standalone
├── docker-compose.yml        démarrage en une commande
├── .github/
│   ├── CODEOWNERS            propriété du code
│   └── workflows/ci.yml      lint, types, tests, build, e2e, Docker
└── rapport/                  rapport PDF et sa source HTML, capture du jeu
```

| Couche | Responsable | Règle |
|---|---|---|
| `src/domain/` + `src/engine/` | HACHIM | TypeScript pur, déterministe, sans React |
| `src/ui/` + `src/app/` | QASSI | ne lit que des `Snapshot`, n'émet que des `Action` |

## Documentation

- [`AGENTS.md`](AGENTS.md) — architecture, conventions, règles de co-développement, définition de « terminé »
- [`docs/prd.md`](docs/prd.md) — règles du jeu, système de score, événements
- [`docs/domain-model.md`](docs/domain-model.md) — le domaine simulé
- [`docs/adr/`](docs/adr/) — décisions et justifications (ADR-0007, 0008, 0009 acceptés en M10)
- [`docs/verification-m10.md`](docs/verification-m10.md) — vérification finale M10 et écarts tracés
- [`docs/balance/synthese-m10.md`](docs/balance/synthese-m10.md) — synthèse d'équilibrage M10
- [`rapport/rapport-m10.pdf`](rapport/rapport-m10.pdf), [`rapport/rapport-m10.html`](rapport/rapport-m10.html), [`rapport/capture-jeu.png`](rapport/capture-jeu.png) et [vidéo de démonstration](https://drive.google.com/file/d/1PDqJctI8ucLRJiPhS6o8NB-sq7f7RCXe/view?usp=sharing) (1 min 57, voix des deux membres, sans sous-titres) — livrables de projet
- [`docs/prompts/`](docs/prompts/) — prompts structurés et vérifications consignées

## Équipe

| Membre | Rôle |
|---|---|
| **QASSI** | Interface, rendu 2D, expérience de jeu, Docker |
| **HACHIM** | Modèle de domaine, moteur de simulation, score, tests |

## Milestones

Les milestones décrivent le chemin progressif vers le MVP.

### M0 — Cadrage & contrat

- Définir le périmètre de la maison de santé.
- Exclure explicitement le diagnostic, la prescription et les données de santé réelles.
- Produire le PRD, le modèle de domaine et les ADR.
- Définir puis geler le contrat `Snapshot` / `Action`.
- Répartir les responsabilités entre QASSI et HACHIM.

**Livrable :** spécification validée et contrat partagé.

### M1 — Socle technique

- Mettre en place Next.js, React et TypeScript strict.
- Configurer Vitest, ESLint et les scripts de vérification.
- Mettre en place Docker.
- Créer le Canvas, le HUD et un mock temporaire.
- Vérifier le build et la structure des dépendances.

**Livrable :** application démarrable avec une interface mockée.

### M2 — Fondations déterministes

- Implémenter le PRNG seedé.
- Implémenter l'horloge de simulation.
- Implémenter les identifiants déterministes.
- Définir les règles de tick, de durée et d'argent.
- Tester la reproductibilité.

**Livrable :** utilitaires déterministes testés sans navigateur.

### M3 — Entités et invariants du domaine

- Implémenter Patient, Professionnel, Salle, Équipement et Cabinet.
- Implémenter les objets-valeurs `Duree`, `Argent`, `Priorite` et `Score`.
- Vérifier les invariants d'affectation et d'occupation.
- Ajouter les tests unitaires du modèle.

**Livrable :** état de domaine valide et testé.

### M4 — Parcours d'un patient

- Implémenter `arriving → reception → waiting → consulting`.
- Implémenter l'examen, la facturation et le départ.
- Réserver puis libérer les professionnels et les salles.
- Tester les transitions valides et invalides.

**Livrable :** un parcours patient déterministe sans interface.

### M5 — Files et ressources

- Gérer plusieurs patients.
- Ordonner la file par priorité puis ancienneté.
- Faire décroître la patience.
- Gérer les abandons.
- Empêcher le double emploi d'un professionnel.
- Empêcher la sur-occupation d'une salle.
- Ajouter la disponibilité et la fatigue de l'équipe.

**Livrable :** simulation multi-patients sous contraintes.

### M6 — Actions et indicateurs

- Implémenter les actions de priorisation et d'affectation.
- Gérer l'ouverture et la fermeture d'une salle.
- Gérer la réparation d'un équipement.
- Implémenter la fermeture de la journée.
- Calculer les KPI et le premier IPC.
- Exposer l'état via `Snapshot` et les décisions via `Action`.

**Livrable :** moteur contrôlable par actions et observable par snapshot.

### M7 — MVP : une journée jouable

- Démarrer une journée.
- Faire arriver les patients.
- Gérer la file et les affectations.
- Faire avancer le temps.
- Traiter et faire sortir les patients.
- Implémenter l'événement « médecin en retard ».
- Afficher le résultat et l'IPC dans l'interface.

**Critères MVP :** une journée est jouable de bout en bout, les décisions du joueur modifient la
simulation, la graine est rejouable, les tests unitaires et un parcours de bout en bout passent.

### M8 — Événements et équipements

- Ajouter la vague de grippe.
- Ajouter la panne ECG.
- Ajouter le contrôle surprise.
- Ajouter le patient mystère.
- Ajouter les réparations et les combinaisons d'événements.

**Livrable :** les cinq événements modifient réellement l'état simulé.

### M9 — Campagne et échecs

- Relier cinq journées.
- Transmettre trésorerie, fatigue, équipement et réputation.
- Implémenter les états d'échec.
- Implémenter les titres de fin de journée.
- Ajouter la sauvegarde locale.

**Livrable :** campagne complète et rejouable.

### M10 — Équilibrage et livraison

- Exécuter les simulations batch sur plusieurs graines.
- Comparer les stratégies.
- Corriger l'équilibrage et documenter les décisions.
- Vérifier Docker, lint, types, tests et parcours utilisateur.
- Finaliser le rapport et la vidéo.

**Livrable :** version finale démontrable et documentée.

Une milestone n'est considérée terminée que lorsque ses tests, sa documentation et sa revue croisée
sont réalisées.
