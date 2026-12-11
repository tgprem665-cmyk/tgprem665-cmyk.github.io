const DEFAULT_SERVER_URL = 'https://multitool-backend.tgprem665.workers.dev';
const STORAGE_KEY = 'multitool.admin.session';
const TAB_STORAGE_KEY = 'multitool.admin.tab';

const LOGO_SVG = `
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M4 9V6.5A2.5 2.5 0 0 1 6.5 4H9" stroke="#d4b483" stroke-width="2.1" stroke-linecap="round"></path>
    <path d="M15 4H17.5A2.5 2.5 0 0 1 20 6.5V9" stroke="#d4b483" stroke-width="2.1" stroke-linecap="round"></path>
    <path d="M20 15V17.5A2.5 2.5 0 0 1 17.5 20H15" stroke="#d4b483" stroke-width="2.1" stroke-linecap="round"></path>
    <path d="M9 20H6.5A2.5 2.5 0 0 1 4 17.5V15" stroke="#d4b483" stroke-width="2.1" stroke-linecap="round"></path>
    <path d="M12 6.8L13.35 10.65L17.2 12L13.35 13.35L12 17.2L10.65 13.35L6.8 12L10.65 10.65L12 6.8Z" fill="#f5f3ef"></path>
  </svg>
`;

const ICONS = {
  overview:
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></svg>',
  app:
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="4" width="18" height="14" rx="2"/><path d="M8 21h8M12 18v3"/></svg>',
  bot:
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z"/></svg>',
  server:
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/></svg>',
};

const state = {
  workerUrl: DEFAULT_SERVER_URL,
  token: '',
  user: null,
  activeTab: 'overview', // 'overview' | 'app' | 'bot' | 'server'
  authTab: 'login',
  authError: '',
  authBusy: false,
  loading: false,
  overview: null,
  serverTelemetry: null,
  updatesInfo: null,
  logTarget: 'xray',
  userSearch: '',
  botSearch: '',
  toast: '',
  keysBusy: false,
  generatedKeys: [],
  promoBusy: false,
  tgGrantBusy: false,
  lastGrantedSub: null,
};

let toastTimer = null;
function showToast(msg) {
  state.toast = msg;
  render();
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    state.toast = '';
    render();
  }, 2400);
}

function loadSavedSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.workerUrl) {
        const saved = String(parsed.workerUrl).trim();
        state.workerUrl = saved.includes('workers.dev') ? DEFAULT_SERVER_URL : saved;
      }
      if (parsed.token) state.token = parsed.token;
      if (parsed.user) state.user = parsed.user;
    }
    const savedTab = localStorage.getItem(TAB_STORAGE_KEY);
    if (savedTab && ['overview', 'app', 'bot', 'server'].includes(savedTab)) {
      state.activeTab = savedTab;
    }
  } catch {
    // ignore
  }
}

function saveSession() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        workerUrl: state.workerUrl,
        token: state.token,
        user: state.user,
      }),
    );
  } catch {
    // ignore
  }
}

function setActiveTab(tab) {
  state.activeTab = tab;
  try {
    localStorage.setItem(TAB_STORAGE_KEY, tab);
  } catch {
    // ignore
  }
  render();
  if (tab === 'server' && !state.serverTelemetry) {
    void fetchServerTelemetry();
  }
}

