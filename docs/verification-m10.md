# Vérification finale M10 — issue #42

**Date :** 22 décembre 2026
**Environnement :** Windows, Node.js v26.15.0, npm 11.21.3, Docker 29.10.1, Docker Compose v5.8.1,
Playwright 1.66.1 (Microsoft Edge/Chromium headless), ffmpeg 4.1.0 pour la vidéo.
**Périmètre :** `develop` (`c96d262`, PR #43 fusionnée) + branche d'équilibrage `feat/balance-m10`
(PR #44, `29ddd2f`) + livrables des PR #45 (rapport) et #46 (vidéo).

## 1. État des lots M10

| Issue | Branche / PR | État | Contenu vérifié |
|---|---|---|---|
| #38 Équilibrage | `feat/balance-m10` / PR #44 (`29ddd2f`) | ouverte, en attente de revue croisée | harnais `npm run balance`, CSV/synthèse, corrections KPI/score, ADR-0009 accepté |
| #39 Docker & CI | `chore/infra-m10-docker` / PR #43 | **fusionnée** (`c96d262`) | Dockerfile standalone, healthcheck, `docker-compose.yml`, CI |
| #40 Rapport | `docs/m10-rapport` / PR #45 (`45ca603`) | ouverte, CI verte, en attente de revue croisée | `rapport/rapport-m10.pdf` (2 pages A4), source HTML, prompt |
| #41 Vidéo | `docs/m10-video` / PR #46 (`3855ae0`) | ouverte, CI verte, en attente de revue croisée | MP4 1 min 49 s, sous-titres SRT, description, prompt |
| #42 Vérification | `docs/m10-verification` / cette PR | à relire | ce document, README, ADR-0007/0008, prompt |

Correctifs ouverts par cette vérification : **#47** (titres et badges manquants, PRD §8.2) et
**#48** (rafraîchissement éventuel de la vidéo après fusion de #44).

## 2. Commandes exécutées et résultats

| Commande | Référence | Résultat |
|---|---|---|
| `npm run lint` | `develop` `c96d262` et `feat/balance-m10` `29ddd2f` | **OK** (0 erreur) |
| `npm run typecheck` | idem | **OK** |
| `npm run test` | `develop` `c96d262` | **OK** — 253 tests / 20 fichiers |
| `npm run test` | `feat/balance-m10` `29ddd2f` | **OK** — 260 tests / 21 fichiers (dont 5 du harnais) |
| `npm run build` | idem | **OK** — route `/` 24,6 kB, First Load JS 127 kB, 4 pages statiques |
| `npm run test:e2e` | idem | **OK** — 4 parcours Playwright passés (~27 s) : campagne J1→J2 + sauvegarde, rejeu libre, journée complète, panne ECG J3 + réparation payante |
| `npm run balance` | `feat/balance-m10` `29ddd2f` | **OK** — 20 graines × 3 stratégies × J1→J5 ; CSV 301 lignes (en-tête + 300) ; SHA-256 CSV `7BCCFA854AECE65912E31CFB1DD3757564E5CA76392AF3AB86440331B6B91ADB`, synthèse `B529BF10646C1EFC3254394D8F61EC0168644B3B9589EB6D2CBF756E325C1C19` — identiques aux empreintes de #38 |
| `docker compose up --build -d --wait` | `docs/m10-verification` (code `develop`) | **OK** — image `clinique-sous-pression:latest` construite, conteneur `Healthy` |
| `curl.exe -s -o NUL -w "HTTP %{http_code} - %{size_download} octets" http://127.0.0.1:3000/` | conteneur | **HTTP 200 - 11343 octets** |
| `docker compose exec -T web id -u` / `whoami` | conteneur | **1001** / **nextjs** |
| `docker inspect` | conteneur | `health=healthy user=nextjs image=clinique-sous-pression:latest` |
| `docker compose down` | conteneur | **OK** — conteneur et réseau supprimés |
| CI GitHub Actions | PR #45 et #46 | **SUCCESS** ; PR #44 relancée après le commit ADR-0009 |

Les parcours Playwright sont exécutés avec Edge headless sur Windows (configuration
`playwright.config.ts`) et Chromium en CI Linux.

## 3. PRD §11.2 — version finale, critère par critère

| Critère (§11.2) | Preuve | Verdict |
|---|---|---|
| Campagne de 5 journées avec transmission d'état | `tests/unit/systems/campaign.test.ts` (23 tests), `e2e/campaign.spec.ts` (2 parcours), vidéo scènes 3 et 7 | ✅ conforme |
| Les 5 événements et leurs combinaisons | `src/domain/events/events.config.ts` : `vague_grippe`, `panne_equipement`, `retard_medecin`, `controle_ars`, `patient_mystere` ; `tests/unit/events/events.test.ts` (7) et `tests/unit/systems/day-events.test.ts` (12) ; `e2e/mvp.spec.ts` (panne ECG) | ✅ conforme |
| Les 5 titres + titre d'échec | Mécanique présente (`TITLE_CONFIG`, 5 titres + `journee_noire`, 4 états d'échec avec titre `Journée noire`). **Mais** l'attribution n'utilise pas d'écart au profil de référence : `coordination` dérive de `kpis.occupancy` (salle d'attente en fin de journée) et `resilience` de `avgWaitMinutes`. Sur 300 journées simulées : `chef_orchestre` 200/200 pour Active et Prudente, 0 pour les 4 autres titres ; Passive : 100 `Journée noire`. L'écran de campagne n'affiche que les titres obtenus, pas les badges manquants (§8.2). | ⚠️ **écart PRD §8.2 — correctif #47** |
| Pénalités et états d'échec effectifs | 4 états dans `contracts` ; `detectCampaignFailure` testé (faillite, effondrement d'équipe, scandale, retrait d'agrément) ; effectifs dans `npm run balance` (5 retraits passifs, 2 effondrements actifs, 1 retrait prudent) ; écran `campaign-failure` + rejeu ; vidéo scène 8. (Le chemin d'échec n'est pas couvert par un e2e dédié, voir §5.) | ✅ conforme |
| Test d'équilibrage : aucune stratégie ne domine, passive clairement perdante | `npm run balance` (tableau ci-dessous), `docs/balance/synthese-m10.md`, `docs/balance/resultats-m10.csv`, ADR-0009, tests `balance.test.ts` | ✅ conforme |
| Dockerisation et démarrage en une commande | `docker compose up --build -d --wait`, HTTP 200, UID 1001, CI job `docker` | ✅ conforme |
| Rapport PDF (2–3 pages) | PR #45 : `rapport/rapport-m10.pdf`, 2 pages A4, 105 705 octets ; source HTML versionnée ; prompt `M10-rapport.md` | ✅ livré — en attente de revue/merge |
| Vidéo de démonstration (90–120 s) | PR #46 : 109,4 s, 1280×720, H.264/AAC, sous-titres FR + voix off, 10 scènes, 4 435 396 octets ; vérification dans `docs/prompts/M10-video.md` | ✅ livré — en attente de revue/merge |

