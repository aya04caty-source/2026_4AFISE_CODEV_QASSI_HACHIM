# Vérification finale M10 — issue #42

**Date :** 22 décembre 2026, complétée le 23 décembre 2026 après revue croisée et fusions,
les 24 et 25 décembre 2026 pour le suivi et la clôture des correctifs #47 (domaine et
interface) et #48, puis le 27 décembre 2026 pour la fusion de #52 et la mise à jour du rapport.
**Environnement :** Windows, Node.js v22/v26 selon poste, npm 11, Docker 29.10.1, Docker Compose 5.8.1,
Playwright 1.66.1 (Microsoft Edge/Chromium headless), ffmpeg 4.1.0 pour la vidéo.
**Périmètre :** `develop` après fusions #43 (`c96d262`), #44 (`d65b1d7`), #45 (`abc77d8`),
#46 (`c17ff9c`), #49 (`d0eb431`), #50 (`5577771`), #51 (`cd5ec72`) et #52 (`b1a17b6`).

> **Mise à jour du 28 décembre 2026 — rendu final.** La vidéo finale (1 min 57, voix des deux membres,
> sans sous-titres) est en ligne : <https://drive.google.com/file/d/1PDqJctI8ucLRJiPhS6o8NB-sq7f7RCXe/view?usp=sharing>.
> Le rapport intègre ce lien et une capture du jeu ; les anciens fichiers vidéo locaux ont été retirés du
> dépôt. Les constats ci-dessous restent l'historique de la vérification M10.

## 1. État des lots M10

| Issue | Branche / PR | État | Contenu vérifié |
|---|---|---|---|
| #38 Équilibrage | `feat/balance-m10` / PR #44 | **fusionnée** (`d65b1d7`) | harnais `npm run balance`, CSV/synthèse, corrections KPI/score, ADR-0009 accepté |
| #39 Docker & CI | `chore/infra-m10-docker` / PR #43 | **fusionnée** (`c96d262`) | Dockerfile standalone, healthcheck, `docker-compose.yml`, CI |
| #40 Rapport | `docs/m10-rapport` / PR #45 (`50f107c`) | **fusionnée** (`abc77d8`) | `rapport/rapport-m10.pdf` (2 pages A4, 105 730 octets), source HTML, prompt ; décompte corrigé à 9 ADR |
| #41 Vidéo | `docs/m10-video` / PR #46 (`3855ae0`) | **fusionnée** (`c17ff9c`) | MP4 1 min 49 s, sous-titres SRT, description, prompt ; cohérence post-#44 suivie par #48 |
| #42 Vérification | `docs/m10-verification` / PR #49 | **fusionnée** (`d0eb431`) | ce document, README, ADR-0007/0008, prompt |
| #47 Titres & badges | `feat/domain-titres-badges` / PR #51 (domaine) ; `feat/ui-badges-titres` / PR #52 (interface) | **fusionnée** (`cd5ec72`, `b1a17b6`) ; issue #47 **fermée** | métriques dédiées coordination/résilience/prudence et attribution par écart au profil (ADR-0009 addendum) ; `SidePanel.tsx` : badges obtenus et manquants, e2e campagne |
| #48 Rafraîchissement vidéo | `docs/m10-video-refresh` / PR #50 | **fusionnée** (`5577771`) | captures rejouées post-#44, MP4 109,42 s, 3 683 790 octets, SHA-256 `E0A53F24…A948FF1`, description/prompt mis à jour ; #48 fermée |

Suivi final au 27 décembre 2026 — écarts ouverts par la vérification M10, hors milestone M10 :