function clearSession() {
  state.token = '';
  state.user = null;
  state.overview = null;
  state.serverTelemetry = null;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtBytes(bytes) {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = n;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

function fmtUptime(sec) {
  const s = Math.max(0, Number(sec || 0));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}д ${h}ч`;
  if (h > 0) return `${h}ч ${m}м`;
  return `${m}м`;
}

function isProUser(u) {
  if (!u) return false;
  if (u.role === 'admin') return true;
  const plan = String(u.plan || 'free').toLowerCase();
  if (plan === 'free') return false;
  if (!u.subscription_expires_at || u.subscription_expires_at === 'lifetime') return true;
  return new Date(u.subscription_expires_at).getTime() > Date.now();
}

function formatSubLabel(u) {
  if (u.role === 'admin') return 'Admin · ∞';
  if (!u.plan || u.plan === 'free') return 'Free';
  if (u.subscription_expires_at === 'lifetime') return 'PRO · Навсегда';
  if (!u.subscription_expires_at) return 'PRO';
  const d = new Date(u.subscription_expires_at);
  if (d.getTime() <= Date.now()) return 'Истекла';
  return `PRO до ${d.toLocaleDateString('ru-RU')}`;
}

async function api(path, options = {}) {
  const primary = state.workerUrl.trim().replace(/\/+$/, '');
  const candidates = [primary];
  try {
    const u = new URL(primary);
    if (!u.port && u.hostname === '179-198-50-182.sslip.io') {
      candidates.push(`${u.protocol}//${u.hostname}:2087`);
    }
  } catch {
    // ignore
  }

  const headers = {
    'Content-Type': 'application/json',
    ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
    ...(options.headers || {}),
  };

  let lastErr = null;
  for (const base of candidates) {
    try {
      const res = await fetch(`${base}${path}`, {
        method: options.method || 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      if (base !== state.workerUrl) {
        state.workerUrl = base;
        saveSession();
      }
      return data;
    } catch (err) {
      lastErr = err;
      if (err && err.message && !String(err.message).includes('Failed to fetch') && !String(err.message).includes('Load failed') && !String(err.message).includes('NetworkError')) {
        throw err;
      }
    }
  }
  throw lastErr || new Error('Сервер недоступен');
}

async function fetchServerTelemetry(logTarget = state.logTarget) {
  if (!state.token) return;
  try {
    state.serverTelemetry = await api(`/admin/server?log=${encodeURIComponent(logTarget)}`);
  } catch (err) {
    showToast(`Сервер: ${err.message}`);
  }
  render();
}

async function fetchAll() {
  if (!state.token) return;
  state.loading = true;
  render();
  try {
    const [overview, serverTelemetry, updatesInfo] = await Promise.all([
      api('/admin/overview'),
      api(`/admin/server?log=${encodeURIComponent(state.logTarget)}`).catch(() => null),
      api('/updates/info').catch(() => null),
    ]);
    state.overview = overview;
    if (serverTelemetry) state.serverTelemetry = serverTelemetry;
    if (updatesInfo) state.updatesInfo = updatesInfo;
  } catch (err) {
    if (String(err.message).includes('401') || String(err.message).includes('авториз')) {
      clearSession();
    } else {
      state.authError = err.message;
      showToast(err.message);
    }
  } finally {
    state.loading = false;
    render();
  }
}

async function handleAuthSubmit(e) {
  e.preventDefault();
  const form = e.target;
  state.workerUrl = form.workerUrl.value.trim().replace(/\/+$/, '') || DEFAULT_SERVER_URL;
  const username = form.username.value.trim();
  const password = form.password.value;
  const email = form.email ? form.email.value.trim() : '';
  const inviteCode = form.inviteCode ? form.inviteCode.value.trim() : '';

  state.authBusy = true;
  state.authError = '';
  render();

  try {
    const endpoint = state.authTab === 'login' ? '/auth/login' : '/auth/register';
    const payload =
      state.authTab === 'login'
        ? { username, password }
        : { username, email, password, inviteCode };

    const res = await api(endpoint, { method: 'POST', body: payload });
    if (res.user?.role !== 'admin') {
      throw new Error('Вход разрешён только администратору');
    }
    state.token = res.token;
    state.user = res.user;
    saveSession();
    await fetchAll();
  } catch (err) {
    state.authError = err.message;
  } finally {
    state.authBusy = false;
    render();
  }
}

async function handleSaveSettings(e) {
  e.preventDefault();
  const form = e.target;
  try {
    const res = await api('/admin/settings', {
      method: 'PUT',
      body: {
        announcement: form.announcement.value,
        minVersion: form.minVersion.value,
        maintenanceNote: form.maintenanceNote.value,
      },
    });
    if (state.overview) state.overview.settings = res.settings;
    showToast('Настройки приложения сохранены');
  } catch (err) {
    showToast(err.message);
  }
}

async function handleSendRelay(e) {
  e.preventDefault();
  const form = e.target;
  const text = form.text.value.trim();
  if (!text) return;
  try {
    await api('/send', { method: 'POST', body: { text } });
    form.text.value = '';
    showToast('Запись добавлена');
    await fetchAll();
  } catch (err) {
    showToast(err.message);
  }
}

async function userPlanAction(userId, action, days = 30) {
  try {
    await api(`/admin/users/${userId}/plan`, { method: 'POST', body: { action, days } });
    showToast('Обновлено');
    await fetchAll();
  } catch (err) {
    showToast(err.message);
  }
}

async function revokeSessions(userId) {
  try {
    await api(`/admin/users/${userId}/revoke`, { method: 'POST' });
    showToast('Сессии сброшены');
    await fetchAll();
  } catch (err) {
    showToast(err.message);
  }
}

async function deleteUser(userId) {
  if (!confirm('Удалить аккаунт пользователя навсегда?')) return;
  try {
    await api(`/admin/users/${userId}`, { method: 'DELETE' });
    showToast('Пользователь удалён');
    await fetchAll();
  } catch (err) {
    showToast(err.message);
  }
}

async function handleGenerateKeys(e) {
  e.preventDefault();
  const form = e.target;
  const count = Number(form.count.value || 1);
  const durationDays = Number(form.durationDays.value || 0);
  const plan = String(form.plan?.value || 'pro').trim().toLowerCase() || 'pro';
  const note = form.note.value.trim();
  state.keysBusy = true;
  render();
  try {
    const res = await api('/admin/keys/generate', {
      method: 'POST',
      body: { count, durationDays, plan, note },
    });
    state.generatedKeys = (res.keys || []).map((k) => k.code);
    showToast(`Создано ключей: ${state.generatedKeys.length}`);
    await fetchAll();
  } catch (err) {
    showToast(err.message);
  } finally {
    state.keysBusy = false;
    render();
  }
}

async function deleteLicenseKey(keyId) {
  try {
    await api(`/admin/keys/${keyId}`, { method: 'DELETE' });
    showToast('Ключ удалён');
    await fetchAll();
  } catch (err) {
    showToast(err.message);
  }
}

async function handleGrantByTelegram(e) {
  e.preventDefault();
  const form = e.target;
  const telegramUsername = form.telegramUsername.value.trim();
  const plan = String(form.plan?.value || 'pro').trim().toLowerCase();
  const durationDays = Number(form.durationDays.value || 0);
  if (!telegramUsername) return;
  state.tgGrantBusy = true;
  render();
  try {
    const res = await api('/admin/users/grant-tg', {
      method: 'POST',
      body: { telegramUsername, plan, durationDays },
    });
    state.lastGrantedSub = {
      target: telegramUsername.startsWith('@') ? telegramUsername : `@${telegramUsername}`,
      plan: plan.toUpperCase(),
      subUrl: res.subUrl || '',
      created: Boolean(res.created),
    };
    form.reset();
    showToast(
      res.created
        ? `Выдано ${plan.toUpperCase()} для ${state.lastGrantedSub.target} (подхватится при /start в боте)`
        : `Подписка ${plan.toUpperCase()} выдана для ${state.lastGrantedSub.target}`,
    );
    await fetchAll();
  } catch (err) {
    showToast(err.message);
  } finally {
    state.tgGrantBusy = false;
    render();
  }
}

async function handleCreatePromo(e) {
  e.preventDefault();
  const form = e.target;
  state.promoBusy = true;
  render();
  try {
    const res = await api('/admin/promos', {
      method: 'POST',
      body: {
        code: form.code.value.trim(),
        durationDays: Number(form.durationDays.value || 30),
        maxUses: Number(form.maxUses.value || 0),
        note: form.note.value.trim(),
      },
    });
    form.reset();
    showToast(`Промокод ${res.code} создан`);
    await fetchAll();
  } catch (err) {
    showToast(err.message);
  } finally {
    state.promoBusy = false;
    render();
  }
}

async function togglePromo(promoId) {
  try {
    await api(`/admin/promos/${promoId}/toggle`, { method: 'POST' });
    await fetchAll();
  } catch (err) {
    showToast(err.message);
  }
}

async function deletePromo(promoId) {
  try {
    await api(`/admin/promos/${promoId}`, { method: 'DELETE' });
    showToast('Промокод удалён');
    await fetchAll();
  } catch (err) {
    showToast(err.message);
  }
}

async function runServerAction(action) {
  try {
    const res = await api('/admin/server/action', { method: 'POST', body: { action } });
    showToast(res.message || 'Выполнено');
    await fetchAll();
  } catch (err) {
    showToast(err.message);
  }
}

async function copyText(text, label = 'Скопировано') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label);
  } catch {
    showToast('Не удалось скопировать');
  }
}

