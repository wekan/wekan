import { ReactiveVar } from 'meteor/reactive-var';
import { Tracker } from 'meteor/tracker';
import { isLazyCards } from './lazyCards';
import { Utils } from './utils';

// Retain the sized shell as a scroll target. Blaze destroys its descendants
// (including template-scoped subscriptions) when they leave the overscan.
export function observeBoardArea(template, lane = false) {
  template.onCreated(function() {
    this.nearBoardArea = new ReactiveVar(false);
  });
  template.onRendered(function() {
    const tpl = this;
    tpl.autorun(computation => {
      const data = Template.currentData();
      if (!data || !isLazyCards(data.boardId) || Utils.isMiniScreen() ||
          typeof IntersectionObserver === 'undefined' ||
          (lane && Utils.getSwimlaneCollapseState(data))) return;
      let disposed = false;
      computation.onInvalidate(() => { disposed = true; });
      Tracker.afterFlush(() => {
        if (disposed || tpl.view.isDestroyed) return;
        const node = tpl.find(lane ? '.js-swimlane' : '.js-list');
        if (!node) return;
        let left = 0;
        let inside = false;
        const pinned = new MutationObserver(() => update());
        const update = () => {
          if (disposed) return;
          const show = inside || node.contains(document.activeElement) ||
            !!node.querySelector('.ui-sortable-helper, .ui-sortable-placeholder, .is-editing, .js-card-details');
          pinned.disconnect();
          if (!inside && show) pinned.observe(node, {
            subtree: true, childList: true, attributes: true, attributeFilter: ['class'],
          });
          if (tpl.nearBoardArea.get() === show) return;
          if (lane && !show) {
            left = node.scrollLeft;
            node.style.minHeight = node.offsetHeight + 'px';
          }
          tpl.nearBoardArea.set(show);
          if (lane && show) Tracker.afterFlush(() => {
            if (!node.isConnected) return;
            node.style.minHeight = '';
            node.scrollLeft = left;
          });
        };
        const observer = new IntersectionObserver(entries => {
          inside = entries[entries.length - 1].isIntersecting;
          update();
        }, {
          root: lane ? node.closest('.board-canvas') : node.closest('.js-lists'),
          rootMargin: lane ? '300px 0px' : '0px 320px',
        });
        observer.observe(node);
        node.addEventListener('focusout', updateAfterFocus);
        function updateAfterFocus() { Tracker.afterFlush(update); }
        computation.onInvalidate(() => {
          observer.disconnect();
          pinned.disconnect();
          node.removeEventListener('focusout', updateAfterFocus);
          node.style.minHeight = '';
        });
      });
    });
  });
}

export function renderBoardArea(boardId) {
  return !boardId || !isLazyCards(boardId) || Utils.isMiniScreen() ||
    typeof IntersectionObserver === 'undefined' || Template.instance().nearBoardArea.get();
}
