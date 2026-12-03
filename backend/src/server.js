const app = require('./app');
const config = require('./config');
const { registerListeners } = require('./events/listeners');

registerListeners();

app.listen(config.port, () => {
  console.log(`Server running at http://localhost:${config.port}`);
});