### Résultats d'équilibrage (20 graines, J1→J5)

| Stratégie | Échecs | IPC moyen | Accès | Qualité | Satisfaction | Viabilité | Bien-être |
|---|---:|---:|---:|---:|---:|---:|---:|
| Passive | 5 retraits d'agrément | 16,6 | 0,0 | 0,0 | 0,0 | 65,0 | **97,6** |
| Active | 2 effondrements d'équipe | 82,8 | 85,1 | 74,8 | 84,0 | **87,3** | 90,2 |
| Prudente | 1 retrait d'agrément | **83,7** | **88,7** | **76,4** | **86,0** | 80,1 | 93,1 |

- **Passive clairement perdante** : 16,6 contre 82,8 / 83,7, 0 patient vu, 35,3 abandons/jour, 3 piliers à 0.
- **Aucune domination sur les piliers** : Prudente mène Accès/Qualité/Satisfaction, Active la Viabilité,
  Passive le Bien-être.
- **Leviers payants** : réparation 200 €, renfort 500 €, fatigue accrue (`busyPerMinute = 0,063`),
  paliers de viabilité recalibrés (ADR-0009) — aucun levier n'est gratuit.

## 4. PRD §11.3 — critère de qualité du score

> « Une stratégie unique ne doit pas permettre d'atteindre le meilleur IPC sur toutes les journées. »

