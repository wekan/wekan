import { roomDeviceClass } from '/client/lib/roomViewport';
import { roomReloadBlocked, finishRoomLoad } from '/client/lib/roomReloadGuard';
import { Tracker } from 'meteor/tracker';
import { Template } from 'meteor/templating';
import { ReactiveVar } from 'meteor/reactive-var';
import { ReactiveCache } from '/imports/reactiveCache';
import { TAPi18n } from '/imports/i18n';
import { Utils } from '/client/lib/utils';
import { enterRoom, activeWall } from '/client/lib/roomWall';
import { allowBoardView } from '/client/lib/instanceFeatures';
import { isBoardViewAvailable } from '/models/lib/instanceFeatures';
import { resolveBoardView, boardViewMenuEntries } from '/models/lib/boardViewSettings';
import { notHelperBoardTitle } from '/models/lib/helperBoards';
import { boardBackgroundStyle } from '/models/lib/boardBackground';
import { activeAccent, activeFill } from '/models/lib/themeAccents';
import { isKnownThemeColor, isValidCustomColors } from '/models/lib/themeCategories';
import { contrastText } from '/models/lib/contrastColor';
import { building, corridor, step, side, doorway, wallChoices } from '/models/lib/boardRooms';
import { formatDateForDisplay } from '/client/lib/dateDisplay';
import { productNameOrDefault } from '/models/lib/productName';
import { intlLocaleFor } from '/client/lib/ganttLocale';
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

// Navigation may replace the Blaze instance. Carry only the next arrival
// across that boundary, never persist a position or a destination.
let pendingArrival;
function leaveHall(t) {
  if (t.hall.get() !== null) return travel(t, t.boardId);
  clearTimeout(t.doorTimer);
  t.opening.set(null);
  t.position.set(start());
}

function faceDoor(t, id) {
  // A denied public visit shows one door head-on, independently of the
  // viewer's workspace assignments and the board's normal corridor row.
  if (ReactiveCache.getBoard(id)?.permission === 'public') {
    startHall(t);
    t.publicDoor.set(id);
    t.zoom.set(false);
    t.lift.set(null);
    t.position.set({ ...start(), turn: -1 });
    return;
  }
  const floor = t.floors.get().find(f => f.rooms.some(r => r.id === id));
  const index = floor?.rooms.findIndex(r => r.id === id) ?? -1;
  startHall(t, floor?.id ?? null);
  t.zoom.set(false);
  t.hall.set(Math.max(0, Math.floor(index / 2)));
  t.position.set({ ...start(), turn: index % 2 ? 1 : -1 });
}

function leaveMeeting(t) {
  if (t.boardId && Meteor.userId() && t.hall.get() === null) {
    Meteor.call('roomLeave', t.boardId, () => {});
  }
  t.visibilityOpen.set(false);
  t.admitted.set(false);
  t.players.set([]);
  t.meetings.set(new Map());
}

function startHall(t, floorId = null) {
  leaveMeeting(t);
  t.opening.set(null);
  t.hallFloorId.set(floorId);
  t.hall.set(0);
  t.position.set(start());
}

function enterHall(t, door) {
  if (t.opening.get() || t.changingBoard || t.lift.get()) return;
  t.opening.set(door);
  t.doorTimer = setTimeout(() => startHall(t), 420);
}

// Initial loads are silent. Only a deliberate entry attempt rings the bell.
async function travel(t, id, initial = false) {
  if (t.changingBoard || !id || (t.publicDoor.get() && t.publicDoor.get() !== id)) return;
  t.lift.set(null);
  if (!initial && id === t.boardId && t.admitted.get()) {
    leaveHall(t);
    return;
  }
  const from = t.boardId;
  t.travelFailed.set(false);
  t.changingBoard = true;
  try {
    let players = [];
    let position = start();
    if (ReactiveCache.getBoard(id)?.members?.some(m => m.userId === Meteor.userId() && m.isActive)) {
      players = await Meteor.callAsync('roomPosition', id, 0, 0, { arrive: true, knock: !initial });
      const me = players.find(p => p.userId === Meteor.userId());
      position = { x: me.x, z: me.z, turn: 0 };
    } else {
      await Meteor.callAsync('roomVisitor', id, !initial);
    }
    if (t.view.isDestroyed || t.boardId !== from) return;
    if (id === from) {
      t.changingBoard = false;
      t.publicDoor.set(null);
      t.hall.set(null);
      t.hallFloorId.set(null);
      t.position.set(position);
      t.players.set(players);
      t.admitted.set(true);
      return;
    }
    pendingArrival = { id, position, until: Date.now() + 10000 };
    enterRoom(id);
    Utils.goBoardId(id);
  } catch (error) {
    if (!t.view.isDestroyed && t.boardId === from) {
      t.changingBoard = false;
      if (error.error === 'room-closed' || initial) faceDoor(t, id);
      t.travelFailed.set(error.error !== 'room-closed');
    }
  }
}

