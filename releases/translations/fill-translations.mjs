#!/usr/bin/env node
/**
 * Fill the UNTRANSLATED strings (English placeholders) of a language file — WITHOUT any
 * external translation service, API or password. The translations are written by a human
 * or by the assistant (an LLM) using the language's existing translations and general
 * kanban terminology as the reference; this script only lists what is missing and safely
 * applies the provided translations. It can NEVER overwrite a human translation.
 *
 * Runs conceptually AFTER `merge-translations.mjs`, so by that point every language file
 * holds real human translations (value differs from the English source) plus English
 * placeholders for strings untranslated everywhere (value === the English source, or the
 * key is missing). A string "counts" as translatable here ONLY when it is such a
 * placeholder, so a human translation (value !== English) is never selected and never
 * overwritten. Filled strings stay LOCAL — the pull/merge workflow never pushes
 * translations to Transifex.
 *
 * Usage (run from the repo root):
 *   node releases/translations/fill-translations.mjs --list <lang> [--limit N]
 *       Print, as JSON { key: englishSource, … }, the placeholder strings of <lang> that
 *       still need a translation. Feed this to the translator (LLM/human), then apply the
 *       result with --apply. --limit caps the count for a resumable, chunked workflow.
 *
 *   node releases/translations/fill-translations.mjs --apply <lang> <translations.json>
 *       Read { key: translation, … } from the file and write each into <lang> ONLY where
 *       the key is still a placeholder (value === English source, or missing). A key whose
 *       current value already differs from English (a human translation) is SKIPPED and
 *       reported, so a fill can never clobber a human translation. A translation equal to
 *       the English source, empty, or not a non-empty string is ignored. Preserves the
 *       en.i18n.json key ORDER and the repo's 2-space indent + trailing newline.
 *
 *   node releases/translations/fill-translations.mjs --missing
 *       Print a per-language count of placeholder strings still needing translation
 *       (English + en-* variants are skipped — they are English by design). No writes.
 *
 *   node releases/translations/fill-translations.mjs --status
 *       Where the backlog actually is. Splits the count two ways — strings that HAVE a
 *       translation to give against product names, numbers, symbols and bare
 *       `__placeholders__` that never will, and languages written in a non-Latin script
 *       (where an English string is a foreign alphabet mid-sentence) against Latin-script
 *       ones — then ranks the remaining keys by how many files share each. That ranking
 *       is the work order: one key missing in fifty files is one table, not fifty visits.
 */
import fs from 'node:fs';
import path from 'node:path';
import { translationTokens } from './placeholder-tokens.mjs';

const DATA_DIR = 'imports/i18n/data';
const EN_FILE = path.join(DATA_DIR, 'en.i18n.json');
const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };

const en = readJson(EN_FILE);
if (!en) { console.error(`[fill] cannot read ${EN_FILE}`); process.exit(1); }

/*
 * Write the whole string to stdout before returning, whatever stdout is.
 *
 * fs.writeSync can return a short count on a pipe, so it is looped; EAGAIN is
 * possible when the reader is slow, and is retried rather than dropped. This is
 * the only way to be sure a large payload survives `--list | something`.
 */
function writeAllSync(text) {
  const buf = Buffer.from(text, 'utf8');
  let off = 0;
  while (off < buf.length) {
    try {
      off += fs.writeSync(1, buf, off, buf.length - off);
    } catch (error) {
      if (error.code === 'EAGAIN') continue;   // pipe full; the reader will catch up
      throw error;
    }
  }
}
const enKeys = Object.keys(en);

// A placeholder = key missing, or value equal to the English source.
const isPlaceholder = (j, k) =>
  typeof en[k] === 'string' && (typeof j[k] !== 'string' || j[k] === en[k]);

// English and its regional variants are English by design — never "missing".
const isEnglishVariant = code => /^en([_-].*)?$/.test(code) || code === 'en';

