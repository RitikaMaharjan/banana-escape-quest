// Login page: one form with two modes ("Log in" and "Create account").
// AI-assisted (Claude, Anthropic).

const form = document.getElementById('authForm');
const usernameInput = document.getElementById('username');
const passwordInput = document.getElementById('password');
const confirmInput = document.getElementById('confirmPassword');
const confirmRow = document.getElementById('confirmRow');
const passwordHint = document.getElementById('passwordHint');
const title = document.getElementById('authTitle');
const submitBtn = document.getElementById('authSubmit');
const tabLogin = document.getElementById('tabLogin');
const tabRegister = document.getElementById('tabRegister');
const message = document.getElementById('message');

let mode = 'login'; // 'login' or 'register'

function setMessage(text, kind) {
  message.textContent = text;
  message.className = kind || '';
}

// Switch between the "Log in" and "Create account" versions of the form.
function setMode(newMode) {
  mode = newMode;
  const isRegister = mode === 'register';

  tabLogin.classList.toggle('active', !isRegister);
  tabRegister.classList.toggle('active', isRegister);
  tabLogin.setAttribute('aria-selected', String(!isRegister));
  tabRegister.setAttribute('aria-selected', String(isRegister));

  title.textContent = isRegister ? 'Create your account' : 'Log in to play';
  submitBtn.textContent = isRegister ? 'Create account' : 'Log in';
  confirmRow.hidden = !isRegister;
  passwordHint.hidden = !isRegister;
  passwordInput.autocomplete = isRegister ? 'new-password' : 'current-password';

  confirmInput.value = '';
  setMessage('');
}

async function send(path, username, password) {
  const isRegister = path.endsWith('/register');
  submitBtn.disabled = true;
  setMessage('Please wait...', 'info');

  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();

    if (!res.ok) {
      setMessage(data.error || 'Something went wrong.', 'error');
      submitBtn.disabled = false;
      return;
    }

    // Make sure the server really remembers us before leaving this page.
    const me = await fetch('/api/auth/me');
    if (!me.ok) {
      setMessage(
        'Saved, but your browser did not keep the login cookie. Open http://localhost:3000 and try again.',
        'error'
      );
      submitBtn.disabled = false;
      return;
    }

    setMessage(isRegister ? 'Account created! Starting your game...' : 'Welcome back!', 'success');
    document.getElementById('door').classList.add('swung'); // the door swings open
    setTimeout(() => { window.location.href = '/'; }, 1100);
  } catch (err) {
    setMessage('Could not reach the server.', 'error');
    submitBtn.disabled = false;
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const username = usernameInput.value.trim();
  const password = passwordInput.value;

  if (!username || !password) {
    setMessage('Please enter a username and a password.', 'error');
    return;
  }

  if (mode === 'register') {
    if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
      setMessage('Username must be 3-20 letters, numbers or underscores.', 'error');
      return;
    }
    if (password.length < 8 || password.length > 72) {
      setMessage('Password must be 8-72 characters.', 'error');
      return;
    }
    if (password !== confirmInput.value) {
      setMessage('The two passwords do not match.', 'error');
      return;
    }
    send('/api/auth/register', username, password);
  } else {
    send('/api/auth/login', username, password);
  }
});

tabLogin.addEventListener('click', () => setMode('login'));
tabRegister.addEventListener('click', () => setMode('register'));

async function checkAlreadyLoggedIn() {
  try {
    const res = await fetch('/api/auth/me');
    if (res.ok) window.location.href = '/';
  } catch (err) {
    // Stay on the login page.
  }
}

checkAlreadyLoggedIn();