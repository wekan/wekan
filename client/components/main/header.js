import { Meteor } from 'meteor/meteor';
import { Session } from 'meteor/session';
import { Tracker } from 'meteor/tracker';
import { ReactiveCache } from '/imports/reactiveCache';
import { TAPi18n } from '/imports/i18n';
import { FlowRouter } from 'meteor/ostrio:flow-router-extra';
import Announcements, {
  announcementVersion,
  shouldShowAnnouncement,
  showAnnouncementToUser,
} from '/models/announcements';
import { Utils } from '/client/lib/utils';
// What this bar calls the page you are on. models/lib/pageTitles.js
import { headerTitle } from '/models/lib/pageTitles';
// The bookmark rules. docs/Features/Pages/Starred.md
import { favoriteUrls, favoriteUrlsEnabled, openFavoriteUrl } from '/client/lib/favoriteUrls';
import { favoriteUrl } from '/models/lib/favoriteUrls';
import { isStarrablePageUrl } from '/models/lib/starredPages';
import { headerPathVar } from '/client/lib/headerPathVar';
import { boardCreationAllowed } from '/client/lib/boardCreationAllowed';
// The right sidebar the hamburger opens. On a board that is the board's own; on
// every other page it is the shared page sidebar.
import { getSidebarInstance } from '/client/features/sidebar/service';
import { toggleAllBoardsSidebar } from '/client/lib/allBoardsSidebar';
import { togglePageSidebar } from '/client/lib/pageSidebar';
import { hasOwnSidebar, hasPageSidebar, hasHamburger } from '/models/lib/pageSidebar';
import {
  ADMIN_PAGE_KEYS,
  ADMIN_PAGES,
  ADMIN_PANEL_ROUTES,
  adminPaneTitle,
} from '/models/lib/adminUrls';
// All Boards is four lists of boards under one name, and a workspace is a tree
// under one of them. models/lib/allBoardsUrls.js
import {
  SECTION_WORKSPACES,
  resolveSection,
  sectionTitleKey,
  splitWorkspacePath,
  workspaceNamePath,
} from '/models/lib/allBoardsUrls';
// The same slugifier a board URL and a workspace URL are built with.
import getSlug from 'limax';
// The All Boards sections - Public has no Lists/Table choice, so it is not one.
const ALL_BOARDS_VIEW_ROUTES = ['home', 'allboards', 'allboards-templates', 'allboards-remaining'];
// Three pages carry a name of their own rather than a fixed one: an admin can
// rename Support and Accessibility, and Import names the source it is importing
// from. Asked for here rather than computed a second time.
import {
  supportPageTitle,
  accessibilityPageTitle,
  importPageTitle,
} from '/client/lib/pageTitleSources';

function customPageTitle(routeName) {
  if (routeName === 'support') return supportPageTitle();
  if (routeName === 'accessibility') return accessibilityPageTitle();
  if (routeName === 'import') return importPageTitle();
  return '';
}
// Drag-to-scroll on the two top header bars (they are not scroll containers
// themselves, so the drag is forwarded to the board canvas / page scroller).
import '/client/lib/headerDragscroll';
const fullscreen = require('/models/lib/fullscreen');

Meteor.subscribe('user-admin');
Meteor.subscribe('boards');
Tracker.autorun(() => {
  const user = ReactiveCache.getCurrentUser();
  Meteor.subscribe('starredPublicBoards', user?.profile?.starredBoards || []);
});
Meteor.subscribe('setting');
Meteor.subscribe('announcements');
Template.header.onCreated(function () {
  const templateInstance = this;
  // Full screen: whether the browser offers it here, and whether the page is in it.
  // Both are set when the header is drawn (onRendered), where there is a document.
  templateInstance.fullscreenSupported = new ReactiveVar(false);
  templateInstance.isFullscreen = new ReactiveVar(false);
  templateInstance.currentSetting = new ReactiveVar();
  templateInstance.isLoading = new ReactiveVar(false);
  templateInstance.subscribe('setting');

  // Publish the page's path so the browser tab can carry it too. Here rather
  // than in `Utils`, because this is the one place that already works it out
  // and the header is on every page. client/lib/headerPathVar.js
  templateInstance.autorun(() => {
    headerPathVar.set(headerFullPath());
  });

});
Template.header.onRendered(function () {
  // The Fullscreen API, where it exists and the page may use it (models/lib/fullscreen.js).
  // The state follows the browser's own events, so leaving with Esc, or with the
  // browser's own control, changes the icon too.
  this.fullscreenSupported.set(fullscreen.isSupported(document));
  this.isFullscreen.set(fullscreen.isFullscreen(document));
  this.onFullscreenChange = () => this.isFullscreen.set(fullscreen.isFullscreen(document));
  fullscreen.CHANGE_EVENTS.forEach(name => document.addEventListener(name, this.onFullscreenChange));

  this.autorun(() => {
    Meteor.userId();
    FlowRouter.watchPathChange();
    Tracker.afterFlush(() => {
      if (!this.view.isDestroyed) Utils.watchHeaderHeight();
    });
  });
});