// A loanword can be the correct translation in one locale while another locale
// needs a different word. Keep those exceptions per locale; putting them in the
// source-wide list would hide real work in every language.
const LOCALE_INVARIANTS = {
  // Southern Sotho retains the legends printed on physical keyboard keys.
  st: new Set(Object.entries({
    "blockly-ALT_KEY": "Alt",
    "blockly-BACKSPACE_KEY": "Backspace",
    "blockly-CAPS_LOCK_KEY": "Caps Lock",
    "blockly-COMMAND_KEY": "Command",
    "blockly-CONTEXT_MENU_KEY": "≣ Menu",
    "blockly-CONTROL_KEY": "Control",
    "blockly-END_KEY": "End",
    "blockly-ENTER_KEY": "Enter",
    "blockly-ESCAPE": "Escape",
    "blockly-HOME_KEY": "Home",
    "blockly-INSERT_KEY": "Insert",
    "blockly-OPTION_KEY": "Option",
    "blockly-PAGE_DOWN_KEY": "Page Down",
    "blockly-PAGE_UP_KEY": "Page Up",
    "blockly-PAUSE_KEY": "Pause",
    "blockly-SHIFT_KEY": "Shift",
    "blockly-SPACE_KEY": "Space",
    "blockly-TAB_KEY": "Tab"
}).filter(([key, value]) => en[key] === value).map(([key]) => key)),

  // Hawaiian keeps the legends printed on physical keyboard keys. Match the
  // exact English label so a future change to explanatory prose is not exempt.
  haw: new Set(Object.entries({
    'blockly-ALT_KEY': 'Alt', 'blockly-BACKSPACE_KEY': 'Backspace',
    'blockly-CAPS_LOCK_KEY': 'Caps Lock', 'blockly-COMMAND_KEY': 'Command',
    'blockly-CONTROL_KEY': 'Control', 'blockly-END_KEY': 'End',
    'blockly-ENTER_KEY': 'Enter', 'blockly-ESCAPE': 'Escape',
    'blockly-HOME_KEY': 'Home', 'blockly-INSERT_KEY': 'Insert',
    'blockly-OPTION_KEY': 'Option', 'blockly-PAGE_DOWN_KEY': 'Page Down',
    'blockly-PAGE_UP_KEY': 'Page Up', 'blockly-PAUSE_KEY': 'Pause',
    'blockly-SHIFT_KEY': 'Shift', 'blockly-SPACE_KEY': 'Space',
    'blockly-TAB_KEY': 'Tab',
  }).filter(([key, value]) => en[key] === value).map(([key]) => key)),
  // Native mathematical labels: CLDR Upper Sorbian annotations and the
  // Silesian emoji vocabulary both name these operators plus/minus.
  // Scope by locale, key AND exact source value so later prose is not hidden.
  hsb: new Set(Object.entries({
    'blockly-INPUT_LABEL_NUMBER_MIN': 'minimum',
    'blockly-MATH_ONLIST_OPERATOR_MIN_ARIA': 'minimum',
    'blockly-MATH_ADDITION_SYMBOL_ARIA': 'plus',
    'blockly-MATH_SUBTRACTION_SYMBOL_ARIA': 'minus',
  }).filter(([key, value]) => en[key] === value).map(([key]) => key)),
  szl: new Set(Object.entries({
    'blockly-MATH_ADDITION_SYMBOL_ARIA': 'plus',
    'blockly-MATH_SUBTRACTION_SYMBOL_ARIA': 'minus',
  }).filter(([key, value]) => en[key] === value).map(([key]) => key)),
  // Bislama's native color term is also "red". Exempt only these labels and
  // this exact source value; changed source prose still needs translation.
  bi: new Set(['color-red', 'blockly-COLOUR_RGB_RED'].filter(key => en[key] === 'red')),
  kw: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  as: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  am: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Khmer retains printed key legends, platform names and code/math literals.
  "km": new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  "km_KH": new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  "km-KH": new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),

  // Burmese retains printed key legends, platform names and code/math literals.
  my: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Malagasy retains printed key legends, platform names and math notation.
  mg: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Uyghur: literal keyboard labels, platform names and mathematical notation.
  ug: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Bashkir retains printed key legends, platform names and math notation.
  ba: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Sindhi retains printed key legends, platform names and code/math literals.
  sd: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Kyrgyz retains printed keyboard labels and platform names.
  ky: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-MAC_OS", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Javanese retains printed key names, platform names and code literals.
  jv: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTEXT_MENU_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Tajik retains printed key legends, platform names and code/math literals.
  tg: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Cantonese retains printed key legends, platform names and code/math literals.
  yue_CN: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Kazakh retains printed key legends, platform names and mathematical notation.
  kk: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Malayalam retains physical key legends, platforms and mathematical notation.
  si: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  mr: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  ml: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Punjabi retains physical key legends, platform names and function notation.
  pa: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Pashto retains physical key legends, platform names and inverse-trig notation.
  ps: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Telugu keeps physical key legends, platform names and mathematical code labels.
  'te-IN': new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS", "blockly-LOGIC_NULL"]),
  // Mongolian retains physical key legends, platform names and code notation.
  mn: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Latin retains keyboard legends, brands, code symbols and shared Latin terms.
  la: new Set([...(en.error === 'Error' ? ['error'] : []), ...(en['problems-status-title'] === 'Status' ? ['problems-status-title'] : []), ...(en['migration-progress-status'] === 'Status' ? ['migration-progress-status'] : []), ...(en['accounts-lockout-status'] === 'Status' ? ['accounts-lockout-status'] : []), ...(en['move-progress-resume'] === 'Resume' ? ['move-progress-resume'] : []), ...(en['remove-btn'] === 'Remove' ? ['remove-btn'] : []), ...(en['map-region-asia'] === 'Asia' ? ['map-region-asia'] : []), ...(en['dependency-color'] === 'Color' ? ['dependency-color'] : []), ...(en['allboards.workspace-color'] === 'Color' ? ['allboards.workspace-color'] : []), ...(en['r-remove'] === 'Remove' ? ['r-remove'] : []), ...(en['predicate-selector'] === 'selector' ? ['predicate-selector'] : []), "blockly-ALT_KEY", "blockly-ARIA_TYPE_FIELD_COLOUR", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COLOUR_BLEND_RATIO", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INPUT_LABEL_MATH_DIVISOR", "blockly-INPUT_LABEL_NUMBER_MAX", "blockly-INPUT_LABEL_NUMBER_MIN", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_ADDITION_SYMBOL_ARIA", "blockly-MATH_ONLIST_OPERATOR_MAX_ARIA", "blockly-MATH_ONLIST_OPERATOR_MIN_ARIA", "blockly-MATH_SUBTRACTION_SYMBOL_ARIA", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Haitian Creole retains keyboard legends, OS brands and programming symbols.
  ht: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Uzbek retains physical key legends, OS brands, null and trigonometric symbols.
  "uz": new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  "uz-LA": new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  "uz-UZ": new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  "uz-AR": new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),

  // Hausa retains physical key legends, OS brands and mathematical symbols.
  ha: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Igbo retains physical key legends, OS brands and programming/math symbols.
  ig: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_TAN", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Yoruba retains physical key legends, OS brands and mathematical symbols.
  yo: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Shona retains physical key legends, OS brands and mathematical symbols.
  sn: new Set(["blockly-ALT_KEY", "blockly-BACKSPACE_KEY", "blockly-CAPS_LOCK_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-CONTROL_KEY", "blockly-END_KEY", "blockly-ENTER_KEY", "blockly-ESCAPE", "blockly-HOME_KEY", "blockly-INSERT_KEY", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-OPTION_KEY", "blockly-PAGE_DOWN_KEY", "blockly-PAGE_UP_KEY", "blockly-PAUSE_KEY", "blockly-SHIFT_KEY", "blockly-SPACE_KEY", "blockly-TAB_KEY", "blockly-WINDOWS"]),
  // Romansh shares these words, key legends, brands and mathematical symbols.
  rm: new Set(["problems", "text", "blockly-ALT_KEY", "blockly-CHROME_OS", "blockly-CONTEXT_MENU_KEY", "blockly-INPUT_LABEL_NUMBER_MAX", "blockly-INPUT_LABEL_NUMBER_MIN", "blockly-LINUX", "blockly-LISTS_SORT_TYPE_NUMERIC", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_ADDITION_SYMBOL_ARIA", "blockly-MATH_ONLIST_OPERATOR_MAX_ARIA", "blockly-MATH_ONLIST_OPERATOR_MIN_ARIA", "blockly-MATH_SUBTRACTION_SYMBOL_ARIA", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-WINDOWS"]),
  // Frisian retains brands, key legends, math symbols and list/test/minimum/plus.
  "fy": new Set(["vcs-issues", "blockly-ALT_KEY", "blockly-CHROME_OS", "blockly-CONTEXT_MENU_KEY", "blockly-INPUT_LABEL_NUMBER_MIN", "blockly-LINUX", "blockly-LISTS_CREATE_WITH_CONTAINER_TITLE_ADD", "blockly-LOGIC_TERNARY_CONDITION", "blockly-MAC_OS", "blockly-MATH_ADDITION_SYMBOL_ARIA", "blockly-MATH_ONLIST_OPERATOR_MIN_ARIA", "blockly-WINDOWS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN"]),
  "fy-NL": new Set(["blockly-ALT_KEY", "blockly-CHROME_OS", "blockly-CONTEXT_MENU_KEY", "blockly-INPUT_LABEL_NUMBER_MIN", "blockly-LINUX", "blockly-LISTS_CREATE_WITH_CONTAINER_TITLE_ADD", "blockly-LOGIC_TERNARY_CONDITION", "blockly-MAC_OS", "blockly-MATH_ADDITION_SYMBOL_ARIA", "blockly-MATH_ONLIST_OPERATOR_MIN_ARIA", "blockly-WINDOWS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN"]),
  // Friulian retains brands, Alt, trig symbols and date/increment/numeric/Pause.
  // no, date: the Friulian words, spelled as in English (2026-10-14; they had
  // carried a leftover "Par furlan:" prefix).
  fur: new Set(["no", "date", "custom-field-date", "blockly-PAUSE_KEY", "blockly-ALT_KEY", "blockly-ARIA_TYPE_FIELD_DATE", "blockly-CHROME_OS", "blockly-INPUT_LABEL_LOOP_BY", "blockly-LINUX", "blockly-LISTS_SORT_TYPE_NUMERIC", "blockly-MAC_OS", "blockly-WINDOWS", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN"]),
  // Faroese retains brands, Alt, trig symbols, minus and the imperative set.
  fo: new Set(["bots-send", "blockly-ALT_KEY", "blockly-CHROME_OS", "blockly-LINUX", "blockly-MAC_OS", "blockly-WINDOWS", "blockly-MATH_SUBTRACTION_SYMBOL_ARIA", "blockly-LISTS_SET_INDEX_SET", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN"]),
  // Luxembourgish retains OS brands, math terms, key legends and Scrum loanwords.
  lb: new Set(["blockly-ALT_KEY", "blockly-CHROME_OS", "blockly-LINUX", "blockly-LOGIC_NULL", "blockly-MAC_OS", "blockly-MATH_ADDITION_SYMBOL_ARIA", "blockly-MATH_SUBTRACTION_SYMBOL_ARIA", "blockly-MATH_TRIG_ACOS", "blockly-MATH_TRIG_ASIN", "blockly-MATH_TRIG_ATAN", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-MATH_TRIG_TAN", "blockly-WINDOWS", "board-view-sprints", "scrum-sprints", "scrum-sprint", "scrum-backlog", "scrum-category-backlog"]),
  // Maltese retains the Alt key legend, OS brands and these trig symbols.
  mt: new Set([
    'blockly-ALT_KEY', 'blockly-CHROME_OS', 'blockly-LINUX',
    'blockly-MAC_OS', 'blockly-WINDOWS', 'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN']),
  // Tagalog retains physical key labels, OS brands and short trig symbols.
  tl: new Set([
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY',
    'blockly-CHROME_OS', 'blockly-LINUX', 'blockly-MAC_OS', 'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN']),
  // Swahili retains physical key labels, OS brands and short trig symbols.
  sw: new Set([
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY',
    'blockly-CHROME_OS', 'blockly-LINUX', 'blockly-MAC_OS', 'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN']),
  // Georgian retains physical key labels, OS brands and short trig symbols.
  ka: new Set([
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-TAB_KEY',
    'blockly-CHROME_OS', 'blockly-LINUX', 'blockly-MAC_OS', 'blockly-WINDOWS',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN']),
  // Azerbaijani retains standard key labels, OS brands, trig symbols and Sprint.
  "az": new Set(["blockly-ALT_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-LINUX", "blockly-MAC_OS", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-TAB_KEY", "blockly-WINDOWS", "scrum-sprint"]),
  "az-AZ": new Set(["blockly-ALT_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-LINUX", "blockly-MAC_OS", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-TAB_KEY", "blockly-WINDOWS", "scrum-sprint"]),
  "az-LA": new Set(["blockly-ALT_KEY", "blockly-CHROME_OS", "blockly-COMMAND_KEY", "blockly-LINUX", "blockly-MAC_OS", "blockly-MATH_TRIG_COS", "blockly-MATH_TRIG_SIN", "blockly-TAB_KEY", "blockly-WINDOWS", "scrum-sprint"]),
  // Armenian keeps physical key labels, OS brands and short trig symbols.
  hy: new Set([
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-TAB_KEY',
    'blockly-CHROME_OS', 'blockly-LINUX', 'blockly-MAC_OS', 'blockly-WINDOWS',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN']),
  eo: new Set([
    'blockly-PAUSE_KEY',
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-TAB_KEY',
    'blockly-CHROME_OS', 'blockly-LINUX', 'blockly-MAC_OS', 'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN']),
  csb: new Set([
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-TAB_KEY',
    'blockly-CHROME_OS', 'blockly-LINUX', 'blockly-MAC_OS', 'blockly-WINDOWS',
    'blockly-MATH_ADDITION_SYMBOL_ARIA', 'blockly-MATH_SUBTRACTION_SYMBOL_ARIA',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN']),
  gd: new Set([
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-TAB_KEY',
    'blockly-CHROME_OS', 'blockly-LINUX', 'blockly-MAC_OS', 'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN']),
  'cy': new Set([
    'blockly-ALT_KEY',
    'blockly-COMMAND_KEY',
    'blockly-TAB_KEY',
    'blockly-CHROME_OS',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
  ]),
  'cy-GB': new Set([
    'blockly-ALT_KEY',
    'blockly-COMMAND_KEY',
    'blockly-TAB_KEY',
    'blockly-CHROME_OS',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
  ]),
  eu: new Set([
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-TAB_KEY',
    'blockly-CHROME_OS', 'blockly-LINUX', 'blockly-MAC_OS', 'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN']),
  // Neapolitan retains these printed key legends, product names and math symbols.
  'nap': new Set([
    'move-progress-file',
    'blockly-ALT_KEY',
    'blockly-CHROME_OS',
    'blockly-COMMAND_KEY',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
    'blockly-TAB_KEY',
    'blockly-WINDOWS',
  ]),

  // Asturian retains these printed key legends, product names and math symbols.
  'ast-ES': new Set([
    'blockly-ARIA_TYPE_FIELD_COLOUR',
    'blockly-INPUT_LABEL_MATH_DIVISOR',
    'blockly-CONTROL_KEY',
    'blockly-ALT_KEY',
    'blockly-CHROME_OS',
    'blockly-COMMAND_KEY',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
    'blockly-TAB_KEY',
    'blockly-WINDOWS',
  ]),

  // Aragonese retains these printed key legends, product names and math symbols.
  // 'no': the Aragonese word, spelled as in English (2026-10-14; it had
  // carried a leftover "En aragonés:" prefix).
  'an': new Set(['no', 
    'blockly-ARIA_TYPE_FIELD_COLOUR',
    'blockly-INPUT_LABEL_MATH_DIVISOR',
    'blockly-CONTROL_KEY',
    'blockly-ALT_KEY',
    'blockly-CHROME_OS',
    'blockly-COMMAND_KEY',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
    'blockly-TAB_KEY',
    'blockly-WINDOWS',
  ]),

  // Sicilian retains these printed key legends, product names and math symbols.
  'scn': new Set([
    'blockly-ALT_KEY',
    'blockly-CHROME_OS',
    'blockly-COMMAND_KEY',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
    'blockly-TAB_KEY',
    'blockly-WINDOWS',
  ]),

  // Sardinian retains these printed key legends, product names and math symbols.
  'sc': new Set([
    'blockly-ALT_KEY',
    'blockly-CHROME_OS',
    'blockly-COMMAND_KEY',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
    'blockly-TAB_KEY',
    'blockly-WINDOWS',
  ]),

  // Corsican retains these printed key legends, product names and math symbols.
  'co': new Set([
    'blockly-OPTION_KEY',
    'blockly-PAGE_DOWN_KEY',
    'blockly-PAGE_UP_KEY',
    'blockly-PAUSE_KEY',
    'blockly-SHIFT_KEY',
    'blockly-SPACE_KEY',

    'blockly-BACKSPACE_KEY',
    'blockly-CAPS_LOCK_KEY',
    'blockly-CONTROL_KEY',
    'blockly-END_KEY',
    'blockly-ENTER_KEY',
    'blockly-ESCAPE',
    'blockly-HOME_KEY',
    'blockly-INSERT_KEY',

    'gridfs-storage',
    's3-storage',
    'move-storage-azure',
    'move-storage-gcs',
    'azure-blob-storage',
    'azure-blob-storage-description',
    'gcs-storage',
    'gcs-storage-description',
    'move-storage-collectionfs',
    'move-storage-gridfs',
    'move-storage-s3',
    'move-scope',
    'stats-collectionfs',
    'stats-mongo-files',
    'mongodb-compact',
    'apiReportTitle',
    'api-endpoint',
    'excel-font',
    'map-region-usa',
    'map-region-asia',
    'pomodoro',
    'blockly-ALT_KEY',
    'blockly-CHROME_OS',
    'blockly-COMMAND_KEY',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
    'blockly-TAB_KEY',
    'blockly-WINDOWS',
  ]),

  // Irish retains these printed key legends, product names and math symbols.
  'ga': new Set([
    'blockly-ALT_KEY',
    'blockly-CHROME_OS',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
    'blockly-SHIFT_KEY',
    'blockly-WINDOWS',
  ]),

  // Kannada retains printed modifier legends, product names and math symbols.
  'kn': new Set([
    'blockly-ALT_KEY',
    'blockly-COMMAND_KEY',
    'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY',
    'blockly-TAB_KEY',
    'blockly-CHROME_OS',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
  ]),

  // Gujarati retains printed modifier legends, product names and math symbols.
  'gu-IN': new Set([
    'blockly-ALT_KEY',
    'blockly-COMMAND_KEY',
    'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY',
    'blockly-TAB_KEY',
    'blockly-CHROME_OS',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
  ]),
  // Thai retains printed modifier legends, product names and math symbols.
  'th': new Set([
    'blockly-ALT_KEY',
    'blockly-COMMAND_KEY',
    'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY',
    'blockly-TAB_KEY',
    'blockly-CHROME_OS',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
  ]),
  // Urdu retains printed modifier legends, product names and math symbols.
  'ur': new Set([
    'blockly-ALT_KEY',
    'blockly-COMMAND_KEY',
    'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY',
    'blockly-TAB_KEY',
    'blockly-CHROME_OS',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
  ]),
  // Nepali retains printed modifier legends, product names and math symbols.
  'ne': new Set([
    'blockly-ALT_KEY',
    'blockly-COMMAND_KEY',
    'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY',
    'blockly-TAB_KEY',
    'blockly-CHROME_OS',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
  ]),
  // Tamil retains printed modifier legends, product names and math symbols.
  'ta': new Set([
    'blockly-ALT_KEY',
    'blockly-COMMAND_KEY',
    'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY',
    'blockly-TAB_KEY',
    'blockly-CHROME_OS',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
  ]),
  // Bengali retains printed modifier legends, product names and math symbols.
  'bn': new Set([
    'blockly-ALT_KEY',
    'blockly-COMMAND_KEY',
    'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY',
    'blockly-TAB_KEY',
    'blockly-CHROME_OS',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
  ]),
  // Hindi retains printed modifier legends, product names and math symbols.
  'hi': new Set([
    'blockly-ALT_KEY',
    'blockly-COMMAND_KEY',
    'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY',
    'blockly-TAB_KEY',
    'blockly-CHROME_OS',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
  ]),
  'hi-IN': new Set([
    'blockly-ALT_KEY',
    'blockly-COMMAND_KEY',
    'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY',
    'blockly-TAB_KEY',
    'blockly-CHROME_OS',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
  ]),

  // Afrikaans shares begin, item and mathematical terms with English.
  af: new Set([
    'blockly-ALT_KEY',
    'blockly-COMMAND_KEY',
    'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY',
    'blockly-TAB_KEY',
    'blockly-CHROME_OS',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
    'blockly-BLOCK_LABEL_BEGIN_PREFIX',
    'blockly-INPUT_LABEL_NUMBER_MIN',
    'blockly-MATH_ONLIST_OPERATOR_MIN_ARIA',
    'blockly-MATH_ADDITION_SYMBOL_ARIA',
    'blockly-MATH_SUBTRACTION_SYMBOL_ARIA',
    'blockly-VARIABLES_DEFAULT_NAME',
    'blockly-LISTS_CREATE_WITH_ITEM_TITLE',
    'blockly-MATH_CHANGE_TITLE_ITEM',
    'blockly-TEXT_APPEND_VARIABLE',
    'blockly-TEXT_CREATE_JOIN_ITEM_TITLE_ITEM',
  ]),
  af_ZA: new Set([
    'blockly-ALT_KEY',
    'blockly-COMMAND_KEY',
    'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY',
    'blockly-TAB_KEY',
    'blockly-CHROME_OS',
    'blockly-LINUX',
    'blockly-MAC_OS',
    'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
    'blockly-BLOCK_LABEL_BEGIN_PREFIX',
    'blockly-INPUT_LABEL_NUMBER_MIN',
    'blockly-MATH_ONLIST_OPERATOR_MIN_ARIA',
    'blockly-MATH_ADDITION_SYMBOL_ARIA',
    'blockly-MATH_SUBTRACTION_SYMBOL_ARIA',
    'blockly-VARIABLES_DEFAULT_NAME',
    'blockly-LISTS_CREATE_WITH_ITEM_TITLE',
    'blockly-MATH_CHANGE_TITLE_ITEM',
    'blockly-TEXT_APPEND_VARIABLE',
    'blockly-TEXT_CREATE_JOIN_ITEM_TITLE_ITEM',
  ]),

  // Icelandic retains printed modifier legends, product names and math symbols.
  is: new Set([
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY', 'blockly-TAB_KEY', 'blockly-CHROME_OS', 'blockly-LINUX',
    'blockly-MAC_OS', 'blockly-WINDOWS', 'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN', 'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN',
  ]),
  // Latvian retains printed modifier legends, product names and math terms.
  lv: new Set([
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY', 'blockly-TAB_KEY', 'blockly-CHROME_OS', 'blockly-LINUX',
    'blockly-MAC_OS', 'blockly-WINDOWS', 'blockly-MATH_ADDITION_SYMBOL_ARIA',
    'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN',
  ]),
  // Lithuanian retains printed modifier legends, product names and math terms.
  lt: new Set([
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY', 'blockly-TAB_KEY', 'blockly-CHROME_OS', 'blockly-LINUX',
    'blockly-MAC_OS', 'blockly-WINDOWS', 'blockly-MATH_SUBTRACTION_SYMBOL_ARIA',
    'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN',
  ]),
  // Belarusian retains printed modifier legends, product names and math symbols.
  be: new Set([
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY', 'blockly-TAB_KEY', 'blockly-CHROME_OS', 'blockly-LINUX',
    'blockly-MAC_OS', 'blockly-WINDOWS', 'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN', 'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN',
  ]),
  // Macedonian retains printed modifier legends, product names and math symbols.
  mk: new Set([
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY', 'blockly-TAB_KEY', 'blockly-CHROME_OS', 'blockly-LINUX',
    'blockly-MAC_OS', 'blockly-WINDOWS', 'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN', 'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN',
  ]),
  // Bosnian retains product names, printed key legends and mathematical terms.
  bs: new Set([
    'server',
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY', 'blockly-TAB_KEY', 'blockly-CHROME_OS', 'blockly-LINUX',
    'blockly-MAC_OS', 'blockly-WINDOWS', 'blockly-MATH_ADDITION_SYMBOL_ARIA',
    'blockly-MATH_SUBTRACTION_SYMBOL_ARIA', 'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN', 'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN', 'scrum-sprint',
  ]),
  // Serbian retains these printed modifier legends and product names.
  sr: new Set([
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY', 'blockly-TAB_KEY', 'blockly-CHROME_OS',
    'blockly-LINUX', 'blockly-MAC_OS', 'blockly-WINDOWS',
  ]),
  // Croatian retains product names, printed key legends and mathematical terms.
  hr: new Set([
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY', 'blockly-TAB_KEY', 'blockly-CHROME_OS', 'blockly-LINUX',
    'blockly-MAC_OS', 'blockly-WINDOWS', 'blockly-LOGIC_NULL',
    'blockly-MATH_ADDITION_SYMBOL_ARIA', 'blockly-MATH_SUBTRACTION_SYMBOL_ARIA',
    'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN',
    'scrum-sprint',
  ]),
  // Slovenian retains product names, key legends, math symbols and native loanwords.
  ...Object.fromEntries(['sl', 'sl_SI'].map(code => [code, new Set([
    'blockly-PAUSE_KEY',
    'blockly-ALT_KEY', 'blockly-SHIFT_KEY', 'blockly-TAB_KEY',
    'blockly-CHROME_OS', 'blockly-LINUX', 'blockly-MAC_OS', 'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN',
    'blockly-LOGIC_TERNARY_CONDITION', 'blockly-MATH_ADDITION_SYMBOL_ARIA',
    'blockly-MATH_SUBTRACTION_SYMBOL_ARIA', 'scrum-sprint',
  ])])),
  // Malay keeps printed key legends, product/code/math names and these loanwords.
  ...Object.fromEntries(['ms', 'ms-MY'].map(code => [code, new Set([
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-CONTEXT_MENU_KEY',
    'blockly-OPTION_KEY', 'blockly-SHIFT_KEY', 'blockly-TAB_KEY',
    'blockly-CHROME_OS', 'blockly-LINUX', 'blockly-MAC_OS', 'blockly-WINDOWS',
    'blockly-LOGIC_NULL', 'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN', 'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN', 'blockly-INPUT_LABEL_NUMBER_MIN',
    'blockly-MATH_ONLIST_OPERATOR_MIN_ARIA',
  ])])),
  // Persian retains these printed keyboard legends, products and math symbols.
  ...Object.fromEntries(['fa', 'fa-IR'].map(code => [code, new Set([
    'blockly-PAUSE_KEY',
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY', 'blockly-TAB_KEY', 'blockly-CHROME_OS', 'blockly-LINUX',
    'blockly-MAC_OS', 'blockly-WINDOWS', 'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN', 'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN',
  ])])),
  // Estonian product names, printed modifier legends, code/math symbols and loanword.
  'et-EE': new Set([
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-CONTROL_KEY', 'blockly-OPTION_KEY',
    'blockly-CHROME_OS', 'blockly-LINUX', 'blockly-MAC_OS', 'blockly-WINDOWS',
    'blockly-LOGIC_NULL', 'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN', 'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN', 'scrum-sprint',
  ]),
  // Hebrew retains these keyboard legends, product names, null and math symbols.
  ...Object.fromEntries(['he', 'he-IL'].map(code => [code, new Set([
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-CONTROL_KEY',
    'blockly-OPTION_KEY', 'blockly-SHIFT_KEY', 'blockly-TAB_KEY',
    'blockly-CHROME_OS', 'blockly-MAC_OS', 'blockly-WINDOWS',
    'blockly-LOGIC_NULL', 'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN', 'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
  ])])),
  // Product names and mathematical function symbols are not English prose.
  ...Object.fromEntries(['vi', 'vi-VN', 'el', 'el-GR'].map(code => [code, new Set([
    ...(code.startsWith('vi') ? ['blockly-PAUSE_KEY'] : []),
    'blockly-CHROME_OS', 'blockly-LINUX', 'blockly-MAC_OS', 'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN',
  ])])),
  bg: new Set(['blockly-CHROME_OS', 'blockly-MAC_OS']),
  // Russian retains printed keyboard legends, product names and math notation.
  ...Object.fromEntries(['ru', 'ru-RU', 'ru-UA', 'ru_RU'].map(code => [code, new Set([
    'blockly-ALT_KEY', 'blockly-BACKSPACE_KEY', 'blockly-CAPS_LOCK_KEY',
    'blockly-CHROME_OS', 'blockly-COMMAND_KEY', 'blockly-CONTROL_KEY',
    'blockly-END_KEY', 'blockly-ENTER_KEY', 'blockly-ESCAPE', 'blockly-HOME_KEY',
    'blockly-INSERT_KEY', 'blockly-LINUX', 'blockly-MAC_OS',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN',
    'blockly-OPTION_KEY', 'blockly-PAGE_DOWN_KEY', 'blockly-PAGE_UP_KEY',
    'blockly-PAUSE_KEY', 'blockly-SHIFT_KEY', 'blockly-TAB_KEY', 'blockly-WINDOWS',
  ])])),
  // Ukrainian keeps printed keyboard legends, product names and math notation.
  ...Object.fromEntries(['uk', 'uk-UA'].map(code => [code, new Set([
    'blockly-ALT_KEY', 'blockly-BACKSPACE_KEY', 'blockly-CAPS_LOCK_KEY',
    'blockly-CHROME_OS', 'blockly-COMMAND_KEY', 'blockly-END_KEY',
    'blockly-ENTER_KEY', 'blockly-ESCAPE', 'blockly-HOME_KEY',
    'blockly-INSERT_KEY', 'blockly-LINUX', 'blockly-MAC_OS',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN',
    'blockly-OPTION_KEY', 'blockly-PAGE_DOWN_KEY', 'blockly-PAGE_UP_KEY',
    'blockly-PAUSE_KEY', 'blockly-SHIFT_KEY', 'blockly-TAB_KEY', 'blockly-WINDOWS',
  ])])),
  // Hungarian shared mathematical/Scrum terms and keyboard/product names.
  hu: new Set([
    'blockly-ALT_KEY', 'blockly-BACKSPACE_KEY', 'blockly-CAPS_LOCK_KEY',
    'blockly-CHROME_OS', 'blockly-COMMAND_KEY', 'blockly-END_KEY',
    'blockly-ENTER_KEY', 'blockly-ESCAPE', 'blockly-HOME_KEY',
    'blockly-INPUT_LABEL_NUMBER_MAX', 'blockly-INPUT_LABEL_NUMBER_MIN',
    'blockly-INSERT_KEY', 'blockly-LINUX', 'blockly-LOGIC_NULL', 'blockly-MAC_OS',
    'blockly-MATH_ONLIST_OPERATOR_MAX_ARIA', 'blockly-MATH_ONLIST_OPERATOR_MIN_ARIA',
    'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN',
    'blockly-OPTION_KEY', 'blockly-PAGE_DOWN_KEY', 'blockly-PAGE_UP_KEY',
    'blockly-PAUSE_KEY', 'blockly-SHIFT_KEY', 'blockly-TAB_KEY', 'blockly-WINDOWS',
    'scrum-master', 'scrum-sprint',
  ]),
  // Slovak shared words, mathematical terms and printed keyboard/product names.
  sk: new Set([
    'text', 'blockly-ALT_KEY', 'blockly-BACKSPACE_KEY', 'blockly-CAPS_LOCK_KEY',
    'blockly-CHROME_OS', 'blockly-END_KEY', 'blockly-ENTER_KEY', 'blockly-HOME_KEY',
    'blockly-INPUT_LABEL_NUMBER_MAX', 'blockly-INPUT_LABEL_NUMBER_MIN',
    'blockly-INSERT_KEY', 'blockly-LINUX', 'blockly-MAC_OS',
    'blockly-MATH_ADDITION_SYMBOL_ARIA', 'blockly-MATH_ONLIST_OPERATOR_MAX_ARIA',
    'blockly-MATH_ONLIST_OPERATOR_MIN_ARIA', 'blockly-PAGE_DOWN_KEY',
    'blockly-PAGE_UP_KEY', 'blockly-PAUSE_KEY', 'blockly-SHIFT_KEY',
    'blockly-TAB_KEY', 'blockly-WINDOWS', 'scrum-master',
  ]),
  // Czech shared mathematical terms, Scrum role and printed keyboard legends.
  ...Object.fromEntries(['cs', 'cs-CZ'].map(code => [code, new Set([
    'blockly-ALT_KEY', 'blockly-BACKSPACE_KEY', 'blockly-CAPS_LOCK_KEY',
    'blockly-CHROME_OS', 'blockly-CONTEXT_MENU_KEY', 'blockly-END_KEY',
    'blockly-ENTER_KEY', 'blockly-ESCAPE', 'blockly-HOME_KEY',
    'blockly-INPUT_LABEL_NUMBER_MAX', 'blockly-INPUT_LABEL_NUMBER_MIN',
    'blockly-INSERT_KEY', 'blockly-LINUX', 'blockly-MAC_OS',
    'blockly-MATH_ADDITION_SYMBOL_ARIA', 'blockly-MATH_ONLIST_OPERATOR_MAX_ARIA',
    'blockly-MATH_ONLIST_OPERATOR_MIN_ARIA', 'blockly-MATH_SUBTRACTION_SYMBOL_ARIA',
    'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN', 'blockly-PAGE_DOWN_KEY', 'blockly-PAGE_UP_KEY',
    'blockly-PAUSE_KEY', 'blockly-SHIFT_KEY', 'blockly-TAB_KEY', 'blockly-WINDOWS',
    'scrum-master', 'scrum-sprint',
  ])])),
  // Polish mathematical terms, Scrum role and keyboard/product names.
  ...Object.fromEntries(['pl', 'pl-PL'].map(code => [code, new Set([
    'blockly-ALT_KEY', 'blockly-BACKSPACE_KEY', 'blockly-CAPS_LOCK_KEY',
    'blockly-CHROME_OS', 'blockly-CONTEXT_MENU_KEY', 'blockly-END_KEY',
    'blockly-ENTER_KEY', 'blockly-ESCAPE', 'blockly-HOME_KEY',
    'blockly-INPUT_LABEL_NUMBER_MIN', 'blockly-INSERT_KEY', 'blockly-LINUX',
    'blockly-MAC_OS', 'blockly-MATH_ADDITION_SYMBOL_ARIA',
    'blockly-MATH_ONLIST_OPERATOR_MIN_ARIA', 'blockly-MATH_SUBTRACTION_SYMBOL_ARIA',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-PAGE_DOWN_KEY',
    'blockly-PAGE_UP_KEY', 'blockly-PAUSE_KEY', 'blockly-SHIFT_KEY',
    'blockly-TAB_KEY', 'blockly-WINDOWS', 'scrum-master', 'scrum-sprint',
  ])])),
  // Indonesian shared mathematical vocabulary and unchanged keyboard/product names.
  id: new Set([
    'blockly-ALT_KEY', 'blockly-BACKSPACE_KEY', 'blockly-CAPS_LOCK_KEY',
    'blockly-CHROME_OS', 'blockly-CONTEXT_MENU_KEY', 'blockly-ENTER_KEY',
    'blockly-INPUT_LABEL_NUMBER_MIN', 'blockly-LINUX', 'blockly-LOGIC_NULL',
    'blockly-MAC_OS', 'blockly-MATH_ONLIST_OPERATOR_MIN_ARIA',
    'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN',
    'blockly-SHIFT_KEY', 'blockly-TAB_KEY', 'blockly-WINDOWS', 'scrum-sprint',
  ]),
  // Dutch and Flemish share these mathematical labels (including "is even") and Scrum
  // terms; product names and printed keyboard legends stay recognizable.
  ...Object.fromEntries(['nl', 'nl-NL', 'vl-SS'].map(code => [code, new Set([
    // Version Control view: GitHub's own words, used as they are in Dutch.
    'vcs-issues', 'vcs-open', 'vcs-open-issues',
    'vcs-releases', 'github-org-import-releases',
    'blockly-ALT_KEY', 'blockly-BACKSPACE_KEY', 'blockly-BLOCK_LABEL_BEGIN_PREFIX',
    'blockly-CAPS_LOCK_KEY', 'blockly-CHROME_OS', 'blockly-COMMAND_KEY',
    'blockly-CONTEXT_MENU_KEY', 'blockly-ENTER_KEY', 'blockly-HOME_KEY',
    'blockly-INPUT_LABEL_NUMBER_MAX', 'blockly-INPUT_LABEL_NUMBER_MIN',
    'blockly-LINUX', 'blockly-LOGIC_TERNARY_CONDITION', 'blockly-MAC_OS',
    'blockly-MATH_ADDITION_SYMBOL_ARIA', 'blockly-MATH_IS_EVEN',
    'blockly-MATH_ONLIST_OPERATOR_MAX_ARIA', 'blockly-MATH_ONLIST_OPERATOR_MIN_ARIA',
    'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN', 'blockly-OPTION_KEY',
    'blockly-SHIFT_KEY', 'blockly-TAB_KEY', 'blockly-WINDOWS',
    'board-view-sprints', 'scrum-sprints', 'scrum-sprint',
  ])])),
  // Bokmål shared mathematics and Scrum labels, plus product/keyboard names.
  nb: new Set([
    // Bots: "Send" is the Norwegian imperative too.
    'bots-send',
    'blockly-ALT_KEY', 'blockly-CHROME_OS', 'blockly-COMMAND_KEY',
    'blockly-ENTER_KEY', 'blockly-INPUT_LABEL_MATH_DIVIDEND',
    'blockly-INPUT_LABEL_MATH_DIVISOR', 'blockly-INPUT_LABEL_NUMBER_MIN',
    'blockly-LINUX', 'blockly-LOGIC_NULL', 'blockly-LOGIC_TERNARY_CONDITION',
    'blockly-MAC_OS', 'blockly-MATH_ONLIST_OPERATOR_MIN_ARIA',
    'blockly-MATH_SUBTRACTION_SYMBOL_ARIA', 'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN', 'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN', 'blockly-OPTION_KEY',
    'blockly-PAUSE_KEY', 'blockly-WINDOWS', 'scrum-sprint', 'scrum-start-sprint',
  ]),
  // Danish mathematical vocabulary and Scrum labels shared with English,
  // alongside unchanged product names and keyboard legends.
  da: new Set([
    'color-orange', 'computer', 'export-card-attachment-type', 'team',
    'type', 'Database', 'layout', 'teams', 'links-heading', 'stats-scope',
    'support', 'supportPopup-title', 'start', 'stop', 'log',
    'blockly-ALT_KEY', 'blockly-CHROME_OS', 'blockly-CONTEXT_MENU_KEY',
    'blockly-ENTER_KEY', 'blockly-INPUT_LABEL_MATH_DIVIDEND',
    'blockly-INPUT_LABEL_MATH_DIVISOR', 'blockly-INPUT_LABEL_NUMBER_MIN',
    'blockly-LINUX', 'blockly-LOGIC_NULL', 'blockly-LOGIC_TERNARY_CONDITION',
    'blockly-MAC_OS', 'blockly-MATH_ADDITION_SYMBOL_ARIA',
    'blockly-MATH_ONLIST_OPERATOR_MIN_ARIA', 'blockly-MATH_SUBTRACTION_SYMBOL_ARIA',
    'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN',
    'blockly-PAUSE_KEY', 'blockly-WINDOWS', 'scrum-sprint', 'scrum-start-sprint',
  ]),
  // Swedish shared mathematical vocabulary, keyboard labels and product names.
  sv: new Set([
    'blockly-ALT_KEY', 'blockly-CHROME_OS', 'blockly-ENTER_KEY',
    'blockly-INPUT_LABEL_NUMBER_MAX', 'blockly-INPUT_LABEL_NUMBER_MIN',
    'blockly-LINUX', 'blockly-LOGIC_NULL', 'blockly-LOGIC_TERNARY_CONDITION',
    'blockly-MAC_OS', 'blockly-MATH_ADDITION_SYMBOL_ARIA',
    'blockly-MATH_ONLIST_OPERATOR_MAX_ARIA', 'blockly-MATH_ONLIST_OPERATOR_MIN_ARIA',
    'blockly-MATH_SUBTRACTION_SYMBOL_ARIA', 'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN', 'blockly-WINDOWS',
    'scrum-sprint',
  ]),
  // Locale-specific shared vocabulary, not exemptions for English prose.
  // German shared labels, Scrum terms, product names and mathematical notation.
  ...Object.fromEntries(['de', 'de-AT', 'de-CH', 'de_DE'].map(code =>
    [code, new Set([
      // Version Control view: "Issues", GitHub's word, as German uses it.
      'vcs-issues',
      'vcs-releases', 'github-org-import-releases',
      'blockly-ALT_KEY', 'blockly-CHROME_OS', 'blockly-FIELD_LABEL_OPTION_INDEX',
      'blockly-FIELD_LABEL_VARIABLE', 'blockly-LINUX', 'blockly-LOGIC_NULL',
      'blockly-MAC_OS', 'blockly-MATH_ADDITION_SYMBOL_ARIA',
      'blockly-MATH_SUBTRACTION_SYMBOL_ARIA', 'blockly-MATH_TRIG_ACOS',
      'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN', 'blockly-MATH_TRIG_COS',
      'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN', 'blockly-OPTION_KEY',
      'blockly-PAUSE_KEY', 'blockly-WINDOWS', 'board-view-sprints',
      'scrum-sprints', 'scrum-sprint',
    ])])),
  // French shares these short labels with English; symbols and product names
  // retain their conventional spelling. No descriptive prose is exempted.
  ...Object.fromEntries(['fr', 'fr-FR', 'fr-BE', 'fr-CH', 'fr-CA'].map(code =>
    [code, new Set([
      // Version Control view's wiki: "Pages" is French as well.
      'vcs-wiki-pages',
      // Native French plurals (Académie: date A9D0115, heure A9H0629).
      // Require exact source values so changed prose is offered for translation.
      ...Object.entries({
        'notification-delivery-part-dates': 'Dates',
        'notification-delivery-minutes': '__count__ minutes',
      }).filter(([key, value]) => en[key] === value).map(([key]) => key),
      'blockly-ALT_KEY', 'blockly-ARIA_TYPE_FIELD_ANGLE', 'blockly-ARIA_TYPE_FIELD_DATE',
      'blockly-ARIA_TYPE_FIELD_IMAGE', 'blockly-CHROME_OS', 'blockly-CONTEXT_MENU_KEY',
      'blockly-FIELD_LABEL_OPTION_INDEX', 'blockly-FIELD_LABEL_VARIABLE',
      'blockly-INPUT_LABEL_CONDITION', 'blockly-INPUT_LABEL_NUMBER_MAX',
      'blockly-INPUT_LABEL_NUMBER_MIN', 'blockly-LINUX', 'blockly-LOGIC_TERNARY_CONDITION',
      'blockly-MAC_OS', 'blockly-MATH_ADDITION_SYMBOL_ARIA',
      'blockly-MATH_ONLIST_OPERATOR_MAX_ARIA', 'blockly-MATH_ONLIST_OPERATOR_MIN_ARIA',
      'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN',
      'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN',
      'blockly-PAUSE_KEY', 'blockly-WINDOWS', 'board-view-sprints',
      'scrum-sprints', 'scrum-sprint',
    ])])),
  // Simplified Chinese keyboard legends and product names.
  ...Object.fromEntries(['zh', 'zh-CN', 'zh-Hans', 'zh-GB', 'zh_SG', 'cmn']
    .map(code => [code, new Set([
      'blockly-ALT_KEY', 'blockly-CAPS_LOCK_KEY', 'blockly-CHROME_OS',
      'blockly-END_KEY', 'blockly-ENTER_KEY', 'blockly-HOME_KEY',
      'blockly-INSERT_KEY', 'blockly-LINUX', 'blockly-MAC_OS',
      'blockly-PAGE_DOWN_KEY', 'blockly-PAGE_UP_KEY', 'blockly-SHIFT_KEY',
      'blockly-TAB_KEY', 'blockly-WINDOWS',
    ])])),
  // Traditional Chinese retains the printed keyboard legends and OS names.
  ...Object.fromEntries(['zh-Hant', 'zh-TW', 'zh-HK'].map(code => [code, new Set([
    'blockly-ALT_KEY', 'blockly-BACKSPACE_KEY', 'blockly-CAPS_LOCK_KEY',
    'blockly-CHROME_OS', 'blockly-END_KEY', 'blockly-ENTER_KEY',
    'blockly-INSERT_KEY', 'blockly-LINUX', 'blockly-MAC_OS',
    'blockly-PAGE_DOWN_KEY', 'blockly-PAGE_UP_KEY', 'blockly-SHIFT_KEY',
    'blockly-TAB_KEY', 'blockly-WINDOWS',
    ...(code === 'zh-Hant' ? [] : ['blockly-HOME_KEY']),
  ])])),
  // Japanese keyboard legends, product names, null and mathematical symbols.
  ...Object.fromEntries(['ja', 'ja-JP', 'ja-HI'].map(code => [code, new Set([
    'blockly-ALT_KEY', 'blockly-CHROME_OS', 'blockly-COMMAND_KEY',
    'blockly-END_KEY', 'blockly-ENTER_KEY', 'blockly-LINUX', 'blockly-LOGIC_NULL',
    'blockly-MAC_OS', 'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN', 'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN', 'blockly-OPTION_KEY', 'blockly-WINDOWS',
  ])])),
  // Korean keyboard legends, product name and mathematical function symbols.
  ...Object.fromEntries(['ko', 'ko-KR'].map(code => [code, new Set([
    'blockly-ALT_KEY', 'blockly-CAPS_LOCK_KEY', 'blockly-END_KEY',
    'blockly-HOME_KEY', 'blockly-INSERT_KEY', 'blockly-MAC_OS',
    'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN',
    'blockly-PAGE_DOWN_KEY', 'blockly-PAGE_UP_KEY',
  ])])),
  // Portuguese menu/math vocabulary, keyboard legends and Scrum terminology.
  ...Object.fromEntries(['pt', 'pt-PT', 'pt_PT', 'pt-BR'].map(code => [code, new Set([
    // Version Control view: "Issues", GitHub's word, as Brazilian Portuguese uses it.
    'vcs-issues',
    'vcs-releases', 'github-org-import-releases',
    'blockly-ALT_KEY', 'blockly-CHROME_OS', 'blockly-CONTEXT_MENU_KEY',
    'blockly-ENTER_KEY', 'blockly-INPUT_LABEL_MATH_DIVISOR', 'blockly-LINUX',
    'blockly-MAC_OS', 'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN', 'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN', 'blockly-WINDOWS', 'board-view-sprints',
    'scrum-sprints', 'scrum-sprint',
    ...(code === 'pt-PT' ? ['blockly-VARIABLES_DEFAULT_NAME',
      'blockly-LISTS_CREATE_WITH_ITEM_TITLE', 'blockly-MATH_CHANGE_TITLE_ITEM',
      'blockly-TEXT_APPEND_VARIABLE', 'blockly-TEXT_CREATE_JOIN_ITEM_TITLE_ITEM'] : []),
  ])])),
  // Italian keyboard legends, menu label, products and mathematical symbols.
  it: new Set(['blockly-ALT_KEY', 'blockly-CHROME_OS', 'blockly-COMMAND_KEY',
    'blockly-CONTEXT_MENU_KEY', 'blockly-CONTROL_KEY', 'blockly-LINUX',
    'blockly-MAC_OS', 'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_TAN',
    'blockly-WINDOWS', 'scrum-sprint']),
  // Spanish shares color/divisor/general with English. Product names,
  // keyboard legends and mathematical function symbols also stay unchanged.
  ...Object.fromEntries(['es', 'es-AR', 'es-CL', 'es-CO', 'es-LA', 'es-MX',
    'es-PE', 'es-PY', 'es_CO'].map(code => [code, new Set([
    'blockly-ALT_KEY', 'blockly-ARIA_TYPE_FIELD_COLOUR', 'blockly-CHROME_OS',
    'blockly-INPUT_LABEL_MATH_DIVISOR', 'blockly-LINUX', 'blockly-MAC_OS',
    'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN',
    'blockly-SHORTCUTS_GENERAL', 'blockly-WINDOWS',
  ])])),
  // Turkish keyboard legends/product names and the established Scrum term.
  tr: new Set(['blockly-ALT_KEY', 'blockly-CHROME_OS', 'blockly-ENTER_KEY',
    'blockly-ESCAPE', 'blockly-LINUX', 'blockly-MAC_OS', 'blockly-SHIFT_KEY',
    'blockly-TAB_KEY', 'blockly-WINDOWS', 'scrum-sprint']),
  // Finnish retains these product names, keyboard labels and math symbols.
  fi: new Set(['blockly-ALT_KEY', 'blockly-CHROME_OS', 'blockly-LINUX',
    'blockly-MAC_OS', 'blockly-WINDOWS', 'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN']),
  // Inverse-trigonometry notation in the Arabic Blockly menus.
  ar: new Set(['blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN']),
  'ar-DZ': new Set(['blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN']),
  'ar-EG': new Set(['blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN']),
  // Romanian shared words, mathematical notation and printed keyboard names.
  ...Object.fromEntries(['ro', 'ro-RO'].map(code => [code, new Set([
    'card', 'blockly-ALT_KEY', 'blockly-BLOCK_LABEL_CONTAINER',
    'blockly-CHROME_OS', 'blockly-ENTER_KEY', 'blockly-LINUX',
    'blockly-LISTS_SORT_TYPE_NUMERIC', 'blockly-LOGIC_TERNARY_CONDITION',
    'blockly-MAC_OS', 'blockly-MATH_ADDITION_SYMBOL_ARIA',
    'blockly-MATH_SUBTRACTION_SYMBOL_ARIA', 'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN', 'blockly-SHIFT_KEY', 'blockly-SHORTCUTS_GENERAL',
    'blockly-TAB_KEY', 'blockly-WINDOWS', 'scrum-sprint',
    // Romanian "calendar" and "card" (DEX); the file had the Italian
    // "Calendario" and "Scheda" in these.
    'calendar', 'board-view-cal', 'cardType-card', 'cards-count-one',
  ])])),
  // Aromanian "calendar", a loanword spelled as in Romanian and English; the
  // file had the Italian/Spanish "Calendario" (low confidence).
  rup: new Set(['color-indigo', 'color-magenta', 'calendar']),
  lld: new Set(['move-progress-file']),
  // Galician shared vocabulary, product names and mathematical notation.
  ...Object.fromEntries(['gl', 'gl-ES'].map(code => [code, new Set([
    ...(code === 'gl' ? ['predicate-selector'] : []),
    'blockly-ALT_KEY', 'blockly-CHROME_OS', 'blockly-CONTROL_KEY',
    'blockly-INPUT_LABEL_MATH_DIVISOR', 'blockly-LINUX', 'blockly-MAC_OS',
    'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_TAN', 'blockly-WINDOWS',
  ])])),
  // Native MediaWiki vep.json: view-pool-error and api-clientside-error-http
  // use the nominative server. This is Veps, not the legacy Venda ve locale.
  've-PP': new Set(['server']),
  // Generalitat Valenciana's Valencian technical help uses errors.
  // Same spelling as English does not make a native plural untranslated.
  // Catalan shared words (angle, color, increment, dividend, divisor, tangent,
  // general) are native, alongside unchanged product names and math symbols.
  // IEC mathematical usage: https://scm.iec.cat/wp-content/uploads/2018/01/sessions_olimpiada.pdf
  // XTEC division terminology: https://ioc.xtec.cat/materials/FP/Recursos/fp_asx_m03_/web/fp_asx_m03_htmlindex/WebContent/u1/a1/continguts.html
  ...Object.fromEntries(['ca', 'ca_ES', 'ca@valencia'].map(code => [code, new Set([
    // Catalan dates is the plural of data (IEC DCVB, entry data).
    // Only the reviewed locales and exact source label are exempted.
    ...(en['notification-delivery-part-dates'] === 'Dates'
      ? ['notification-delivery-part-dates'] : []),
    ...(code !== 'ca' ? ['blockly-PAUSE_KEY'] : []),
    'blockly-ARIA_TYPE_FIELD_ANGLE', 'blockly-ARIA_TYPE_FIELD_COLOUR',
    'blockly-INPUT_LABEL_LOOP_BY', 'blockly-INPUT_LABEL_MATH_DIVIDEND',
    'blockly-INPUT_LABEL_MATH_DIVISOR', 'blockly-MATH_TRIG_TAN_ARIA',
    'blockly-SHORTCUTS_GENERAL', 'blockly-CHROME_OS', 'blockly-LINUX',
    'blockly-MAC_OS', 'blockly-WINDOWS', 'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN', 'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN',
    ...(code === 'ca@valencia' ? ['errors'] : []),
    // Catalan "no" is the same word as the English (DIEC2, entry no).
    'no',
  ])])),
  sq: new Set(['color-indigo', 'color-magenta', 'email', 'normal', 'private',
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-TAB_KEY',
    'blockly-CHROME_OS', 'blockly-LINUX', 'blockly-MAC_OS', 'blockly-WINDOWS',
    'blockly-MATH_ADDITION_SYMBOL_ARIA', 'blockly-MATH_SUBTRACTION_SYMBOL_ARIA',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN']),
  // These are reviewed search-parser keywords, not untranslated display prose.
  // Keep the exception per zgh key so English sentences remain fillable.
  zgh: new Set(['operator-assignee', 'operator-due', 'operator-modified',
    'operator-has', 'operator-debug', 'predicate-quarter', 'predicate-due',
    'predicate-modified', 'predicate-assignee', 'predicate-selector']),
  // Shared technical and Romance words reviewed against the Occitan catalogs.
  oc: new Set(['allboards.workspace-color', 'pomodoro', 'oauth-provider-secret',
    'predicate-selector', 'dependency-color', 'errors', 'error',
    'blockly-ALT_KEY',
    'blockly-ARIA_TYPE_FIELD_ANGLE',
    'blockly-ARIA_TYPE_FIELD_COLOUR',
    'blockly-CHROME_OS',
    'blockly-COMMAND_KEY',
    'blockly-INPUT_LABEL_LOOP_BY',
    'blockly-INPUT_LABEL_MATH_DIVISOR',
    'blockly-LINUX',
    'blockly-LISTS_SORT_TYPE_NUMERIC',
    'blockly-MAC_OS',
    'blockly-MATH_TRIG_ACOS',
    'blockly-MATH_TRIG_ASIN',
    'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS',
    'blockly-MATH_TRIG_SIN',
    'blockly-MATH_TRIG_TAN',
    'blockly-SHORTCUTS_GENERAL',
    'blockly-TAB_KEY',
    'blockly-WINDOWS',
  ]),
  br: new Set(['pomodoro',
    'blockly-ALT_KEY', 'blockly-COMMAND_KEY', 'blockly-TAB_KEY',
    'blockly-CHROME_OS', 'blockly-LINUX', 'blockly-MAC_OS', 'blockly-WINDOWS',
    'blockly-MATH_TRIG_ACOS', 'blockly-MATH_TRIG_ASIN', 'blockly-MATH_TRIG_ATAN',
    'blockly-MATH_TRIG_COS', 'blockly-MATH_TRIG_SIN', 'blockly-MATH_TRIG_TAN']),
  wo: new Set(['pomodoro']),
  // Walloon writes a date "date", as English does (wa.wiktionary.org); its old
  // "Date do calendri" said calendar date, which is not what the field is.
  wa: new Set(['pomodoro', 'date']),
};

// Exact reviewed shared terms must not be offered for machine filling again.
// Matching a key alone is insufficient: require the reviewed value to equal
// the current English source. Ordinary translated prose is never exempted.
const reviewedSourceTerms = new Set((readJson(
  'releases/translations/audited-reviews.json',
) || []).filter(row => row.value === en[row.key])
  .map(row => `${row.locale}:${row.key}`));

// Values that intentionally stay identical in every language are complete, not
// placeholders that a translator can or should change. Keep this exact: a
// sentence containing an application placeholder is still translatable.
const isInvariantSource = value => {
  if (value === '3D') return true;
  if (!/\p{Letter}/u.test(value)) return true;
  const withoutPlaceholders = value.replace(/__[a-zA-Z0-9_-]+__/g, '');
  if (!/\p{Letter}/u.test(withoutPlaceholders)) return true;
  if (/^(?:YYYY-MM-DD|DD-MM-YYYY|MM-DD-YYYY)$/.test(value)) return true;
  if (/^https?:\/\/\S+$/.test(value)) return true; // example/placeholder URLs stay identical in every locale
  return /^(Meteor|Node|MongoDB|MongoDB CollectionFS|MongoDB Meteor-Files|OAuth2|LDAP|CAS|GridFS|Arial|Gantt|Frappe Gantt|DHTMLX Gantt|S3|S3\/MinIO|CollectionFS|Google Cloud Storage\.?|Azure Blob|Azure Blob Storage|Meteor-Files|Microsoft Azure Blob Storage\.?|MongoDB Compact|Bytes|URL|ID|Logo|Cron|OS|Platform|USA|Asia|OK|Planning Poker|Scrum|API|Wiki|Bots|Bigboard|Google|GitHub|Facebook|X \(Twitter\)|Meteor Developer|Weibo|Meetup)$/.test(value);
};
// Keys added in English on purpose while they wait for Transifex
// (pending-transifex.json, written by add-pending-keys.mjs). A locale value
// still equal to the English source is not counted as missing for them; the
// count is reported separately so they are not forgotten. A translated value
// always replaces the English one, so this never protects English over a
// translation.
const pendingTransifex = new Set(((readJson('releases/translations/pending-transifex.json') || {}).keys || [])
  .filter(row => row && typeof row.key === 'string' && row.key in en)
  .map(row => row.key));

// Only these reviewed short symbols are language-independent; short prose is not.
const SHORT_TECHNICAL_VALUES = {
  "list-label-short-modifiedAt": "(L)",
  "list-label-short-title": "(N)",
  "list-label-short-sort": "(M)",
  "attachment-limit-unit-gb": "GB",
  "attachment-limit-unit-mb": "MB",
  "operator-board-abbrev": "b",
  "operator-swimlane-abbrev": "s",
  "operator-list-abbrev": "l",
  "operator-member-abbrev": "m",
  "operator-assignee-abbrev": "a",
  // The SI symbol of the hour (Workload, "37.5 h").
  "workload-hours-short": "h",
  "blockly-MATH_CONSTANT_E_ARIA": "e",
  "blockly-MATH_CONSTANT_PI_ARIA": "pi"
};

// Blockly's operating-system names and compact mathematical/code symbols are
// valid as written in any locale. Match BOTH key and value: their explanatory
// tooltips and accessibility labels still need prose translations, as does any
// future source wording that replaces a symbol. Existing localized names win.
const BLOCKLY_TECHNICAL_VALUES = {
  'blockly-CHROME_OS': 'ChromeOS',
  'blockly-LINUX': 'Linux',
  'blockly-MAC_OS': 'macOS',
  'blockly-WINDOWS': 'Windows',
  'blockly-LOGIC_NULL': 'null',
  'blockly-MATH_TRIG_ACOS': 'acos',
  'blockly-MATH_TRIG_ASIN': 'asin',
  'blockly-MATH_TRIG_ATAN': 'atan',
  'blockly-MATH_TRIG_COS': 'cos',
  'blockly-MATH_TRIG_SIN': 'sin',
  'blockly-MATH_TRIG_TAN': 'tan',
};
// Reviewed ordinary words shared with English. Restrict by locale, key and
// exact source value: a longer replacement sentence must remain translatable.
const SHARED_SOURCE_WORDS = {
  ...Object.fromEntries(['es', 'es-AR', 'es-CL', 'es-CO', 'es_CO', 'es-LA',
    'es-MX', 'es-PE', 'es-PY', 'it'].map(code => [code, { no: 'No' }])),
  ...Object.fromEntries(['nl', 'nl-NL'].map(code => [code, { 'r-is': 'is' }])),
  ...Object.fromEntries(['af', 'af_ZA'].map(code => [code,
    { 'r-is': 'is', 'blockly-LISTS_SET_INDEX_INPUT_TO': 'as' }])),
  // Reviewed 2026-10-15: each is the language's own word, or a term a
  // speaker or the file already settled on.
  nap: { no: 'No' },                                   // Neapolitan "no"
  'vl-SS': { 'r-is': 'is' },                           // Flemish "is"
  ...Object.fromEntries(['fy', 'fy-NL'].map(code => [code,
    { 'r-is': 'is', 'blockly-LISTS_SET_INDEX_INPUT_TO': 'as' }])), // Frisian "is", "as"
  vo: { no: 'No', 'blockly-CONTROLS_IF_MSG_IF': 'if',  // Volapük no, if, as
    'blockly-CONTROLS_IF_IF_TITLE_IF': 'if', 'blockly-LISTS_SET_INDEX_INPUT_TO': 'as' },
  br: { 'dueCardsViewChange-choice-me': 'Me' },        // Breton "me" (I), audited
  wa: { 'blockly-PAUSE_KEY': 'Pause' },                // Walloon, the September review
  've-CC': { 'scrum-sprint': 'Sprint' },               // Venetian, the file's Scrum term
  've-PP': { 'blockly-MATH_SUBTRACTION_SYMBOL_ARIA': 'minus' }, // Veps, no long vowels
};
const isSharedSourceWord = (code, key) =>
  Object.hasOwn(SHARED_SOURCE_WORDS[code] || {}, key)
  && SHARED_SOURCE_WORDS[code][key] === en[key];

const isInvariantForLocale = (code, key) =>
  SHORT_TECHNICAL_VALUES[key] === en[key]
  || BLOCKLY_TECHNICAL_VALUES[key] === en[key]
  || isSharedSourceWord(code, key)
  || isInvariantSource(en[key]) || Boolean(LOCALE_INVARIANTS[code]?.has(key)) || reviewedSourceTerms.has(`${code}:${key}`);

function langFile(code) { return path.join(DATA_DIR, `${code}.i18n.json`); }

function writeOrdered(p, j) {
  const ordered = {};
  for (const k of enKeys) if (typeof j[k] === 'string') ordered[k] = j[k];
  for (const k of Object.keys(j)) if (!(k in ordered)) ordered[k] = j[k]; // keep any extras
  fs.writeFileSync(p, JSON.stringify(ordered, null, 2) + '\n');
}

// The September 6 completion milestone predates Blockly and subsequent features.
// Regression suites may scope their no-English assertion to that source catalog;
// normal listing and reporting still expose ALL remaining translation work.
const completedOnly = process.argv.includes('--completed-catalog');
const completedSource = completedOnly
  ? JSON.parse(fs.readFileSync(new URL('./completed-source.json', import.meta.url), 'utf8'))
  : null;
const catalogKeys = completedOnly
  ? enKeys.filter(key => completedSource[key] === en[key])
  : enKeys;
const args = process.argv.slice(2).filter(arg => arg !== '--completed-catalog');
const mode = args[0];
if (completedOnly && !['--missing', '--list'].includes(mode)) {
  console.error('[fill] --completed-catalog is only valid with --missing or --list');
  process.exit(1);
}

if (mode === '--missing') {
  const files = fs.readdirSync(DATA_DIR)
    .filter(f => f.endsWith('.i18n.json') && f !== 'en.i18n.json');
  const rows = [];
  for (const f of files) {
    const code = path.basename(f, '.i18n.json');
    if (isEnglishVariant(code)) continue;
    const j = readJson(path.join(DATA_DIR, f)) || {};
    const miss = catalogKeys.filter(k => isPlaceholder(j, k) && !isInvariantForLocale(code, k)
      && (completedOnly || !pendingTransifex.has(k))).length;
    if (miss) rows.push([code, miss]);
  }
  rows.sort((a, b) => a[1] - b[1]);
  for (const [code, miss] of rows) console.log(`${miss}\t${code}`);
  console.error(`[fill] ${rows.length} language(s) still have untranslated strings.`);
  if (pendingTransifex.size) {
    console.error(`[fill] ${pendingTransifex.size} key(s) are English on purpose, pending Transifex (pending-transifex.json).`);
  }
  process.exit(0);
}

if (mode === '--list') {
  const code = args[1];
  if (!code) { console.error('[fill] --list needs a <lang>'); process.exit(1); }
  const limIdx = args.indexOf('--limit');
  const limit = limIdx !== -1 ? parseInt(args[limIdx + 1], 10) || 0 : 0;
  const j = readJson(langFile(code)) || {};
  let keys = catalogKeys.filter(k => isPlaceholder(j, k) && !isInvariantForLocale(code, k));
  if (limit > 0) keys = keys.slice(0, limit);
  const out = {};
  for (const k of keys) out[k] = en[k];
  // writeSync, not console.log, and NO process.exit after it.
  //
  // When stdout is a FILE, Node writes synchronously and everything lands. When
  // it is a PIPE - which is what `| jq`, `$(...)`, and every spawn from a script
  // or a test gives you - the write is asynchronous, and `process.exit()` cuts
  // it off wherever it has got to. This dump is 128 KB for a language with
  // nothing translated, and a pipe delivered 65,510 bytes of it: valid-looking
  // JSON that simply stops in the middle of a key, with exit status 0.
  //
  // Anyone redirecting to a file saw the whole thing and anyone piping it lost
  // more than half, which is the worst shape a bug like this can take.
  writeAllSync(JSON.stringify(out, null, 2) + '\n');
  console.error(`[fill] ${code}: ${keys.length} placeholder(s) to translate.`);
  // Safe again now: writeAllSync has already put every byte on the descriptor,
  // so there is nothing left for exit to cut off.
  process.exit(0);
}

if (mode === '--apply') {
  const code = args[1];
  const file = args[2];
  if (!code || !file) { console.error('[fill] --apply needs <lang> <translations.json>'); process.exit(1); }
  const j = readJson(langFile(code));
  if (!j) { console.error(`[fill] cannot read ${langFile(code)}`); process.exit(1); }
  const t = readJson(file);
  if (!t) { console.error(`[fill] cannot read ${file}`); process.exit(1); }
  let filled = 0, skippedHuman = 0, ignored = 0;
  for (const [k, v] of Object.entries(t)) {
    if (!(k in en)) { ignored++; continue; }              // not a real key
    if (typeof v !== 'string' || !v.trim() || v === en[k]) { ignored++; continue; }
    if (!isPlaceholder(j, k) || isInvariantForLocale(code, k)) { skippedHuman++; continue; } // never overwrite a human translation
    if (JSON.stringify(translationTokens(v)) !== JSON.stringify(translationTokens(en[k]))) {
      console.error(`[fill] ${code}:${k}: broken source placeholders; no translations written.`);
      process.exit(1);
    }
    j[k] = v; filled++;
  }
  writeOrdered(langFile(code), j);
  console.error(`[fill] ${code}: filled ${filled}, skipped ${skippedHuman} existing human translation(s), ignored ${ignored}.`);
  process.exit(0);
}

if (mode === '--status') {
  // A flat count of "strings still equal to the English source" is several times
  // the size of the actual backlog, and it says nothing about where the work is.
  // Two distinctions make it useful, and both are cheap to compute:
  //
  //   1. WHAT the string is. A product name, a bare number, a symbol or a bare
  //      `__placeholder__` has no translation to give; it equals the English
  //      source because that IS the translation, and it will never stop
  //      counting.
  //   2. WHICH SCRIPT the language is written in. In a Latin-script language an
  //      untranslated "Status" reads as a word; in a Greek, Arabic, Thai or
  //      Devanagari interface it is a different alphabet mid-sentence.
  const NONLATIN = /[Ͱ-᳿Ⲁ-퟿]/;
  const bucket = {
    'non-Latin, near-complete': [0, 0, 0],
    'Latin, near-complete': [0, 0, 0],
    'second tier (over 400 missing)': [0, 0, 0],
  };
  const perKey = {};
  for (const f of fs.readdirSync(DATA_DIR)) {
    if (!f.endsWith('.i18n.json')) continue;
    const code = path.basename(f, '.i18n.json');
    if (isEnglishVariant(code)) continue;
    const j = readJson(path.join(DATA_DIR, f)) || {};
    const miss = catalogKeys.filter(k => isPlaceholder(j, k));
    const sample = [j.board, j.card, j.list, j.save, j.settings].filter(Boolean).join('');
    const name = miss.length >= 400 ? 'second tier (over 400 missing)'
      : NONLATIN.test(sample) ? 'non-Latin, near-complete' : 'Latin, near-complete';
    const b = bucket[name];
    b[0]++;
    for (const k of miss) {
      if (isInvariantForLocale(code, k)) { b[2]++; continue; }
      b[1]++;
      if (name !== 'second tier (over 400 missing)') perKey[k] = (perKey[k] || 0) + 1;
    }
  }
  for (const [name, [files, real, junk]] of Object.entries(bucket)) {
    console.log(`${String(files).padStart(4)} files  ${String(real).padStart(7)} to translate  ` +
      `${String(junk).padStart(7)} nothing to translate  ${name}`);
  }
  const rows = Object.entries(perKey).sort((a, b) => b[1] - a[1]).slice(0, 20);
  if (rows.length) {
    console.log('\nnear-complete files, by key — one key is one table, not one visit per file:');
    for (const [k, n] of rows) {
      console.log(`${String(n).padStart(4)}  ${k}  ${JSON.stringify(en[k]).slice(0, 56)}`);
    }
  }
  process.exit(0);
}

console.error('Usage: fill-translations.mjs --status | --missing | --list <lang> [--limit N] | --apply <lang> <file.json>');
process.exit(1);
