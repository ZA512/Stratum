# Stratum — Suivi de stabilisation

## Référence du 14 décembre 2026

Branche isolée `codex/stabilisation` depuis `8128aee`, tête de main vérifiée sur origin avec Rapport. Le checkout initial `a1c6af8`, ses 675 écarts de permissions et ses deux documents non suivis sont conservés. Version déployée inconnue. Le dépôt décrit la publication des images, le moteur Docker local est inaccessible.

Après `npm ci --ignore-scripts` et génération Prisma 7.5.0, Node 26.14, TypeScript avec `--noEmit --incremental false` donne 34 erreurs backend et 54 frontend. Jest en série sans cache sur nodes.service, dashboards.registry, dashboards.service et board-snapshots.service donne 30/37 (29 lors de l'audit, assertion temporelle intermittente). Vitest dashboards et mindmap-layout donne 15/21 avec `NODE_OPTIONS=--no-experimental-webstorage`.

Les tests d'intégration utilisent exclusivement PostgreSQL 16.14 temporaire sur socket privé, schéma synthétique, transport et journal de courrier simulés. Depuis apps/backend, utiliser `STRATUM_TEST_SOCKET=/tmp/... node -r ts-node/register/transpile-only --test test/stabilization.test.cjs` avec une base vierge stratumtest sur le port 54875. Le contrôle TypeScript est exécuté séparément. Aucune intervention sur les données existantes.

## Lot 1 — Protection des données · réalisé et testé sur base synthétique

- C1 retire la transition automatique du backlog, le compteur et la modification des métadonnées à la simple lecture. Les revues et reports continuent. L’ancien délai backlog est ignoré. Une branche avec travail ouvert ne peut être retirée manuellement. Le traitement DONE vérifie les descendants, la version de carte et la désactivation du délai.
- C2 rattache les nouveaux sous-tableaux à la racine personnelle. Pour le stock sans propriétaire, résolution à la lecture par espace, racine, chemin et équipe concordants. Aucun rattrapage en masse. Archives du tableau réservées au propriétaire, placements archivés personnels visibles par leur destinataire uniquement, selon arbitrage.
- C3 réunit les deux restaurations de carte source, contrôle la colonne et le parent, libère les places d’encours, conserve les résultats terminés archivés dans le calcul et écarte les retraits manuels ouverts. Le tiroir affiche la date serveur et prolonge au moins du délai configuré depuis le clic sans raccourcir la date existante.
- Fichiers backend sous src/modules dans boards (board-owner, boards.service), nodes (service, spec, dto/node-detail), dashboards (service et types), teams (service). Frontend dans BoardPageShell, ColumnPanel, ColumnList, types des colonnes et des cartes, MoveCardDialog, TaskDrawer, tsconfig et vitest.config. Aucune migration.
- Avant correction les quatre premiers scénarios de test/stabilization.test.cjs échouaient. Après correction 7/7 dont propriétaire historique, invité et révocation, limite d’encours, parent clos et délai nul. Jest 37/37 après correction des doublures et de l’horodatage. Vitest 22/22 avec une seule installation React et le clic archive de stabilization.test.jsx. TypeScript backend 23, frontend 23.
- Avant livraison, inventorier en lecture seule archives ouvertes, colonnes manquantes, désaccords de propriétaire et branches actives sous parent clos. Les cas non résolus restent à arbitrer individuellement. Une colonne disparue sans destination valide bloque la restauration. Les essais ne couvrent pas encore une session navigateur avec comptes réels. Arrêter les anciens ordonnanceurs lors de la bascule afin d’éviter la poursuite de l’ancienne règle.

## Lot 2 · C4 — Relances

Le test initial confirmait un horodatage de succès malgré un destinataire ignoré. Le traitement réserve désormais un cycle par mise à jour conditionnelle, sérialise les tentatives concurrentes et mémorise les destinataires acceptés. Une sauvegarde de l’intervalle conserve le dernier succès. Les refus explicites et envois ignorés sont repris au plus trois fois au total à une heure minimum d’intervalle. Une issue incertaine ou une interruption laisse un état à contrôler manuellement avant toute reprise. Le succès de la série signifie acceptation par les transports, sans garantie de réception. La sortie du blocage termine ce cycle.

Fichiers dans mail/mail.service, nodes/nodes.service, sa spec et dto/node.dto, types des cartes et TaskDrawer. Avant démarrage des nouveaux serveurs, appliquer la migration additive 20261214010000_blocked_reminder_delivery et régénérer Prisma depuis schema.prisma. Cette colonne JSON nullable isole la réservation des sauvegardes des métadonnées. Test sur 97 cartes synthétiques, 97 conservées avec champ nul. 9/9 scénarios PostgreSQL dont concurrence, rejet partiel, sauvegarde, résolution et transport incertain. 16/16 tests Nodes, 22 diagnostics TypeScript backend hors périmètre. Aucun courrier réel.

## Lot 2 · C5 et E2 — Liste et échéances

Le badge et la Liste utilisent maintenant le même arbre reçu du serveur et les mêmes jours civils locaux. Le raccourci réunit retards et jour sans réécrire les filtres enregistrés. Le retour aux critères précédents est explicite. Affichage du périmètre et du nombre de résultats, remise à zéro locale et partagée, union des dates, priorité au statut Terminé demandé, prise en compte de l’effort, avertissement sur la profondeur de l’historique et nouvelle tentative quand la racine échoue. RACI limité aux responsables et commentaire récent limité à 24 heures. Les placements conservent leur colonne locale. L’ancienne API de résumé réutilise la même sélection côté serveur, avec le fuseau du serveur. L’interface ne dépend plus de son cache.

Fichiers boards.service et test/stabilization.test.cjs, BoardListView, BoardPageShell, due-selection, stabilization.test.jsx, BoardFilterContext, board-filters, board-tree-filtering. Corrections de typage de BoardGanttView, mindmap-types, mindmap-transform et traductions fr. Aucun changement de schéma pour C5.

Reproduction initiale en jsdom sur 8128aee, 1 ligne sur les 3 dues et 0 avec le filtre partagé contradictoire. Après correction les trois titres sont retrouvés, l’échec racine est visible. 25/25 Vitest, 37/37 Jest, 10/10 PostgreSQL. TypeScript frontend 0, backend 22 dans les modules exclus du chantier. Avant livraison vérifier le passage à minuit, les préférences persistantes et les temps de chargement des grands arbres dans le navigateur. Les informations reçues restent tributaires du dernier rafraîchissement du tableau.

## Lot 3 — Notes rapides · réalisé

La liste ne renvoyait plus la note traitée et le nettoyage devenait possible dès huit jours. Le même champ treatedAt porte désormais les deux listes et l’annulation, sans copie ni nouvelle table. Le bouton de traitement se distingue du masquage, l’annulation reste disponible après la dernière note et la liste des notes traitées se rouvre depuis la capture même sans note ouverte. Une note supprimée n’est plus récupérable.

Conformément à l’arbitrage, le client connecté demande le nettoyage automatique au montage puis chaque 24 h, indépendamment du masquage. Le serveur limite l’opération aux notes traitées de cet utilisateur strictement plus anciennes que QUICK_NOTES_RETENTION_DAYS, entier positif en jours (30 par défaut). Le délai est un minimum, une session absente diffère le nettoyage. Déployer le serveur avant le client et vérifier la configuration des instances. Le nouveau délai vaut aussi pour les anciennes notes encore présentes. Aucune purge exécutée.

Fichiers backend quick-notes.service, controller, dto/quick-note, quick-notes.service.spec. Frontend QuickNotesDock, QuickNotesRadar, quick-notes-api, useQuickNotes, stores/quick-notes et quick-notes.test.jsx. Aucune migration. PostgreSQL 11/11, dont réouverture unique à J+8 et refus pour un tiers. Jest 41/41, dont quatre contrôles du prédicat de nettoyage avec suppression simulée. Vitest du panneau 1/1 en plus des 25 précédents, couvrant erreur réseau, annulation et masquage sans nettoyage. TypeScript 0 frontend, 22 backend hors périmètre.

## Lot 4 — Rapport · réalisé

- Avant correction les tests de terme rare et de création imbriquée échouaient. Les créations imbriquées, transitions par case et archivages automatiques DONE produisent maintenant un événement dans leur transaction. Pas de reconstitution des faits passés. La carte porteuse de tableau garde le rattachement historique à son propre tableau. Choisir le sous-arbre pour le bilan global.
- Les événements autorisés sont parcourus par blocs de 500, ordonnés par date et identifiant. Recherche et compteurs portent sur toute la sélection. Seule la page demandée est conservée pour l’affichage. Le curseur doit appartenir à la sélection. Les ancêtres étrangers au propriétaire sont exclus avec leur branche. L’accès à la carte source est distingué de l’accès au tableau. Le contexte précédent est accessible même si la source ne l’est plus.
- Bornes locales pour les jours civils, 24 heures glissantes calculées en millisecondes, recalcul des périodes relatives à la réouverture et à l’actualisation. Dates du rapport figées pendant le parcours des pages. L’historique incomplet est signalé.
- Backend activity.service, activity.controller, dto/activity-report, nodes.service, test/stabilization.test.cjs. Frontend activity-api, BoardPageShell, BoardReportView et report-stabilization.test.jsx. Aucune migration supplémentaire. L’ancienne migration 20260318095500 des identifiants du journal doit être présente.
- PostgreSQL 13/13. 2 003 commentaires parcourus en cinq pages sans doublon avec 2 001 horodatages identiques, mot rare retrouvé, accès tiers refusé, filtre de périmètre et dates invalides testés. 41/41 Jest et 28/28 Vitest, dont liaison de la carte, pagination et heure d’été. TypeScript frontend 0 et backend 22 hors périmètre. Mesurer la latence des longues périodes avant livraison, le total exact exige de parcourir la période à chaque requête. Pas de garantie d’instantané immuable en cas de modifications simultanées du journal ou des droits.

## Vérification croisée des lots 1, 2 et 4

Après arbitrage, la lecture directe d’une carte requiert une session. Le contrôleur transmet l’identité pour les lectures par identifiant, le résumé, le détail et l’activité. Les droits sont vérifiés par espace personnel, placement direct ou hérité actif pour les descendants ouverts, ou appartenance active à une équipe historique. La date de retrait d’un placement personnel est distincte de celle de la source. Le tiroir revalide l’accès à l’ouverture. Adapter les anciens clients anonymes avant la bascule.

La recette supplémentaire a aussi détecté une limite d’encours contournée par la case de clôture et des événements d’archive comptés deux fois. Correction sur ces parcours, sans dédoublonnage du passé. Deux instances distinctes exécutent le test de concurrence des relances. Fichiers nodes.controller, nodes.service, board-owner, boards.service, activity.controller, activity.service, BoardPageShell, TaskDrawerContext et stabilization.test.cjs.

16/16 scénarios d’intégration réussis, dont HTTP Nest sur les routes de lecture, du tiroir et du rapport avec sessions synthétiques (401, 403, 200). Tests étendus aux performances tableaux de bord, paramètres et santé, 46/46 Jest, 28/28 Vitest. TypeScript frontend 0 et backend 22 hors périmètre.

## Lot 1 · Restauration d’une archive sans colonne

L’essai sur une ancienne carte sans colonne et avec un identifiant périmé échouait. Elle apparaît désormais une seule fois dans les archives du backlog ou à défaut de la première colonne, sans réécriture de son origine. Les retraits sans clôture sont signalés. Dans Modifier, le propriétaire choisit explicitement une destination du tableau parent. La restauration refuse un autre tableau, une colonne pleine ou un changement d’origine encore valide. Une incohérence de rattachement ou un tableau sans colonne nécessite toujours un examen individuel.

Fichiers boards.service, nodes.service et sa spec, nodes.controller, dto/node-detail, stabilization.test.cjs, types des cartes, nodes-api, TaskDrawer, BoardPageShell, ColumnPanel et stabilization.test.jsx. Aucun changement de schéma. Les 17 scénarios PostgreSQL passent, y compris les refus HTTP et le retour après restauration. La doublure Jest a été complétée avec le statut de l’équipe historique demandé par le contrôle d’accès. 46/46 Jest, 28/28 Vitest, diagnostics TypeScript inchangés. Dans Chromium, le clic archive, le choix obligatoire et le retour dans la colonne ont été vérifiés avec les services sur base synthétique.

## Lots 1 et 2 · Consultation des placements invités

Le test Chromium à 390 px de large a reproduit une erreur de chargement dans la Liste. Une demande de fil d’Ariane privé recevait un refus légitime après chargement du placement. Le test PostgreSQL a aussi retrouvé le titre privé dans les données du tableau invité. Le serveur signale maintenant le périmètre restreint par `placementsOnly` et affiche « Mes cartes partagées ». Le client ne demande pas les ancêtres pour ce périmètre. Les clés des requêtes de tableaux, racines et chemins distinguent les utilisateurs. Les accès au fil d’Ariane privé restent refusés.

Fichiers boards.service, dto/board-with-nodes, stabilization.test.cjs, boards-api, board-data-provider, BoardListView et stabilization.test.jsx. Nouvelle assertion Vitest sur l’absence de requête privée, contrôle du titre et du refus dans PostgreSQL. Vérification sous Chromium des cartes dues du propriétaire et de l’unique carte autorisée pour l’invité. Pas de migration.

## Lot 3 · Changement de compte

Dans un même navigateur, le test de changement de compte avec conservation du client de requêtes montrait encore la note du premier compte au second. Les clés des notes ouvertes et des suggestions de tableaux incluent maintenant l’utilisateur comme celles des notes traitées. Un changement de compte réinitialise la commande d’annulation. Le test échouait avant correction et passe désormais. Fichiers useQuickNotes, QuickNotesDock et quick-notes.test.jsx. Aucune migration supplémentaire.

## Bilan de la branche et opérations avant déploiement

Les quatre lots ont été implémentés. La validation locale porte sur les parcours autorisés. Tests du 14 décembre en fuseau Europe/Paris, sur base temporaire, sans courrier réel, purge ni intervention en production.

| Contrôle | Résultat |
| --- | --- |
| Jest en série sans cache, huit suites du périmètre | 46/46 |
| Vitest, huit fichiers du périmètre | 30/30 |
| PostgreSQL et HTTP Nest, test/stabilization.test.cjs | 17/17 |
| Chromium, composants isolés sur données synthétiques | 6/6 |
| TypeScript frontend | 54 diagnostics initiaux, 0 restant |
| TypeScript backend | 34 diagnostics initiaux, 22 préexistants dans deux fichiers hors périmètre |

Chromium a exercé la Liste propriétaire et invité, la pagination du Rapport et le lien source, le traitement puis la réouverture d’une note, l’ouverture d’une archive et sa restauration explicite. Le banc temporaire raccorde les composants aux services de test par interception réseau avec contexte de session simulé. Le nettoyage est simulé. Ces essais ne couvrent pas la connexion réelle, la navigation complète de Next.js ou le rendu final des styles. Les tests de non-régression durables sont dans les suites du dépôt.

1. Identifier la version servie et les migrations présentes. Le contrôle TypeScript complet du backend échoue encore. Résoudre séparément les 22 diagnostics hors périmètre avant de valider la compilation stricte de livraison. Aucun contrôle désactivé.
2. Sur un environnement de recette isolé avec transport simulé, vérifier le schéma historique du Rapport, régénérer le client Prisma et éprouver la migration additive `20261214010000_blocked_reminder_delivery` avant mise en service. Prévoir une sauvegarde et vérifier les volumes avant et après. Examiner les anomalies historiques en lecture seule. Pas de correction automatique du stock.
3. Vérifier les sessions des anciens clients, la révocation en cours de navigation et le retour aux filtres mémorisés dans l’application complète. Mesurer les temps de réponse des grands arbres et des rapports longs. Contrôler le changement de jour et les périodes relatives. Les événements jamais enregistrés restent absents.
4. Lors d’une bascule autorisée, arrêter les anciens ordonnanceurs, vérifier le délai `QUICK_NOTES_RETENTION_DAYS` sur toutes les instances, appliquer les migrations requises avant le nouveau backend puis mettre à jour le frontend. Vérifier les relances incertaines avant toute reprise manuelle. L’acceptation par le transport ne prouve pas la réception. Aucun déploiement effectué.
