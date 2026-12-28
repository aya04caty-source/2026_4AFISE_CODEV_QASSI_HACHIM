# ADR-0007 — Événements horodatés et réparations payantes

- **Statut** : accepté (vérification M10 — PR #42)
- **Date** : 2026-12-21
- **Décideurs** : QASSI, HACHIM

## Contexte

M8 doit faire des cinq événements du PRD §7 de véritables modifications d'état simulé, combinables,
sans retirer de points directement ni casser le déterminisme (ADR-0003, ADR-0004). Le joueur doit
pouvoir répondre à une panne d'équipement par une réparation payante avec délai, et les journées
J4/J5 doivent tirer des combinaisons reproductibles.

## Décision

1. **Catalogue et calendrier en configuration** : `src/domain/events/events.config.ts` porte les
   cinq définitions (`EventKind` du contrat, `controle_ars` pour « Contrôle surprise »), leurs
   fenêtres horodatées, les réglages chiffrés (multiplicateurs, seuils, coûts) et les combinaisons.
   J1–J3 sont scriptées (retard, vague, panne + contrôle) ; J4 tire une combinaison de 2 événements ;
   J5 une combinaison + un 3e distinct ; au-delà, 2 événements distincts.
2. **Tirage dans le flux PRNG `events`** : `scheduleDayEvents` consomme uniquement le flux nommé
   `events` (ADR-0004), sérialisé dans `DayState.random.events`. Même graine + mêmes actions ⇒
   même planning, mêmes effets.
3. **Effets** :
   - *Vague de grippe* : `arrivalRate ×2,5` pendant 3 h, `+5 min` sur les consultations,
     pénalité de satisfaction d'attente ×1,5, perte de réputation par minute dès que la salle
     d'attente est saturée (`isSaturated` : occupants = capacité, seul état atteignable puisque
     la capacité est un invariant).
   - *Panne ECG* : `ecg-1` passe non opérationnel avec remise en service automatique à
     `startTick + 240 min` ; les patients dont l'équipement requis est l'ECG ne peuvent pas être
     affectés. « Réparer » coûte 200 € (recalibré par l’ADR-0009) et ramène la remise en service à
     30 min ; une réparation
     déjà au moins aussi rapide est refusée.
   - *Médecin en retard* : Dr Martin indisponible 90 min au démarrage.
   - *Contrôle surprise* : évalue rétroactivement le journal filtré sur les 4 h précédentes,
     l'attente maximale, l'occupation de la salle d'attente et le taux d'abandon ; il en résulte une
     note de conformité et un delta de réputation (— donc les arrivées futures —), jamais un retrait
     direct d'IPC.
   - *Patient mystère* : injecte un patient atypique (examen avec analyseur biologique, chronique,
     priorité 1) qui suit le circuit normal accueil → file → technicien/laboratoire → facturation.
4. **Journal et transparence** : chaque déclenchement, réparation et fin d'événement est tracé dans
   `DayState.log` ; les événements actifs et l'état des équipements sont projetés dans `Snapshot`
   sans modifier le contrat gelé.

## Conséquences

**Positives**

- Tous les seuils restent dans des fichiers de configuration typés ; les fonctions d'événements sont
  pures et testables sans interface.
- Les combinaisons sont reproductibles et couvertes par les tests, ce qui rend l'équilibrage M10
  mesurable.
- La réparation est un arbitrage réel (coût immédiat vs disponibilité) et l'interface peut afficher
  l'état des équipements.

**Négatives / coûts**

- Le contrôle surprise s'appuie sur l'attente maximale depuis l'ouverture ; il coïncide avec la
  fenêtre de 4 h car il se déclenche à 12:00. Une fenêtre glissante réelle demanderait un historique
  d'attente par tick, à introduire si un contrôle plus tardif apparaît.
- `+5 min` s'applique à toutes les consultations faute de motif « respiratoire » dans le modèle
  organisationnel (aucun diagnostic n'est représenté).
- La réparation payante accélère une échéance existante mais ne peut pas être cumulée au-delà.

## Alternatives écartées

| Alternative | Raison du rejet |
|---|---|
| Retirer directement des points d'IPC | interdit par le PRD §7, ne montre pas la chaîne causale |
| Tirage avec `Math.random()` | viole le déterminisme (ADR-0003) |
| Réparation immédiate (M7) | supprime le coût différé prévu par le PRD §5 |
| Panne sans remise en service automatique | bloque la fin de journée si le joueur ne paie pas, sans réponse de repli |
| Contrôle instantané sur l'état courant | contredit le caractère rétrospectif du PRD §7.1 |
