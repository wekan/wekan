import { ReactiveCache } from '/imports/reactiveCache';
import { FlowRouter } from 'meteor/ostrio:flow-router-extra';
import { findWhere } from '/imports/lib/collectionHelpers';
import { TAPi18n } from '/imports/i18n';
import { Markdown } from 'meteor/wekan-markdown';
import { Utils } from '/client/lib/utils';
import { memberMatchesTerm } from '/models/lib/memberAutocomplete';
import { internalCardPath } from '/models/lib/internalCardLink';
import { parseAllowedUrlSchemes, hrefScheme, BUILT_IN, NEVER_LINKED } from '/models/lib/urlSchemeAllowlist';
import autosize from 'autosize';
var converter = require('@wekanteam/html-to-markdown');

function syncMarkdownExternalLinkPattern(setting) {
  const pattern = {
    prefix: (setting && setting.externalLinkPatternPrefix) || '',
    urlTemplate: (setting && setting.externalLinkPatternUrl) || '',
  };
  const current = Markdown.externalLinkPattern.get();
  // ReactiveVar compares objects by identity. Setting a new object on every
  // viewer render would invalidate that viewer again indefinitely.
  if (current?.prefix !== pattern.prefix || current?.urlTemplate !== pattern.urlTemplate) {
    Markdown.externalLinkPattern.set(pattern);
  }
  // #1463: the further rules and abbreviations, by the same identity rule.
  const rules = (setting && setting.externalLinkRules) || '';
  const aliases = (setting && setting.externalLinkIdentifierAliases) || '';
  const currentRules = Markdown.externalLinkRules.get();
  if (currentRules?.rules !== rules || currentRules?.aliases !== aliases) {
    Markdown.externalLinkRules.set({ rules, aliases });
  }
}

// wekan/wekan#3218: the custom URL schemes the administrator allows as links,
// pushed into the wekan-markdown package (which cannot read settings) and
// returned for the viewer's own sanitizer pass. Same identity rule as above:
// only set the ReactiveVar when the list actually changed.
function syncMarkdownUrlSchemes(setting) {
  const schemes = parseAllowedUrlSchemes(setting && setting.automaticLinkedUrlSchemes);
  if (typeof Markdown !== 'undefined' && Markdown.urlSchemes) {
    const current = Markdown.urlSchemes.get();
    if (current.length !== schemes.length || current.some((name, i) => name !== schemes[i])) {
      Markdown.urlSchemes.set(schemes);
    }
  }
  return schemes;
}

// WCAG 4.1.2: a field has a name. The including template passes the KEY of its
// name (labelKey="comment"), and the editor translates it, as every included
// template does (tests/jadeInclusionArgsNoMustache.test.cjs).
Template.editor.helpers({
  labelText() {
    const data = Template.currentData() || {};
    return data.labelKey ? TAPi18n.__(data.labelKey) : null;
  },
});

const specialHandles = [
  {userId: 'board_members', username: 'board_members'},
  {userId: 'card_members', username: 'card_members'},
  {userId: 'board_assignees', username: 'board_assignees'},
  {userId: 'card_assignees', username: 'card_assignees'}
];
const cardSpecialHandles = [
  {userId: 'card_members', username: 'card_members'},
  {userId: 'card_assignees', username: 'card_assignees'}
];
const boardSpecialHandles = [
  {userId: 'board_members', username: 'board_members'},
  {userId: 'board_assignees', username: 'board_assignees'}
];
const specialHandleNames = specialHandles.map(m => m.username);


Template.editor.onRendered(function () {
    const tpl = this;
    const textareaSelector = 'textarea';
    const mentions = [
      // User mentions
      {
        match: /\B@([\w.-]*)$/,
        search(term, callback) {
          const currentBoard = Utils.getCurrentBoard();
          // Shared with the add-card '@' mention (models/lib/memberAutocomplete):
          // case-insensitive substring match on username OR full name, and safe
          // when getUser() returns null (previously threw on user.username).
          const users = currentBoard
            .activeMembers()
            .map(member => {
              const user = ReactiveCache.getUser(member.userId);
              return memberMatchesTerm(user, term) ? user : null;
            })
            .filter(Boolean);
          // Order: 1. Users, 2. Card-specific options, 3. Board-wide options
          callback([...new Set([...users, ...cardSpecialHandles, ...boardSpecialHandles])]);
        },
        template(user) {
          if (user.profile && user.profile.fullname) {
            return (user.profile.fullname + " (" + user.username + ")");
          }
          // Translate special group mentions
          if (specialHandleNames.includes(user.username)) {
            return TAPi18n.__(user.username);
          }
          return user.username;
        },
        replace(user) {
          if (user.profile && user.profile.fullname) {
            return `@${user.username} (${user.profile.fullname}) `;
          }
          return `@${user.username} `;
        },
        index: 1,
      },
    ];

    const $textarea = tpl.$(textareaSelector);
    autosize($textarea);
    $textarea.escapeableTextComplete(mentions);
});

