import Boards from '/models/boards';
import { SHA256 } from 'meteor/sha';
import { Tracker } from 'meteor/tracker';
import { boundedSize, columnWidths, measureColumns } from '/client/lib/tableSizing';
import { Mongo } from 'meteor/mongo';
import { Random } from 'meteor/random';
import { isLazyCards } from '/client/lib/lazyCards';
import { ReactiveCache } from '/imports/reactiveCache';
import { Utils } from '/client/lib/utils';
import { TAPi18n } from '/imports/i18n';
import { Filter } from '/client/lib/filter';
import { tableViewCardsSelector, tableCardWithDates } from '/models/lib/tableViewFilter';
import {
  readTableViewTitleWrap,
  writeTableViewTitleWrap,
} from '/models/lib/tableViewTitleMode';
import {
  compareTableViewRows,
  nextTableViewSort,
} from '/models/lib/tableViewSort';
import {
  readTableViewGrouping,
  writeTableViewGrouping,
  addSwimlaneGroupHeaders,
} from '/models/lib/tableViewGrouping';

// Board "Table" view: lists every card of the current board in a table that
// reuses the My Cards table styling (the .my-cards-board-table CSS classes in
// client/components/main/myCards.css). It is the per-board counterpart of the
// My Cards table view, which spans all boards.
//
// Eager boards use local rows. Lazy boards request one authorized, sorted
// server page; local caches from other publications cannot expand that page.

const rowsPerPage = 25;
const tablePages = new Mongo.Collection('boardTablePages');
function resultPage(tpl) {
  return tablePages.findOne({ boardId: Utils.getCurrentBoardId(), key: tpl.pageKey.get() });
}
function totalPages(tpl) {
  const count = isLazyCards() ? resultPage(tpl)?.total || 0 : tpl.filteredRows.get().length;
  return Math.max(1, Math.ceil(count / rowsPerPage));
}
function currentPage(tpl) {
  return Math.min(tpl.page.get(), totalPages(tpl));
}

Template.tableView.onCreated(function () {
  this.searchQuery = new ReactiveVar('');
  this.page = new ReactiveVar(1);
  this.pageKey = new ReactiveVar('');
  this.filteredRows = new ReactiveVar([]);
  this.wrapCardTitles = new ReactiveVar(
    readTableViewTitleWrap(window.localStorage, Meteor.userId()),
  );
  this.sortField = new ReactiveVar('title');
  this.sortDirection = new ReactiveVar('asc');
  this.groupBySwimlane = new ReactiveVar(
    readTableViewGrouping(window.localStorage, Meteor.userId()),
  );

  this.autorun(() => {
    const boardId = Utils.getCurrentBoardId();
    if (!boardId || !isLazyCards(boardId)) return;
    const selector = Filter.isActive() ? Filter._getMongoSelector() : {};
    const options = { query: this.searchQuery.get(), sortField: this.sortField.get(),
      direction: this.sortDirection.get(), group: this.groupBySwimlane.get(), page: this.page.get() };
    const key = Random.id();
    this.pageKey.set(key);
    this.subscribe('boardTablePage', boardId, key, selector, options);
  });

  // Recompute the flat, filtered and sorted row list whenever the board cards,
  // board Filter or search query changes. Pagination is applied separately in
  // the rows() helper so paging does not rebuild the whole list.
  this.autorun(() => {
    const board = Utils.getCurrentBoard();
    if (!board) {
      this.filteredRows.set([]);
      return;
    }

    const query = this.searchQuery.get().trim().toLowerCase();
    const filterSelector = Filter.isActive()
      ? Filter._getMongoSelector()
      : undefined;
    const lazy = isLazyCards(board._id);
    const remote = lazy ? resultPage(this) : null;
    const dateValues = new Map((remote?.dateValues || []).map(value => [value._id, value]));
    const cards = ReactiveCache.getCards(
      lazy ? { boardId: board._id, _id: { $in: remote?.ids || [] } } : tableViewCardsSelector(board._id, filterSelector),
      { sort: { title: 1 } },
    );

    const rows = [];
    cards.forEach(storedCard => {
      const card = tableCardWithDates(storedCard, lazy ? dateValues.get(storedCard._id) : undefined);
      const swimlane = card.getSwimlane();
      const list = card.getList();
      if (!swimlane || swimlane.archived || !list || list.archived) return;

      const labels = (card.labelIds || [])
        .map(labelId => {
          const label = board.getLabelById(labelId);
          return label ? { name: label.name || '', color: label.color } : null;
        })
        .filter(Boolean);

      rows.push({
        card,
        title: card.title || '',
        listTitle: list.title || '',
        swimlaneTitle: swimlane.title || '',
        swimlaneId: swimlane._id,
        swimlaneSort: swimlane.sort || 0,
        colorClass: board.colorClass(),
        receivedAt: card.getReceived() || null,
        startAt: card.getStart() || null,
        dueAt: card.getDue() || null,
        endAt: card.getEnd() || null,
        labels,
        assigneesKey: (card.assignees || []).join(' '),
        membersKey: (card.members || []).join(' '),
        labelsKey: labels.map(label => label.name).join(' '),
      });
    });

    let filtered = rows;
    if (query) {
      filtered = rows.filter(row => {
        const haystack = [
          row.title,
          row.listTitle,
          row.swimlaneTitle,
          ...row.labels.map(label => label.name),
        ]
          .join(' ')
          .toLowerCase();
        return haystack.indexOf(query) !== -1;
      });
    }

    const sortField = this.sortField.get();
    const sortDirection = this.sortDirection.get();
    const groupBySwimlane = this.groupBySwimlane.get();
    filtered = filtered.slice().sort((a, b) => {
      if (groupBySwimlane) {
        const laneOrder = a.swimlaneSort - b.swimlaneSort;
        if (laneOrder !== 0) return laneOrder;
        const laneTitle = a.swimlaneTitle.localeCompare(b.swimlaneTitle);
        if (laneTitle !== 0) return laneTitle;
        const laneId = a.swimlaneId.localeCompare(b.swimlaneId);
        if (laneId !== 0) return laneId;
      }
      return compareTableViewRows(a, b, sortField, sortDirection);
    });

    if (lazy) {
      const byId = new Map(rows.map(row => [row.card._id, row]));
      filtered = (remote?.ids || []).map(id => byId.get(id)).filter(Boolean);
    }
    this.filteredRows.set(filtered);
  });
});