- **#47** — **fermée le 27 décembre 2026** après fusion de la PR #52 (`b1a17b6`), relue par
  HACHIM (lint, typecheck, 271 tests, build, 5 parcours e2e, CI 3/3 verte). Partie domaine (PR #51,
  `cd5ec72`) : métriques dédiées, attribution par écart au profil de référence, 271 tests,
  `npm run balance` régénéré. Partie interface (PR #52) : cinq badges nominaux obtenus/manquants
  dans `SidePanel.tsx` (`journee_noire` exclue), styles dédiés, parcours e2e « affiche les badges
  obtenus et manquants au bilan de campagne ».
- **#48** — fermée le 25 décembre 2026 après fusion de la PR #50 (`5577771`) : vidéo v2
  recapturée post-#44, description/storyboard/prompt mis à jour, empreinte SHA-256 consignée.

## 2. Commandes exécutées et résultats

| Commande | Référence | Résultat |
|---|---|---|
| `npm run lint` | `develop` post-fusions (`c17ff9c`) | **OK** (0 erreur) |
| `npm run typecheck` | idem | **OK** |
| `npm run test` | idem | **OK** — 260 tests / 21 fichiers (dont 5 du harnais) |
| `npm run build` | idem | **OK** — route `/` 24,6 kB, First Load JS 127 kB, 4 pages statiques |
| `npm run test:e2e` | idem | **OK** — 4 parcours Playwright passés : campagne J1→J2 + sauvegarde, rejeu libre, journée complète, panne ECG J3 + réparation payante |
| `npm run balance` | idem | **OK** — 20 graines × 3 stratégies × J1→J5 ; CSV 301 lignes (en-tête + 300) ; SHA-256 CSV `7BCCFA854AECE65912E31CFB1DD3757564E5CA76392AF3AB86440331B6B91ADB`, synthèse `B529BF10646C1EFC3254394D8F61EC0168644B3B9589EB6D2CBF756E325C1C19` — identiques aux empreintes de #38 |
| `docker compose up --build -d --wait` | `docs/m10-verification` (code `develop`) et CI job `docker` | **OK** — image `clinique-sous-pression:latest` construite, conteneur `Healthy` |
| `curl.exe -s -o NUL -w "HTTP %{http_code} - %{size_download} octets" http://127.0.0.1:3000/` | conteneur | **HTTP 200 - 11343 octets** |
| `docker compose exec -T web id -u` / `whoami` | conteneur | **1001** / **nextjs** |
| `docker inspect` | conteneur | `health=healthy user=nextjs image=clinique-sous-pression:latest` |
| `docker compose down` | conteneur | **OK** — conteneur et réseau supprimés |
| CI GitHub Actions | PR #44, #45, #46, #49, #50, #51, #52 | **SUCCESS** sur les commits de tête relus |
| `npm run lint`, `typecheck`, `test`, `build` | PR #52 (`feat/ui-badges-titres`, post-#50/#51) | **OK** — 271 tests / 22 fichiers ; route `/` 25,9 kB, First Load JS 129 kB |
| `npm run test:e2e` | PR #52 | **OK** — 5 parcours Playwright passés (dont `affiche les badges obtenus et manquants au bilan de campagne`) |
| `npm run balance` | PR #51 (`cd5ec72`) | **OK** — 2 exécutions successives identiques (CSV `2AA2D8B9…99C9CF`, synthèse `A7B131BD…54A4FFF`), 301 lignes ; IPC, piliers et toutes les colonnes existantes inchangés (0 écart hors `title`) |

Les parcours Playwright sont exécutés avec Edge headless sur Windows (configuration
`playwright.config.ts`) et Chromium en CI Linux.

## 3. PRD §11.2 — version finale, critère par critère

| Critère (§11.2) | Preuve | Verdict |
|---|---|---|
| Campagne de 5 journées avec transmission d'état | `tests/unit/systems/campaign.test.ts` (23 tests), `e2e/campaign.spec.ts` (3 parcours), vidéo scènes 3 et 7 | ✅ conforme |
| Les 5 événements et leurs combinaisons | `src/domain/events/events.config.ts` : `vague_grippe`, `panne_equipement`, `retard_medecin`, `controle_ars`, `patient_mystere` ; `tests/unit/events/events.test.ts` (7) et `tests/unit/systems/day-events.test.ts` (12) ; `e2e/mvp.spec.ts` (panne ECG) | ✅ conforme |
| Les 5 titres + titre d'échec | **Conforme (#47, domaine et interface)**. Domaine (PR #51, `cd5ec72`) : `coordination` = temps morts/conflits de salle mesurés par minute, `resilience` = délai pic → retour à la normale par événement actif, `prudence` = moyenne marge / budget d'urgence / conformité, titre = argmax des écarts au profil de référence (`TITLE_CONFIG.reference`), `journee_noire` prioritaire si IPC < 40. Sur 300 journées : Chef d'orchestre 90, As de l'imprévu 62, Champion des patients 6, Gardien de l'équipe 31, Gestionnaire prudent 11, Journée noire 100 (toutes passives). Interface (PR #52) : `SidePanel.tsx` affiche les cinq badges nominaux en deux groupes **obtenus** (`campaign-earned-titles`) et **manquants** (`campaign-missing-titles`), `journee_noire` exclue des badges ; `e2e/campaign.spec.ts` vérifie après une campagne complète un badge obtenu (`Chef d'orchestre`) et les quatre badges manquants. | ✅ conforme |
| Pénalités et états d'échec effectifs | 4 états dans `contracts` ; `detectCampaignFailure` testé (faillite, effondrement d'équipe, scandale, retrait d'agrément) ; effectifs dans `npm run balance` (5 retraits passifs, 2 effondrements actifs, 1 retrait prudent) ; écran `campaign-failure` + rejeu ; vidéo scène 8. (Le chemin d'échec n'est pas couvert par un e2e dédié, voir §5.) | ✅ conforme |
| Test d'équilibrage : aucune stratégie ne domine, passive clairement perdante | `npm run balance` (tableau ci-dessous), `docs/balance/synthese-m10.md`, `docs/balance/resultats-m10.csv`, ADR-0009, tests `balance.test.ts` | ✅ conforme |
| Dockerisation et démarrage en une commande | `docker compose up --build -d --wait`, HTTP 200, UID 1001, CI job `docker` | ✅ conforme |
| Rapport PDF (2–3 pages) | PR #45 fusionnée, mis à jour le 27 décembre 2026 : `rapport/rapport-m10.pdf`, 3 pages A4, 117 621 octets (9 ADR, contrôles, modélisation, retour critique, lien vidéo à compléter) ; source HTML versionnée ; prompt `M10-rapport.md` | ✅ livré |
| Vidéo de démonstration (90–120 s) | PR #46 fusionnée puis rafraîchie par #48 (PR #50, `5577771`) : 109,42 s, 1280×720, H.264/AAC, sous-titres FR + voix off, 10 scènes, 3 683 790 octets, captures rejouées sur `develop` post-#44 ; vérification dans `docs/prompts/M10-video.md` et `M10-video-refresh.md`. Réserve non bloquante : la scène 7 montre les libellés de titres antérieurs à #47 (chiffres et IPC inchangés ; recapture optionnelle). | ✅ livré |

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
- **Titres (#47, domaine)** : 300 journées réparties sur les 5 titres nominaux + journée noire
  (Chef d'orchestre 90, As de l'imprévu 62, Champion des patients 6, Gardien de l'équipe 31,
  Gestionnaire prudent 11, Journée noire 100). Métriques moyennes : Passive coordination 40,5 /
  résilience 7,6 / prudence 75,1 ; Active 97,8 / 59,1 / 87,2 ; Prudente 94,8 / 64,8 / 80,6.
  IPC, échecs et critères §11.2–11.3 inchangés ; nouvelle empreinte SHA-256 du CSV
  `2AA2D8B90418CD35525AC65ED5EDCBA9C097AACE7D4FEF0DA7FC3B5DBB99C9CF`, synthèse
  `A7B131BD62C85D3065CF1AD7CBD69CD3F8CA0065EB0A65508BAAD9D4B54A4FFF` (déterministe sur deux
  exécutions), 271 tests / 22 fichiers.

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
| É1 | **Titres et badges (PRD §8.2)** : attribution quasi mono-titre (`chef_orchestre`), absence de mesure des temps morts/conflits et du retour à la normale, badges manquants non affichés. | majeure — **résolue** | **issue #47 fermée le 27 décembre 2026** — domaine fusionné (PR #51, `cd5ec72`, addendum ADR-0009, tests, balance) et interface fusionnée (PR #52, `b1a17b6` : badges obtenus et manquants dans `SidePanel.tsx`, styles, e2e) |
| É2 | **Cohérence de la vidéo après fusion de #44** : la vidéo avait été capturée sur `develop` avant l'équilibrage (IPC 41, IPC moyen 37,3, soldes 10 025 €…). #44 modifie KPI, score, coûts et fatigue ; les mêmes graines affichent d'autres valeurs. | moyenne (cohérence documentaire) | **issue #48 fermée** (PR #50 fusionnée en `5577771`, `docs/m10-video-refresh`) : captures rejouées sur le build final post-#44 (J1 53, J2 35, J3 17, J4 41, J5 41 ; IPC moyen 37,3 ; 10 025 € ; conformité 0/100 → réputation 47 ; échec 20261209), vidéo et descriptions mises à jour, hash consigné dans `M10-video-refresh.md`. Réserve non bloquante : libellés de titres de la scène 7 antérieurs à #47 (chiffres et IPC inchangés, recapture optionnelle) |
| É3 | **Revues croisées** : PR #44, #45, #46 approuvées et fusionnées le 23 décembre 2026 par `@Meryem2720` (revue réelle : tests, balance, PDF, MP4, source) ; PR #49 relue avant fusion ; PR #50 et #51 approuvées et fusionnées le 25 décembre 2026 par `@Meryem2720` (revue réelle : `ffprobe` + empreinte du MP4, diff domaine, tests, balance, rebasage de #51 sur #50) ; PR UI #52 approuvée et fusionnée le 27 décembre 2026 par `@aya04caty-source` (revue réelle : diff UI, lint, typecheck, 271 tests, build, 5 e2e). Bilan : 9 PR sur les 21 premières ont été fusionnées sans revue formelle sur GitHub ; #52 a été relue. | porte de validation | franchie — ordre de fusion #44 → #45 → #46 → #42 → #50 → #51 → #52 respecté |
| É4 | **e2e échec/rejeu** : le parcours d'échec de campagne n'a pas de test Playwright dédié (couvert par 23 tests domaine + vidéo scène 8). | mineure (amélioration) | recommandation pour une itération ultérieure |
| É5 | **Marge d'équilibrage étroite** : Prudente 83,7 vs Active 82,8 ; titres rééquilibrés par #47 (domaine). | mineure (conforme PRD §11.3) | documenté dans l'ADR-0009 ; à surveiller pour une itération ultérieure |

## 6. Documentation et ADR

- **ADR-0007** (événements et réparations) : passage en **accepté** dans cette PR ; le corps est mis à
  jour par #44 (coût de réparation 200 €, ADR-0009).
- **ADR-0008** (campagne, échecs, rejeu) : passage en **accepté** dans cette PR.
- **ADR-0009** (équilibrage M10) : passage en **accepté** dans #44 (commit `29ddd2f`).
- **README** : commande `npm run balance`, section Équilibrage, livrables M10, structure et liens de
  documentation mis à jour (doublon de lien `docs/prompts/` retiré en revue croisée).
- **Prompts** : `docs/prompts/M10-equilibrage-livraison.md` (#44), `M10-rapport.md` (#45, complété
  après correction du décompte d'ADR), `M10-video.md` (#46), `M10-verification.md` (cette PR),
  `M10-video-refresh.md` (#48), `M10-titres-badges.md` (#47, complété de la vérification interface),
  `M10-video-voix-reelles.md` (script de remplacement avec voix réelles et procédure de repli, 27 décembre 2026).
- **ADR-0009** : addendum #47 (2026-12-24) sur les métriques dédiées et le profil de référence ;
  conséquences côté interface mises à jour avec la PR #52 (badges obtenus et manquants).

## 7. Conclusion — porte de validation M10

Les vérifications automatisées et manuelles passent sur `develop` après fusions (#44, #45, #46,
#49, #50, #51, #52) : lint, typecheck, 271 tests / 22 fichiers, build, 5 parcours e2e,
`npm run balance` déterministe et conforme au PRD §11.3, Docker healthy en une commande et CI à
3 jobs verte. Le rapport (3 pages A4, mis à jour le 27 décembre 2026) et la vidéo (109,42 s, 720p,
rafraîchie post-#44) sont livrés, relus et fusionnés.

La revue croisée des lots #38, #39, #40, #41 et #42 est franchie. Les écarts É1 (#47) et É2 (#48)
sont soldés : #48 est fermée depuis la fusion de la PR #50 ; #47 est fermée depuis la fusion de la
PR #52 (`b1a17b6`). La milestone M10 est fermée. Point ouvert pour le rendu : remplacer les deux
placeholders `[COLLER LE LIEN ICI]` du rapport par le lien vidéo publié et faire relire à Meryem le
retour critique sur la démarche (et la vidéo à voix réelles si elle est enregistrée).
