# Politique de signature du code

Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org).

**Statut :** demande en cours auprès du programme open source de la SignPath Foundation. Tant qu'elle n'est pas acceptée, les releases sont publiées **sans signature**.

## Ce qui est signé

- `MesTaches.exe`, l'exécutable Windows de l'application, contenu dans l'archive `MesTaches-<version>-windows-x64.zip` publiée sur la page [Releases](https://github.com/DevAppDec91/Suivi-tache/releases).

Seuls les fichiers compilés à partir du code source de ce dépôt sont signés. Les composants tiers open source embarqués (environnement Electron/Chromium, bibliothèque SheetJS) restent la propriété de leurs auteurs respectifs.

## Compilation

- Les fichiers signés sont compilés **uniquement par GitHub Actions** ([`.github/workflows/release.yml`](.github/workflows/release.yml)), à partir d'un tag `v*` du dépôt public `DevAppDec91/Suivi-tache`.
- Aucun fichier compilé sur un poste personnel n'est soumis à la signature.
- La configuration de l'artefact SignPath est décrite dans [`.signpath/artifact-configuration.xml`](.signpath/artifact-configuration.xml).

## Rôles

| Rôle | Membre | Responsabilité |
|---|---|---|
| Auteur / committer | [@decmike91](https://github.com/decmike91) | Développement, revue de toute contribution avant fusion |
| Relecteur (reviewer) | [@decmike91](https://github.com/decmike91) | Revue des pull requests externes |
| Approbateur (approver) | [@decmike91](https://github.com/decmike91) | Validation manuelle de chaque demande de signature dans SignPath |

Toutes les personnes ayant un rôle utilisent l'authentification multifacteur sur GitHub et sur SignPath. Les contributions externes ne sont intégrées qu'après revue ; seul le code fusionné dans la branche `main` et étiqueté est publié.

## Protection et révocation

Les mainteneurs ne détiennent pas la clé privée : elle reste chez SignPath. En cas de doute sur l'intégrité d'une version signée, la publication et la signature sont suspendues, la release concernée est retirée et SignPath est prévenu.

## Confidentialité

Voir la [politique de confidentialité](PRIVACY.md).