function move(t, key) {
  if (t.lift.get() || t.zoom.get() || t.changingBoard) return;
  if (t.opening.get()) {
    if (key !== 'ArrowDown') return;
    clearTimeout(t.doorTimer);
    t.opening.set(null);
  }
  const hall = t.hall.get();
  const p = t.position.get();
  const next = step(p, key);
  // A turn never changes the current row or enters a room.
  if (next.turn !== p.turn) {
    t.position.set(next);
    return;
  }
  if (hall === null) {
    t.position.set(next);
    const door = doorway(next);
    if (key === 'ArrowUp' && door) {
      const beyond = step(next, key);
      if (beyond.x === next.x && beyond.z === next.z) enterHall(t, door);
    }
  } else {
    const rooms = currentFloor(t)?.rooms || [];
    if (next.x !== p.x) {
      // Walk across the corridor. Backing up stops at the opposite wall.
      if (Math.abs(next.x) > 340) {
        const room = rooms[hall * 2 + (next.x > 0 ? 1 : 0)];
        if (room && key === 'ArrowUp') travel(t, room.id);
        return;
      }
      t.position.set(next);
    } else {
      // Along the corridor, each step moves one pair of doors.
      const row = hall + (next.z < p.z ? 1 : -1);
      if (row < 0 || row * 2 >= rooms.length) {
        if (key === 'ArrowUp') t.lift.set('A');
        return;
      }
      t.hall.set(row);
    }
  }
  t.walking.set(true);
  clearTimeout(t.stop);
  t.stop = setTimeout(() => t.walking.set(false), 350);
}

function showControls(t) {
  return !t.publicDoor.get() && (t.admitted.get() || t.hall.get() !== null);
}

function keys(t, e) {
  if (!showControls(t)) return;
  if (t.visibilityOpen.get()) {
    if (e.key === 'Escape') {
      t.visibilityOpen.set(false);
      e.preventDefault();
      e.stopPropagation();
    }
    return;
  }
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented ||
      e.target.isContentEditable || e.target.closest?.('input,textarea,select,[role="textbox"],.pop-over,.card-details')) return;
  if (e.key === 'Escape' && (t.zoom.get() || t.lift.get())) {
    t.zoom.set(false);
    t.lift.set(null);
  } else if (e.key === 'Escape' && t.hall.get() !== null) {
    leaveHall(t);
  } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) &&
             !t.zoom.get() && !t.lift.get()) {
    if (!e.repeat || e.key === 'ArrowUp' || e.key === 'ArrowDown') move(t, e.key);
  } else return;
  e.preventDefault();
  e.stopPropagation();
}

function canSpeak(t) {
  return t.admitted.get() && t.hall.get() === null && !!board()?.members?.some(m => m.userId === Meteor.userId() && m.isActive);
}

async function updateRoom(t, speech) {
  const id = t.boardId;
  const { x, z } = t.position.get();
  const seq = ++t.sequence;
  const players = speech
    ? await Meteor.callAsync('roomPosition', id, x, z, speech)
    : await Meteor.callAsync('roomPosition', id, x, z);
  if (t.view.isDestroyed || t.boardId !== id || !canSpeak(t) || seq < t.received) return;
  t.received = seq;
  t.players.set(players);
}

async function speak(t, speech, input) {
  if (!canSpeak(t) || t.sending.get()) return;
  t.sending.set(true);
  t.failed.set(false);
  try {
    await updateRoom(t, speech);
    if (input && input.value.trim() === speech.text) {
      input.value = '';
      input.blur();
    }
  } catch {
    t.failed.set(true);
  } finally {
    t.sending.set(false);
  }
}