Template.header.onDestroyed(function () {
  if (this.onFullscreenChange) {
    fullscreen.CHANGE_EVENTS.forEach(name => document.removeEventListener(name, this.onFullscreenChange));
  }
});

Template.header.helpers({
  fullscreenSupported() {
    return Template.instance().fullscreenSupported.get();
  },
  isFullscreen() {
    return Template.instance().isFullscreen.get();
  },
  logoSettingsReady() {
    return Template.instance().subscriptionsReady();
  },
  // The page's title, beside the house icon. A board's own title wherever there
  // is a board; otherwise the page's, by route name. Two helpers rather than
  // one string, because a translated title has to go through {{_ }} and a board
  // title must NOT (it is user text, and a board called "settings" is not the
  // Admin Panel). docs/Features/Header-Bar/Header.md
  // How many boards are starred, shown on the button the way a board's own star
  // shows its count. Nothing is shown when none are.
  // The button carries no star icon any more, so this number IS its label -
  // shown even at zero, or the button would be a bare caret with nothing to
  // say what it opens.
  starredBoardsCount() {
    const user = ReactiveCache.getCurrentUser();
    if (!user) return 0;
    // Boards, pages, swimlanes, lists AND cards (#1172): the group is one list
    // of the places you keep, like a browser's bookmarks, so a count that left
    // any kind out would undercount what the dropdown actually shows.
    // docs/Features/Pages/Starred.md
    return (user.starredCount ? user.starredCount() : 0) + favoriteUrls().length;
  },

  // The star at the end of the group, on a page that is not a board: it stars
  // THIS PAGE. On a board the board's own star is drawn there instead - the
  // board is what you are looking at, and its star is the one that already
  // counts stars from every member.
  isPageStarrable() {
    if (Utils.getCurrentBoardId()) return false;
    return isStarrablePageUrl(currentPagePath());
  },

  isCurrentPageStarred() {
    const user = ReactiveCache.getCurrentUser();
    return Boolean(user && user.hasStarredPage && user.hasStarredPage(currentPagePath()));
  },

  // Which page's view menu to draw, if any.
  isBoardPage() {
    return Boolean(Utils.getCurrentBoardId());
  },
  // True when the title in this bar is a BOARD's title and the user may rename
  // it: the title text itself is then the rename button. The pencil that used
  // to sit beside it is gone - one thing to click, not two that did the same.
  canEditBoardTitle() {
    return Boolean(
      Utils.getCurrentBoardId() && ReactiveCache.getCurrentUser()?.isBoardAdmin(),
    );
  },
  isAllBoardsPage() {
    return ALL_BOARDS_VIEW_ROUTES.includes(FlowRouter.getRouteName());
  },

  // #4475: hide the top-bar "+" when board creation is restricted to admins
  // and the current user is not one. Enforcement itself is server-side.
  canCreateBoard() {
    return boardCreationAllowed();
  },

  // The Admin Panel is four routes; its tabs show on all of them - and on
  // Admin Panel / Cloud, which exists only where the server has CLOUD.
  isAdminPanel() {
    const route = FlowRouter.getRouteName();
    return ADMIN_PANEL_ROUTES.includes(route) || route === 'cloud-admin';
  },

  // Whether to draw the hamburger at all. A page with no sidebar and nothing to
  // put in one must not offer a control that opens an empty panel.
  hasSidebar() {
    const route = FlowRouter.getRouteName();
    // All Boards has a sidebar but no hamburger: its controls are in this bar,
    // and Search and Multi-Selection open the sidebar into their own view. A
    // hamburger there would open a menu listing what is already one click away.
    if (!hasHamburger(route)) return false;
    return Boolean(Utils.getCurrentBoardId()) || hasOwnSidebar(route) || hasPageSidebar(route);
  },

  headerTitleKey() {
    const route = FlowRouter.getRouteName();
    const board = Utils.getCurrentBoard();
    return headerTitle(route, board && board.title, customPageTitle(route)).key || '';
  },
  headerTitleText() {
    const route = FlowRouter.getRouteName();
    const board = Utils.getCurrentBoard();
    return headerTitle(route, board && board.title, customPageTitle(route)).title || '';
  },
  // The whole path as ONE string, for the title's tooltip: "All Boards /
  // Starred", "Admin Panel / Settings / Version".
  //
  // The bar shows only the ROOT now. The path is what the page is, but it grows
  // - a workspace nests as deep as its tree does - and this bar is the one
  // strip always on screen and already short of width. The root names the
  // place; the tooltip carries the rest.
  //
  // Resolved here rather than in the template because a `title` attribute is
  // plain text: it cannot hold the `{{_ }}` calls the visible version used. A
  // workspace's own name still does NOT go through the translator.
  headerTitleFullPath() {
    return headerFullPath();
  },
});