Template.editor.events({
    'click a.fa.fa-copy'(event, tpl) {
      const $editor = tpl.$('textarea.editor');
      const promise = Utils.copyTextToClipboard($editor[0].value);

      const $tooltip = tpl.$('.copied-tooltip');
      Utils.showCopied(promise, $tooltip);
    },
    'click a.fa.fa-brands.fa-markdown'(event, tpl) {
      const $editor = tpl.$('textarea.editor');
      $editor[0].value = converter.convert($editor[0].value);
    },
    // #5149: the code-block copy button is now (re)added by Template.viewer
    // .onRendered for every viewer render, so it no longer needs to be poked
    // after closing the inline editor.
});

import DOMPurify from 'dompurify';
import { sanitizeHTML } from '/imports/lib/secureDOMPurify';

// Additional  safeAttrValue function to allow for other specific protocols
// See https://github.com/leizongmin/js-xss/issues/52#issuecomment-241354114

/*
function mySafeAttrValue(tag, name, value, cssFilter) {
  // only when the tag is 'a' and attribute is 'href'
  // then use your custom function
  if (tag === 'a' && name === 'href') {
    // only filter the value if starts with 'cbthunderlink:' or 'aodroplink'
    if (
      /^thunderlink:/gi.test(value) ||
      /^cbthunderlink:/gi.test(value) ||
      /^aodroplink:/gi.test(value) ||
      /^onenote:/gi.test(value) ||
      /^file:/gi.test(value) ||
      /^abasurl:/gi.test(value) ||
      /^conisio:/gi.test(value) ||
      /^mailspring:/gi.test(value)
    ) {
      return value;
    } else {
      // use the default safeAttrValue function to process all non cbthunderlinks
      return sanitizeXss.safeAttrValue(tag, name, value, cssFilter);
    }
  } else {
    // use the default safeAttrValue function to process it
    return sanitizeXss.safeAttrValue(tag, name, value, cssFilter);
  }
}
*/

