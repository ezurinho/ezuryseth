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
// Test names and comments are read by contributors, so they follow the same
// rule. These verbs are Spanish but carry no accent.
const TEST_STRONG = new Set([
  ...STRONG,
  'abre', 'activa', 'actualiza', 'añade', 'aplica', 'archiva', 'audita', 'avisa',
  'bloquea', 'borra', 'calcula', 'cierra', 'compara', 'conserva', 'controla',
  'crea', 'cuando', 'debe', 'detecta', 'devuelve', 'distingue', 'ejecuta',
  'elige', 'elimina', 'empieza', 'escribe', 'excluye', 'exige', 'falla', 'fusiona',
  'guarda', 'lanza', 'lee', 'libera', 'limpia', 'mantiene', 'muestra', 'omite',
  'parsea', 'penaliza', 'preserva', 'pretende', 'prueba', 'puntúa', 'rechaza',
  'reinicia', 'repara', 'restaura', 'serializa', 'tolera', 'toca', 'usa',
]);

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

function testFiles(root) {
  const folder = path.join(root, 'test');
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder)
    .filter((name) => name.endsWith('.js'))
    // This test holds Spanish samples: it is the one test file that must not be
    // read by its own gate.
    .filter((name) => name !== 'english-gate.test.js')
    .map((name) => path.join('test', name));
}

function testCopy(root) {
  const failures = [];
  for (const relative of testFiles(root)) {
    const source = fs.readFileSync(path.join(root, relative), 'utf8');
    const titles = source.matchAll(/test\(\s*(['"])([\s\S]*?)\1/g);
    for (const match of titles) {
      const text = match[2];
      const line = source.slice(0, match.index).split('\n').length;
      const words = new Set((text.toLowerCase().match(/[a-záéíóúüñ]+/g) || [])
        .filter((word) => TEST_STRONG.has(word)));
      if (!words.size && !ACCENTS.test(text)) continue;
      const hits = [...words];
      if (ACCENTS.test(text)) hits.unshift('accented text');
      failures.push(`${relative}:${line}: Spanish test title ${hits.join(', ')}: ${text.trim().slice(0, 100)}`);
    }
    source.split('\n').forEach((line, index) => {
      const mark = line.indexOf('//');
      if (mark === -1) return;
      const text = line.slice(mark + 2);
      if (!text.trim() || text.startsWith('http:') || text.startsWith('https:')) return;
      const words = new Set((text.toLowerCase().match(/[a-záéíóúüñ]+/g) || [])
        .filter((word) => TEST_STRONG.has(word)));
      if (!words.size && !ACCENTS.test(text)) return;
      const hits = [...words];
      if (ACCENTS.test(text)) hits.unshift('accented text');
      failures.push(`${relative}:${index + 1}: Spanish test comment ${hits.join(', ')}: ${text.trim().slice(0, 100)}`);
    });
  }
  return failures;
}

function check(root = ROOT) {
  const failures = [...testCopy(root)];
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
  console.log(`English copy check: ${targets(root).length + testFiles(root).length} file(s) clean`);
  return 0;
}

if (require.main === module) {
  process.exit(main(process.argv.slice(2)));
}

module.exports = { check, targets };
