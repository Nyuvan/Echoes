// Dependency-free mechanics tests. Run with: node tests/game-logic.test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

function makeCtx() {
  const gradient = { addColorStop() {} };
  return new Proxy({}, {
    get(target, prop) {
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return () => gradient;
      if (prop === 'canvas') return { width: 0, height: 0 };
      if (prop in target) return target[prop];
      return () => {};
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    }
  });
}

function makeEl() {
  return {
    textContent: '',
    title: '',
    className: '',
    style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {},
    querySelector() { return { textContent: '' }; },
    getBoundingClientRect() { return { width: 900, height: 620 }; },
    getContext() { return makeCtx(); }
  };
}

const elements = new Map();
const getEl = (id) => {
  if (!elements.has(id)) elements.set(id, makeEl());
  return elements.get(id);
};
const echoSlots = [makeEl(), makeEl(), makeEl()];

global.document = {
  hidden: false,
  documentElement: { style: { setProperty() {} } },
  getElementById: getEl,
  querySelectorAll(selector) { return selector === '.echo-slot' ? echoSlots : []; },
  createElement() { return makeEl(); },
  addEventListener() {}
};
global.window = {
  devicePixelRatio: 1,
  location: { search: '?debug=1' },
  addEventListener() {},
  requestAnimationFrame() {}
};
global.performance = { now: () => 0 };
global.requestAnimationFrame = () => {};
global.setTimeout = () => 0;
global.clearTimeout = () => {};

const code = fs.readFileSync(new URL('../game.js', import.meta.url), 'utf8');
vm.runInThisContext(code, { filename: 'game.js' });
const game = global.window.__ECHOES_DEBUG__;
assert.ok(game, 'debug API should be exposed with ?debug=1');

const DIRS = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0], W: [0, 0] };
const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
  } catch (error) {
    results.push({ name, ok: false, error });
  }
}

function load(roomIndex) {
  game.loadRoom(roomIndex, false);
  game.setScreen('playing');
}

function moves(route) {
  for (const ch of route) {
    if (game.state.screen !== 'playing') return false;
    const [dx, dy] = DIRS[ch];
    game.advanceStep(dx, dy);
  }
  return true;
}

function solve(roomIndex, echoRoutes, finalRoute) {
  load(roomIndex);
  for (const route of echoRoutes) {
    moves(route);
    game.triggerRewind();
  }
  moves(finalRoute);
  return game.state;
}

function sealGateOpen() {
  return game.state.gates.filter(g => g.kind === 'seal').every(g => g.open);
}