IPC moyen par journée (même simulation) :

| Stratégie | J1 | J2 | J3 | J4 | J5 |
|---|---:|---:|---:|---:|---:|
| Passive | 16,7 | 16,7 | 16,6 | 16,5 | 16,4 |
| Active | **90,5** | **82,8** | 81,4 | 84,3 | 75,4 |
| Prudente | **90,5** | 81,7 | **83,3** | **84,6** | **78,7** |

**Verdict : conforme.** Aucune stratégie n'est seule en tête sur les 5 journées : J1 est à égalité
Active/Prudente, J2 est gagnée par Active, J3 à J5 par Prudente. La marge globale reste resserrée
(83,7 contre 82,8), ce qui est signalé dans l'ADR-0009 comme point de vigilance pour un réglage futur
(coût des renforts, difficulté J4–J5). La stratégie passive est perdante sur toutes les journées.

## 5. Écarts, réserves et correctifs

| # | Écart / réserve | Gravité | Action |
|---|---|---|---|
| É1 | **Titres et badges (PRD §8.2)** : attribution quasi mono-titre (`chef_orchestre`), absence de mesure des temps morts/conflits et du retour à la normale, badges manquants non affichés. | majeure (critère PRD §11.2 partiellement satisfait) | **issue #47** ouverte (`area:domain`, `area:ui`) ; non bloquant pour la démonstration M10 mais à solder |
| É2 | **Cohérence vidéo/rapport après fusion de #44** : la vidéo a été capturée sur `develop` avant l'équilibrage (IPC 41, IPC moyen 37,3, soldes 10 025 €…). #44 modifie KPI, score, coûts et fatigue ; les mêmes graines afficheront d'autres valeurs. La scène 5 a été rendue neutre sur le montant (« un coût · 30 min »). | moyenne (cohérence documentaire) | **issue #48** ouverte : rejouer les captures sur le build final après fusion de #44 et recapturer les scènes 2/4/7/8 si nécessaire |
| É3 | **Revues croisées en attente** : PR #44, #45, #46 non encore approuvées par `@Meryem2720`. | porte de validation | demander la revue ; **ordre de fusion : #44 → #45 → #46 → #42** (le README de #42 pointe vers `docs/balance/`, `rapport/` ; l'ADR-0009 est dans #44) |
| É4 | **e2e échec/rejeu** : le parcours d'échec de campagne n'a pas de test Playwright dédié (couvert par 23 tests domaine + vidéo scène 8). | mineure (amélioration) | recommandation pour une itération ultérieure |
| É5 | **Marge d'équilibrage étroite** : Prudente 83,7 vs Active 82,8 ; titres non rééquilibrés. | mineure (conforme PRD §11.3) | documenté dans l'ADR-0009 ; à surveiller après #44 |

## 6. Documentation et ADR

- **ADR-0007** (événements et réparations) : passage en **accepté** dans cette PR ; le corps est mis à
  jour par #44 (coût de réparation 200 €, ADR-0009).
- **ADR-0008** (campagne, échecs, rejeu) : passage en **accepté** dans cette PR.
- **ADR-0009** (équilibrage M10) : passage en **accepté** dans #44 (commit `29ddd2f`).
- **README** : commande `npm run balance`, section Équilibrage, livrables M10, structure et liens de
  documentation mis à jour.
- **Prompts** : `docs/prompts/M10-equilibrage-livraison.md` (#44), `M10-rapport.md` (#45),
  `M10-video.md` (#46), `M10-verification.md` (cette PR).

## 7. Conclusion — porte de validation M10

Les vérifications automatisées et manuelles passent sur `develop` et sur la branche d'équilibrage :
lint, typecheck, 253/260 tests, build, 4 parcours e2e, équilibrage déterministe conforme au PRD §11.3,
Docker healthy en une commande. Le rapport et la vidéo sont livrés dans #45 et #46 avec CI verte.

La milestone M10 est **prête pour la revue croisée finale** ; elle ne peut être déclarée close que
lorsque les PR #44, #45, #46 puis #42 sont relues et fusionnées dans cet ordre, et que les écarts É1
(#47) et É2 (#48) sont soldés ou formellement acceptés comme dette documentée.