// Keep the guard outside the scene: a blocked load must create no wall,
// avatar poll, keyboard handler or resize observer.
const documentId = performance.timeOrigin || Date.now();
Template.roomView.onCreated(function () {
  try { this.storage = window.sessionStorage; } catch {}
  this.blocked = new ReactiveVar(true);
  this.begin = retry => {
    clearTimeout(this.timer);
    const key = this.key;
    const blocked = roomReloadBlocked(this.storage, key, documentId, retry);
    this.blocked.set(blocked);
    if (blocked) return;
    const deadline = Date.now() + 30000;
    let readySince;
    const check = () => {
      if (this.view.isDestroyed || this.key !== key) return;
      const ready = this.find('.in-hall, .room-screen > *') ||
        (this.find('.room-wall') && !otherViews().length);
      if (!ready) readySince = null;
      else if (!readySince) readySince = Date.now();
      else if (Date.now() - readySince >= 2000) {
        finishRoomLoad(this.storage, key, documentId);
        return;
      }
      if (Date.now() >= deadline) this.blocked.set(true);
      else this.timer = setTimeout(check, 250);
    };
    this.timer = setTimeout(check, 250);
  };
  this.autorun(() => {
    const id = board()?._id;
    if (!id) return;
    const key = JSON.stringify(['roomReload', Meteor.userId(), id]);
    if (this.key === key) return;
    if (this.key) finishRoomLoad(this.storage, this.key, documentId);
    this.key = key;
    this.begin(false);
  });
});

Template.roomView.onDestroyed(function () {
  clearTimeout(this.timer);
  if (!this.blocked.get()) finishRoomLoad(this.storage, this.key, documentId);
});

function otherViews() {
  const b = board();
  return b ? boardViewMenuEntries(b, null, allowBoardView, Meteor.userId())
    .filter(option => option.view !== 'board-view-3d') : [];
}

Template.roomView.helpers({
  deviceClass() { return roomDeviceClass(navigator); },
  blocked() { return instance().blocked.get(); },
  otherViews,
});

Template.roomView.events({
  'click .room-retry'(event, t) { t.begin(true); },
  'click .room-alternative'(event) {
    const view = event.currentTarget.dataset.view;
    if (otherViews().some(option => option.view === view)) Utils.setBoardView(view);
  },
});

