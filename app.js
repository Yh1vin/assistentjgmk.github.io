'use strict';

const STORAGE = { users: 'zhgmk_users', requests: 'zhgmk_requests', theme: 'zhgmk_theme', group: 'zhgmk_group' };
const SESSION_KEY = 'zhgmk_session';
const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const DAY_NAMES = { Пн: 'Понедельник', Вт: 'Вторник', Ср: 'Среда', Чт: 'Четверг', Пт: 'Пятница', Сб: 'Суббота' };
let scheduleData = {};
let currentDay = DAYS[Math.max(0, new Date().getDay() - 1)] || 'Пн';
let currentFilter = 'Все';
let modalCallback = null;
let toastTimer = null;

/** Безопасно читает JSON из localStorage. */
function readStore(key, fallback) {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : fallback; }
  catch (error) { console.error(`Ошибка чтения ${key}:`, error); return fallback; }
}
/** Сохраняет значение в localStorage с обработкой ошибок. */
function writeStore(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch (error) { console.error(`Ошибка записи ${key}:`, error); showToast('Не удалось сохранить данные браузера'); return false; }
}
/** Простая демонстрационная обфускация пароля (не криптографическое хеширование). */
function hashPassword(password) { return btoa(unescape(encodeURIComponent(password))); }
function getUsers() { return readStore(STORAGE.users, []); }
function getSession() { try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; } }
function getCurrentUser() { const session = getSession(); return session ? getUsers().find(user => user.id === session.userId) || null : null; }
function getRequests() { return readStore(STORAGE.requests, []); }
function saveRequests(items) { writeStore(STORAGE.requests, items); }
function escapeHTML(value = '') { return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])); }
function showToast(message) { const toast = document.querySelector('#toast'); toast.textContent = message; toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 2600); }
function seedDemoUsers() {
  const users = getUsers();
  const demo = [
    { id: 'demo-student', name: 'Иванов Иван Иванович', group: 'ИС-21', email: 'student@zhgmk.ru', passwordHash: hashPassword('student123'), role: 'student', avatar: '' },
    { id: 'demo-admin', name: 'Администратор портала', group: 'Администрация', email: 'admin@zhgmk.ru', passwordHash: hashPassword('admin123'), role: 'admin', avatar: '' }
  ];
  demo.forEach(item => { if (!users.some(user => user.email === item.email)) users.push(item); });
  writeStore(STORAGE.users, users);
}
function showAuth(mode = 'login') {
  document.querySelector('#authView').classList.remove('hidden'); document.querySelector('#workspace').classList.add('hidden');
  document.querySelector('#mainNav').classList.remove('open'); switchAuth(mode); document.querySelector('#mainContent').focus();
}
function switchAuth(mode) {
  document.querySelectorAll('.auth-tab').forEach(tab => tab.classList.toggle('active', tab.dataset.auth === mode));
  document.querySelector('#loginPanel').classList.toggle('hidden', mode !== 'login'); document.querySelector('#registerPanel').classList.toggle('hidden', mode !== 'register');
}
function showWorkspace() {
  const user = getCurrentUser(); if (!user) { sessionStorage.removeItem(SESSION_KEY); showAuth(); return; }
  document.querySelector('#authView').classList.add('hidden'); document.querySelector('#workspace').classList.remove('hidden');
  document.querySelector('.admin-link').classList.toggle('hidden', user.role !== 'admin');
  document.querySelector('#todayLabel').textContent = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  document.querySelector('#dashGroup').textContent = user.group; updateDashboard(); renderProfile(); navigate(location.hash.slice(1) || 'dashboard');
}
function navigate(page) {
  const user = getCurrentUser(); if (!user) { showAuth(); return; }
  const allowed = ['dashboard', 'schedule', 'requests', 'profile']; if (page === 'admin' && user.role !== 'admin') page = 'dashboard'; if (!allowed.includes(page) && page !== 'admin') page = 'dashboard';
  document.querySelectorAll('.page-section').forEach(section => section.classList.add('hidden'));
  const pageElement = document.querySelector(`#${page}Page`); if (pageElement) pageElement.classList.remove('hidden');
  document.querySelectorAll('[data-nav]').forEach(link => link.classList.toggle('active', link.dataset.nav === page));
  const titles = { dashboard: ['ЛИЧНЫЙ КАБИНЕТ', `Добро пожаловать, ${user.name.split(' ')[1] || user.name}!`, 'Ваш учебный день начинается здесь.'], schedule: ['УЧЕБНЫЙ ПРОЦЕСС', 'Расписание занятий', 'Планируйте своё время и не пропускайте пары.'], requests: ['ЭЛЕКТРОННЫЕ УСЛУГИ', 'Заявки на справки', 'Оформление и отслеживание обращений.'], profile: ['МОЯ УЧЁТНАЯ ЗАПИСЬ', 'Личный профиль', 'Проверяйте и обновляйте свои данные.'], admin: ['УПРАВЛЕНИЕ ПОРТАЛОМ', 'Панель администратора', 'Обработка заявок студентов.'] };
  document.querySelector('#pageEyebrow').textContent = titles[page][0]; document.querySelector('#pageTitle').textContent = titles[page][1]; document.querySelector('#pageSubtitle').textContent = titles[page][2];
  document.querySelector('#mainNav').classList.remove('open'); document.querySelector('#menuToggle').setAttribute('aria-expanded', 'false');
  if (page === 'schedule') renderSchedule(); if (page === 'requests') renderMyRequests(); if (page === 'admin') renderAdminRequests();
  if (location.hash !== `#${page}`) history.replaceState(null, '', `#${page}`);
}
function updateDashboard() {
  const user = getCurrentUser(); if (!user) return;
  const active = getRequests().filter(item => item.userId === user.id && item.status === 'На рассмотрении').length;
  document.querySelector('#dashRequests').textContent = active;
  const lessons = (scheduleData[user.group] || scheduleData['ИС-21'] || {})[currentDay] || [];
  document.querySelector('#dashboardLessons').innerHTML = lessons.length ? lessons.slice(0, 3).map(lesson => `<div class="lesson-item"><span class="lesson-time">${escapeHTML(lesson.time)}</span><div><b>${escapeHTML(lesson.subject)}</b><small>${escapeHTML(lesson.teacher)}</small></div><span class="lesson-room">ауд. ${escapeHTML(lesson.room)}</span></div>`).join('') : '<div class="empty-state">На выбранный день занятий нет</div>';
}
function parseTimeRange(range) { const start = range.split(/[–-]/)[0].trim(); const [hours, minutes] = start.split(':').map(Number); return hours * 60 + minutes; }
function isCurrentLesson(range) {
  const now = new Date(), current = now.getHours() * 60 + now.getMinutes(); const parts = range.split(/[–-]/).map(value => value.trim());
  if (parts.length !== 2) return false; return current >= parseTimeRange(parts[0]) && current < parseTimeRange(parts[1]);
}
function renderSchedule() {
  const group = document.querySelector('#groupFilter').value; const data = scheduleData[group] || {};
  document.querySelector('#dayTabs').innerHTML = DAYS.map(day => `<button type="button" role="tab" aria-selected="${currentDay === day}" class="day-tab ${currentDay === day ? 'active' : ''}" data-day="${day}">${day}</button>`).join('');
  document.querySelector('#scheduleDayTitle').textContent = DAY_NAMES[currentDay]; const lessons = data[currentDay] || [];
  document.querySelector('#scheduleTable').innerHTML = lessons.length ? `<table class="data-table"><thead><tr><th>ВРЕМЯ</th><th>ДИСЦИПЛИНА</th><th>ПРЕПОДАВАТЕЛЬ</th><th>КАБИНЕТ</th></tr></thead><tbody>${lessons.map(lesson => `<tr class="${isCurrentLesson(lesson.time) ? 'active-lesson' : ''}"><td data-label="Время">${escapeHTML(lesson.time)}</td><td data-label="Дисциплина"><b>${escapeHTML(lesson.subject)}</b>${isCurrentLesson(lesson.time) ? ' <span class="live-label">● Сейчас</span>' : ''}</td><td data-label="Преподаватель">${escapeHTML(lesson.teacher)}</td><td data-label="Кабинет">${escapeHTML(lesson.room)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty-state">На этот день занятий нет</div>';
}
function statusClass(status) { return status === 'Готово' ? 'done' : status === 'Отклонено' || status === 'Отменено' ? 'rejected' : 'pending'; }
function renderMyRequests() {
  const user = getCurrentUser(); const items = getRequests().filter(item => item.userId === user.id).sort((a, b) => b.createdAt - a.createdAt).filter(item => currentFilter === 'Все' || item.status === currentFilter);
  document.querySelector('#myRequests').innerHTML = items.length ? items.map(item => `<article class="request-card"><div class="request-card-top"><b>${escapeHTML(item.type)}</b><span class="status ${statusClass(item.status)}">${escapeHTML(item.status)}</span></div><p>${escapeHTML(item.reason)}</p><small>${new Date(item.createdAt).toLocaleDateString('ru-RU')} · № ${escapeHTML(item.id.slice(-6))}</small>${item.status === 'На рассмотрении' ? `<br><button class="cancel-btn" data-cancel="${escapeHTML(item.id)}" type="button">Отменить заявку</button>` : ''}</article>`).join('') : '<div class="empty-state">Заявок пока нет</div>';
}
function renderAdminRequests() {
  const users = getUsers(); const items = getRequests().sort((a, b) => b.createdAt - a.createdAt);
  document.querySelector('#allRequests').innerHTML = items.length ? `<table class="data-table"><thead><tr><th>СТУДЕНТ</th><th>ЗАЯВКА</th><th>ДАТА / СТАТУС</th><th>ДЕЙСТВИЕ</th></tr></thead><tbody>${items.map(item => { const owner = users.find(user => user.id === item.userId); return `<tr><td data-label="Студент">${escapeHTML(owner ? owner.name : 'Пользователь удалён')}<br><small>${escapeHTML(owner ? owner.group : '')}</small></td><td data-label="Заявка"><b>${escapeHTML(item.type)}</b><br>${escapeHTML(item.reason)}</td><td data-label="Дата / статус">${new Date(item.createdAt).toLocaleDateString('ru-RU')}<br><span class="status ${statusClass(item.status)}">${escapeHTML(item.status)}</span></td><td data-label="Действие"><div class="admin-table-actions">${item.status === 'На рассмотрении' ? `<button class="mini-btn done" data-status="Готово" data-id="${escapeHTML(item.id)}">Готово</button><button class="mini-btn reject" data-status="Отклонено" data-id="${escapeHTML(item.id)}">Отклонить</button>` : '—'}</div></td></tr>`; }).join('')}</tbody></table>` : '<div class="empty-state">Новых заявок нет</div>';
}
function renderProfile() {
  const user = getCurrentUser(); if (!user) return;
  document.querySelector('#profileName').textContent = user.name; document.querySelector('#profileGroupLabel').textContent = user.group; document.querySelector('#profileFullName').value = user.name; document.querySelector('#profileGroup').value = user.group; document.querySelector('#profileEmail').value = user.email; document.querySelector('#profileAvatarUrl').value = user.avatar || '';
  document.querySelector('#profileAvatar').src = user.avatar || 'https://ui-avatars.com/api/?name=Student&background=173d5e&color=fff&size=160';
}
function openModal(title, message, callback, confirmText = 'Подтвердить') {
  modalCallback = callback; document.querySelector('#modalTitle').textContent = title; document.querySelector('#modalText').textContent = message; document.querySelector('#modalConfirm').textContent = confirmText;
  document.querySelector('#modalOverlay').classList.add('open'); document.querySelector('#modalOverlay').setAttribute('aria-hidden', 'false'); document.querySelector('#modalConfirm').focus();
}
function closeModal() { document.querySelector('#modalOverlay').classList.remove('open'); document.querySelector('#modalOverlay').setAttribute('aria-hidden', 'true'); modalCallback = null; }
function setFieldError(id, message) { const field = document.getElementById(id); const error = document.querySelector(`[data-error="${id}"]`); if (field) field.classList.toggle('invalid', Boolean(message)); if (error) error.textContent = message || ''; }
function validateRequestForm() {
  const type = document.querySelector('#certificateType').value; const reason = document.querySelector('#requestReason').value.trim();
  setFieldError('certificateType', type ? '' : 'Выберите тип справки'); setFieldError('requestReason', reason.length >= 10 ? '' : 'Укажите причину (минимум 10 символов)');
  document.querySelector('#reasonCounter').textContent = `${reason.length} / 10 символов`; document.querySelector('#requestSubmit').disabled = !(type && reason.length >= 10); return Boolean(type && reason.length >= 10);
}
async function loadSchedule() {
  try { const response = await fetch('data/schedule.json'); if (!response.ok) throw new Error(`HTTP ${response.status}`); scheduleData = await response.json(); }
  catch (error) { console.error('Не удалось загрузить schedule.json:', error); scheduleData = {}; showToast('Не удалось загрузить расписание. Запустите сайт через локальный сервер.'); }
}
function setupEvents() {
  document.addEventListener('click', event => {
    const authTab = event.target.closest('[data-auth]'); if (authTab) switchAuth(authTab.dataset.auth);
    const nav = event.target.closest('[data-nav]'); if (nav) { event.preventDefault(); navigate(nav.dataset.nav); }
    const day = event.target.closest('[data-day]'); if (day) { currentDay = day.dataset.day; renderSchedule(); }
    const filter = event.target.closest('[data-filter]'); if (filter) { currentFilter = filter.dataset.filter; document.querySelectorAll('.filter-pill').forEach(button => button.classList.toggle('active', button === filter)); renderMyRequests(); }
    const cancel = event.target.closest('[data-cancel]'); if (cancel) openModal('Отменить заявку?', 'Заявка будет помечена как отменённая. Это действие нельзя будет отменить.', () => { const items = getRequests(); const item = items.find(row => row.id === cancel.dataset.cancel); if (item && item.status === 'На рассмотрении') item.status = 'Отменено'; saveRequests(items); renderMyRequests(); updateDashboard(); showToast('Заявка отменена'); });
    const statusButton = event.target.closest('[data-status]'); if (statusButton) { const items = getRequests(); const item = items.find(row => row.id === statusButton.dataset.id); if (item) { item.status = statusButton.dataset.status; saveRequests(items); renderAdminRequests(); showToast(`Статус изменён: ${item.status}`); } }
  });
  document.querySelector('#menuToggle').addEventListener('click', () => { const nav = document.querySelector('#mainNav'); nav.classList.toggle('open'); document.querySelector('#menuToggle').setAttribute('aria-expanded', String(nav.classList.contains('open'))); });
  document.querySelector('#themeToggle').addEventListener('click', () => { document.body.classList.toggle('dark'); const theme = document.body.classList.contains('dark') ? 'dark' : 'light'; localStorage.setItem(STORAGE.theme, theme); document.querySelector('#themeToggle').title = theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'; });
  document.querySelector('#logoutBtn').addEventListener('click', () => { sessionStorage.removeItem(SESSION_KEY); history.replaceState(null, '', location.pathname); showAuth(); showToast('Вы вышли из аккаунта'); });
  document.querySelector('#groupFilter').addEventListener('change', event => { localStorage.setItem(STORAGE.group, event.target.value); renderSchedule(); });
  document.querySelector('#loginForm').addEventListener('submit', event => { event.preventDefault(); const login = document.querySelector('#loginEmail').value.trim().toLowerCase(); const password = document.querySelector('#loginPassword').value; const user = getUsers().find(item => item.email.toLowerCase() === login || item.id.toLowerCase() === login); document.querySelector('#loginMessage').textContent = ''; setFieldError('login', login ? '' : 'Введите логин'); setFieldError('password', password ? '' : 'Введите пароль'); if (!login || !password) return; if (!user || user.passwordHash !== hashPassword(password)) { document.querySelector('#loginMessage').textContent = 'Неверный логин или пароль. Проверьте данные и попробуйте ещё раз.'; return; } sessionStorage.setItem(SESSION_KEY, JSON.stringify({ userId: user.id, createdAt: Date.now() })); showWorkspace(); });
  document.querySelector('#registerForm').addEventListener('submit', event => { event.preventDefault(); const fields = { regName: document.querySelector('#regName').value.trim(), regGroup: document.querySelector('#regGroup').value.trim(), regEmail: document.querySelector('#regEmail').value.trim().toLowerCase(), regPassword: document.querySelector('#regPassword').value }; let valid = true; Object.entries(fields).forEach(([id, value]) => { let message = ''; if (!value) message = 'Заполните поле'; else if (id === 'regName' && value.length < 5) message = 'Введите ФИО полностью'; else if (id === 'regPassword' && value.length < 6) message = 'Минимум 6 символов'; else if (id === 'regEmail' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) message = 'Введите корректный email'; setFieldError(id, message); if (message) valid = false; }); if (!valid) return; const users = getUsers(); if (users.some(user => user.email.toLowerCase() === fields.regEmail)) { document.querySelector('#registerMessage').textContent = 'Пользователь с таким email уже зарегистрирован'; return; } const user = { id: `user-${Date.now()}`, name: fields.regName, group: fields.regGroup, email: fields.regEmail, passwordHash: hashPassword(fields.regPassword), role: 'student', avatar: '' }; users.push(user); writeStore(STORAGE.users, users); sessionStorage.setItem(SESSION_KEY, JSON.stringify({ userId: user.id, createdAt: Date.now() })); showWorkspace(); showToast('Регистрация прошла успешно'); });
  document.querySelector('#requestReason').addEventListener('input', validateRequestForm); document.querySelector('#certificateType').addEventListener('change', validateRequestForm);
  document.querySelector('#requestForm').addEventListener('submit', event => { event.preventDefault(); if (!validateRequestForm()) return; const user = getCurrentUser(); const items = getRequests(); items.push({ id: `req-${Date.now()}`, userId: user.id, type: document.querySelector('#certificateType').value, reason: document.querySelector('#requestReason').value.trim(), status: 'На рассмотрении', createdAt: Date.now() }); saveRequests(items); event.target.reset(); validateRequestForm(); renderMyRequests(); updateDashboard(); document.querySelector('#requestMessage').textContent = 'Заявка успешно отправлена'; document.querySelector('#requestMessage').classList.add('success'); showToast('Заявка отправлена на рассмотрение'); });
  document.querySelector('#profileForm').addEventListener('submit', event => { event.preventDefault(); const users = getUsers(), user = getCurrentUser(); const updated = { ...user, name: document.querySelector('#profileFullName').value.trim(), group: document.querySelector('#profileGroup').value.trim(), email: document.querySelector('#profileEmail').value.trim(), avatar: document.querySelector('#profileAvatarUrl').value.trim() }; if (!updated.name || !updated.group || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updated.email)) { document.querySelector('#profileMessage').textContent = 'Проверьте правильность заполнения полей'; return; } if (users.some(item => item.id !== user.id && item.email.toLowerCase() === updated.email.toLowerCase())) { document.querySelector('#profileMessage').textContent = 'Этот email уже используется'; return; } users[users.findIndex(item => item.id === user.id)] = updated; writeStore(STORAGE.users, users); renderProfile(); document.querySelector('#dashGroup').textContent = updated.group; document.querySelector('#profileMessage').textContent = 'Изменения сохранены'; document.querySelector('#profileMessage').classList.add('success'); showToast('Профиль обновлён'); });
  document.querySelector('#modalClose').addEventListener('click', closeModal); document.querySelector('#modalCancel').addEventListener('click', closeModal); document.querySelector('#modalConfirm').addEventListener('click', () => { if (modalCallback) modalCallback(); closeModal(); }); document.querySelector('#modalOverlay').addEventListener('click', event => { if (event.target.id === 'modalOverlay') closeModal(); }); document.addEventListener('keydown', event => { if (event.key === 'Escape') closeModal(); });
  window.addEventListener('hashchange', () => { if (getCurrentUser()) navigate(location.hash.slice(1)); });
}

document.addEventListener('DOMContentLoaded', async () => {
  seedDemoUsers(); const theme = localStorage.getItem(STORAGE.theme); if (theme === 'dark') document.body.classList.add('dark');
  const savedGroup = localStorage.getItem(STORAGE.group); if (savedGroup) document.querySelector('#groupFilter').value = savedGroup;
  setupEvents(); await loadSchedule(); if (getCurrentUser()) showWorkspace(); else showAuth();
});
