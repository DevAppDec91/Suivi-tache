'use strict';
/* Génère le fichier d'aide Windows (.chm) à partir de renderer/help/content.js
   Usage : node tools/build-chm.js <dossier de sortie>   (nécessite chmcmd ou hhc) */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const H = require('../renderer/help/content.js');
const out = path.resolve(process.argv[2] || 'dist-help/chm');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'img'), { recursive: true });

// Les fichiers de sommaire/index CHM doivent être en Windows-1252
const CP1252 = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '–': 0x96, '—': 0x97, 'œ': 0x9c, 'Œ': 0x8c, 'Ÿ': 0x9f };
function cp1252(str) {
  const bytes = [];
  for (const ch of str) {
    const c = ch.codePointAt(0);
    if (c < 0x80 || (c >= 0xa0 && c <= 0xff)) bytes.push(c);
    else if (CP1252[ch]) bytes.push(CP1252[ch]);
    else if (c === 0x2192 || c === 0x203a) bytes.push(0x3e); // → ›
  }
  return Buffer.from(bytes);
}
const plain = (t) => t.replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}\u{FE0F}\u{25A0}-\u{25FF}\u{2300}-\u{23FF}]/gu, '').replace(/\s+/g, ' ').trim();
const escA = (t) => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const css = `body{font-family:"Segoe UI",Tahoma,sans-serif;font-size:10.5pt;line-height:1.55;color:#172033;margin:18px 26px;max-width:900px}
h1{font-size:20pt;font-weight:600;margin:0 0 12px;color:#1d4ed8}h2{font-size:13pt;margin:22px 0 6px;padding-bottom:3px;border-bottom:1px solid #d3dbe8}h3{font-size:11pt;margin:4px 0}
a{color:#1d4ed8}table{border-collapse:collapse;width:100%;margin:8px 0}th,td{border:1px solid #d3dbe8;padding:5px 8px;text-align:left;vertical-align:top}th{background:#eef2f8}
code{background:#f1f5f9;border:1px solid #e2e8f0;border-radius:3px;padding:0 4px;font-family:Consolas,monospace;font-size:9.5pt}
kbd{border:1px solid #cbd5e1;border-bottom-width:2px;border-radius:3px;padding:0 5px;background:#f8fafc;font-family:inherit;font-size:9pt}
img{max-width:100%;border:1px solid #d3dbe8}figure{margin:12px 0}figcaption{font-size:9pt;color:#66748f;font-style:italic}
.tip,.warn{border-left:4px solid #2563eb;background:#eff6ff;padding:6px 10px;margin:10px 0}.warn{border-left-color:#f97316;background:#fff7ed}
.tip:before{content:"Astuce : ";font-weight:bold}.warn:before{content:"Attention : ";font-weight:bold}
.cardh{border:1px solid #d3dbe8;padding:8px 10px;margin:6px 0;background:#f8fafc}.cardh b{display:block}
details{border:1px solid #d3dbe8;padding:6px 10px;margin:6px 0}summary{font-weight:bold}
.crumb{font-size:8.5pt;color:#66748f;margin-bottom:4px}.pn{margin-top:28px;padding-top:8px;border-top:1px solid #d3dbe8;font-size:9pt}.pn .r{float:right}`;
fs.writeFileSync(path.join(out, 'aide.css'), css);

