#!/usr/bin/env node
'use strict';

// The gate reads the copy a user or a contributor sees: the repository
// markdown, the workflow files and the tool headers. A Spanish sentence left in
// one of those files ships in English release notes next to it, so the files are
// listed here instead of being trusted to review.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
// Words that are Spanish and not English. Short words that both languages
// share ("no", "con", "son", "era") stay out: they would fire on English copy.
const STRONG = new Set([
  'además', 'ajuste', 'ajustes', 'análisis', 'antes', 'aplicación', 'archivo',
  'archivos', 'aunque', 'aquí', 'cada', 'cambio', 'como', 'cuando', 'cuenta',
  'cuentas', 'datos', 'del', 'desde', 'después', 'ejecución', 'entre', 'equipo',
  'esta', 'estas', 'este', 'esto', 'estos', 'fichero', 'ficheros', 'función',
  'guardar', 'hacer', 'hasta', 'hay', 'instalación', 'los', 'las', 'mientras',
  'muy', 'más', 'nunca', 'número', 'números', 'orden', 'órdenes', 'para',
  'pero', 'porque', 'precio', 'precios', 'proyecto', 'puede', 'pueden', 'página',
  'páginas', 'que', 'resultado', 'resultados', 'según', 'señal', 'señales',
  'siempre', 'sin', 'sobre', 'solo', 'sólo', 'también', 'tanto', 'todos',
  'trabajo', 'una', 'usuario', 'usuarios', 'veces', 'velocidad', 'venta',
  'ventana', 'versión', 'configuración', 'instalacion', 'ejecucion', 'funcion',
]);
const ACCENTS = /[áéíóúüñ¿¡]/i;

function markdown(root) {
  const docs = path.join(root, 'docs');
  if (!fs.existsSync(docs)) return [];
  return fs.readdirSync(docs)
    .filter((name) => name.endsWith('.md'))
    .map((name) => path.join('docs', name));
}

function workflows(root) {
  const folder = path.join(root, '.github', 'workflows');
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder)
    .filter((name) => name.endsWith('.yml') || name.endsWith('.yaml'))
    .map((name) => path.join('.github', 'workflows', name));
}

function tools(root) {
  const folder = path.join(root, 'tools');
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder)
    .filter((name) => name.endsWith('.py') || name.endsWith('.js'))
    // This file holds the Spanish word list: it is the one file that must not
    // be read by itself.
    .filter((name) => !(name === 'check-english.js' && folder === path.join(root, 'tools')))
    .map((name) => path.join('tools', name));
}

function targets(root = ROOT) {
  const files = ['README.md', 'CHANGELOG.md', 'PRIVACY.md', 'SECURITY.md'];
  return [...files, ...markdown(root), ...workflows(root), ...tools(root)]
    .filter((relative) => fs.existsSync(path.join(root, relative)));
}

function check(root = ROOT) {
  const failures = [];
  for (const relative of targets(root)) {
    const lines = fs.readFileSync(path.join(root, relative), 'utf8').split('\n');
    lines.forEach((line, index) => {
      const words = new Set((line.toLowerCase().match(/[a-záéíóúüñ]+/g) || [])
        .filter((word) => STRONG.has(word)));
      const accents = ACCENTS.test(line);
      if (!words.size && !accents) return;
      const hits = [...words];
      if (accents) hits.unshift('accented text');
      failures.push(`${relative}:${index + 1}: Spanish ${hits.join(', ')}: ${line.trim().slice(0, 100)}`);
    });
  }
  return failures;
}

function main(argv) {
  const flag = argv.indexOf('--root');
  const root = flag === -1 ? ROOT : path.resolve(argv[flag + 1] || ROOT);
  const failures = check(root);
  if (failures.length) {
    console.error(`English copy check failed: ${failures.length} finding(s)`);
    failures.slice(0, 40).forEach((finding) => console.error(`  ${finding}`));
    return 1;
  }
  console.log(`English copy check: ${targets(root).length} file(s) clean`);
  return 0;
}

if (require.main === module) {
  process.exit(main(process.argv.slice(2)));
}

module.exports = { check, targets };