Template.roomScene.onCreated(function () {
  this.sequence = this.received = 0;
  this.sending = new ReactiveVar(false);
  this.failed = new ReactiveVar(false);
  this.dismissed = new ReactiveVar(new Map());
  this.position = new ReactiveVar(start());
  this.walking = new ReactiveVar(false);
  this.zoom = new ReactiveVar(false);
  this.lift = new ReactiveVar(null);
  this.hall = new ReactiveVar(null);
  this.admitted = new ReactiveVar(false);
  this.publicDoor = new ReactiveVar(null);
  this.visibilityOpen = new ReactiveVar(false);
  this.opening = new ReactiveVar(null);
  this.travelFailed = new ReactiveVar(false);
  this.hallFloorId = new ReactiveVar(null);
  this.saved = new ReactiveVar([]);
  this.players = new ReactiveVar([]);
  this.meetings = new ReactiveVar(new Map());
  this.liftMeetings = new ReactiveVar(new Map());
  this.autorun(() => {
    if (!this.lift.get()) this.liftMeetings.set(new Map());
  });
  this.floors = new ReactiveVar([]);
  this.autorun(() => {
    const b = board();
    if (!b) return;
    if (this.boardId !== b._id) {
      leaveMeeting(this);
      this.publicDoor.set(null);
      this.boardId = b._id;
      this.changingBoard = false;
      this.dismissed.set(new Map());
      this.failed.set(false);
      clearTimeout(this.doorTimer);
      this.hall.set(null);
      this.opening.set(null);
      const arrival = pendingArrival?.id === b._id && pendingArrival.until > Date.now() && pendingArrival;
      pendingArrival = null;
      this.position.set(arrival ? arrival.position : start());
      if (arrival) this.admitted.set(true);
      else Tracker.nonreactive(() => travel(this, b._id, true));
      this.travelFailed.set(false);
      this.lift.set(null);
      this.hallFloorId.set(null);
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
  this.choices = new ReactiveVar([]);
  this.autorun(() => {
    const b = board();
    const choices = b && this.admitted.get() && this.hall.get() === null
      ? wallChoices(boardViewMenuEntries(b, null, allowBoardView, Meteor.userId()), this.saved.get())
      : [];
    this.choices.set(choices);
  });
  this.autorun(() => {
    const b = board();
    const choices = this.choices.get();
    const view = choices[side(this.position.get().turn)]?.view;
    const previous = Tracker.nonreactive(() => activeWall.get());
    if (previous?.view !== view || previous?.boardId !== b?._id) {
      activeWall.set(view ? { boardId: b._id, view } : null);
    }
  });
});

Template.roomScene.onRendered(function () {
  const root = this.find('.room-stage');
  // Put interactive bubbles outside the 3D scene. Follow the
  // projected heads while the camera or an avatar is in motion.
  let until = 0;
  const align = () => {
    this.animation = null;
    const bubbles = root.querySelectorAll('.room-bubble');
    if (!bubbles.length || this.view.isDestroyed) return;
    const bounds = root.getBoundingClientRect();
    const heads = new Map(Array.from(root.querySelectorAll('.room-person'), node =>
      [node.dataset.player, node.querySelector('.room-head').getBoundingClientRect()]));
    for (const bubble of bubbles) {
      const tag = heads.get(bubble.dataset.player);
      if (!tag) continue;
      bubble.style.left = (tag.left + tag.width / 2 - bounds.left) + 'px';
      bubble.style.top = (tag.top - bounds.top - 10) + 'px';
    }
    if (performance.now() < until) this.animation = requestAnimationFrame(align);
  };
  const follow = () => {
    if (this.view.isDestroyed) return;
    until = performance.now() + 520;
    if (!this.animation) this.animation = requestAnimationFrame(align);
  };
  this.autorun(() => {
    this.position.get();
    this.zoom.get();
    this.hall.get();
    this.dismissed.get();
    if (this.players.get().some(a => a.bubble)) Tracker.afterFlush(follow);
  });
  const fitCamera = () => {
    const row = this.hall.get();
    const facing = side(this.position.get().turn);
    let width = 1320;
    if (row !== null && facing % 2) {
      width = corridor(currentFloor(this)?.rooms.length || 0, row).sideWidth;
    }
    // Fit the unprojected top of the wall toolbar as well. WebKit can
    // flatten the projection while painting a small landscape viewport.
    const shortRoom = row === null && root.clientHeight < 600 && root.clientWidth > root.clientHeight;
    root.style.setProperty('--camera-top', shortRoom ? '50%' : '44%');
    root.style.setProperty('--fit', Math.min(root.clientWidth / width, root.clientHeight / (shortRoom ? 900 : 750)));
  };
  // The board canvas can extend below the visible window on tablets with
  // a wrapped header and on phones with an on-screen keyboard.
  this.fitViewport = () => {
    const viewport = window.visualViewport;
    const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
    const entry = root.parentElement;
    const top = entry.getBoundingClientRect().top;
    entry.style.maxHeight = Math.max(0, bottom - top) + 'px';
  };
  this.fitViewport();
  window.addEventListener('resize', this.fitViewport);
  window.visualViewport?.addEventListener('resize', this.fitViewport);
  window.visualViewport?.addEventListener('scroll', this.fitViewport);
  this.autorun(fitCamera);
  const resize = new ResizeObserver(() => {
    this.fitViewport();
    follow();
    fitCamera();
  });
  resize.observe(root);
  resize.observe(root.parentElement.parentElement);
  this.resize = resize;
  this.key = event => keys(this, event);
  window.addEventListener('keydown', this.key, true);
  // Read only the elevator buttons in or near its scrolling viewport.
  // Keep the room heartbeat running while its occupants browse other floors.
  const pollLift = async () => {
    const levels = this.find('.room-levels');
    if (!levels) return;
    const viewport = levels.getBoundingClientRect();
    const ids = [];
    for (const door of levels.querySelectorAll('.room-door')) {
      const rect = door.getBoundingClientRect();
      if (rect.bottom < viewport.top - 80) continue;
      if (rect.top > viewport.bottom + 80 || ids.length >= 200) break;
      ids.push(door.dataset.boardId);
    }
    try {
      const meetings = ids.length ? await Meteor.callAsync('roomMeetings', ids) : [];
      if (this.view.isDestroyed || !levels.isConnected) return;
      this.liftMeetings.set(new Map(meetings.filter(m => m.count > 0).map(m => [m.boardId, {
        ...m, description: [TAPi18n.__('color-' + m.signal), m.count, TAPi18n.__('room-at-meeting')].join(' '),
      }])));
    } catch {
      if (!this.view.isDestroyed) this.liftMeetings.set(new Map());
    }
  };
  const poll = async () => {
    if (!this.publicDoor.get() && !this.lift.get() && this.hall.get() !== null && Meteor.userId() && !document.hidden) {
      const floor = currentFloor(this);
      const rooms = floor?.rooms || [];
      const { firstDoor, endDoor } = corridor(rooms.length, this.hall.get());
      const ids = rooms.slice(firstDoor, endDoor).map(r => r.id);
      try {
        const meetings = ids.length ? await Meteor.callAsync('roomMeetings', ids) : [];
        if (!this.view.isDestroyed && this.hall.get() !== null && currentFloor(this)?.id === floor?.id) {
          this.meetings.set(new Map(meetings.map(m => [m.boardId, m])));
        }
      } catch {
        if (!this.view.isDestroyed) this.meetings.set(new Map());
      }
    } else if (!canSpeak(this)) {
      this.players.set([]);
    } else if (!document.hidden && !this.sending.get()) {
      const seq = this.sequence + 1;
      try {
        await updateRoom(this);
      } catch (error) {
        if (!this.view.isDestroyed && this.sequence === seq && canSpeak(this)) {
          this.players.set([]);
          if (error.error === 'room-closed') faceDoor(this, this.boardId);
        }
      }
    }
    if (!this.view.isDestroyed && this.lift.get() && Meteor.userId() && !document.hidden) await pollLift();
    if (!this.view.isDestroyed) this.timer = setTimeout(poll, 850);
  };
  poll();
});

Template.roomScene.onDestroyed(function () {
  leaveMeeting(this);
  window.removeEventListener('keydown', this.key, true);
  activeWall.set(null);
  this.resize?.disconnect();
  window.removeEventListener('resize', this.fitViewport);
  window.visualViewport?.removeEventListener('resize', this.fitViewport);
  window.visualViewport?.removeEventListener('scroll', this.fitViewport);
  cancelAnimationFrame(this.animation);
  clearTimeout(this.doorTimer);
  clearTimeout(this.timer);
  clearTimeout(this.stop);
});

// Resolve only the nearby doors. Each represents its destination, even
// when the viewer has a different theme on the currently open board.
function doorTheme(id) {
  const b = ReactiveCache.getBoard(id);
  const color = isKnownThemeColor(b?.color) ? b.color : 'belize';
  const custom = isValidCustomColors(color, b?.customThemeColors) ? b.customThemeColors : null;
  const accent = activeAccent(color, custom);
  const image = boardBackgroundStyle(b?.backgroundImageURL);
  const fill = image ? accent : activeFill(color, custom);
  return 'background:' + fill + ' center / cover no-repeat;' + image +
    'color:' + contrastText(accent) + ';' + (image ? '--door-label:' + accent + ';' : '');
}

function currentFloor(t) {
  const id = t.publicDoor.get();
  if (id) return { rooms: [{ id, title: ReactiveCache.getBoard(id)?.title }] };
  return t.floors.get().find(f => f.id === t.hallFloorId.get()) ||
    t.floors.get().find(f => f.rooms.some(r => r.id === t.boardId));
}

function wallNumber() {
  const t = instance();
  return t.hall.get() === null ? '0' + (side(t.position.get().turn) + 1) : null;
}

function currentRoomName() {
  return instance().hallFloorId.get() !== null ? null : board()?.title;
}

Template.roomBrandLogo.helpers({
  productName() {
    return productNameOrDefault(ReactiveCache.getCurrentSetting()?.productName);
  },
});

Template.roomClock.onCreated(function() {
  this.now = new ReactiveVar(null);
  const tick = () => {
    const now = new Date();
    this.now.set(now);
    this.timer = setTimeout(tick, 60000 - now.getTime() % 60000);
  };
  tick();
});

Template.roomClock.onDestroyed(function() {
  clearTimeout(this.timer);
});

Template.roomClock.helpers({
  clock() {
    const now = instance().now.get();
    return {
      iso: now.toISOString(),
      weekday: now.toLocaleDateString(intlLocaleFor(TAPi18n.getLanguage()), { weekday: 'long' }),
      dateTime: formatDateForDisplay(now),
    };
  },
});

Template.roomScene.helpers({
  facing() { return side(instance().position.get().turn); },
  currentRoomName,
  wallNumber,
  travelFailed() { return instance().travelFailed.get(); },
  inHall() { return instance().hall.get() !== null; },
  publicDoor() { return instance().publicDoor.get(); },
  showControls() { return showControls(instance()); },
  openDoor(letter) {
    const t = instance();
    return (t.opening.get() || doorway(t.position.get())) === letter;
  },
  hallRooms() {
    const t = instance();
    const row = t.hall.get();
    const rooms = currentFloor(t)?.rooms || [];
    const { firstDoor, endDoor, depth } = corridor(rooms.length, row);
    return rooms.slice(firstDoor, endDoor).map((r, i) => ({
      ...r, _id: r.id, direction: i % 2 ? 'right' : 'left',
      depth: depth(Math.floor((firstDoor + i) / 2)),
    }));
  },
  liftMeeting() { return instance().liftMeetings.get().get(this.id); },
  doorMeeting() { return instance().meetings.get().get(this.id); },
  attendance() {
    const players = instance().players.get();
    return players.length ? { count: players.length, signal: players[0].signal } : null;
  },
  visibilityOpen() { return instance().visibilityOpen.get(); },
  visibilityInfo() {
    const b = board();
    if (!b || !canSpeak(instance())) return null;
    const permission = b.permission || 'private';
    const info = { permission, icon: b.visibilityIcon(), description: permission + '-desc' };
    if (permission !== 'public') return info;
    // The operator may have feature previews or profile restrictions that
    // do not apply to a signed-out reader.
    const setting = ReactiveCache.getCurrentSetting();
    const allowed = view => isBoardViewAvailable(setting, null, view);
    const initial = resolveBoardView(b, null, allowed, null);
    info.views = boardViewMenuEntries(b, initial, allowed, null);
    info.defaultLabel = info.views.find(v => v.isCurrent)?.labelKey;
    const visible = info.views.some(v => v.view === 'board-view-3d');
    info.status = !visible ? 'no' : instance().players.get()[0]?.signal === 'red'
      ? 'room-door-only' : 'read-only';
    return info;
  },
  waitingAtDoor() {
    const ids = instance().players.get().find(player => player.userId === Meteor.userId())?.knocks;
    return ids?.map(id => {
      const person = id && ReactiveCache.getUser(id);
      return person?.profile?.fullname || person?.username || TAPi18n.__(id ? 'r-member' : 'public');
    }).join(', ');
  },
  signals() {
    return ['red', 'yellow', 'green'].map(color => ({
      color, label: TAPi18n.__('color-' + color), pressed: String(color === this.signal),
    }));
  },
  hallDoorStyle() {
    // Read each board's theme independently of the camera position.
    return '--depth:' + this.depth + 'px;' + doorTheme(this.id);
  },
  floor() { return currentFloor(instance()); },
  locationLabel() {
    const t = instance();
    const workspace = currentFloor(t)?.title;
    return [wallNumber(), currentRoomName(), workspace].filter(Boolean).join(' · ');
  },
  isCurrentRoom() {
    return instance().hallFloorId.get() === null && this.id === board()?._id;
  },
  floors() {
    const t = instance();
    const current = currentFloor(t);
    return t.floors.get().map(f => ({
      ...f, current: f.id === current?.id, indent: 'padding-inline-start:min(20%,' + (8 + f.depth * 14) + 'px)',
    }));
  },
  lift() { return instance().lift.get(); },
  zoom() { return instance().zoom.get(); },
  camera() {
    const t = instance();
    const { turn, x, z } = t.position.get();
    const view = 'rotateY(' + turn * 90 + 'deg) translate3d(' + -x * 0.75 + 'px,0,' + -z * 0.75 + 'px)';
    const row = t.hall.get();
    if (row === null) return 'transform:' + view;
    // The local player follows the camera. Only the scenery moves past them.
    return '--player-view:' + view + ';' + corridor(currentFloor(t)?.rooms.length || 0, row).style;
  },
  walls() {
    const t = instance();
    const b = board();
    if (!b || t.hall.get() !== null) return [];
    const front = side(t.position.get().turn);
    const choices = t.choices.get();
    return choices.slice(front).concat(choices.slice(0, front)).map((w, slot) => ({
      ...w, _id: String(slot), number: w.index + 1, front: slot === 0,
      preview: w.options.find(option => option.selected),
      title: b.title,
      transform: 'transform:rotateY(' + -90 * w.index + 'deg) translateZ(-800px)',
      screens: slot === 0 && w.view ? [{
        _id: b._id, index: w.index, view: w.view,
      }] : [],
    }));
  },
  // Key the form by room so a draft cannot follow its author to another board.
  speechRooms() { return canSpeak(instance()) ? [{ _id: board()._id }] : []; },
  sending() { return instance().sending.get(); },
  failed() { return instance().failed.get(); },
  bubbles() {
    const t = instance();
    if (t.hall.get() !== null) return [];
    const dismissed = t.dismissed.get();
    return t.players.get().filter(a => a.bubble && dismissed.get(a.userId) !== a.bubble.id)
      .map(a => ({ _id: a.bubble.id, userId: a.userId, bubble: a.bubble }));
  },
  avatars() {
    const t = instance();
    if (!showControls(t)) return [];
    const p = t.position.get();
    const players = t.players.get();
    const me = Meteor.userId();
    const others = t.hall.get() === null ? players.filter(a => a.userId !== me) : [];
    const adjacent = others.filter(o => Math.abs(o.x - p.x) < 190 && Math.abs(o.z - p.z) < 190);
    return [...others, { ...players.find(a => a.userId === me), userId: me, ...p }].map(a => {
      const u = a.userId && ReactiveCache.getUser(a.userId);
      // Separate people standing on the same spot, perpendicular to the camera.
      const n = adjacent.indexOf(a) + 1;
      const offset = Math.ceil(n / 2) * (n % 2 ? -190 : 190);
      const x = a.x + Math.round(Math.cos(p.turn * Math.PI / 2)) * offset;
      const z = a.z + Math.round(Math.sin(p.turn * Math.PI / 2)) * offset;
      const name = u?.profile?.fullname || u?.username || TAPi18n.__('r-member');
      return {
        _id: a.userId || 'guest', userId: a.userId, name,
        nameSize: 'font-size:' + (name.length <= 6 ? 16 : name.length <= 14 ? 13 : 10) + 'px',
        walking: a.userId === me && t.walking.get(),
        style: '--shirt:' + (a.color || '#1975ce') + ';transform:var(--player-view, ) translate3d(' + x +
          'px,0,' + z + 'px) rotateY(' + -p.turn * 90 + 'deg)',
      };
    });
  },
});

Template.roomScene.events({
  'submit .room-speech'(e, t) {
    e.preventDefault();
    const input = e.currentTarget.querySelector('input');
    const text = input.value.trim();
    if (text) speak(t, { text }, input);
  },
  'click .room-dismiss'(e, t) {
    if (this.userId === Meteor.userId()) {
      speak(t, { close: this.bubble.id });
    } else {
      t.dismissed.set(new Map(t.dismissed.get()).set(this.userId, this.bubble.id));
    }
  },
  'click .room-visibility'(e, t) {
    t.lift.set(null);
    t.visibilityOpen.set(true);
  },
  'click .room-visibility-close'(e, t) { t.visibilityOpen.set(false); },
  'click .room-light'(e, t) { speak(t, { signal: e.currentTarget.dataset.signal }); },
  'click .room-arrow'(e, t) { move(t, e.currentTarget.dataset.key); },
  'click .room-face'(e, t) {
    const p = t.position.get();
    if (t.opening.get()) return;
    const delta = side(Number(e.currentTarget.dataset.index) - p.turn);
    t.position.set({ ...p, turn: p.turn + (delta === 3 ? -1 : delta) });
  },
  'change .room-choice'(e, t) { saveWall(t, this.index, e.currentTarget.value); },
  'click .room-zoom'(e, t) { t.zoom.set(!t.zoom.get()); },
  'click .room-exit'(e, t) { enterHall(t, e.currentTarget.dataset.door); },
  'click .room-lift'(e, t) {
    if (t.changingBoard || t.opening.get()) return;
    t.travelFailed.set(false);
    t.visibilityOpen.set(false);
    t.lift.set(e.currentTarget.dataset.lift);
  },
  'click .room-close'(e, t) { t.lift.set(null); },
  'click .room-floor-select'(e, t) {
    if (t.changingBoard) return;
    startHall(t, this.id);
    t.lift.set(null);
  },
  'click .room-door'(e, t) { travel(t, this.id); },
  'click .room-home'(e, t) { leaveHall(t); },
});