// The whole path as ONE string: "All Boards / Starred", "Admin Panel /
// Settings / Version". A plain function, because both the tooltip helper and
// the browser tab need it and a Blaze helper cannot be called from outside its
// template.
function headerFullPath() {
  const route = FlowRouter.getRouteName();
  const board = Utils.getCurrentBoard();
  const title = headerTitle(route, board && board.title, customPageTitle(route));
  const root = title.key ? TAPi18n.__(title.key) : title.title;
  const parts = [root].concat(
    headerTitleTrailOf().map(part => (part.key ? TAPi18n.__(part.key) : part.title)),
  );
  return parts.filter(Boolean).join(' / ');
}

// The page's own address, relative - what a bookmark stores.
//
// From the ROUTER rather than from `window.location`, so it is reactive: the
// star has to turn hollow the moment you navigate away from a page you starred,
// and `window.location.pathname` is not something Blaze can watch.
//
// The query string comes with it. `/allboards/workspaces/engineering` and the
// same page with a filter on are two different things to bookmark, and dropping
// the query would silently star the wrong one.
function currentPagePath() {
  const current = FlowRouter.current();
  if (!current) return '';
  const path = current.path || '';
  return typeof path === 'string' ? path : '';
}

// The path after the page's own name: "Settings / Version" under Admin Panel,
// "Workspaces / Engineering / Backend" under All Boards.
//
// ONE list rather than a helper per segment, because the two pages that have a
// path do not have the same NUMBER of segments - the Admin Panel always has
// two, and a workspace has as many as its tree is deep. A fixed set of helpers
// can only serve whichever page was written first.
//
// Each entry is one of the two forms a left-menu entry has: `key` for something
// translated, `title` for text that must NOT go through the translator - a
// workspace's name is what the person typed, and a workspace called "starred"
// is not the Starred section.
//
// A plain function, not a helper: the tooltip needs it too, and a Blaze helper
// cannot call a sibling helper (`this` there is the data context).
//
// Read from the URL and from the user document, never from the pages
// themselves: the header is a separate Blaze instance, and importing a page
// module from here once ran it before its own template was registered, which
// threw and aborted every module after it.
function headerTitleTrailOf() {
    const route = FlowRouter.getRouteName();

    // A board's title is the whole name of that page, so there is no path.
    if (Utils.getCurrentBoardId()) return [];

    const page = ADMIN_PAGE_KEYS.find(k => ADMIN_PAGES[k].routeName === route);
    if (page) {
      const subKey = headerTitle(route).subKey;
      const params = FlowRouter.current().params || {};
      const pane = adminPaneTitle(page, params.pane || ADMIN_PAGES[page].defaultSlug);
      const trail = subKey ? [{ key: subKey }] : [];
      if (pane.titleKey) trail.push({ key: pane.titleKey });
      else if (pane.title) trail.push({ title: pane.title });
      return trail;
    }

    if (!ALL_BOARDS_VIEW_ROUTES.includes(route)) return [];
    const params = FlowRouter.current().params || {};
    const section = resolveSection(params.section);
    const trail = [{ key: sectionTitleKey(section) }];
    if (section !== SECTION_WORKSPACES) return trail;
    // The workspaces the URL walks through, by NAME. The tree is on the user
    // document, which is where the All Boards page reads it from too.
    const user = ReactiveCache.getCurrentUser();
    const tree = (user && user.profile && user.profile.boardWorkspacesTree) || [];
    for (const name of workspaceNamePath(tree, splitWorkspacePath(params.path), getSlug)) {
      trail.push({ title: name });
    }
    return trail;
}

