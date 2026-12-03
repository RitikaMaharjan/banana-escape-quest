// Event-driven programming (server side).
// The controller PUBLISHES an event when something happens.
// Listeners REACT to it. The controller doesn't know who is listening.


const { EventEmitter } = require('events');

const EVENTS = {
  RUN_STARTED: 'run:started',
  RUN_WON: 'run:won',
  RUN_TIMEOUT: 'run:timeout',
  LOCK_SOLVED: 'lock:solved',
  ANSWER_WRONG: 'answer:wrong',
  HINT_USED: 'hint:used',
  LOCK_JAMMED: 'lock:jammed',
};

class GameEvents extends EventEmitter {
  // If a listener crashes, the player's request must not break.
  publish(type, payload = {}) {
    const event = { type, at: Date.now(), ...payload };
    for (const listener of this.listeners(type).concat(this.listeners('*'))) {
      try {
        listener(event);
      } catch (err) {
        console.error(`Listener for "${type}" failed:`, err.message);
      }
    }
  }
}

module.exports = { events: new GameEvents(), EVENTS };