// XXX I believe we should compute a HTML rendered field on the server that
// would handle markdown and user mentions. We can simply have two
// fields, one source, and one compiled version (in HTML) and send only the
// compiled version to most users -- who don't need to edit.
// In the meantime, all the transformation are done on the client using the
// Blaze API.
const at = HTML.CharRef({ html: '&commat;', str: '@' });
Blaze.Template.registerHelper(
  'mentions',
  new Template('mentions', function() {
    const view = this;
    // Admin Panel / Features / Security: read the setting FIRST (a reactive dependency
    // of this viewer) and push the "always show all code as plain text" flag into the
    // wekan-markdown package BEFORE rendering the inner markdown below. Doing it here —
    // not only in the separate startup autorun — removes a re-render race: this viewer
    // already re-renders whenever the setting doc changes (it reads it for stripLinks),
    // and the inner markdown helper then reads the up-to-date flag in the SAME
    // synchronous render, so toggling "always show all code as plain text" takes effect
    // immediately. Without this the viewer could re-render (setting changed) BEFORE the
    // startup autorun updated the flag, read the stale value, and never re-render again
    // since it does not itself depend on that ReactiveVar.
    const setting = ReactiveCache.getCurrentSetting();
    if (typeof Markdown !== 'undefined' && Markdown.alwaysShowCodeAsText) {
      Markdown.alwaysShowCodeAsText.set(!!(setting && setting.alwaysShowCodeAsText));
    }
    // wekan/wekan#3069: same same-render-pass reasoning as alwaysShowCodeAsText
    // above, for the external issue-tracker autolink pattern.
    if (typeof Markdown !== 'undefined' && Markdown.externalLinkPattern) {
      syncMarkdownExternalLinkPattern(setting);
    }
    const urlSchemes = syncMarkdownUrlSchemes(setting);
    let content = Blaze.toHTML(view.templateContentBlock);
    // Admin Panel / Features: when "render links as plain text" is enabled, every
    // link (markdown [label](url) and raw HTML <a href>) is stripped to plain,
    // non-clickable text everywhere rich text is shown. Reactive: toggling the
    // setting re-renders viewers.
    const stripLinks = !!(setting && setting.renderLinksAsPlainText);
    const currentBoard = Utils.getCurrentBoard();
    if (!currentBoard)
      return HTML.Raw(sanitizeHTML(content, { stripLinks, urlSchemes }));
    const knowedUsers = [...new Set([...currentBoard.members
      .filter(member => member.isActive)
      .map(member => {
        // #6745: only the username - a mention is rendered for every
        // minicard title and description, and the whole user document
        // re-ran all of them whenever any member's profile changed.
        const u = ReactiveCache.getUser(member.userId, { fields: { username: 1 } });
        if (u) {
          member.username = u.username;
        }
        return member;
      }), ...specialHandles])];
    // Jira Cloud mentions carry their own account ID and display label.
    const mentionRegex = /<span\b[^>]*\bdata-jira-mention="[^"]*"[^>]*>[^<]*<\/span>|\B@([\w.-]*)/gi;

    content = content.replace(mentionRegex, (fullMention, username) => {
      if (!username) return fullMention;
      const knowedUser = findWhere(knowedUsers, { username });
      if (!knowedUser) return fullMention;

      let linkClass = 'atMention js-open-member';
      if (knowedUser.userId === Meteor.userId()) {
        linkClass += ' me';
      }

      // For special group mentions, display translated text
      let displayText = knowedUser.username;
      if (specialHandleNames.includes(knowedUser.username)) {
        displayText = TAPi18n.__(knowedUser.username);
        linkClass = 'atMention'; // Remove js-open-member for special handles
      }

      // This @user mention link generation did open same Wekan
      // window in new tab, so now A is changed to U so it's
      // underlined and there is no link popup. This way also
      // text can be selected more easily.
      //const link = HTML.A(
      const link = HTML.U(
        {
          class: linkClass,
          // XXX Hack. Since we stringify this render function result below with
          // `Blaze.toHTML` we can't rely on blaze data contexts to pass the
          // `userId` to the popup as usual, and we need to store it in the DOM
          // using a data attribute.
          'data-userId': knowedUser.userId,
        },
        [' ', at, displayText],
      );

      return Blaze.toHTML(link);
    });

    return HTML.Raw(sanitizeHTML(content, { stripLinks, urlSchemes }));
  }),
);

// #5149: copy a code block to the clipboard from the read-only card viewer.
// Copy the RAW text (textContent) of the <pre> — the previous version copied the
// HTML-escaped innerHTML of the first child node (often the wrong content or
// undefined) via a one-time global `document.querySelectorAll('.viewer > pre')`
// in Template.editor.onRendered, which decorated only whichever viewers happened
// to be on the page at that instant ("works sporadically") and lost the button
// after editing. Decorating in Template.viewer.onRendered runs for EVERY viewer
// (description, checklist item, comment) and again on every re-render, and is
// de-duplicated so re-renders never stack multiple buttons.
function copyCodeBlockText(text) {
  const value = typeof text === 'string' ? text : '';
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(value).catch(() => fallbackCopyText(value));
  } else {
    fallbackCopyText(value);
  }
}
function fallbackCopyText(value) {
  const textArea = document.createElement('textarea');
  textArea.setAttribute('style', 'position:fixed;top:0;left:0;width:1px;height:1px;border:0;opacity:0;');
  textArea.value = value;
  document.body.appendChild(textArea);
  textArea.select();
  try { document.execCommand('copy'); } catch (e) { /* clipboard unavailable */ }
  document.body.removeChild(textArea);
}

Template.viewer.onRendered(function () {
  const title = TAPi18n.__('copy-text-to-clipboard');
  this.$('pre').each(function () {
    const pre = this;
    // De-dup: skip a <pre> that already has its copy button in front of it.
    const prev = pre.previousElementSibling;
    if (prev && prev.classList && prev.classList.contains('js-copy-code')) {
      return;
    }
    const button = document.createElement('a');
    button.className = 'fa fa-copy btn btn-sm right js-copy-code';
    button.setAttribute('href', '#');
    button.setAttribute('title', title);
    pre.parentNode.insertBefore(button, pre);
    button.addEventListener('click', function (e) {
      e.preventDefault();
      // #6753: the button is an <a href="#"> inside the viewer, so the click
      // also reached the viewer's 'click a' handler below, which opened its
      // href - this page plus "#" - in a new tab. Copying is all it does.
      e.stopPropagation();
      copyCodeBlockText(pre.textContent);
    });
  });
});