Template.header.helpers({

  // Settings arrive after the header's first render. Keep an accessible name
  // on the stock logo during that short loading interval as well.
  headerLogoAlt() {
    return ReactiveCache.getCurrentSetting()?.productName || 'WeKan';
  },

  wrappedHeader() {
    return !Session.get('currentBoard');
  },

  hideLogo() {
    return Utils.isMiniScreen() && Session.get('currentBoard');
  },

  appIsOffline() {
    const status = Meteor.status();
    return ['waiting', 'failed', 'offline'].includes(status.status);
  },

  appOfflineMessage() {
    const status = Meteor.status();

    if (status.status === 'failed' && status.reason) {
      return status.reason;
    }

    if (status.status === 'offline') {
      return 'Connection is paused.';
    }

    return null;
  },

  canReconnectNow() {
    const status = Meteor.status();
    return ['waiting', 'failed', 'offline'].includes(status.status);
  },

  announcementForUser() {
    const user = ReactiveCache.getCurrentUser();
    return showAnnouncementToUser({
      userId: user && user._id,
      board: Utils.getCurrentBoard(),
    });
  },

  hasAnnouncement() {
    const announcement = Announcements.findOne();
    if (!announcement || !announcement.enabled) {
      return false;
    }
    const version = announcementVersion(announcement);
    const user = Meteor.user();
    const dismissedVersion =
      (user && user.profile && user.profile.dismissedAnnouncementVersion) || null;
    return shouldShowAnnouncement({
      enabled: announcement.enabled,
      version,
      dismissedVersion,
    });
  },

  announcement() {
    $('.announcement').show();
    const announcement = Announcements.findOne();
    return announcement && announcement.body;
  },

  mobileMode() {
    const sessionMode = Session.get('wekan-mobile-mode');
    if (sessionMode !== undefined) {
      return sessionMode;
    }
    return Utils.getMobileMode();
  },

  // #6680 follow-up: whether every .js-header-collapsible-icon (mobile/
  // desktop toggle through the notification bell) is hidden. A plain,
  // per-viewer, per-session preference - not persisted - the same shape as
  // mobileMode() above, not a board setting like the resize locks are.
  headerIconsCollapsed() {
    return !!Session.get('wekan-header-icons-collapsed');
  },
});

