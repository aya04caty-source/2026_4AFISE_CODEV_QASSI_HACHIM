# ADR-0008 — Campagne de cinq journées, échecs, rejeu et sauvegarde locale

- **Statut** : accepté (vérification M10 — PR #42)
- **Date** : 2026-12-21
- **Décideurs** : QASSI, HACHIM

## Contexte

M9 doit relier cinq journées en campagne (PRD §3), transmettre l’état entre les journées
(trésorerie, fatigue, équipement cassé, réputation), rendre effectifs les quatre états d’échec
(PRD §6.4), calculer la note finale avec bonus de progression (PRD §6.6) et permettre de rejouer une
journée sans casser la règle « seule la première réussite compte ». La pile impose aussi une
sauvegarde `localStorage` (ADR-0002) sans dépendance navigateur dans le domaine (ADR-0003).

## Décision

1. **Campagne comme enveloppe pure de la journée** : `src/domain/systems/campaign.ts` porte un
   `CampaignState` sérialisable qui contient le `DayState` courant, un `checkpoint` du début de
   journée et la progression verrouillée (`history`, compteurs d’échec, statut). `day.ts` reste la
   seule boucle d’une journée ; la campagne se contente de transmettre et d’évaluer.
2. **Transmission entre journées** : `DayCarryOver` transmet la trésorerie, la réputation, la
   fatigue brute par professionnel, la liste des démissionnaires (absents le lendemain) et les
   équipements cassés avec l’indisponibilité restante. Les renforts temporaires et l’état
   ouvert/fermé des salles ne sont pas transmis. Chaque journée reçoit un flux PRNG dérivé par
   `daySeedStride` pour décorréler les arrivées ; la graine affichée reste celle de la campagne.
3. **États d’échec (PRD §6.4)** : configuration typée `campaign.config.ts`.
   - Faillite : trésorerie strictement inférieure à −500 000 centimes (−5 000 €), détectée dès
     qu’elle survient pendant la journée.
   - Effondrement de l’équipe : au moins 2 démissions sur la campagne. Un professionnel de
     l’équipe de base dont la fatigue atteint 80 en fin de journée démissionne et devient absent
     le lendemain.
   - Scandale : taux d’erreurs strictement supérieur à 15 % pendant 2 journées consécutives.
   - Retrait d’agrément : 3 non-conformités majeures cumulées aux contrôles surprise ; la
     troisième est détectée dès le contrôle pendant la journée.
   Priorité d’évaluation : faillite, effondrement, scandale, retrait. Chaque échec porte une
   explication pédagogique exposée dans `Snapshot.campaign.failure`.
4. **Rejeu et première réussite** : `replayDay` restaure le `checkpoint` de la journée.
   - Après un échec ou pendant une tentative, la progression d’avant la journée est restaurée et
     l’échec effacé ; la journée reste rejouable.
   - Après une réussite, un rejeu libre est possible : `lockedDayState` conserve l’état de fin de
     la première réussite, qui seul alimente `history`, la note finale et la transmission vers
     `nextDay`. Les tentatives suivantes n’écrasent jamais la première réussite.
5. **Note finale (PRD §6.6)** : moyenne des IPC des journées réussies, arrondie à 0,1, plus un
   bonus de progression linéaire entre 0 et +5 : `+5` pour une amélioration d’au moins 20 points
   entre le premier et le dernier IPC, `0` en cas de stagnation ou de dégradation. La note est
   plafonnée à 100. Seules les journées réussies entrent dans l’historique.
6. **Contrat (ajouts uniquement)** : `CampaignView`, `CampaignDayView`, `CampaignFailureView`,
   `CampaignStatus`, `CampaignFailureKind`, champ optionnel `Snapshot.campaign`, actions
   `nextDay` et `replayDay`. Aucun renommage ni suppression.
7. **Persistance `localStorage`** : `serializeCampaignState` / `deserializeCampaignState`
   (domaine, avec validation de forme) sérialisent l’état complet. Le moteur reçoit un adaptateur
   `GameStorage` injecté (`store.ts` fournit `localStorage` côté navigateur) et sauvegarde après
   chaque action, avancement ou réinitialisation. La restauration est appelée après le montage
   React pour éviter tout écart d’hydratation ; une sauvegarde corrompue est ignorée au profit
   d’une nouvelle campagne.

## Conséquences

**Positives**

- Une campagne est testable headless (domaine), pilotable par le store et persistante sans backend.
- La règle « seule la première réussite compte » est explicite dans l’état, donc testable et
  visible dans l’interface (`CampaignView.replaying`).
- Les seuils d’échec et la note finale restent dans la configuration typée ; l’équilibrage M10
  peut les ajuster sans toucher au code.

**Négatives / coûts**

- La fatigue est transmise brute sans récupération nocturne : le rythme de démission dépend du
  réglage M10 (`fatigue.idlePerMinute`, `busyPerMinute`, seuil 80).
- Les démissions sont déterministes (seuil de fatigue en fin de journée) plutôt que probabilistes,
  pour rester reproductibles ; un tirage seedé pourra être introduit si l’équilibrage l’exige.
- La sauvegarde a lieu à chaque avancement ; l’état étant petit, le coût est acceptable, mais un
  throttling pourra être ajouté si nécessaire.
- Les ajouts au contrat gelé (`Snapshot.campaign`, `nextDay`, `replayDay`) doivent être relus par
  les deux membres avant fusion.

## Alternatives écartées

| Alternative | Raison du rejet |
|---|---|
| Recomposer une journée à partir du seul `Snapshot` | le Snapshot est une vue de lecture, pas l’état interne sérialisable |
| Rejouer via `engine.reset()` | efface l’historique de campagne et viole « seule la première réussite compte » |
| Conserver le résultat d’un rejeu réussi après une première réussite | permet le *save-scumming* et contredit le PRD §3 |
| Démissions aléatoires | non reproductibles ou dépendantes d’un flux non prévu par ADR-0004 |
| Échec seulement en fin de journée | contredit « la journée ou la campagne s’arrête immédiatement » (PRD §6.4) |
| Persistance dans le domaine | viole la règle de dépendance (ADR-0003) |
