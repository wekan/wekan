import { Template } from 'meteor/templating';
import { ReactiveVar } from 'meteor/reactive-var';
import { FlowRouter } from 'meteor/ostrio:flow-router-extra';
import { ReactiveCache } from '/imports/reactiveCache';
import { TAPi18n } from '/imports/i18n';
import { Utils } from '/client/lib/utils';
import { enterRoom } from '/client/lib/roomWall';
import { allowBoardView } from '/client/lib/instanceFeatures';
import { boardViewMenuEntries } from '/models/lib/boardViewSettings';
import { notHelperBoardTitle } from '/models/lib/helperBoards';
import { building, step, side, wallChoices } from '/models/lib/boardRooms';
import './roomView.jade';
import './roomView.css';

const start = () => ({ x: 0, z: 0, turn: 0 });
const instance = () => Template.instance();
const board = () => Utils.getCurrentBoard();
const user = () => ReactiveCache.getCurrentUser();
const keyFor = id => JSON.stringify(['roomWalls', Meteor.userId(), id]);
function saveWall(t, index, view) {
  const values = t.saved.get().slice();
  values[index] = view;
  t.saved.set(values);
  try { localStorage.setItem(keyFor(t.boardId), JSON.stringify(values)); } catch {}
}

function travel(t, id) {
  t.lift.set(null);
  t.landing.set(null);
  t.position.set(start());
  if (!id || id === t.boardId) return;
  enterRoom(id);
  Utils.goBoardId(id);
}

function move(t, key) {
  if (t.lift.get() || t.zoom.get()) return;
  const p = t.position.get();
  const next = step(p, key);
  t.position.set(next);
  if (next.turn === p.turn) {
    t.walking.set(true);
    clearTimeout(t.stop);
    t.stop = setTimeout(() => t.walking.set(false), 350);
  }
}

function keys(t, e) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented ||
      e.target.isContentEditable || e.target.closest?.('input,textarea,select,[role="textbox"],.pop-over,.card-details')) return;
  if (e.key === 'Escape' && (t.zoom.get() || t.lift.get())) {
    t.zoom.set(false);
    t.lift.set(null);
  } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) &&
             !t.zoom.get() && !t.lift.get()) {
    if (!e.repeat || e.key === 'ArrowUp' || e.key === 'ArrowDown') move(t, e.key);
  } else return;
  e.preventDefault();
  e.stopPropagation();
}

Template.roomView.onCreated(function () {
  this.position = new ReactiveVar(start());
  this.walking = new ReactiveVar(false);
  this.zoom = new ReactiveVar(false);
  this.lift = new ReactiveVar(null);
  this.landing = new ReactiveVar(null);
  this.saved = new ReactiveVar([]);
  this.players = new ReactiveVar([]);
  this.floors = new ReactiveVar([]);
  this.autorun(() => {
    const b = board();
    if (!b) return;
    if (this.boardId !== b._id) {
      this.boardId = b._id;
      this.players.set([]);
      this.position.set(start());
      this.lift.set(null);
      this.landing.set(null);
      this.zoom.set(false);
      let saved;
      try { saved = JSON.parse(localStorage.getItem(keyFor(b._id))); } catch {}
      this.saved.set(Array.isArray(saved) ? saved.slice(0, 4) : []);
    }
    const profile = user()?.profile;
    const boards = ReactiveCache.getBoards({ archived: false, type: 'board', title: notHelperBoardTitle() },
      { sort: { sort: 1, title: 1 } }).filter(item => item._id === b._id || !profile?.hiddenBoards?.includes(item._id));
    if (!boards.some(item => item._id === b._id)) boards.push(b);
    const sorted = user()?.sortBoardsForUser?.(boards, 'custom') || boards;
    this.floors.set(building(profile, sorted, TAPi18n.__('allboards.remaining')));
  });
});

Template.roomView.onRendered(function () {
  const root = this.find('.room-stage');
  const resize = new ResizeObserver(() => {
    root.style.setProperty('--fit', Math.min(root.clientWidth / 1320, root.clientHeight / 750));
  });
  resize.observe(root);
  this.resize = resize;
  this.key = event => keys(this, event);
  window.addEventListener('keydown', this.key, true);
  // Keep the frame's own keyboard shortcuts when working at full size.
  this.onLoad = event => {
    const frame = event.target;
    if (frame.matches?.('.room-screen') && frame.contentDocument) {
      frame.contentWindow.addEventListener('keydown', this.key, true);
    }
  };
  root.addEventListener('load', this.onLoad, true);
  const poll = async () => {
    const id = this.boardId;
    const b = board();
    if (this.landing.get() || !b || b._id !== id || !b.members?.some(m => m.userId === Meteor.userId() && m.isActive)) {
      this.players.set([]);
    } else if (!document.hidden) {
      const { x, z } = this.position.get();
      try {
        const players = await Meteor.callAsync('roomPosition', id, x, z);
        if (!this.view.isDestroyed && this.boardId === id && !this.landing.get()) this.players.set(players);
      } catch {
        this.players.set([]);
      }
    }
    if (!this.view.isDestroyed) this.timer = setTimeout(poll, 850);
  };
  poll();
});

