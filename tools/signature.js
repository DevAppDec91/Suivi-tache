/* Signature de resources/app.asar (Ed25519), avec la même clé que les autres applications (secret GitHub SPRE_SIGN_KEY).
   Signer   : SPRE_SIGN_KEY=... node tools/signature.js signer <app.asar> [fichier.sig]   (ou SPRE_SIGN_KEY_FILE=cle.pem)
   Vérifier : node tools/signature.js verifier <app.asar> [fichier.sig] [version]
   La clé privée ne doit jamais être versionnée. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const APP_NAME = 'suivi-tache';
const CLE_PUBLIQUE = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAMcWgGqI4VezBOLYIa77yb09IXnowcNKQTZjjI4HSUbk=
-----END PUBLIC KEY-----`;

// Contenu signé : nom de l'appli, version et empreinte SHA-256 de app.asar (une signature n'est donc valable que pour Mes Tâches)
const contenu = (version, asar) => Buffer.from(`${APP_NAME}\n${version}\n${crypto.createHash('sha256').update(asar).digest('hex')}`);
const signer = (version, asar, clePrivee) => crypto.sign(null, contenu(version, asar), clePrivee).toString('base64');
function verifier(version, asar, sig, clePublique = CLE_PUBLIQUE) {
  if (!sig) return false;
  try { return crypto.verify(null, contenu(version, asar), clePublique, Buffer.from(String(sig).trim(), 'base64')); } catch { return false; }
}

function main([action, asarPath, sigPath, versionArg]) {
  const echec = (msg, code = 1) => { console.error(msg); process.exit(code); };
  if (!['signer', 'verifier'].includes(action) || !asarPath) echec('Usage : node tools/signature.js signer|verifier <app.asar> [fichier.sig] [version]', 2);
  const version = versionArg || JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).version;
  const fichierSig = sigPath || asarPath + '.sig';
  const asar = fs.readFileSync(asarPath);
  if (action === 'verifier') {
    if (!fs.existsSync(fichierSig) || !verifier(version, asar, fs.readFileSync(fichierSig, 'utf8'))) echec(`Signature absente ou invalide pour app.asar ${version}`);
    console.log(`Signature valide : app.asar ${version}`);
    return;
  }
  const cle = process.env.SPRE_SIGN_KEY || (process.env.SPRE_SIGN_KEY_FILE && fs.readFileSync(process.env.SPRE_SIGN_KEY_FILE, 'utf8'));
  if (!cle) echec('Clé privée absente : définir SPRE_SIGN_KEY ou SPRE_SIGN_KEY_FILE', 2);
  let sig;
  try { sig = signer(version, asar, cle); } catch { echec('SPRE_SIGN_KEY illisible : coller tout le fichier .pem, lignes BEGIN et END comprises'); }
  if (!verifier(version, asar, sig)) echec('SPRE_SIGN_KEY ne correspond pas à la clé publique de tools/signature.js');
  fs.writeFileSync(fichierSig, sig + '\n');
  console.log(`app.asar ${version} signé : ${fichierSig}`);
}

module.exports = { signer, verifier };
if (require.main === module) main(process.argv.slice(2));