const files = [];
for (const id of H.order) {
  const p = H.byId[id];
  const i = H.order.indexOf(id);
  const prev = H.byId[H.order[i - 1]], next = H.byId[H.order[i + 1]];
  let crumb = ''; let q = p;
  while (q && q.parent) { q = H.byId[q.parent]; crumb = `<a href="${q.id}.html">${q.title}</a> &gt; ` + crumb; }
  // les blocs <details> sont dépliés (non pris en charge par le moteur d'aide)
  const body = H.render(p.html, 'chm', 'img').replace(/<details[^>]*>/g, '<div class="details">').replace(/<\/details>/g, '</div>').replace(/<summary>/g, '<h3>').replace(/<\/summary>/g, '</h3>');
  const html = `<!DOCTYPE html><html lang="fr"><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><meta http-equiv="X-UA-Compatible" content="IE=edge"><title>${escA(plain(p.title))}</title><link rel="stylesheet" href="aide.css"></head>
<body><div class="crumb"><a href="accueil.html">Aide</a> &gt; ${crumb}</div><h1>${p.title}</h1>${body}
<div class="pn">${prev ? `<a href="${prev.id}.html">&laquo; ${prev.title}</a>` : ''}${next ? `<a class="r" href="${next.id}.html">${next.title} &raquo;</a>` : ''}</div></body></html>`;
  fs.writeFileSync(path.join(out, id + '.html'), html, 'utf8');
  files.push(id + '.html');
}
for (const f of fs.readdirSync(path.join(__dirname, '..', 'renderer', 'help', 'img'))) {
  fs.copyFileSync(path.join(__dirname, '..', 'renderer', 'help', 'img', f), path.join(out, 'img', f));
  files.push('img\\' + f);
}
// Sommaire (.hhc)
const tocItems = (parent) => {
  const kids = H.pages.filter((p) => p.parent === parent);
  if (!kids.length) return '';
  return '<UL>\r\n' + kids.map((p) => `<LI><OBJECT type="text/sitemap"><param name="Name" value="${escA(plain(p.title))}"><param name="Local" value="${p.id}.html">${H.pages.some((c) => c.parent === p.id) ? '<param name="ImageNumber" value="1">' : ''}</OBJECT>\r\n${tocItems(p.id)}`).join('') + '</UL>\r\n';
};
fs.writeFileSync(path.join(out, 'sommaire.hhc'), cp1252(`<!DOCTYPE HTML PUBLIC "-//IETF//DTD HTML//EN">\r\n<HTML><HEAD></HEAD><BODY>\r\n<OBJECT type="text/site properties"><param name="Window Styles" value="0x800025"></OBJECT>\r\n${tocItems(null)}</BODY></HTML>\r\n`));
// Index (.hhk)
const idx = {};
for (const p of H.pages) for (const k of [plain(p.title), ...(p.keywords || [])]) { const key = k.charAt(0).toUpperCase() + k.slice(1); (idx[key] = idx[key] || new Set()).add(p.id); }
const keys = Object.keys(idx).sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }));
fs.writeFileSync(path.join(out, 'index.hhk'), cp1252(`<!DOCTYPE HTML PUBLIC "-//IETF//DTD HTML//EN">\r\n<HTML><HEAD></HEAD><BODY>\r\n<UL>\r\n${keys.map((k) => `<LI><OBJECT type="text/sitemap"><param name="Name" value="${escA(k)}">${[...idx[k]].map((id) => `<param name="Name" value="${escA(plain(H.byId[id].title))}"><param name="Local" value="${id}.html">`).join('')}</OBJECT>\r\n`).join('')}</UL>\r\n</BODY></HTML>\r\n`));
// Projet (.hhp)
const hhp = `[OPTIONS]
Compatibility=1.1 or later
Compiled file=MesTaches-Aide.chm
Contents file=sommaire.hhc
Index file=index.hhk
Default topic=accueil.html
Default Window=main
Display compile progress=No
Full-text search=Yes
Language=0x40c French (France)
Title=Aide de Mes Taches

[WINDOWS]
main="Aide de Mes Tâches","sommaire.hhc","index.hhk","accueil.html","accueil.html",,,,,0x63520,280,0x10384e,[60,40,1180,820],,,,,,,0

[FILES]
${files.join('\r\n')}
`;
fs.writeFileSync(path.join(out, 'MesTaches.hhp'), cp1252(hhp.replace(/\n/g, '\r\n')));
const tool = process.platform === 'win32' ? 'hhc' : 'chmcmd';
try { execFileSync(tool, ['MesTaches.hhp'], { cwd: out, stdio: 'inherit' }); } catch (e) { if (tool !== 'hhc') throw e; }
const chm = path.join(out, 'MesTaches-Aide.chm');
console.log('CHM :', chm, fs.existsSync(chm) ? Math.round(fs.statSync(chm).size / 1024) + ' Ko' : 'ÉCHEC');