async function logout() {
  try {
    await api('/auth/logout', { method: 'POST' });
  } catch {
    // ignore
  }
  clearSession();
  render();
}

function renderLogin() {
  return `
    <div class="auth-wrap">
      <div class="auth-card">
        <div class="brand-row">
          <div class="brand">
            ${LOGO_SVG}
            <span>HolyWeb Control</span>
          </div>
          <span class="badge mono">VPS · Finland</span>
        </div>

        <div class="tabs">
          <button type="button" class="tab-btn ${state.authTab === 'login' ? 'active' : ''}" data-tab="login">Войти</button>
          <button type="button" class="tab-btn ${state.authTab === 'register' ? 'active' : ''}" data-tab="register">Регистрация</button>
        </div>

        <form id="auth-form">
          <div class="field">
            <label>Адрес сервера</label>
            <input class="input mono" name="workerUrl" type="url" value="${esc(state.workerUrl)}" autocapitalize="none" autocorrect="off" required />
          </div>

          <div class="field">
            <label>Логин</label>
            <input class="input" name="username" type="text" placeholder="username" autocomplete="username" autocapitalize="none" autocorrect="off" required />
          </div>

          ${
            state.authTab === 'register'
              ? `
            <div class="field">
              <label>Почта (необязательно)</label>
              <input class="input" name="email" type="email" placeholder="name@example.com" autocomplete="email" autocapitalize="none" />
            </div>
          `
              : ''
          }

          <div class="field">
            <label>Пароль</label>
            <input class="input" name="password" type="password" placeholder="••••••••" autocomplete="current-password" enterkeyhint="go" required />
          </div>

          ${
            state.authTab === 'register'
              ? `
            <div class="field">
              <label>Код приглашения</label>
              <input class="input mono" name="inviteCode" type="text" autocapitalize="none" autocorrect="off" required />
            </div>
          `
              : ''
          }

          ${state.authError ? `<div class="error-text">${esc(state.authError)}</div>` : ''}

          <button class="btn-primary" style="width:100%;margin-top:4px" type="submit" ${state.authBusy ? 'disabled' : ''}>
            ${state.authBusy ? 'Вход...' : state.authTab === 'login' ? 'Войти в панель' : 'Создать админа'}
          </button>
        </form>
      </div>
    </div>
  `;
}

