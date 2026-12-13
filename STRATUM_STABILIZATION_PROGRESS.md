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
