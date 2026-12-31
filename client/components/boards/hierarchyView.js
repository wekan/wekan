import { Template } from 'meteor/templating';
import { ReactiveVar } from 'meteor/reactive-var';
import { ReactiveCache } from '/imports/reactiveCache';
import { Filter } from '/client/lib/filter';
import { Utils } from '/client/lib/utils';

const { cardHierarchy, visibleHierarchy } = require('/models/lib/cardHierarchy');
const { issueTypeBadge } = require('/models/lib/issueTypeIcon');

Template.hierarchyView.onCreated(function() {
  this.collapsed = new ReactiveVar(new Set());
  this.rows = new ReactiveVar([]);
  this.autorun(() => {
    const boardId = Utils.getCurrentBoardId();
    if (!boardId) return this.rows.set([]);
    const lists = ReactiveCache.getLists({ boardId, archived: false });
    const titles = new Map(lists.map(list => [list._id, list.title]));
    const cards = ReactiveCache.getCards(Filter.mongoSelector({
      boardId, archived: false, type: { $nin: ['template-card', 'cardType-linkedBoard'] },
    }), { sort: { sort: 1, _id: 1 } });
    this.rows.set(cardHierarchy(cards).map(row => ({
      ...row,
      status: titles.get(row.card.listId),
      badge: issueTypeBadge(row.card.scrum?.issueType),
      indent: Math.min(row.depth, 12) * 1.5,
    })));
  });
});

Template.hierarchyView.helpers({
  rows() {
    const tpl = Template.instance();
    return visibleHierarchy(tpl.rows.get(), tpl.collapsed.get());
  },
  hasBranches() {
    return Template.instance().rows.get().some(row => row.count);
  },
  expandedState() {
    return String(this.expanded);
  },
});

Template.hierarchyView.events({
  'mousedown .hierarchy-view, touchstart .hierarchy-view'(event) {
    event.stopPropagation();
  },
  'click .js-hierarchy-toggle'(event, tpl) {
    const collapsed = new Set(tpl.collapsed.get());
    if (!collapsed.delete(this._id)) collapsed.add(this._id);
    tpl.collapsed.set(collapsed);
  },
  'click .js-hierarchy-expand'(event, tpl) {
    tpl.collapsed.set(new Set());
  },
  'click .js-hierarchy-collapse'(event, tpl) {
    tpl.collapsed.set(new Set(tpl.rows.get().filter(row => row.count).map(row => row._id)));
  },
});