function renderOverviewTab() {
  const ov = state.overview || {};
  const srv = state.serverTelemetry;
  const users = ov.users || [];
  const keys = ov.keys || [];
  const promos = ov.promos || [];
  const events = ov.events || [];
  const upd = state.updatesInfo;

  const proCount = users.filter((u) => isProUser(u)).length;
  const tgUsersCount = users.filter((u) => u.telegram_id).length;
  const freeKeys = keys.filter((k) => !k.redeemed_by).length;
  const activePromos = promos.filter((p) => p.active).length;

  const memPct = srv?.memory?.totalBytes
    ? Math.round((srv.memory.usedBytes / srv.memory.totalBytes) * 100)
    : 0;
  const diskPct = srv?.disk?.totalBytes
    ? Math.round((srv.disk.usedBytes / srv.disk.totalBytes) * 100)
    : 0;

  return `
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-label">Приложение · Юзеры</div>
        <div class="stat-value mono">${users.length} / ${ov.maxUsers ?? 50}</div>
        <div class="stat-sub">PRO: ${proCount} · Ключей: ${freeKeys}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Telegram Бот</div>
        <div class="stat-value mono">${tgUsersCount} привязано</div>
        <div class="stat-sub">Промокодов: ${activePromos} · @${esc(ov.botUsername || 'bot')}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">VPS · RAM / Диск</div>
        <div class="stat-value mono">${srv ? `${memPct}% / ${diskPct}%` : '—'}</div>
        <div class="stat-sub">${srv ? `${fmtBytes(srv.memory.usedBytes)} из ${fmtBytes(srv.memory.totalBytes)}` : 'Загрузка...'}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">VPN и Версия</div>
        <div class="stat-value mono">v${esc(upd?.latestVersion || '0.2.1')}</div>
        <div class="stat-sub">TCP сессий: ${srv?.connections?.totalEstab ?? 0} · Аптайм ${srv ? fmtUptime(srv.uptimeSec) : '—'}</div>
      </div>
    </div>

    <div class="main-grid">
      <div>
        <section class="panel">
          <div class="panel-head">
            <h2 class="panel-title">Состояние сервисов VPS</h2>
            <button type="button" class="btn-xs accent" data-action="sync-xray">Синхр. Xray</button>
          </div>
          <div class="panel-body">
            <div class="service-grid">
              ${(srv?.services || [])
                .map(
                  (s) => `
                <div class="service-card">
                  <div>
                    <div class="row-title mono">
                      <span class="dot ${s.active ? 'ok' : 'danger'}"></span>
                      ${esc(s.name)}
                    </div>
                    <div class="row-meta mono">${s.memoryBytes ? fmtBytes(s.memoryBytes) : s.status}${s.pid ? ` · pid ${s.pid}` : ''}</div>
                  </div>
                  <span class="badge ${s.active ? 'ok' : 'danger'} mono">${s.active ? 'ON' : 'OFF'}</span>
                </div>
              `,
                )
                .join('')}
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px">
              <button type="button" class="btn-secondary" data-action="restart-xray">Перезапустить Xray</button>
              <button type="button" class="btn-secondary" data-action="restart-bot">Перезапустить ТГ-бота</button>
              <button type="button" class="btn-secondary" data-nav="bot">Открыть ТГ-бота →</button>
            </div>
          </div>
        </section>

        <section class="panel">
          <div class="panel-head">
            <h2 class="panel-title">Быстрые переходы</h2>
          </div>
          <div class="panel-body two-col">
            <button type="button" class="btn-accent" data-nav="app">🔑 Ключи и Приложение</button>
            <button type="button" class="btn-accent" data-nav="bot">🎁 Промокоды и Бот</button>
            <button type="button" class="btn-secondary" data-nav="server">🖥 Логи и Метрики VPS</button>
            <button type="button" class="btn-secondary" data-copy="${esc(ov.publicOrigin || state.workerUrl)}">🔗 Копировать URL</button>
          </div>
        </section>
      </div>

      <div>
        <section class="panel">
          <div class="panel-head">
            <h2 class="panel-title">Последние события</h2>
            <span class="row-meta mono">SQLite · VPS</span>
          </div>
          <div class="list">
            ${
              events.length === 0
                ? `<div class="panel-body muted">Событий пока нет</div>`
                : events
                    .slice(0, 12)
                    .map(
                      (ev) => `
                  <div class="list-row">
                    <div style="min-width:0">
                      <div class="row-title">${esc(ev.title)}</div>
                      <div class="row-meta">${esc(ev.detail)}</div>
                    </div>
                    <span class="row-meta mono" style="flex-shrink:0">${esc(String(ev.timestamp || '').slice(5, 16))}</span>
                  </div>
                `,
                    )
                    .join('')
            }
          </div>
        </section>
      </div>
    </div>
  `;
}

