# Signature des versions publiées

Chaque release est signée avec la clé Ed25519 commune aux applications de DevAppDec91.

## Ce qui est signé

- `resources/app.asar`, le code de Mes Tâches. La signature couvre le nom de l'application, le numéro de version et l'empreinte SHA-256 du fichier.
- Elle est fournie dans l'archive (`resources/app.asar.sig`) et à part dans la release (`MesTaches-<version>-app.asar.sig`).
- L'archive zip est accompagnée de son empreinte SHA-256 (`.zip.sha256`).

`MesTaches.exe` n'a **pas** de certificat Windows (Authenticode). Cette signature prouve l'origine du code, mais Windows SmartScreen et les antivirus ne la lisent pas : voir le [guide d'installation](LISEZMOI.md).

## Vérifier une version

Depuis une copie de ce dépôt, avec Node.js :

```bash
node tools/signature.js verifier C:\Outils\MesTaches\resources\app.asar C:\Outils\MesTaches\resources\app.asar.sig 3.4.1
```

## Publier une version signée

1. Le secret GitHub `SPRE_SIGN_KEY` (Settings → Secrets and variables → Actions) contient tout le fichier `.pem` de la clé privée, lignes `BEGIN` et `END` comprises.
2. Mettre à jour `version` dans `package.json` et pousser sur `main`.
3. Actions → « Build et release » → *Run workflow*, champ `release_tag` = `vX.Y.Z` (ou pousser ce tag).

Le workflow signe `app.asar`, contrôle la signature avec la clé publique de `tools/signature.js`, puis publie. **Sans clé, ou avec une mauvaise clé, la release est refusée.**

## Protection de la clé

La clé privée n'est jamais dans le dépôt : elle est conservée dans un coffre de mots de passe et dans le secret GitHub. Si elle est compromise, retirer les releases concernées et remplacer la clé dans toutes les applications qui l'utilisent.
