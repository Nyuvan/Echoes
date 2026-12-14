# ECHOES: THE LAST THING YOU DID

A 2D time-loop puzzle game where every movement can become part of your next solution. Record your actions, rewind time and watch your previous self return as an echo, repeating everything you did. Use these echoes to activate switches, unlock doors and solve puzzles that would otherwise be impossible alone.

Nine sectors, one facility, and a growing chorus of your own past selves.

**Your past is not behind you. It's part of your next move.**

## Run locally

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000/>.

No build step, no dependencies. Controls: `WASD`/arrows move, `Space` waits, `R` rewinds and records an echo, `X` restarts the room, `M` mutes, `Esc` pauses.

## Tests

Mechanics and stage solutions run headless with plain Node (no dependencies):

```sh
node tests/game-logic.test.mjs
```

## Deploy

Deployed to production at <https://deft-rugelach-44e074.netlify.app>.
