'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { signer, verifier } = require('../tools/signature');

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const pub = publicKey.export({ type: 'spki', format: 'pem' });
const priv = privateKey.export({ type: 'pkcs8', format: 'pem' });
const asar = Buffer.from('contenu de test');

test('signature : valide pour le même fichier et la même version', () => {
  assert.equal(verifier('1.2.3', asar, signer('1.2.3', asar, priv) + '\n', pub), true);
  assert.equal(verifier('1.2.3', asar, signer('1.2.3', asar, priv.replace(/\n/g, '\r\n')), pub), true, 'clé collée depuis Windows');
});

test('signature : refusée si le fichier, la version ou la clé change', () => {
  const sig = signer('1.2.3', asar, priv);
  assert.equal(verifier('1.2.4', asar, sig, pub), false);
  assert.equal(verifier('1.2.3', Buffer.from('contenu modifié'), sig, pub), false);
  assert.equal(verifier('1.2.3', asar, sig), false, 'clé publique officielle');
  assert.equal(verifier('1.2.3', asar, '', pub), false);
  assert.equal(verifier('1.2.3', asar, 'n\'importe quoi', pub), false);
});