function canResizeTable() {
  const user = ReactiveCache.getCurrentUser();
  const board = Utils.getCurrentBoard();
  return !!(board && !board.archived && user && (user.isAdmin || user.isBoardAdmin(board._id)));
}

Template.tableColumnGrip.helpers({ canResizeTable });

// Keep row overrides stable across paging and sorting. A shared board
// document must not list the IDs of cards hidden by list permissions.
const rowKey = (board, row) => 'r' + SHA256(board._id + '/' + row.dataset.cardId);
function rowSize(row, px) {
  if (Number.isFinite(px)) row.style.setProperty('--row-size', boundedSize(px, true) + 'px');
  else row.style.removeProperty('--row-size');
}

function sizeTable(tpl) {
  const board = Utils.getCurrentBoard();
  const table = tpl.find('.table-view-table');
  if (!board || !table || tpl.drag || !table.tHead?.rows.length) return;
  const columns = measureColumns(table);
  const widths = columnWidths(columns, table.parentElement.clientWidth, board.tableColumnWidths);
  widths.forEach((width, i) => { table.tHead.rows[0].cells[i].style.width = width + 'px'; });
  table.style.setProperty('--table-width', widths.reduce((a, b) => a + b, 0) + 'px');
  // Overlay scrollbars disappear on some platforms. Keep a draggable
  // horizontal control in the same place when there is no native track.
  const scroll = table.parentElement;
  const pan = tpl.find('.table-view-pan');
  const overflow = scroll.scrollWidth - scroll.clientWidth;
  pan.hidden = overflow <= 0 || scroll.offsetHeight > scroll.clientHeight;
  if (!pan.hidden) {
    pan.max = overflow;
    pan.style.setProperty('--thumb-width', 100 * scroll.clientWidth / scroll.scrollWidth + '%');
    const sync = () => { pan.value = Math.abs(scroll.scrollLeft); };
    scroll.onscroll = sync;
    sync();
  }
  for (const row of table.querySelectorAll('tr.js-table-view-row')) {
    rowSize(row, board.tableRowHeights?.[rowKey(board, row)]);
  }
}

Template.tableView.onRendered(function () {
  const observer = new ResizeObserver(() => sizeTable(this));
  this.sizeObserver = observer;
  this.autorun(() => {
    Utils.getCurrentBoard();
    Utils.isMiniScreen();
    TAPi18n.getLanguage();
    this.filteredRows.get();
    this.page.get();
    Tracker.afterFlush(() => {
      if (this.view.isDestroyed) return;
      const scroll = this.find('.table-view-scroll');
      if (scroll) observer.observe(scroll);
      sizeTable(this);
    });
  });
});

