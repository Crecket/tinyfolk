// Who gets a room in the status line, and for how long. Claude Code starts the status line again every few seconds, so what this
// returns is saved and comes back as `before` the next time. Nothing here draws, and nothing is remembered in between.

// All the times, in milliseconds.
export const TIMES = {
  stay: 5000, // someone keeps the place this long after the work ended
  hold: 10000, // a place goes to someone else at most once in this time, except for who needs an answer
  settle: 3000, // new work in another room has to last this long before anyone moves there
};
const REAL_WORK = new Set(['writing', 'editing', 'running', 'testing', 'building', 'installing', 'git']); // these come first when not everyone fits

const needsYou = (m) => m.state === 'alert';
export const atWork = (m) => m.state === 'working' || needsYou(m);
const rank = (m) => (needsYou(m) ? 0 : REAL_WORK.has(m.activity) ? 1 : 2);

// What someone is shown doing: a quick look in another room does not move them. roomOf(person) is the room for their work.
function settled(place, m, now, roomOf) {
  const { shown, next } = place, room = roomOf(m), fresh = { ...place, shown: m, next: null };
  if (!shown || needsYou(m) || needsYou(shown) || roomOf(shown) === room) return fresh;
  const away = next?.away ?? now, since = next?.room === room ? next.since : now;
  if (now - since >= TIMES.settle || now - away >= TIMES.hold) return fresh; // also for someone who keeps going from room to room
  return { ...place, next: { room, since, away } };
}

// before: { me, places } from the last time, or null. people: who may get a place next to you. slots: how many places there are now.
// Returns { me, places, rest }: a place is { id, since, seen, shown, next }, with id null when it is empty, and rest are the ones at work without one.
export function arrange(before, me, people, now, slots, roomOf) {
  const byId = new Map(people.map((m) => [m.id, m]));
  const places = Array.from({ length: slots }, (_, i) => {
    const p = before?.places?.[i] || { id: null, since: 0 };
    if (!p.id) return p;
    const m = byId.get(p.id), busy = !!m && atWork(m), seen = busy ? now : p.seen;
    if (now - seen > TIMES.stay) return { id: null, since: p.since };
    return busy ? settled({ ...p, seen }, m, now, roomOf) : p; // still there for a moment, as they were
  });
  const give = (i, m) => { places[i] = { id: m.id, since: now, seen: now, shown: m, next: null }; };
  const placed = () => new Set(places.map((p) => p.id));
  const waiting = people.filter((m) => atWork(m) && !placed().has(m.id)).sort((a, b) => rank(a) - rank(b) || (a.born || 0) - (b.born || 0));
  for (const m of waiting) {
    let i = places.findIndex((p) => !p.id && (needsYou(m) || now - p.since >= TIMES.hold));
    if (i < 0 && needsYou(m)) i = places.reduce((worst, p, j) => (!needsYou(p.shown) && (worst < 0 || rank(p.shown) >= rank(places[worst].shown)) ? j : worst), -1);
    if (i >= 0) give(i, m);
  }
  const shown = placed();
  return { me: settled(before?.me?.id === me.id ? before.me : { id: me.id }, me, now, roomOf), places, rest: people.filter((m) => atWork(m) && !shown.has(m.id)) };
}

// "4 more: 3 reading, 1 testing"
export function restText(rest) {
  if (!rest.length) return '';
  const count = {};
  for (const m of rest) { const what = needsYou(m) ? 'waiting for you' : String(m.activity || 'working'); count[what] = (count[what] || 0) + 1; }
  return `${rest.length} more: ${Object.entries(count).sort((a, b) => b[1] - a[1]).map(([what, n]) => `${n} ${what}`).join(', ')}`;
}
