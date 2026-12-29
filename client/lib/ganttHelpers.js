import { formatDateForDisplay } from '/client/lib/dateDisplay';

export function formatDate(value) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return formatDateForDisplay(date, false, value => value.toISOString().slice(0, 10));
}

export function selectGanttCard(event, template) {
  event.preventDefault();
  // Get card ID from the closest row's data attribute
  const $row = template.$(event.currentTarget).closest('tr');
  const cardId = $row.data('card-id');

  if (cardId) {
    template.selectedCardId.set(cardId);
  }
}