function renderAppTab() {
  const ov = state.overview || {};
  const users = ov.users || [];
  const keys = ov.keys || [];
  const events = ov.events || [];
  const settings = ov.settings || { announcement: '', minVersion: '0.1.0', maintenanceNote: '' };

  const q = state.userSearch.trim().toLowerCase();
  const filteredUsers = q
    ? users.filter(
        (u) =>
          String(u.username || '').toLowerCase().includes(q) ||
          String(u.email || '').toLowerCase().includes(q) ||
          String(u.telegram_username || '').toLowerCase().includes(q),
      )
    : users;

  return `
    <div class="main-grid">
      <div>
        <section class="panel">
          <div class="panel-head">
            <h2 class="panel-title">Аккаунты приложения (${filteredUsers.length})</h2>
            <input class="input" id="user-search" style="width:190px;height:32px" type="search" placeholder="Поиск логина..." value="${esc(state.userSearch)}" />
          </div>
          <div class="list">
            ${
              filteredUsers.length === 0
                ? `<div class="panel-body muted">Никого не найдено</div>`
                : filteredUsers
                    .map((u) => {
                      const pro = isProUser(u);
                      return `
                  <div class="list-row">
                    <div style="min-width:0">
                      <div class="row-title">
                        <span>@${esc(u.username)}</span>
                        <span class="badge ${pro ? 'accent' : ''} mono">${esc(formatSubLabel(u))}</span>
                        ${u.telegram_id ? `<span class="badge ok mono">TG${u.telegram_username ? ` @${esc(u.telegram_username)}` : ''}</span>` : ''}
                      </div>
                      <div class="row-meta mono">
                        ${esc(u.email || 'Без почты')}${u.email ? (u.email_verified ? ' ✓' : ' (не подтв.)') : ''} · сессий: ${Number(u.active_sessions || 0)}
                      </div>
                    </div>
                    <div class="row-actions">
                      <button type="button" class="btn-xs accent" data-user-plan="${u.id}:grant:30">+30д</button>
                      <button type="button" class="btn-xs ok" data-user-plan="${u.id}:grant:0">∞</button>
                      ${u.role !== 'admin' && pro ? `<button type="button" class="btn-xs" data-user-plan="${u.id}:revoke:0">Снять PRO</button>` : ''}
                      <button type="button" class="btn-xs" data-revoke="${u.id}">Выбить</button>
                      ${u.id !== state.user?.id ? `<button type="button" class="btn-danger" data-delete="${u.id}">Удалить</button>` : ''}
                    </div>
                  </div>
                `;
                    })
                    .join('')
            }
          </div>
        </section>

        <section class="panel">
          <div class="panel-head">
            <h2 class="panel-title">Генератор ключей MT-XXXX</h2>
            <span class="row-meta mono">${keys.filter((k) => !k.redeemed_by).length} свободно</span>
          </div>
          <form id="keys-form" class="panel-body">
            <div class="two-col">
              <div class="field">
                <label>Тариф</label>
                <select class="input" name="plan">
                  <option value="pro" selected>PRO</option>
                  <option value="ultra">ULTRA (с ИИ)</option>
                </select>
              </div>
              <div class="field">
                <label>Количество</label>
                <select class="input mono" name="count">
                  <option value="1">1 ключ</option>
                  <option value="5" selected>5 ключей</option>
                  <option value="10">10 ключей</option>
                  <option value="25">25 ключей</option>
                </select>
              </div>
            </div>
            <div class="two-col">
              <div class="field">
                <label>Срок подписки</label>
                <select class="input" name="durationDays">
                  <option value="7">7 дней</option>
                  <option value="30" selected>30 дней</option>
                  <option value="90">90 дней</option>
                  <option value="180">6 месяцев</option>
                  <option value="365">1 год</option>
                  <option value="0">Навсегда</option>
                </select>
              </div>
              <div class="field">
                <label>Заметка</label>
                <input class="input" name="note" type="text" placeholder="FunPay / тест" />
              </div>
            </div>
            <button class="btn-primary" type="submit" ${state.keysBusy ? 'disabled' : ''}>
              ${state.keysBusy ? 'Генерация...' : 'Сгенерировать ключи'}
            </button>
            ${
              state.generatedKeys.length > 0
                ? `
              <div class="field" style="margin-top:12px">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                  <label style="margin:0">Новые ключи</label>
                  <button type="button" class="btn-xs accent" id="copy-keys-btn">Копировать все</button>
                </div>
                <textarea class="textarea mono" id="generated-keys-box" rows="${Math.min(6, state.generatedKeys.length)}" readonly>${esc(state.generatedKeys.join('\n'))}</textarea>
              </div>
            `
                : ''
            }
          </form>
          <div class="list" style="max-height:280px;overflow-y:auto">
            ${
              keys.length === 0
                ? `<div class="panel-body muted">Ключи ещё не создавались</div>`
                : keys
                    .slice(0, 40)
                    .map(
                      (k) => `
                  <div class="list-row">
                    <div>
                      <div class="row-title mono">
                        ${esc(k.code)}
                        <span class="badge ${String(k.plan || 'pro').toLowerCase() === 'ultra' ? 'pro' : ''} mono">${esc(String(k.plan || 'pro').toUpperCase())}</span>
                        <span class="badge mono">${k.duration_days > 0 ? `${k.duration_days}д` : '∞'}</span>
                      </div>
                      <div class="row-meta mono">
                        ${
                          k.redeemed_by
                            ? `Активирован: @${esc(k.redeemed_username || k.redeemed_by)}`
                            : `Свободен${k.note ? ` · ${esc(k.note)}` : ''}`
                        }
                      </div>
                    </div>
                    <div class="row-actions">
                      ${
                        !k.redeemed_by
                          ? `<button type="button" class="btn-xs" data-copy="${esc(k.code)}">Копировать</button>
                             <button type="button" class="btn-danger" data-del-key="${k.id}">Удалить</button>`
                          : `<span class="badge mono">Использован</span>`
                      }
                    </div>
                  </div>
                `,
                    )
                    .join('')
            }
          </div>
        </section>
      </div>

      <div>
        <section class="panel">
          <div class="panel-head">
            <h2 class="panel-title">Удалённое управление приложением</h2>
          </div>
          <form id="settings-form" class="panel-body">
            <div class="field">
              <label>Объявление на Главной</label>
              <textarea class="textarea" name="announcement" rows="2">${esc(settings.announcement)}</textarea>
            </div>
            <div class="field">
              <label>Минимальная версия</label>
              <input class="input mono" name="minVersion" type="text" value="${esc(settings.minVersion)}" />
            </div>
            <div class="field">
              <label>Служебная заметка</label>
              <input class="input" name="maintenanceNote" type="text" value="${esc(settings.maintenanceNote)}" />
            </div>
            <button class="btn-primary" type="submit">Сохранить</button>
          </form>
        </section>

        <section class="panel">
          <div class="panel-head">
            <h2 class="panel-title">Журнал событий</h2>
          </div>
          <form id="relay-form" class="panel-body" style="border-bottom:1px solid var(--border)">
            <div class="field">
              <textarea class="textarea" name="text" rows="2" placeholder="Добавить заметку в журнал..."></textarea>
            </div>
            <button class="btn-secondary" type="submit">Записать</button>
          </form>
          <div class="list" style="max-height:300px;overflow-y:auto">
            ${
              events.length === 0
                ? `<div class="panel-body muted">Событий нет</div>`
                : events
                    .slice(0, 20)
                    .map(
                      (ev) => `
                  <div class="list-row">
                    <div style="min-width:0">
                      <div class="row-title">${esc(ev.title)}</div>
                      <div class="row-meta">${esc(ev.detail)}</div>
                    </div>
                    <span class="row-meta mono">${esc(String(ev.timestamp || '').slice(5, 16))}</span>
                  </div>
                `,
                    )
                    .join('')
            }
          </div>
        </section>
      </div>
    </div>
  `;
}

