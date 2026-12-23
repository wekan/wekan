import { ReactiveCache } from '/imports/reactiveCache';
import { ReactiveVar } from 'meteor/reactive-var';
const { notHelperBoardTitle } = require('/models/lib/helperBoards');

// Match active memberships on the same member record. A former member
// can still see metadata for a public board in the global subscription.
function bigboardQuery() {
  return {
    archived: false,
    type: 'board',
    members: { $elemMatch: { userId: Meteor.userId(), isActive: { $ne: false } } },
    title: notHelperBoardTitle(),
  };
}

Template.bigboardView.onCreated(function () {
  const instance = this;
  instance.subsReady = new ReactiveVar(false);
  // The global boards subscription supplies the picker. Only subscribe to
  // card data for boards selected in this view. Null follows new memberships.
  instance.selection = new ReactiveVar(null);
  instance.available = () => ReactiveCache.getBoards(bigboardQuery(), { sort: { sort: 1 } });
  instance.selected = () => {
    const ids = instance.selection.get();
    return instance.available().filter(board => !ids || ids.has(board._id));
  };
  instance.autorun(() => {
    const boards = instance.selected();
    let allReady = true;
    boards.forEach((board) => {
      const handle = instance.subscribe('board', board._id, false);
      if (!handle.ready()) allReady = false;
    });
    instance.subsReady.set(allReady);
  });
});

Template.bigboardView.helpers({
  isLoading() {
    return !Template.instance().subsReady.get();
  },
  availableBoards() {
    return Template.instance().available();
  },
  multipleSwimlanes() {
    return this.swimlanes().length > 1;
  },
  boardSelected() {
    const ids = Template.instance().selection.get();
    return !ids || ids.has(this._id);
  },
  bigboardBoards() {
    return Template.instance().selected();
  },
  hasBoards() {
    return Template.instance().selected().length > 0;
  },
});

Template.bigboardView.events({
  'mousedown .bigboard-controls, mousedown .bigboard-board-title'(event) {
    event.stopPropagation();
  },
  'change .js-bigboard-select'(event, instance) {
    const ids = new Set(instance.selected().map(board => board._id));
    const { checked, value } = event.currentTarget;
    if (checked) ids.add(value);
    else ids.delete(value);
    instance.selection.set(ids);
  },
  'click .js-bigboard-all'(event, instance) {
    instance.selection.set(null);
  },
  'click .js-bigboard-none'(event, instance) {
    instance.selection.set(new Set());
  },
  'click .js-bigboard-fold'(event, instance) {
    for (const section of instance.findAll('details.bigboard-board')) {
      section.open = event.currentTarget.dataset.open === 'true';
    }
  },
});