Template.tableView.onDestroyed(function () {
  this.sizeObserver?.disconnect();
});

// Persist one field on release. The board's existing update rule checks
// board/site admin rights. Independent drags never replace the whole map.
function dimension(handle) {
  const board = Utils.getCurrentBoard();
  if (!board || !canResizeTable()) return null;
  const row = handle.classList.contains('table-row-grip');
  const cell = handle.closest(row ? 'tr' : 'th');
  const table = cell.closest('table');
  const key = row ? rowKey(board, cell) : cell.querySelector('[data-field]')?.dataset.field || 'edit';
  const field = (row ? 'tableRowHeights.' : 'tableColumnWidths.') + key;
  const start = row ? cell.offsetHeight : cell.offsetWidth;
  const width = table.offsetWidth;
  return {
    row, start, sign: !row && getComputedStyle(table).direction === 'rtl' ? -1 : 1,
    preview(px) {
      if (row) rowSize(cell, px);
      else {
        cell.style.width = px + 'px';
        table.style.setProperty('--table-width', width + px - start + 'px');
      }
    },
    async save(px, tpl) {
      try {
        await Boards.updateAsync(board._id, px == null ? { $unset: { [field]: '' } } : { $set: { [field]: px } });
      } catch (error) {
        alert(TAPi18n.__('error-notAllowed'));
      } finally {
        if (!tpl.view.isDestroyed) sizeTable(tpl);
      }
    },
  };
}

