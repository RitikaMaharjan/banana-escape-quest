# Banana Escape Room

A timed escape-room game: open 3 locks within 3 minutes by solving puzzles from the Banana API.

## Run
1. `cd backend`
2. `npm install`
3. Copy `.env.example` to `backend/.env` and fill in `PORT`, `SESSION_SECRET` and `BANANA_API_URL`
4. `npm run dev`, then open http://localhost:3000

## Features
Register and log in, a 3-minute timer, hints, a live leaderboard, and sound with a mute button.

## Structure
- `frontend/`: HTML, CSS and browser JavaScript
- `backend/src/`: Express API (routes, controllers, services, middleware, events, SQLite)

## Four themes
- Version control: Git history on GitHub, a feature branch (`refine-core-game`) merged into
  `main`, and release tags (v1.0, v1.1)
- Event-driven: browser events (click, Enter key, timer interval); server-side publish/listen
  with Node's EventEmitter (`events/gameEvents.js`, `listeners.js`) covering run:started,
  run:won, run:timeout, lock:solved, lock:jammed, answer:wrong and hint:used, stored in an
  events table; Server-Sent Events push leaderboard updates to open browsers (`events/sse.js`)
- Interoperability: `services/bananaService.js` calls the Banana API over HTTPS (JSON) with a
  timeout, error handling and response validation
- Virtual identity: bcrypt password hashing, httpOnly session cookies, session regeneration,
  rate-limited login, protected routes (`requireAuth`), per-player scores

## Sources and acknowledgements
- Banana API: https://marcconrad.com/uob/banana/doc.php
- AI assistance (Claude, Anthropic) was used throughout the code, including the more
  complex parts. The parts it helped with are marked in a comment at the top of each file.
