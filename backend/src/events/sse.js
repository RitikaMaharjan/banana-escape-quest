// Server-Sent Events (SSE): the server PUSHES a message to every open browser.
// One-way (server -> browser) is all we need, so SSE is simpler than WebSockets.
// AI-assisted (Claude, Anthropic): [ SSE broadcast].

const clients = new Set();

function addClient(req, res) {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  });
  res.flushHeaders();
  res.write('retry: 3000\n\n');

  clients.add(res);
  req.on('close', () => clients.delete(res)); // browser left: forget it
}

function broadcast(eventName) {
  const message = `event: ${eventName}\ndata: {}\n\n`;
  for (const res of clients) res.write(message);
}

module.exports = { addClient, broadcast };