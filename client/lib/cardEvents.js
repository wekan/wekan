import { Utils } from '/client/lib/utils';

function handleFileDrag(event) {
  if (!event.originalEvent?.dataTransfer?.types?.includes('Files')) return false;
  event.preventDefault();
  event.stopPropagation();
  return true;
}

export function dragOverCard(event) {
  handleFileDrag(event);
}

export function leaveCard(event) {
  if (handleFileDrag(event)) $(event.currentTarget).removeClass('is-dragging-over');
}

export function copyEditorText(event, tpl) {
  const $editor = tpl.$('textarea');
  const promise = Utils.copyTextToClipboard($editor[0].value);

  const $tooltip = tpl.$('.copied-tooltip');
  Utils.showCopied(promise, $tooltip);
}

export function activateCollapse(event) {
  // It is a link acting as a button, so it has to answer the keys a button
  // answers or it is unreachable without a mouse.
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  event.stopPropagation();
  $(event.currentTarget).trigger('click');
}
