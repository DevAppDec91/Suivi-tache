'use strict';
/*
 * Lecture d'un classeur Excel dans un processus séparé (utilityProcess) :
 * un fichier piégé ne peut pas affecter l'application (la bibliothèque SheetJS 0.18 a des failles
 * connues à la lecture), et une lecture trop longue est interrompue.
 */
const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');

function excelSerialToISO(n) {
  const d = XLSX.SSF.parse_date_code(Math.round(n * 1440) / 1440);
  if (!d) return '';
  const p = (x) => String(x).padStart(2, '0');
  const base = `${d.y}-${p(d.m)}-${p(d.d)}`;
  return (d.H || d.M) ? `${base}T${p(d.H)}:${p(d.M)}` : base;
}

function readWorkbook(file) {
  // le résultat ne contient que des données simples (pas d'objets de la bibliothèque)
  const wb = XLSX.read(fs.readFileSync(file), { type: 'buffer', cellDates: false, cellNF: true, raw: true });
  const sheets = wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: false });
    // détection de la ligne d'en-tête : première ligne avec au moins 2 cellules texte
    let hi = rows.findIndex((r) => r.filter((c) => typeof c === 'string' && c.trim()).length >= 2);
    if (hi < 0) hi = 0;
    const headers = (rows[hi] || []).map((h, i) => String(h || '').trim() || `Colonne ${i + 1}`);
    // repérer les cellules au format date pour convertir les numéros de série
    const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
    const dateCols = new Set();
    for (let c = range.s.c; c <= range.e.c; c++) {
      for (let r = range.s.r + hi + 1; r <= Math.min(range.e.r, range.s.r + hi + 30); r++) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        if (cell && cell.t === 'n' && cell.z && XLSX.SSF.is_date(cell.z)) { dateCols.add(c - range.s.c); break; }
      }
    }
    const data = rows.slice(hi + 1).map((r) => {
      const o = {};
      headers.forEach((h, i) => {
        let v = r[i];
        if (typeof v === 'number' && dateCols.has(i)) v = excelSerialToISO(v);
        o[h] = v;
      });
      return o;
    }).filter((o) => Object.values(o).some((v) => String(v).trim() !== ''));
    return { name, headers, rows: data, dateCols: [...dateCols].map((i) => headers[i]) };
  });
  return { file: path.basename(file), sheets };
}


process.parentPort.on('message', (e) => {
  let res;
  try { res = { ok: true, data: JSON.parse(JSON.stringify(readWorkbook(String((e.data || {}).file || '')))) }; } catch (err) { res = { ok: false, error: err.message }; }
  process.parentPort.postMessage(res);
  setTimeout(() => process.exit(0), 50);
});