Template.tableView.events({
  // A range normally snaps the centre of its thumb to the pointer.
  // Keep the grab point fixed even when the thumb spans most of the track.
  'pointerdown .table-view-pan'(event, tpl) {
    const e = event.originalEvent || event;
    if (e.button !== 0 || !e.isPrimary) return;
    event.preventDefault();
    const pan = event.currentTarget;
    const scroll = tpl.find('.table-view-scroll');
    const scale = scroll.scrollWidth / scroll.clientWidth;
    const offset = e.clientX - pan.getBoundingClientRect().left;
    const rtl = getComputedStyle(scroll).direction === 'rtl';
    const position = (rtl ? pan.clientWidth - offset : offset) * scale;
    const start = Math.abs(scroll.scrollLeft);
    if (position < start || position > start + scroll.clientWidth) {
      scroll.scrollLeft = (rtl ? -1 : 1) * (position - scroll.clientWidth / 2);
    }
    const left = scroll.scrollLeft;
    pan.setPointerCapture(e.pointerId);
    pan.onpointermove = move => {
      if (move.pointerId === e.pointerId) scroll.scrollLeft = left + (move.clientX - e.clientX) * scale;
    };
    pan.onlostpointercapture = () => { pan.onpointermove = null; };
  },
  'input .table-view-pan'(event, tpl) {
    const scroll = tpl.find('.table-view-scroll');
    scroll.scrollLeft = event.currentTarget.valueAsNumber * (getComputedStyle(scroll).direction === 'rtl' ? -1 : 1);
  },
  'pointerdown .table-size-grip'(event, tpl) {
    const e = event.originalEvent || event;
    if (e.button !== 0 || tpl.drag) return;
    const dim = dimension(event.currentTarget);
    if (!dim) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(e.pointerId);
    tpl.drag = { dim, id: e.pointerId, origin: dim.row ? e.clientY : e.clientX };
  },
  'pointermove .table-size-grip'(event, tpl) {
    const e = event.originalEvent || event;
    const drag = tpl.drag;
    if (!drag || drag.id !== e.pointerId) return;
    const { dim, origin } = drag;
    const delta = ((dim.row ? e.clientY : e.clientX) - origin) * dim.sign;
    drag.px = boundedSize(dim.start + delta, dim.row);
    dim.preview(drag.px);
  },
  'pointerup, pointercancel, lostpointercapture'(event, tpl) {
    const e = event.originalEvent || event;
    const drag = tpl.drag;
    if (!drag || drag.id !== e.pointerId) return;
    tpl.drag = null;
    if (e.type === 'pointerup' && drag.px && drag.px !== drag.dim.start) drag.dim.save(drag.px, tpl);
    else sizeTable(tpl);
  },
  'dblclick .table-size-grip'(event, tpl) {
    dimension(event.currentTarget)?.save(null, tpl);
  },
  'keydown .table-size-grip'(event, tpl) {
    const dim = dimension(event.currentTarget);
    if (!dim) return;
    const keys = dim.row ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
    if (!keys.includes(event.key) && event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
    const step = event.key === keys[0] ? -10 : 10;
    dim.save(event.key === 'Enter' ? null : boundedSize(dim.start + step * dim.sign, dim.row), tpl);
  },
});

Template.tableView.helpers({
  canResizeTable,
  currentBoard() {
    return Utils.getCurrentBoard();
  },

  // #864: dragging rows and adding cards need the right to write.
  canWrite() {
    const board = Utils.getCurrentBoard();
    return !!board && Utils.currentUserCan('write', board);
  },
  boardLists() {
    const board = Utils.getCurrentBoard();
    return board ? ReactiveCache.getLists({ boardId: board._id, archived: false }, { sort: { sort: 1 } }) : [];
  },
  boardSwimlanes() {
    const board = Utils.getCurrentBoard();
    return board ? ReactiveCache.getSwimlanes({ boardId: board._id, archived: false }, { sort: { sort: 1 } }) : [];
  },

  rows() {
    const tpl = Template.instance();
    const all = tpl.filteredRows.get();
    const start = (currentPage(tpl) - 1) * rowsPerPage;
    const pageRows = isLazyCards() ? all : all.slice(start, start + rowsPerPage);
    return tpl.groupBySwimlane.get()
      ? addSwimlaneGroupHeaders(pageRows)
      : pageRows;
  },

  currentPage() {
    return currentPage(Template.instance());
  },

  totalPages() {
    return totalPages(Template.instance());
  },

  hasPrevPage() {
    return currentPage(Template.instance()) > 1;
  },

  hasNextPage() {
    const tpl = Template.instance();
    return currentPage(tpl) < totalPages(tpl);
  },

  wrapCardTitles() {
    return Template.instance().wrapCardTitles.get();
  },

  sortIcon(field) {
    const tpl = Template.instance();
    if (tpl.sortField.get() !== field) return 'fa-sort';
    return tpl.sortDirection.get() === 'asc' ? 'fa-sort-asc' : 'fa-sort-desc';
  },

  groupBySwimlane() {
    return Template.instance().groupBySwimlane.get();
  },

  // A date column is shown unless BOTH its "Show at Card" (allowsXxxDate) and
  // "Show at Minicard" (allowsXxxDateOnMinicard) board settings are unchecked.
  showReceivedColumn() {
    const board = Utils.getCurrentBoard();
    return !!board && (board.allowsReceivedDate || board.allowsReceivedDateOnMinicard);
  },

  showStartColumn() {
    const board = Utils.getCurrentBoard();
    return !!board && (board.allowsStartDate || board.allowsStartDateOnMinicard);
  },

  showDueColumn() {
    const board = Utils.getCurrentBoard();
    return !!board && (board.allowsDueDate || board.allowsDueDateOnMinicard);
  },

  showEndColumn() {
    const board = Utils.getCurrentBoard();
    return !!board && (board.allowsEndDate || board.allowsEndDateOnMinicard);
  },

  // A swimlane header row spans the whole table: Edit, Card, List and Swimlane,
  // then - except on a small screen - Assignees, Members, Labels and each date
  // column the board shows. A fixed 11 left it one short with all four dates
  // and too wide on a phone.
  columnCount() {
    if (Utils.isMiniScreen()) return 4;
    const board = Utils.getCurrentBoard();
    const dates = !board ? 0 : ['Received', 'Start', 'Due', 'End']
      .filter(kind => board[`allows${kind}Date`] || board[`allows${kind}DateOnMinicard`]).length;
    return 7 + dates;
  },
});

Template.tableView.events({
  // #864: drag a row onto another: its card goes just before that card, in
  // that card's list and swimlane (models/lib/tableViewDrop.js), through
  // the same card.move the board uses.
  'dragstart .js-table-view-row'(event) {
    const dt = event.originalEvent && event.originalEvent.dataTransfer;
    if (dt) {
      dt.setData('text/plain', event.currentTarget.dataset.cardId);
      dt.effectAllowed = 'move';
    }
  },
  'dragover .js-table-view-row'(event) {
    event.preventDefault();
  },
  async 'drop .js-table-view-row'(event) {
    event.preventDefault();
    const dt = event.originalEvent && event.originalEvent.dataTransfer;
    const draggedId = dt && dt.getData('text/plain');
    const dragged = draggedId && ReactiveCache.getCard(draggedId);
    const target = ReactiveCache.getCard(event.currentTarget.dataset.cardId);
    if (!dragged || !target) return;
    const { tableViewDropTarget } = require('/models/lib/tableViewDrop');
    const to = tableViewDropTarget(dragged, target, ReactiveCache.getCards({ listId: target.listId,
      swimlaneId: target.swimlaneId, archived: false }));
    if (!to) return;
    try {
      await dragged.move(to.boardId, to.swimlaneId, to.listId, to.sort);
    } catch (error) {
      console.error('Table view move failed:', error);
    }
  },

  async 'submit .js-table-view-add-card'(event, tpl) {
    event.preventDefault();
    const board = Utils.getCurrentBoard();
    const input = tpl.$('.js-table-view-add-card-title');
    const title = String(input.val() || '').trim();
    if (!board || !title) return;
    try {
      await Meteor.callAsync('tableViewAddCard', { boardId: board._id, title,
        listId: String(tpl.$('.js-table-view-add-card-list').val() || ''),
        swimlaneId: String(tpl.$('.js-table-view-add-card-swimlane').val() || '') });
      input.val('');
    } catch (error) {
      // tableViewAddCard refuses with an error code; show it in the reader's
      // language rather than the code or an English sentence.
      const key = error?.error === 'not-found' ? 'error-list-doesNotExist' : 'error-notAllowed';
      alert(TAPi18n.__(key));
    }
  },

  'click .js-table-view-search-button'(event, tpl) {
    event.preventDefault();
    tpl.searchQuery.set(tpl.$('.js-table-view-search').val() || '');
    tpl.page.set(1);
  },

  'keydown .js-table-view-search'(event, tpl) {
    if (event.keyCode === 13) {
      event.preventDefault();
      tpl.searchQuery.set(tpl.$('.js-table-view-search').val() || '');
      tpl.page.set(1);
    }
  },

  'click .js-table-view-prev-page'(event, tpl) {
    event.preventDefault();
    const current = currentPage(tpl);
    if (current > 1) tpl.page.set(current - 1);
  },

  'click .js-table-view-next-page'(event, tpl) {
    event.preventDefault();
    const current = currentPage(tpl);
    if (current < totalPages(tpl)) tpl.page.set(current + 1);
  },

  'click .js-table-view-toggle-card-title-wrap'(event, tpl) {
    event.preventDefault();
    const wrap = !tpl.wrapCardTitles.get();
    tpl.wrapCardTitles.set(wrap);
    writeTableViewTitleWrap(window.localStorage, Meteor.userId(), wrap);
  },

  'click .js-table-view-sort'(event, tpl) {
    event.preventDefault();
    const selectedField = event.currentTarget.dataset.field;
    if (!selectedField) return;
    const next = nextTableViewSort(
      tpl.sortField.get(),
      tpl.sortDirection.get(),
      selectedField,
    );
    tpl.sortField.set(next.field);
    tpl.sortDirection.set(next.direction);
    tpl.page.set(1);
  },

  'click .js-table-view-toggle-swimlane-groups'(event, tpl) {
    event.preventDefault();
    const enabled = !tpl.groupBySwimlane.get();
    tpl.groupBySwimlane.set(enabled);
    writeTableViewGrouping(window.localStorage, Meteor.userId(), enabled);
    tpl.page.set(1);
  },

  // Clicking the leftmost "Edit" link opens the Card Details popup on top of the
  // Board Table view (same mechanism as opening a card from search results).
  'click .js-table-view-edit-card'(event) {
    event.preventDefault();
    const cardId = event.currentTarget.dataset.cardId;
    if (!cardId) return;
    const board = Utils.getCurrentBoard();
    Meteor.subscribe('popupCardData', cardId, {
      onReady() {
        Session.set('popupCardId', cardId);
        if (board) Session.set('popupCardBoardId', board._id);
        if (!Popup.isOpen()) {
          Popup.open('cardDetails')(event);
        }
      },
    });
  },

  // Adding a date to a card that has none. The data context of each add button
  // is the card (set with `with row.card` in the template), so the popup edits
  // the right card. Editing an existing date is handled by the cardXxxDate
  // badge templates themselves (their own .js-edit-date click handlers).
  'click .js-received-date': Popup.open('editCardReceivedDate'),
  'click .js-start-date': Popup.open('editCardStartDate'),
  'click .js-due-date': Popup.open('editCardDueDate'),
  'click .js-end-date': Popup.open('editCardEndDate'),
});
