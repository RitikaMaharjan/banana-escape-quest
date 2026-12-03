// Listeners react to events announced by the controllers.

const db = require('../db/database');
const { events, EVENTS } = require('./gameEvents');
const sse = require('./sse');

const insertEvent = db.prepare(
  'INSERT INTO events (type, user_id, payload, created_at) VALUES (?, ?, ?, ?)'
);

function registerListeners() {
  // Listener 1: write every event in the log book and show it in the terminal.
  events.on('*', ({ type, at, userId, ...rest }) => {
    insertEvent.run(type, userId || null, JSON.stringify(rest), at);
    console.log(`[event] ${type}`, rest);
  });

  // Listener 2: when someone wins, tell every open browser to refresh its leaderboard.
  events.on(EVENTS.RUN_WON, () => sse.broadcast('leaderboard'));
}

module.exports = { registerListeners };