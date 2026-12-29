import { Template } from 'meteor/templating';

export function ruleNameStr() {
  const rn = Template.currentData() && Template.currentData().ruleName;
  try {
    return rn && typeof rn.get === 'function' ? rn.get() : '';
  } catch (_) {
    return '';
  }
}
