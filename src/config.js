import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const RULES_PATH = path.join(ROOT, 'config', 'rules.json');
export const BADWORDS_PATH = path.join(ROOT, 'config', 'badwords.txt');
export const SCENARIO_DIR = path.join(ROOT, 'scenarios');

export function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function validateRules(rules) {
  if (!rules || typeof rules !== 'object') throw new Error('rules harus object');
  if (!Array.isArray(rules.gifts)) throw new Error('rules.gifts harus array');
  for (const [i, g] of rules.gifts.entries()) {
    if (!g.match || typeof g.match !== 'object') throw new Error(`gifts[${i}].match wajib ada`);
    if (typeof g.priority !== 'number') throw new Error(`gifts[${i}].priority harus angka`);
  }
  return rules;
}

export function loadRules() {
  return validateRules(readJson(RULES_PATH));
}

export function listScenarios() {
  return fs
    .readdirSync(SCENARIO_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      const s = readJson(path.join(SCENARIO_DIR, f));
      return { id: path.basename(f, '.json'), title: s.title };
    });
}

export function loadScenario(id) {
  if (!/^[\w-]+$/.test(id)) throw new Error('id skenario tidak valid');
  const s = readJson(path.join(SCENARIO_DIR, `${id}.json`));
  for (const key of ['command', 'ticketPrefix', 'npc', 'templates', 'persona']) {
    if (!s[key]) throw new Error(`skenario ${id}: field "${key}" wajib ada`);
  }
  return { ...s, id };
}

// Panggil cb saat file berubah (debounce, karena editor sering nulis 2x).
export function watchFile(target, cb) {
  let timer = null;
  try {
    fs.watch(target, () => {
      clearTimeout(timer);
      timer = setTimeout(cb, 300);
    });
  } catch (err) {
    console.warn(`[config] gagal memantau ${target}: ${err.message}`);
  }
}

// Ambil aturan gift pertama yang cocok.
export function matchGift(rules, gift) {
  const name = (gift.name || '').toLowerCase();
  return (
    rules.gifts.find(({ match }) => {
      if (match.name && match.name.toLowerCase() !== name) return false;
      if (match.minDiamonds != null && gift.diamonds < match.minDiamonds) return false;
      if (match.maxDiamonds != null && gift.diamonds > match.maxDiamonds) return false;
      return true;
    }) || null
  );
}

export function fill(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}

export function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}
