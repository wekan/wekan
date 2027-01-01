// Rows reorder by drag and drop (jQuery UI sortable, as the custom fields
// sidebar does). The DOM change is cancelled at the drop and the new order is
// written to the model, so Blaze redraws the rows from the data rather than
// keeping a DOM order the data does not have.
// `handle` is the drag handle when drag handles are on, else the icon and
// label (the templates put the class on whichever it is).
// `axis`: 'y' for a single column; false where the rows flow into several
// columns, so a row can be dropped sideways.
// `ownListOnly`: an item dropped outside its own list - on another, unrelated
// list - goes back to where it was, and nothing is written (Card Settings: a
// row belongs to its section).
export function reorderOnDrop($list, { items, handle, keyOf, drop, axis = 'y', ownListOnly = false }) {
  if (!$list.length || typeof $list.sortable !== 'function') return;
  let outside = false;
  let droppedOutside = false;
  $list.sortable({
    items, handle, axis, tolerance: 'pointer', distance: 5,
    start() { outside = false; droppedOutside = false; },
    out() { outside = true; },
    over() { outside = false; },
    // Read where it was dropped HERE: on release jQuery UI fires a delayed
    // "out" for the list it was over just before "stop", so in stop the item
    // always reads as outside.
    beforeStop() { droppedOutside = outside; },
    stop(evt, ui) {
      const key = keyOf(ui.item[0]);
      const keys = $list.find(items).toArray().map(keyOf);
      $list.sortable('cancel');
      if (ownListOnly && droppedOutside) return;
      if (key) drop(key, keys);
    },
  });
}
