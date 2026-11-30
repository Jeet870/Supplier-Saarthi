/**
 * auth.js - Front-end authentication and session handling for Supplier Saarthi.
 * Owned by Person B. Does not interfere with app.js.
 */

async function parseAuthJson(res) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch (e) {
    return {
      error: res.status >= 500
        ? `Server error (${res.status}). Kripya .env aur Supabase keys check karein.`
        : `Unexpected server response (${res.status}).`,
    };
  }
}

function togglePinVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  if (input.type === 'password') {
    input.type = 'text';
    btn.textContent = 'chupao';
  } else {
    input.type = 'password';
    btn.textContent = 'dikhao';
  }
}

async function handleLoginSubmit(event) {
  event.preventDefault();
  const phoneInput = document.getElementById('login-phone');
  const pinInput = document.getElementById('login-pin');
  const errorEl = document.getElementById('global-login-error');
  const submitBtn = document.getElementById('btn-login-submit');

  errorEl.style.display = 'none';
  errorEl.textContent = '';

  const phone = (phoneInput.value || '').trim();
  const pin = (pinInput.value || '').trim();

  if (phone.length < 10) {
    errorEl.textContent = '10 ank ka sahi mobile number daalein.';
    errorEl.style.display = 'block';
    return;
  }
  if (pin.length !== 4) {
    errorEl.textContent = 'PIN 4 ank ka hona chahiye.';
    errorEl.style.display = 'block';
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Jaanch rahe hain...';

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, pin }),
    });
    const data = await parseAuthJson(res);
    if (!res.ok) {
      errorEl.textContent = data.error || (data.detail && data.detail.error) || 'Login nahi ho paya.';
      errorEl.style.display = 'block';
      submitBtn.disabled = false;
      submitBtn.textContent = 'Andar jaayein';
      return;
    }

    // Success
    window.location.href = data.next || '/';
  } catch (err) {
    errorEl.textContent = 'Internet ya server mein samasya aayi. Dobara try karein.';
    errorEl.style.display = 'block';
    submitBtn.disabled = false;
    submitBtn.textContent = 'Andar jaayein';
  }
}

async function handleSignupSubmit(event) {
  event.preventDefault();
  const shopName = document.getElementById('signup-shop').value.trim();
  const ownerName = document.getElementById('signup-owner').value.trim();
  const phone = document.getElementById('signup-phone').value.trim();
  const pin = document.getElementById('signup-pin').value.trim();
  const pinConfirm = document.getElementById('signup-pin-confirm').value.trim();
  const recoveryWord = document.getElementById('signup-recovery').value.trim();
  const errorEl = document.getElementById('global-signup-error');
  const submitBtn = document.getElementById('btn-signup-submit');

  errorEl.style.display = 'none';

  if (pin !== pinConfirm) {
    errorEl.textContent = 'Dono PIN ek jaise hone chahiye.';
    errorEl.style.display = 'block';
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Dukaan ban rahi hai...';

  try {
    const res = await fetch('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shop_name: shopName,
        owner_name: ownerName,
        phone: phone,
        pin: pin,
        recovery_word: recoveryWord,
      }),
    });
    const data = await parseAuthJson(res);
    if (!res.ok) {
      errorEl.textContent = data.error || (data.detail && data.detail.error) || 'Dukaan banane mein samasya aayi.';
      errorEl.style.display = 'block';
      submitBtn.disabled = false;
      submitBtn.textContent = 'Dukaan banayein';
      return;
    }

    window.location.href = data.next || '/setup';
  } catch (err) {
    errorEl.textContent = 'Internet connection check karein.';
    errorEl.style.display = 'block';
    submitBtn.disabled = false;
    submitBtn.textContent = 'Dukaan banayein';
  }
}