// ---------------------------------------------------------------------------
// Room data
// ---------------------------------------------------------------------------
test('nine stages exist with original names and valid grids', () => {
  assert.equal(game.ROOMS.length, 9);
  assert.deepEqual(
    game.ROOMS.map(r => r.name),
    ['FIRST MEMORY', 'TOGETHER', 'WEIGHT OF THE PAST', 'THE OTHER SIDE', 'THE SILENT INTERVAL', 'THE LAST ECHO', 'THE FRACTURED PATH', 'THE UNWRITTEN RULE', 'WHAT REMAINS']
  );
  for (const room of game.ROOMS) {
    const width = room.layout[0].length;
    assert.ok(room.layout.every(row => row.length === width), `${room.name} rows have equal width`);
    const flat = room.layout.join('');
    assert.ok(flat.includes('S'), `${room.name} has a spawn`);
    assert.ok(flat.includes('E'), `${room.name} has an exit`);
    assert.ok(/^[#.SEPGHKJabcd1]+$/.test(flat), `${room.name} uses only known tiles`);
    assert.ok(room.inscriptions.every(note => typeof note.text === 'string' && note.text.length > 0));
  }
});

test('every room has a solvable scripted route', () => {
  const routes = [
    { room: 0, echoes: ['RRRUU'], finish: 'RRRRRR', screen: 'room_clear' },
    { room: 1, echoes: ['UURR', 'DDRRRR'], finish: 'RRRRRRRRRR', screen: 'room_clear' },
    {
      room: 2,
      echoes: ['RRRUUULL', 'W'.repeat(8) + 'RRRRRRRRRRRUULLLL', 'W'.repeat(8) + 'RRRRRRRRRRRUUL'],
      finish: 'W'.repeat(11) + 'RRRRRRRRRRRDDLL',
      screen: 'room_clear'
    },
    {
      room: 3,
      echoes: ['UUUUUU', 'W'.repeat(6) + 'RRRRRRRRUUU', 'W'.repeat(6) + 'RRRRRRRR'],
      finish: 'W'.repeat(8) + 'RRRRRRRRRD',
      screen: 'room_clear'
    },
    {
      room: 4,
      echoes: ['UULLLLUUUL', 'W' + 'UURRRRUUUR', 'W'.repeat(8) + 'UUULU'],
      finish: 'W'.repeat(13) + 'UUUUULUURU',
      screen: 'room_clear'
    },
    {
      room: 5,
      echoes: ['UULLLLL', 'WWUURRRR', 'W'.repeat(8) + 'UUUUUU'],
      finish: 'W'.repeat(14) + 'UUUUUUUU',
      screen: 'room_clear'
    },
    // Stage 7: THE FRACTURED PATH - two mirrored signal node/gate pairs, two core plates
    // Echo 1: hold left K (signal node) -> opens right H gate
    // Echo 2: hold right K -> opens left H gate
    // Player: cross through gates, hold both P plates, exit
    {
      room: 6,
      echoes: ['UULLUUUUULLLLL', 'W'.repeat(5) + 'UURUUUUURRRR', 'W'.repeat(12) + 'UULLUUULL'],
      finish: 'W'.repeat(25) + 'UULLUUUUUUUUR',
      screen: 'room_clear'
    },
    // Stage 8: THE UNWRITTEN RULE - three ordered seals (a,b,c) + signal gates
    // Seals must activate in order I -> II -> III (a -> b -> c)
    // Echo 1: activate seal a (top-left)
    // Echo 2: activate seal b (top-right) after a
    // Echo 3: activate seal c (bottom) after a and b
    // Player: wait for all seals, cross J gate, exit
    {
      room: 7,
      echoes: ['UUUUUULLLLUULLL', 'W'.repeat(5) + 'UUUUUURRRRRRR', 'W'.repeat(20) + 'UUU'],
      finish: 'W'.repeat(25) + 'UUUUUUURUUULL',
      screen: 'room_clear'
    },
    // Stage 9: WHAT REMAINS - culmination: 4 seals, 2 signal nodes, 1 relay, 1 core plate
    // Echo 1: hold left K (signal) -> opens right H
    // Echo 2: hold right H area, activate seals a,b in order
    // Echo 3: hold relay plate 1
    // Player: cross through gates, activate seals c,d, hold core plate P, exit
    {
      room: 8,
      echoes: ['R' + 'U'.repeat(9) + 'W'.repeat(40), 'W'.repeat(6) + 'RRR' + 'U'.repeat(5) + 'RRR' + 'U'.repeat(4) + 'R', 'W'.repeat(9) + 'RRR' + 'U'.repeat(5) + 'RRRRR' + 'D'.repeat(4)],
      finish: 'W'.repeat(30) + 'RRR' + 'U'.repeat(5) + 'R'.repeat(14),
      screen: 'victory'
    }
  ];
  for (const route of routes) {
    const state = solve(route.room, route.echoes, route.finish);
    assert.equal(state.screen, route.screen, `room ${route.room + 1} reaches ${route.screen}`);
    assert.equal(state.echoes.length, route.echoes.length, `room ${route.room + 1} keeps its echoes`);
    assert.ok(state.exit.open, `room ${route.room + 1} exit is open on completion`);
  }
});

// ---------------------------------------------------------------------------
// Echo determinism and limits
// ---------------------------------------------------------------------------
test('echo replay is deterministic across identical timelines', () => {
  function positionsAfterReplay() {
    load(0);
    moves('RRRUU');
    game.triggerRewind();
    const samples = [];
    for (const ch of 'RRRRRR') {
      const [dx, dy] = DIRS[ch];
      game.advanceStep(dx, dy);
      const echo = game.state.echoes[0];
      samples.push([echo.x, echo.y, echo.finished]);
    }
    return samples;
  }
  assert.deepEqual(positionsAfterReplay(), positionsAfterReplay());
});

test('rewinding preserves wait steps in the echo route', () => {
  load(0);
  moves('WWR');
  game.triggerRewind();
  const echo = game.state.echoes[0];
  assert.equal(echo.moves.length, 3);
  assert.deepEqual(echo.moves[0], { dx: 0, dy: 0 });
  assert.deepEqual(echo.moves[1], { dx: 0, dy: 0 });
});

test('fourth rewind replaces the oldest echo and keeps three', () => {
  load(0);
  for (let i = 0; i < 4; i++) {
    moves(i % 2 === 0 ? 'R' : 'L');
    game.triggerRewind();
  }
  assert.equal(game.state.echoes.length, 3);
  assert.deepEqual(game.state.echoes.map(e => e.id), [2, 3, 4]);
});

// ---------------------------------------------------------------------------
// New mechanisms
// ---------------------------------------------------------------------------
test('signal node holds its gate only while occupied and does not open the exit', () => {
  load(3);
  moves('UUUUUU');
  const signal = game.state.plates.find(p => p.kind === 'signal');
  const gate = game.state.gates.find(g => g.kind === 'signal');
  assert.equal(signal.active, true);
  assert.equal(gate.open, true);
  assert.equal(game.state.exit.open, false);
  moves('D');
  assert.equal(gate.open, false);
});

test('seals activated out of order keep the seal gate locked', () => {
  load(4);
  // Echo 1 lands on Seal III, then Echo 2 reaches Seal I, then Echo 3 delays onto Seal II.
  moves('UUULU');
  game.triggerRewind();
  moves('UULLLLUUUL');
  game.triggerRewind();
  moves('W'.repeat(1) + 'UURRRRUUUR');
  game.triggerRewind();
  moves('W'.repeat(14));
  assert.equal(game.state.plates.filter(p => p.kind === 'seal').every(p => p.active), true);
  assert.equal(game.state.sealOrderOk, false);
  assert.equal(sealGateOpen(), false);
});

test('seals activated in order open the seal gate', () => {
  load(4);
  moves('UULLLLUUUL');
  game.triggerRewind();
  moves('W' + 'UURRRRUUUR');
  game.triggerRewind();
  moves('W'.repeat(8) + 'UUULU');
  game.triggerRewind();
  moves('W'.repeat(13) + 'UUUUULUURU');
  assert.equal(game.state.sealOrderOk, true);
  assert.equal(sealGateOpen(), true);
  assert.equal(game.state.screen, 'room_clear');
});

test('restart clears echoes and sequence progress', () => {
  load(4);
  moves('UULLLLUUUL');
  game.triggerRewind();
  moves('UULLLLUUUL');
  game.restartCurrentRoom();
  assert.equal(game.state.echoes.length, 0);
  assert.equal(game.state.step, 0);
  assert.equal(game.state.sealOrderOk, false);
  assert.equal(game.state.screen, 'playing');
});

// ---------------------------------------------------------------------------
// Stages 7-9: new-stage property checks (solutions covered above)
// ---------------------------------------------------------------------------
test('stage 7: three seals in fractured labyrinth, order a-b-c solves', () => {
  const state = solve(6, ['UULLUUUUULLLLL', 'W'.repeat(5) + 'UURUUUUURRRR', 'W'.repeat(12) + 'UULLUUULL'], 'W'.repeat(25) + 'UULLUUUUUUUUR');
  assert.equal(state.screen, 'room_clear');
  assert.equal(state.sealOrderOk, true);
});

test('stage 8: nearest seal c must wake last (deduction, not proximity)', () => {
  load(7);
  // Wrong reasoning: activate nearest seal c first via echo, then a, then b.
  moves('UUU');
  game.triggerRewind();
  moves('UUUUUULLLLUULLL');
  game.triggerRewind();
  moves('W'.repeat(5) + 'UUUUUURRRRRRR');
  game.triggerRewind();
  moves('W'.repeat(25));
  assert.equal(game.state.sealOrderOk, false);
  assert.equal(sealGateOpen(), false);
});

test('stage 9: signal[K]->H enables seal echoes, seals[I]->[II] open J, victory', () => {
  const state = solve(8, ['R' + 'U'.repeat(9) + 'W'.repeat(40), 'W'.repeat(6) + 'RRR' + 'U'.repeat(5) + 'RRR' + 'U'.repeat(4) + 'R', 'W'.repeat(9) + 'RRR' + 'U'.repeat(5) + 'RRRRR' + 'D'.repeat(4)], 'W'.repeat(30) + 'RRR' + 'U'.repeat(5) + 'R'.repeat(14));
  assert.equal(state.screen, 'victory');
  assert.equal(state.sealOrderOk, true);
  assert.ok(state.gates.find(g => g.kind === 'signal').open);
});

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------
let failed = 0;
for (const result of results) {
  if (result.ok) {
    console.log(`PASS  ${result.name}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${result.name}`);
    console.error(result.error);
  }
}
console.log(`\n${results.length - failed}/${results.length} mechanics tests passed`);
if (failed) process.exitCode = 1;