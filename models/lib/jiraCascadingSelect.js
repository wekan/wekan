// Store a Jira parent and optional child as one WeKan dropdown choice. Escape
// the separator inside titles so distinct branches cannot become one option.
const separator = ' › ';
const choicePath = /^((?:[^\\›]|\\[\\›])+?)(?: › ((?:[^\\›]|\\[\\›])+))?$/u;
const validTitle = value => typeof value === 'string' && value.length <= 255 &&
  Boolean(value.trim()) && !/[\x00-\x1f\x7f]/.test(value);

export function jiraCascadeChoice(selection) {
  if (selection === null) return '';
  const parent = selection?.value;
  const child = selection?.child?.value;
  if (!validTitle(parent) || (selection.child != null && !validTitle(child))) return undefined;
  const escape = title => title.replace(/[\\›]/gu, '\\$&');
  return child === undefined ? escape(parent) : escape(parent) + separator + escape(child);
}

export function jiraCascadeSelection(choice) {
  if (choice === '') return null;
  if (typeof choice !== 'string' || choice.length > 1023) return undefined;
  const match = choicePath.exec(choice);
  if (!match) return undefined;
  const unescape = title => title.replace(/\\([\\›])/gu, '$1');
  const value = unescape(match[1]);
  const child = match[2] === undefined ? undefined : unescape(match[2]);
  if (!validTitle(value) || (child !== undefined && !validTitle(child))) return undefined;
  return { value, ...(child === undefined ? {} : { child: { value: child } }) };
}