Template.header.events({
  // Full screen on and off. The request is made inside this click, which is the
  // user gesture browsers require; a refusal is not an error (models/lib/fullscreen.js).
  // The anchor activates on Enter. Its button role also promises Space.
  'keydown .js-toggle-fullscreen'(event) {
    if (event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) event.currentTarget.click();
  },
  'click .js-toggle-fullscreen'(event) {
    event.preventDefault();
    fullscreen.toggle(document);
  },

  // The starred boards, by name. They were listed inline in this bar; the bar
  // is one row now and the names are in the popup. docs/Features/Header-Bar/Header.md
  // Titled "Starred Boards", from the key the app already has for that phrase,
  // rather than a `starredBoardsPopup-title` of its own: the convention key
  // would be a second copy of one phrase in all 147 language files, English in
  // every one of them at first, so most languages would show English for
  // something they have already translated. A title also gives the popup its
  // header, and with it the close button - without one it renders as a
  // `no-title` pop-over with nothing to shut it but clicking away.
  'click .js-open-starred-boards': Popup.open('starredBoards', { titleKey: 'allboards.starred' }),

  // Rename the board by clicking its name. The popup is the EXISTING
  // `boardChangeTitlePopup` - the same form the pencil opened, with the title
  // and the description in it - so this changes only what you click to get
  // there. It is opened with the board as its data context, because this bar's
  // context is the page and not the board, and the form fills its fields from
  // `title` and `description`.
  'click .js-edit-board-title'(evt) {
    const board = Utils.getCurrentBoard();
    if (!board || !ReactiveCache.getCurrentUser()?.isBoardAdmin()) return;
    Popup.open('boardChangeTitle').call(board, evt);
  },

  // Star the page you are on, or unstar it. The title stored with it is the
  // one in the browser tab - "Product name - All Boards / Remaining" - because
  // that is what the dropdown lists, and a row saying `/allboards/remaining`
  // would make the reader parse a path to find out where it goes.
  'click .js-star-page'(evt) {
    evt.preventDefault();
    const url = currentPagePath();
    if (!isStarrablePageUrl(url)) return;
    Meteor.call('toggleStarredPage', url, document.title || url, (err) => {
      if (err) console.error(err);
    });
  },
  // The one hamburger, in the bar that is always on screen. Which sidebar it
  // toggles depends on where you are: a board has its own, and every other page
  // shares one. docs/Features/Header-Bar/Header.md
  'click .js-toggle-page-sidebar'(evt) {
    evt.preventDefault();
    const boardSidebar = Utils.getCurrentBoardId() ? getSidebarInstance() : null;
    if (boardSidebar && typeof boardSidebar.toggle === 'function') {
      boardSidebar.toggle();
      return;
    }
    // All Boards and Public keep their own; every other page shares one.
    if (hasOwnSidebar(FlowRouter.getRouteName())) {
      toggleAllBoardsSidebar();
      return;
    }
    togglePageSidebar();
  },
  'click .js-create-board': Popup.open('headerBarCreateBoard'),
  'click .js-mobile-mode-toggle'() {
    const currentMode = Utils.getMobileMode();
    Utils.setMobileMode(!currentMode);
  },
  'click .js-close-announcement'() {
    $('.announcement').hide();
    // Permanently dismiss the current announcement for this user (#6051).
    // The banner reappears only when the admin changes the announcement text.
    Meteor.call('dismissAnnouncement', (err) => {
      if (err && process.env.DEBUG === 'true') {
        console.error('dismissAnnouncement error', err);
      }
    });
  },
  'click .js-select-list'() {
    Session.set('currentList', this._id);
    Session.set('currentCard', null);
  },
  'click .js-toggle-desktop-drag-handles'() {
    // Toggle the EFFECTIVE state and store it EXPLICITLY, so the choice sticks on
    // a touch screen too. Storing "off" as a real `false` (rather than removing
    // the setting) is what lets Utils.showDragHandles() tell "turned off" apart
    // from "never chosen", which is the only reason the toggle could not hide the
    // handles on a touch device.
    const show = !Utils.showDragHandles();
    const currentUser = Meteor.user();
    if (currentUser) {
      Meteor.call('toggleDesktopDragHandles', show);
    } else {
      window.localStorage.setItem('showDesktopDragHandles', show ? 'true' : 'false');
      location.reload();
    }
  },
  // #6680 follow-up: collapse every icon from the mobile/desktop toggle
  // through the notification bell, right beside the Home icon. Purely
  // visual and per-session, like mobileMode() - see headerIconsCollapsed().
  'click .js-toggle-header-icons-collapsed'() {
    Session.set('wekan-header-icons-collapsed', !Session.get('wekan-header-icons-collapsed'));
  },
  'click .js-open-bookmarks'(evt) {
    // Desktop: open popup, Mobile: route to page
    if (Utils.isMiniScreen()) {
      FlowRouter.go('bookmarks');
    } else {
      Popup.open('bookmarks')(evt);
    }
  },
});

Template.offlineWarning.events({
  'click a.app-try-reconnect'(event) {
    event.preventDefault();
    Meteor.reconnect();
  },
});