Template.roomView.onDestroyed(function () {
  window.removeEventListener('keydown', this.key, true);
  this.resize?.disconnect();
  clearTimeout(this.timer);
  clearTimeout(this.stop);
});

function currentFloor(t) {
  return t.floors.get().find(f => f.id === t.landing.get()) ||
    t.floors.get().find(f => f.rooms.some(r => r.id === t.boardId));
}

Template.roomView.helpers({
  floor() { return currentFloor(instance()); },
  floors() {
    const t = instance();
    const current = currentFloor(t);
    return t.floors.get().map(f => ({
      ...f, current: f.id === current?.id, indent: 'padding-inline-start:' + (12 + f.depth * 14) + 'px',
    }));
  },
  rooms() {
    const t = instance();
    return currentFloor(t)?.rooms.map(r => ({ ...r, current: r.id === t.boardId }));
  },
  landing() { return instance().landing.get(); },
  lift() { return instance().lift.get(); },
  zoom() { return instance().zoom.get(); },
  camera() {
    const { turn, x, z } = instance().position.get();
    return 'transform:rotateY(' + turn * 90 + 'deg) translate3d(' + -x * 0.75 + 'px,0,' + -z * 0.75 + 'px)';
  },
  walls() {
    const t = instance();
    const b = board();
    if (!b) return [];
    const views = boardViewMenuEntries(b, null, allowBoardView, Meteor.userId());
    const front = side(t.position.get().turn);
    return wallChoices(views, t.saved.get()).map(w => ({
      ...w, _id: String(w.index), number: w.index + 1, front: w.index === front,
      title: t.landing.get() ? currentFloor(t)?.title : b.title,
      transform: 'transform:rotateY(' + -90 * w.index + 'deg) translateZ(-800px)',
      screens: w.view && !t.landing.get() ? [{
        _id: JSON.stringify([b._id, w.view]), index: w.index, view: w.view,
        src: FlowRouter.path('board', { id: b._id, slug: b.slug || 'board' }),
      }] : [],
    }));
  },
  avatars() {
    const t = instance();
    const p = t.position.get();
    const players = t.players.get();
    const me = Meteor.userId();
    const others = players.filter(a => a.userId !== me);
    return [...others, { ...players.find(a => a.userId === me), userId: me, ...p }].map(a => {
      const u = a.userId && ReactiveCache.getUser(a.userId);
      // Separate people standing on the same spot, perpendicular to the camera.
      const adjacent = others.filter(o => o.x === p.x && o.z === p.z);
      const n = adjacent.indexOf(a) + 1;
      const offset = Math.ceil(n / 2) * (n % 2 ? -190 : 190);
      const x = a.x + Math.round(Math.cos(p.turn * Math.PI / 2)) * offset;
      const z = a.z + Math.round(Math.sin(p.turn * Math.PI / 2)) * offset;
      return {
        _id: a.userId || 'guest', userId: a.userId, name: u?.profile?.fullname || u?.username || TAPi18n.__('r-member'),
        walking: a.userId === me && t.walking.get(),
        style: '--shirt:' + (a.color || '#1975ce') + ';transform:translate3d(' + x +
          'px,0,' + z + 'px) rotateY(' + -p.turn * 90 + 'deg)',
      };
    });
  },
});

Template.roomView.events({
  'click .room-arrow'(e, t) { move(t, e.currentTarget.dataset.key); },
  'click .room-face'(e, t) {
    const p = t.position.get();
    const delta = side(Number(e.currentTarget.dataset.index) - p.turn);
    t.position.set({ ...p, turn: p.turn + (delta === 3 ? -1 : delta) });
  },
  'change .room-choice'(e, t) { saveWall(t, this.index, e.currentTarget.value); },
  'wallchange .room-screen'(e, t) { saveWall(t, Number(e.currentTarget.dataset.index), e.currentTarget.dataset.view); },
  'click .room-zoom'(e, t) { t.zoom.set(!t.zoom.get()); },
  'click .room-lift'(e, t) { t.lift.set(e.currentTarget.dataset.lift); },
  'click .room-close'(e, t) { t.lift.set(null); },
  'click .room-floor'(e, t) {
    if (this.rooms.length) return travel(t, this.rooms[0].id);
    t.landing.set(this.id);
    t.players.set([]);
    t.position.set(start());
    t.lift.set(null);
  },
  'click .room-door'(e, t) { travel(t, this.id); },
  'click .room-home'(e, t) { t.position.set(start()); },
});