Template.viewer.events({
  'click details > summary'(event) {
    // Let the browser toggle the section without opening a surrounding editor.
    event.stopPropagation();
  },
  // Viewer sometimes have click-able wrapper around them (for instance to edit
  // the corresponding text). Clicking a link shouldn't fire these actions, stop
  // we stop these event at the viewer component level.
  'click a'(event, templateInstance) {
    const prevent = true;
    const link = event.currentTarget;
    // #6753: the code-block copy button handles its own click; it is not a
    // link to follow.
    if (link.classList.contains('js-copy-code')) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const userId = link.dataset.userid;
    // A link to a place on this page ("#", "#section") is not a page to open:
    // opening its href in a new tab opened this board again (#6753). It moves
    // to the target in place when there is one.
    const rawHref = link.getAttribute('href') || '';
    if (!userId && rawHref.startsWith('#')) {
      event.preventDefault();
      event.stopPropagation();
      const id = rawHref.slice(1);
      const jiraPrefix = 'jira-anchor-';
      const target = id.startsWith(jiraPrefix)
        ? Array.from(link.closest('.viewer')?.querySelectorAll('[data-jira-anchor]') || [])
          .find(anchor => anchor.dataset.jiraAnchor === id.slice(jiraPrefix.length))
        : id && document.getElementById(id);
      if (target) target.scrollIntoView();
      return;
    }
    if (userId) {
      Popup.open('member').call({ userId }, event, templateInstance);
    } else {
      const href = link.href;
      if (href) {
        const cardPath = internalCardPath(href, window.location.href);
        const scheme = hrefScheme(href);
        if (cardPath) {
          FlowRouter.go(cardPath);
        } else if (NEVER_LINKED.has(scheme)) {
          // The sanitizer never lets one of these be a link; should one reach
          // the page some other way, a click still does not launch its
          // handler (ms-msdt:, search-ms:, telnet: ...).
        } else if (scheme && !BUILT_IN.includes(scheme)) {
          // #3218: an allowed custom scheme (thunderlink:, onenote:, ...) is
          // handed to the application registered for it by following the
          // link in place; window.open would leave an empty tab behind.
          window.location.assign(href);
        } else {
          window.open(href, '_blank', 'noopener');
        }
      }
    }
    if (prevent) {
      event.stopPropagation();

      // XXX We hijack the build-in browser action because we currently don't have
      // `_blank` attributes in viewer links, and the transformer function is
      // handled by a third party package that we can't configure easily. Fix that
      // by using directly `_blank` attribute in the rendered HTML.
      event.preventDefault();
    }
  },
});

// Admin Panel / Features / Security: keep the wekan-markdown package's
// "show all code as plain text" flag in sync with the alwaysShowCodeAsText setting.
// The package cannot import app code, so we push the setting into the reactive flag
// it exposes on the exported Markdown object; the markdown helper reads it reactively
// and shows the raw source (escaped, non-clickable, non-running) when enabled.
Meteor.startup(() => {
  Tracker.autorun(() => {
    const setting = ReactiveCache.getCurrentSetting();
    if (typeof Markdown !== 'undefined' && Markdown.alwaysShowCodeAsText) {
      Markdown.alwaysShowCodeAsText.set(!!(setting && setting.alwaysShowCodeAsText));
    }
    if (typeof Markdown !== 'undefined' && Markdown.externalLinkPattern) {
      syncMarkdownExternalLinkPattern(setting);
    }
    syncMarkdownUrlSchemes(setting);
  });

  // wekan/wekan#2453: wire the wekan-markdown package's card-URL relabeling
  // to a real card lookup. This is a PLAIN function, not something re-set on
  // every setting change like the two ReactiveVars above - ReactiveCache.getCard
  // is itself a reactive (Tracker-dependent) lookup, so calling it from inside
  // the 'markdown' Blaze helper (itself a reactive computation) is what makes
  // the rendered card title update automatically when the target card is
  // renamed, and resolve to nothing - falling back to the bare URL - for a
  // card this client's Minimongo subscription does not have: deleted, or on a
  // board the current viewer cannot see. Minimongo is already scoped to what
  // this user is subscribed to, so no separate permission check is needed
  // here.
  if (typeof Markdown !== 'undefined') {
    Markdown.resolveCardTitle = cardId => {
      if (!cardId) return undefined;
      const card = ReactiveCache.getCard(cardId);
      return card && typeof card.title === 'string' ? card.title : undefined;
    };
  }
});