// #1172: the shared query behind both the header bookmarks dropdown below AND
// the full "Starred" page (client/components/main/starredItems.js) - one
// place resolves the four `profile.starred*` id arrays into docs, so the two
// views can never drift into different logic for "what is starred". Exported
// so starredItems.js can import it rather than duplicate it (see
// tests/starredItemsSharedQuery.test.cjs, which pins that there is only one
// definition of this resolution in the source tree).
//
// `cap`, when given, keeps only the `cap` MOST RECENTLY starred of each type -
// the dropdown is a shortcut, not an unbounded list - and ordering is always
// most-recently-starred first: `$addToSet` appends, so the id arrays are
// oldest-first and are read in reverse.
export function starredItemsByType(user, cap) {
  const profile = (user && user.profile) || {};
  const resolve = (ids, finder) => {
    if (!Array.isArray(ids) || !ids.length) return [];
    const found = finder({ _id: { $in: ids } }) || [];
    const docs = Array.isArray(found) ? found : (found.fetch ? found.fetch() : []);
    const byId = new Map(docs.map(doc => [doc._id, doc]));
    const ordered = [...ids].reverse().map(id => byId.get(id)).filter(Boolean);
    return cap ? ordered.slice(0, cap) : ordered;
  };
  return {
    boards: resolve(profile.starredBoards, sel => ReactiveCache.getBoards(sel)),
    swimlanes: resolve(profile.starredSwimlanes, sel => ReactiveCache.getSwimlanes(sel)),
    lists: resolve(profile.starredLists, sel => ReactiveCache.getLists(sel)),
    cards: resolve(profile.starredCards, sel => ReactiveCache.getCards(sel)),
  };
}

// The number of rows the dropdown shows per new type before "see all" takes
// over - a reasonable cap, not the unbounded list the full Starred page is.
const DROPDOWN_ITEMS_PER_TYPE = 5;

// The dropdown lists several kinds of thing, so "is it empty" is a question
// about all of them. Without this the "Star a board to add a shortcut" line
// was drawn under a list of starred pages, because the `each` it hung off
// only knew about boards. docs/Features/Pages/Starred.md
Template.favoriteWebsitePopup.helpers({ favoriteUrlsEnabled });

Template.starredBoardsPopup.helpers({
  favoriteUrlsEnabled,
  favoriteUrls,
  hasAnyStarred() {
    const user = ReactiveCache.getCurrentUser();
    if (!user) return false;
    const boards = user.starredBoards ? user.starredBoards() : [];
    const pages = user.starredPages ? user.starredPages() : [];
    return boards.length + pages.length + favoriteUrls().length > 0 || Template.instance().hasAnyNewStarred();
  },

  // #1172: swimlanes, lists and cards, each capped and most-recently-starred
  // first, with a "see all" link to the full Starred page.
  starredSwimlanes() {
    const user = ReactiveCache.getCurrentUser();
    return user ? starredItemsByType(user, DROPDOWN_ITEMS_PER_TYPE).swimlanes : [];
  },
  starredLists() {
    const user = ReactiveCache.getCurrentUser();
    return user ? starredItemsByType(user, DROPDOWN_ITEMS_PER_TYPE).lists : [];
  },
  starredCards() {
    const user = ReactiveCache.getCurrentUser();
    return user ? starredItemsByType(user, DROPDOWN_ITEMS_PER_TYPE).cards : [];
  },
});

Template.starredBoardsPopup.onCreated(function () {
  this.hasAnyNewStarred = () => {
    const user = ReactiveCache.getCurrentUser();
    if (!user) return false;
    const groups = starredItemsByType(user);
    return groups.swimlanes.length + groups.lists.length + groups.cards.length > 0;
  };
});

Template.starredBoardsPopup.events({
  async 'submit .js-add-favorite-url'(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const { favoriteName, address } = form.elements;
    const entry = favoriteUrl(favoriteName.value, address.value);
    if (!entry) {
      const field = favoriteName.value.trim() ? address : favoriteName;
      field.setCustomValidity(field === address ? 'https://kanban.example.org' : TAPi18n.__('name'));
      field.reportValidity();
      field.setCustomValidity('');
      return;
    }
    try {
      await Meteor.callAsync('addFavoriteUrl', entry.title, entry.url);
      form.reset();
    } catch (error) {
      window.alert(TAPi18n.__('error') + ' — ' + entry.url);
    }
  },

  'click .js-open-favorite-url': openFavoriteUrl,
});