function renderBotTab() {
  const ov = state.overview || {};
  const srv = state.serverTelemetry;
  const users = ov.users || [];
  const promos = ov.promos || [];
  const botSvc = (srv?.services || []).find((s) => s.name === 'multitool-bot');
  const origin = (ov.publicOrigin || 'https://179-198-50-182.sslip.io:2087').replace(/\/+$/, '');

  const tgUsersAll = users.filter((u) => u.telegram_id || u.telegram_username);
  const q = state.botSearch.trim().toLowerCase();
  const tgUsers = q
    ? tgUsersAll.filter(
        (u) =>
          String(u.username || '').toLowerCase().includes(q) ||
          String(u.telegram_username || '').toLowerCase().includes(q) ||
          String(u.telegram_id || '').includes(q),
      )
    : tgUsersAll;

  return `
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-label">Статус Telegram-бота</div>
        <div class="stat-value mono">${botSvc?.active ? 'Онлайн' : botSvc?.status || '—'}</div>
        <div class="stat-sub">@${esc(ov.botUsername || 'antigravityrmote_bot')}${botSvc?.memoryBytes ? ` · ${fmtBytes(botSvc.memoryBytes)}` : ''}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Юзеры в боте</div>
        <div class="stat-value mono">${tgUsersAll.length}</div>
        <div class="stat-sub">Из ${users.length} аккаунтов в базе</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Активных промокодов</div>
        <div class="stat-value mono">${promos.filter((p) => p.active).length}</div>
        <div class="stat-sub">Всего активаций: ${promos.reduce((a, p) => a + Number(p.uses_count || 0), 0)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Быстрое действие</div>
        <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn-xs accent" data-action="restart-bot">Рестарт бота</button>
          <button type="button" class="btn-xs" data-action="sync-xray">Синхр. VPN</button>
        </div>
      </div>
    </div>

    <div class="main-grid">
      <div>
        <section class="panel">
          <div class="panel-head">
            <h2 class="panel-title">Пользователи Telegram-бота (${tgUsers.length})</h2>
            <input class="input" id="bot-search" style="width:190px;height:32px" type="search" placeholder="TG @ник или ID..." value="${esc(state.botSearch)}" />
          </div>
          <div class="list">
            ${
              tgUsers.length === 0
                ? `<div class="panel-body muted">Пока никто не вошёл/не активировал промокод в боте</div>`
                : tgUsers
                    .map((u) => {
                      const pro = isProUser(u);
                      const subUrl = u.sub_token ? `${origin}/sub/${u.sub_token}` : '';
                      return `
                  <div class="list-row">
                    <div style="min-width:0">
                      <div class="row-title">
                        <span>${u.telegram_username ? `@${esc(u.telegram_username)}` : `TG ${esc(u.telegram_id)}`}</span>
                        <span class="badge ${pro ? 'accent' : ''} mono">${esc(formatSubLabel(u))}</span>
                        <span class="badge mono">@${esc(u.username)}</span>
                      </div>
                      <div class="row-meta mono">
                        TG ID: ${esc(u.telegram_id)} · UUID: ${u.vpn_uuid ? `${esc(u.vpn_uuid.slice(0, 8))}…` : 'нет'}
                      </div>
                    </div>
                    <div class="row-actions">
                      ${subUrl ? `<button type="button" class="btn-xs ok" data-copy="${esc(subUrl)}">Happ URL</button>` : ''}
                      <button type="button" class="btn-xs accent" data-user-plan="${u.id}:grant:30">+30д</button>
                      <button type="button" class="btn-xs" data-user-plan="${u.id}:rotate-vpn:0">Сменить ключ</button>
                      ${u.role !== 'admin' && pro ? `<button type="button" class="btn-xs" data-user-plan="${u.id}:revoke:0">Снять</button>` : ''}
                      <button type="button" class="btn-danger" data-user-plan="${u.id}:unlink-tg:0">Отвязать</button>
                    </div>
                  </div>
                `;
                    })
                    .join('')
            }
          </div>
        </section>
      </div>

      <div>
        <section class="panel" style="margin-bottom:14px">
          <div class="panel-head">
            <h2 class="panel-title">Выдать VPN по @username Telegram</h2>
          </div>
          <form id="tg-grant-form" class="panel-body">
            <div class="field">
              <label>Telegram @username или ID</label>
              <input class="input mono" name="telegramUsername" type="text" placeholder="@username" autocorrect="off" autocapitalize="none" required />
            </div>
            <div class="two-col">
              <div class="field">
                <label>Тариф</label>
                <select class="input" name="plan">
                  <option value="pro" selected>PRO</option>
                  <option value="ultra">ULTRA</option>
                </select>
              </div>
              <div class="field">
                <label>Срок</label>
                <select class="input" name="durationDays">
                  <option value="7">7 дней</option>
                  <option value="30" selected>30 дней</option>
                  <option value="90">90 дней</option>
                  <option value="180">6 месяцев</option>
                  <option value="365">1 год</option>
                  <option value="0">Навсегда</option>
                </select>
              </div>
            </div>
            <button class="btn-primary" type="submit" ${state.tgGrantBusy ? 'disabled' : ''}>
              ${state.tgGrantBusy ? 'Выдача...' : 'Выдать подписку'}
            </button>
            ${
              state.lastGrantedSub?.subUrl
                ? `
              <div class="field" style="margin-top:12px">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                  <label style="margin:0">${esc(state.lastGrantedSub.target)} · ${esc(state.lastGrantedSub.plan)}</label>
                  <button type="button" class="btn-xs ok" data-copy="${esc(state.lastGrantedSub.subUrl)}">Копировать Happ URL</button>
                </div>
                <input class="input mono" type="text" value="${esc(state.lastGrantedSub.subUrl)}" readonly />
              </div>
            `
                : ''
            }
          </form>
        </section>

        <section class="panel">
          <div class="panel-head">
            <h2 class="panel-title">Промокоды (вместо оплаты в боте)</h2>
          </div>
          <form id="promo-form" class="panel-body">
            <div class="field">
              <label>Код промокода (латиница)</label>
              <input class="input mono" name="code" type="text" placeholder="START30" autocapitalize="characters" autocorrect="off" required />
            </div>
            <div class="two-col">
              <div class="field">
                <label>Дней PRO (0 = ∞)</label>
                <input class="input mono" name="durationDays" type="number" min="0" value="30" inputmode="numeric" required />
              </div>
              <div class="field">
                <label>Лимит (0 = безлимит)</label>
                <input class="input mono" name="maxUses" type="number" min="0" value="100" inputmode="numeric" required />
              </div>
            </div>
            <div class="field">
              <label>Заметка</label>
              <input class="input" name="note" type="text" placeholder="Для друзей / ТГ канал" />
            </div>
            <button class="btn-primary" type="submit" ${state.promoBusy ? 'disabled' : ''}>
              ${state.promoBusy ? 'Создание...' : 'Создать промокод'}
            </button>
          </form>

          <div class="list" style="max-height:360px;overflow-y:auto">
            ${
              promos.length === 0
                ? `<div class="panel-body muted">Промокодов ещё нет</div>`
                : promos
                    .map(
                      (p) => `
                  <div class="list-row">
                    <div>
                      <div class="row-title mono">
                        ${esc(p.code)}
                        <span class="badge ${p.active ? 'ok' : 'danger'} mono">${p.active ? 'Активен' : 'Выкл'}</span>
                        <span class="badge mono">${p.duration_days > 0 ? `${p.duration_days}д` : '∞'}</span>
                      </div>
                      <div class="row-meta mono">
                        Использовано: ${p.uses_count} / ${p.max_uses > 0 ? p.max_uses : '∞'}${p.note ? ` · ${esc(p.note)}` : ''}
                      </div>
                    </div>
                    <div class="row-actions">
                      <button type="button" class="btn-xs" data-copy="${esc(p.code)}">Копировать</button>
                      <button type="button" class="btn-xs" data-toggle-promo="${p.id}">${p.active ? 'Выкл' : 'Вкл'}</button>
                      <button type="button" class="btn-danger" data-del-promo="${p.id}">Удалить</button>
                    </div>
                  </div>
                `,
                    )
                    .join('')
            }
          </div>
        </section>
      </div>
    </div>
  `;
}

