# ADR-0002 — Stack : Next.js + React + Canvas 2D, sans backend

- **Statut** : accepté
- **Date** : 2026-12-01
- **Décideurs** : QASSI, HACHIM

## Contexte

Le sujet impose :

- une **webapp dockerisée** ;
- un frontend **exclusivement** réalisé avec un framework JavaScript (Next.js, Angular, Vue.js) ;
- une vue **2D de dessus** suggérée ;
- une représentation fidèle du domaine, la sophistication graphique étant secondaire ;
- un rendu avant le 28 décembre 2026, à deux.

Il faut donc une stack qui maximise la vitesse de développement, la testabilité et la lisibilité du code,
sans introduire de complexité d'infrastructure.

## Décision

| Élément | Choix |
|---|---|
| Framework | **Next.js** (App Router) |
| Langage | **TypeScript strict** |
| UI | **React** |
| Rendu 2D | **Canvas 2D** natif, un seul `<canvas>` + couche DOM pour le HUD |
| État applicatif | **Zustand**, un magasin unique côté `engine` |
| Tests | **Vitest** (domaine) + **Playwright** (parcours) |
| Persistance | `localStorage` (état sérialisé + graine) |
| Backend | **aucun** |
| Déploiement | Docker, image Next.js `standalone` |

## Justification

1. **Next.js est explicitement autorisé** et bénéficie du meilleur support des assistants de code :
   moins d'hallucinations d'API, plus de patterns connus. C'est un critère réel dans un projet
   de co-développement humain–IA.
2. **Canvas 2D natif** suffit largement pour une grille, des sprites et des déplacements. Phaser ou PixiJS
   apporteraient une API supplémentaire à apprendre et à faire halluciner par l'IA, pour un gain visuel
   marginal — alors que la consigne privilégie la fidélité du modèle.
3. **Aucun backend** : la simulation est déterministe et locale. Supprimer le réseau supprime une classe
   entière de bugs, de latence et de complexité de déploiement. La dockerisation se réduit à une image.
4. **Zustand** : magasin minimal, sans boilerplate, qui laisse le domaine pur et testable en headless.
5. **Vitest** permet de tester `src/domain/` sans navigateur ni DOM — condition du test de déterminisme
   et du simulateur batch d'équilibrage.

## Alternatives écartées

| Alternative | Raison du rejet |
|---|---|
| Vue 3 + Nuxt | bon choix, mais écosystème d'assistance IA moins dense que React |
| Angular | structure forte mais boilerplate élevé pour 27 jours à deux |
| Phaser / PixiJS | dépendance lourde, API à maîtriser, gain faible au regard de la consigne |
| Backend Node + base de données | aucun besoin fonctionnel ; coût de déploiement et de sécurité inutile |
| Rendu DOM pur (divs) | correct pour un prototype, mais coûteux en performance dès quelques dizaines de patients animés |

## Conséquences

**Positives**

- Déploiement trivial : `docker compose up --build`.
- Le domaine est testable sans navigateur, donc l'équilibrage est mesurable.
- Une seule dépendance d'état, peu de surface d'erreur.

**Négatives / coûts**

- Canvas 2D impose d'écrire le rendu, le picking (clic sur un sprite) et les animations à la main.
- Sans backend, pas de sauvegarde multi-appareils (acceptable : hors périmètre).
- Next.js apporte du rendu serveur inutile ici ; on l'utilise en mode client pour l'écran de jeu.

**Réversibilité** : le domaine est indépendant du framework. Changer d'UI n'impacterait que `src/ui/` et
`src/app/`.
