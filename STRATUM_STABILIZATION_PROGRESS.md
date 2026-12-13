# Stratum — Suivi de stabilisation

## Référence du 14 décembre 2026

Branche isolée `codex/stabilisation` depuis `8128aee`, tête de main vérifiée sur origin avec Rapport. Le checkout initial `a1c6af8`, ses 675 écarts de permissions et ses deux documents non suivis sont conservés. Version déployée inconnue. Le dépôt décrit la publication des images, le moteur Docker local est inaccessible.

Après `npm ci --ignore-scripts` et génération Prisma 7.5.0, Node 26.14, TypeScript avec `--noEmit --incremental false` donne 34 erreurs backend et 54 frontend. Jest en série sans cache sur nodes.service, dashboards.registry, dashboards.service et board-snapshots.service donne 30/37 (29 lors de l'audit, assertion temporelle intermittente). Vitest dashboards et mindmap-layout donne 15/21 avec `NODE_OPTIONS=--no-experimental-webstorage`.

Les tests d'intégration utilisent exclusivement PostgreSQL 16.14 temporaire sur socket privé, schéma synthétique, transport et journal de courrier simulés. Depuis apps/backend, utiliser `STRATUM_TEST_SOCKET=/tmp/... node -r ts-node/register/transpile-only --test test/stabilization.test.cjs` avec une base vierge stratumtest sur le port 54875. Le contrôle TypeScript est exécuté séparément. Aucune intervention sur les données existantes.