function renderServerTab() {
  const srv = state.serverTelemetry;
  const ov = state.overview || {};
  const memTotal = srv?.memory?.totalBytes || 1;
  const memUsed = srv?.memory?.usedBytes || 0;
  const memPct = Math.min(100, Math.round((memUsed / memTotal) * 100));

  const diskTotal = srv?.disk?.totalBytes || 1;
  const diskUsed = srv?.disk?.usedBytes || 0;
  const diskPct = Math.min(100, Math.round((diskUsed / diskTotal) * 100));

  const load1 = srv?.cpu?.loadAvg?.[0] ?? 0;
  const cores = srv?.cpu?.cores || 1;
  const cpuPct = Math.min(100, Math.round((load1 / cores) * 100));

  return `
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-label">CPU Load (${cores} vCPU)</div>
        <div class="stat-value mono">${srv ? srv.cpu.loadAvg.join(' · ') : '—'}</div>
        <div class="meter"><div class="meter-fill" style="width:${cpuPct}%"></div></div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Оперативная память (RAM)</div>
        <div class="stat-value mono">${srv ? `${fmtBytes(memUsed)} / ${fmtBytes(memTotal)}` : '—'}</div>
        <div class="meter"><div class="meter-fill" style="width:${memPct}%"></div></div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Диск (/)</div>
        <div class="stat-value mono">${srv ? `${fmtBytes(diskUsed)} / ${fmtBytes(diskTotal)}` : '—'}</div>
        <div class="meter"><div class="meter-fill" style="width:${diskPct}%"></div></div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Аптайм · Сеть</div>
        <div class="stat-value mono">${srv ? fmtUptime(srv.uptimeSec) : '—'}</div>
        <div class="stat-sub mono">IP: ${esc(ov.vpnHost || '179.198.50.182')} · TCP: ${srv?.connections?.totalEstab ?? 0}</div>
      </div>
    </div>

    <div class="main-grid">
      <div>
        <section class="panel">
          <div class="panel-head">
            <h2 class="panel-title">Демоны и управление VPS</h2>
            <span class="row-meta mono">${esc(srv?.hostname || '')}</span>
          </div>
          <div class="panel-body">
            <div class="service-grid">
              ${(srv?.services || [])
                .map(
                  (s) => `
                <div class="service-card">
                  <div>
                    <div class="row-title mono">
                      <span class="dot ${s.active ? 'ok' : 'danger'}"></span>
                      ${esc(s.name)}
                    </div>
                    <div class="row-meta mono">PID: ${s.pid || '—'} · RAM: ${s.memoryBytes ? fmtBytes(s.memoryBytes) : '—'}</div>
                  </div>
                  <span class="badge ${s.active ? 'ok' : 'danger'} mono">${esc(s.status)}</span>
                </div>
              `,
                )
                .join('')}
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px">
              <button type="button" class="btn-accent" data-action="sync-xray">Синхр. клиентов Xray</button>
              <button type="button" class="btn-secondary" data-action="restart-xray">Restart Xray</button>
              <button type="button" class="btn-secondary" data-action="restart-bot">Restart TG Bot</button>
              <button type="button" class="btn-secondary" data-action="reload-nginx">Reload Nginx</button>
            </div>
          </div>
        </section>

        <section class="panel">
          <div class="panel-head">
            <h2 class="panel-title">Порты и VPN-инбаунды Xray</h2>
          </div>
          <div class="list">
            <div class="list-row">
              <div>
                <div class="row-title">Активные TCP подключения (ESTAB)</div>
                <div class="row-meta mono">
                  :2087 (TLS/Sub): ${srv?.connections?.port2087 ?? 0} · :2096 (Reality): ${srv?.connections?.port2096 ?? 0} · :443: ${srv?.connections?.port443 ?? 0} · :80: ${srv?.connections?.port80 ?? 0}
                </div>
              </div>
            </div>
            ${(srv?.xrayInbounds || [])
              .map(
                (ib) => `
              <div class="list-row">
                <div>
                  <div class="row-title mono">${esc(ib.listen)}:${ib.port}</div>
                  <div class="row-meta mono">${esc(ib.network)} + ${esc(ib.security)}</div>
                </div>
                <span class="badge accent mono">Клиентов: ${ib.clientsCount}</span>
              </div>
            `,
              )
              .join('')}
          </div>
        </section>
      </div>

      <div>
        <section class="panel">
          <div class="panel-head">
            <h2 class="panel-title">Живые логи</h2>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${['xray', 'bot', 'api', 'nginx']
                .map(
                  (key) => `
                <button type="button" class="btn-xs ${state.logTarget === key ? 'accent' : ''}" data-log="${key}">${key.toUpperCase()}</button>
              `,
                )
                .join('')}
            </div>
          </div>
          <div class="panel-body">
            <pre class="log-box">${esc(srv?.logs || 'Логи загружаются...')}</pre>
          </div>
        </section>
      </div>
    </div>
  `;
}