async function handleResetPinSubmit(event) {
  event.preventDefault();
  const phone = document.getElementById('reset-phone').value.trim();
  const recoveryWord = document.getElementById('reset-recovery').value.trim();
  const newPin = document.getElementById('reset-pin-new').value.trim();
  const pinConfirm = document.getElementById('reset-pin-confirm').value.trim();
  const errorEl = document.getElementById('global-reset-error');
  const successEl = document.getElementById('reset-success-msg');
  const submitBtn = document.getElementById('btn-reset-submit');

  errorEl.style.display = 'none';
  successEl.style.display = 'none';

  if (newPin !== pinConfirm) {
    errorEl.textContent = 'Dono PIN ek jaise hone chahiye.';
    errorEl.style.display = 'block';
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Badal rahe hain...';

  try {
    const res = await fetch('/api/auth/reset-pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, recovery_word: recoveryWord, new_pin: newPin }),
    });
    const data = await parseAuthJson(res);
    if (!res.ok) {
      errorEl.textContent = data.error || (data.detail && data.detail.error) || 'PIN reset nahi ho saka.';
      errorEl.style.display = 'block';
      submitBtn.disabled = false;
      submitBtn.textContent = 'PIN badlein';
      return;
    }

    successEl.textContent = data.message || 'PIN badal gaya! Login page khul raha hai...';
    successEl.style.display = 'block';
    setTimeout(() => {
      window.location.href = '/login';
    }, 1500);
  } catch (err) {
    errorEl.textContent = 'Koshish nakam rahi. Dobara try karein.';
    errorEl.style.display = 'block';
    submitBtn.disabled = false;
    submitBtn.textContent = 'PIN badlein';
  }
}

async function handleSetupAddSupplier(event) {
  event.preventDefault();
  const nameInput = document.getElementById('setup-sup-name');
  const aliasInput = document.getElementById('setup-sup-alias');
  const errorEl = document.getElementById('setup-error');
  const listEl = document.getElementById('setup-suppliers-list');
  const emptyHint = document.getElementById('setup-empty-hint');

  errorEl.style.display = 'none';
  const name = (nameInput.value || '').trim();
  const alias = (aliasInput.value || '').trim();

  if (!name) return;

  const aliases = alias ? alias.split(',').map(s => s.trim()).filter(Boolean) : [];

  try {
    const res = await fetch('/api/suppliers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, aliases }),
    });
    const data = await parseAuthJson(res);
    if (!res.ok) {
      errorEl.textContent = data.error || (data.detail && data.detail.error) || 'Supplier nahi jod paye.';
      errorEl.style.display = 'block';
      return;
    }

    if (emptyHint) emptyHint.style.display = 'none';
    const li = document.createElement('li');
    li.style.padding = '8px 12px';
    li.style.background = '#f1f5f9';
    li.style.borderRadius = '8px';
    li.style.marginBottom = '6px';
    li.style.display = 'flex';
    li.style.justifyContent = 'space-between';
    li.innerHTML = `<strong>${data.name}</strong> <span style="color: #64748b; font-size: 0.9rem;">${(data.aliases || []).join(', ')}</span>`;
    listEl.appendChild(li);

    nameInput.value = '';
    aliasInput.value = '';
    nameInput.focus();
  } catch (err) {
    errorEl.textContent = 'Server se connect nahi hua.';
    errorEl.style.display = 'block';
  }
}

async function saarthiLogout() {
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
  } catch (e) {
    console.warn('Logout API error:', e);
  }

  // Clear local storage and session storage
  try {
    Object.keys(localStorage).forEach(k => {
      if (k.startsWith('saarthi_')) localStorage.removeItem(k);
    });
    Object.keys(sessionStorage).forEach(k => {
      if (k.startsWith('saarthi_')) sessionStorage.removeItem(k);
    });
  } catch (e) {}

  // Clear cache storage
  if ('caches' in window) {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    } catch (e) {}
  }

  window.location.href = '/login';
}

// Make saarthiLogout globally available
window.saarthiLogout = saarthiLogout;
