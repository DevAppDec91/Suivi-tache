# Mise en place de la signature SignPath

1. Faites la demande sur le portail open source de SignPath Foundation (https://signpath.org), avec le dépôt public `DevAppDec91/Suivi-tache`.
2. Une fois le projet accepté, dans SignPath :
   - installez l'application GitHub SignPath sur le dépôt ;
   - créez la configuration d'artefact à partir de `artifact-configuration.xml` ;
   - créez la politique de signature `release-signing`, avec approbation manuelle.
3. Dans GitHub → Settings → Secrets and variables → Actions :
   - **Secret** `SIGNPATH_API_TOKEN` : jeton API d'un utilisateur CI SignPath ;
   - **Variables** `SIGNPATH_ORGANIZATION_ID`, `SIGNPATH_PROJECT_SLUG` (ex. `suivi-tache`), `SIGNPATH_SIGNING_POLICY_SLUG` (ex. `release-signing`), `SIGNPATH_ARTIFACT_CONFIGURATION_SLUG` (ex. `initial`).
4. Publiez une version : poussez un tag (`git tag v2.4.0 && git push origin v2.4.0`) ou lancez le workflow à la main (Actions → « Build et release » → *Run workflow*, champ `release_tag` = `v2.4.0`). Le workflow attend votre approbation dans le tableau de bord SignPath, puis publie la release signée.

Tant que le secret n'existe pas, le workflow publie des versions non signées.
