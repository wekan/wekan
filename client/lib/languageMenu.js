import { TAPi18n } from '/imports/i18n';

export function supportedLanguages() {
  return TAPi18n.getSupportedLanguages()
    .map(({ tag, name, rtl }) => ({ tag, name, rtl }))
    .sort((a, b) => {
      if (a.name === b.name) {
        return 0;
      } else {
        return a.name > b.name ? 1 : -1;
      }
    });
}