function renderDashboard() {
  const ov = state.overview;
  const tabMeta = [
    { id: 'overview', label: 'Обзор', icon: ICONS.overview },
    { id: 'app', label: 'Приложение', icon: ICONS.app },
    { id: 'bot', label: 'ТГ Бот', icon: ICONS.bot },
    { id: 'server', label: 'Сервер', icon: ICONS.server },
  ];

  let bodyHtml = '';
  if (state.activeTab === 'overview') bodyHtml = renderOverviewTab();
  else if (state.activeTab === 'app') bodyHtml = renderAppTab();
  else if (state.activeTab === 'bot') bodyHtml = renderBotTab();
  else bodyHtml = renderServerTab();

  return `
    ${state.toast ? `<div class="toast">${esc(state.toast)}</div>` : ''}
    <div class="shell">
      <header class="topbar">
        <div>
          <div class="brand">
            ${LOGO_SVG}
            <span>HolyWeb Control</span>
            <span class="badge accent mono">@${esc(state.user?.username)}</span>
          </div>
          <div class="row-meta mono">${esc(ov?.vpnHost || '179.198.50.182')} · VPS Control Center</div>
        </div>

        <div class="topbar-actions">
          <button type="button" class="btn-secondary" id="refresh-btn">${state.loading ? '...' : 'Обновить'}</button>
          <button type="button" class="btn-secondary" id="logout-btn">Выйти</button>
        </div>
      </header>

      <nav class="nav-tabs" aria-label="Разделы">
        ${tabMeta
          .map(
            (t) => `
          <button type="button" class="nav-tab ${state.activeTab === t.id ? 'active' : ''}" data-nav="${t.id}">
            ${t.icon}
            <span>${t.label}</span>
          </button>
        `,
          )
          .join('')}
      </nav>

      ${bodyHtml}
    </div>

    <nav class="bottom-nav" aria-label="Навигация">
      ${tabMeta
        .map(
          (t) => `
        <button type="button" class="bottom-tab ${state.activeTab === t.id ? 'active' : ''}" data-nav="${t.id}">
          ${t.icon}
          <span>${t.label}</span>
        </button>
      `,
        )
        .join('')}
    </nav>
  `;
}

function render() {
  const root = document.getElementById('app');
  if (!root) return;

  if (!state.token || !state.user) {
    root.innerHTML = renderLogin();
    root.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.authTab = btn.getAttribute('data-tab');
        state.authError = '';
        render();
      });
    });
    document.getElementById('auth-form')?.addEventListener('submit', handleAuthSubmit);
    return;
  }

  root.innerHTML = renderDashboard();

  document.getElementById('refresh-btn')?.addEventListener('click', () => void fetchAll());
  document.getElementById('logout-btn')?.addEventListener('click', () => void logout());

  root.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.getAttribute('data-nav')));
  });

  document.getElementById('settings-form')?.addEventListener('submit', (e) => void handleSaveSettings(e));
  document.getElementById('relay-form')?.addEventListener('submit', (e) => void handleSendRelay(e));
  document.getElementById('keys-form')?.addEventListener('submit', (e) => void handleGenerateKeys(e));
  document.getElementById('promo-form')?.addEventListener('submit', (e) => void handleCreatePromo(e));
  document.getElementById('tg-grant-form')?.addEventListener('submit', (e) => void handleGrantByTelegram(e));

  document.getElementById('user-search')?.addEventListener('input', (e) => {
    state.userSearch = e.target.value;
    render();
    const inp = document.getElementById('user-search');
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });

  document.getElementById('bot-search')?.addEventListener('input', (e) => {
    state.botSearch = e.target.value;
    render();
    const inp = document.getElementById('bot-search');
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });

  document.getElementById('copy-keys-btn')?.addEventListener('click', () => {
    const box = document.getElementById('generated-keys-box');
    if (box) void copyText(box.value, 'Ключи скопированы');
  });

  root.querySelectorAll('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', () => void copyText(btn.getAttribute('data-copy')));
  });

  root.querySelectorAll('[data-del-key]').forEach((btn) => {
    btn.addEventListener('click', () => void deleteLicenseKey(btn.getAttribute('data-del-key')));
  });

  root.querySelectorAll('[data-user-plan]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [id, action, days] = String(btn.getAttribute('data-user-plan')).split(':');
      void userPlanAction(Number(id), action, Number(days || 0));
    });
  });

  root.querySelectorAll('[data-revoke]').forEach((btn) => {
    btn.addEventListener('click', () => void revokeSessions(btn.getAttribute('data-revoke')));
  });

  root.querySelectorAll('[data-delete]').forEach((btn) => {
    btn.addEventListener('click', () => void deleteUser(btn.getAttribute('data-delete')));
  });

  root.querySelectorAll('[data-toggle-promo]').forEach((btn) => {
    btn.addEventListener('click', () => void togglePromo(btn.getAttribute('data-toggle-promo')));
  });

  root.querySelectorAll('[data-del-promo]').forEach((btn) => {
    btn.addEventListener('click', () => void deletePromo(btn.getAttribute('data-del-promo')));
  });

  root.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => void runServerAction(btn.getAttribute('data-action')));
  });

  root.querySelectorAll('[data-log]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.logTarget = btn.getAttribute('data-log') || 'xray';
      void fetchServerTelemetry(state.logTarget);
    });
  });
}

loadSavedSession();
render();
if (state.token && state.user) {
  void fetchAll();
}
