(() => {
  'use strict';

  const STORAGE_KEY = 'again.app.v1';
  const DEFAULT_STATE = {
    loops: [],
    history: [],
    settings: {
      theme: 'system',
      weekStart: 'monday'
    }
  };

  let state = loadState();
  let currentScreen = 'today';
  let loopFilter = 'active';
  let selectedLoopId = null;
  let deferredInstallPrompt = null;
  let toastTimer = null;
  let confirmAction = null;

  const els = {
    root: document.documentElement,
    todayDateLabel: document.getElementById('todayDateLabel'),
    todaySummary: document.getElementById('todaySummary'),
    dueCountLabel: document.getElementById('dueCountLabel'),
    todayDueList: document.getElementById('todayDueList'),
    upcomingList: document.getElementById('upcomingList'),
    allLoopsList: document.getElementById('allLoopsList'),
    loopSearch: document.getElementById('loopSearch'),
    historySummary: document.getElementById('historySummary'),
    historyList: document.getElementById('historyList'),
    appearanceValue: document.getElementById('appearanceValue'),
    weekStartValue: document.getElementById('weekStartValue'),
    offlineStatusText: document.getElementById('offlineStatusText'),
    offlinePill: document.getElementById('offlinePill'),
    loopDialog: document.getElementById('loopDialog'),
    loopForm: document.getElementById('loopForm'),
    loopDialogTitle: document.getElementById('loopDialogTitle'),
    loopDialogEyebrow: document.getElementById('loopDialogEyebrow'),
    loopId: document.getElementById('loopId'),
    loopTitle: document.getElementById('loopTitle'),
    loopDue: document.getElementById('loopDue'),
    loopRepeat: document.getElementById('loopRepeat'),
    loopInterval: document.getElementById('loopInterval'),
    customRepeatField: document.getElementById('customRepeatField'),
    loopNote: document.getElementById('loopNote'),
    titleError: document.getElementById('titleError'),
    dueError: document.getElementById('dueError'),
    intervalError: document.getElementById('intervalError'),
    actionDialog: document.getElementById('actionDialog'),
    actionDialogTitle: document.getElementById('actionDialogTitle'),
    choiceDialog: document.getElementById('choiceDialog'),
    choiceDialogTitle: document.getElementById('choiceDialogTitle'),
    choiceDialogEyebrow: document.getElementById('choiceDialogEyebrow'),
    choiceDialogBody: document.getElementById('choiceDialogBody'),
    confirmDialog: document.getElementById('confirmDialog'),
    importFileInput: document.getElementById('importFileInput'),
    toastRegion: document.getElementById('toastRegion')
  };

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return clone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return normalizeState(parsed);
    } catch (error) {
      console.warn('Could not load saved data.', error);
      return clone(DEFAULT_STATE);
    }
  }

  function normalizeState(candidate) {
    const normalized = clone(DEFAULT_STATE);
    if (candidate && Array.isArray(candidate.loops)) {
      normalized.loops = candidate.loops.filter(isValidLoop).map(loop => ({
        id: String(loop.id),
        title: String(loop.title).slice(0, 80),
        due: String(loop.due),
        repeat: ['none', 'daily', 'weekly', 'monthly', 'custom'].includes(loop.repeat) ? loop.repeat : 'none',
        interval: clampNumber(loop.interval, 2, 365, 14),
        note: String(loop.note || '').slice(0, 240),
        archived: Boolean(loop.archived),
        createdAt: loop.createdAt || new Date().toISOString()
      }));
    }
    if (candidate && Array.isArray(candidate.history)) {
      normalized.history = candidate.history
        .filter(item => item && item.title && item.completedAt)
        .map(item => ({
          id: String(item.id || makeId()),
          loopId: String(item.loopId || ''),
          title: String(item.title).slice(0, 80),
          completedAt: String(item.completedAt),
          dueAtCompletion: item.dueAtCompletion ? String(item.dueAtCompletion) : ''
        }))
        .slice(0, 2000);
    }
    if (candidate && candidate.settings) {
      normalized.settings.theme = ['light', 'dark', 'system'].includes(candidate.settings.theme) ? candidate.settings.theme : 'system';
      normalized.settings.weekStart = ['monday', 'sunday'].includes(candidate.settings.weekStart) ? candidate.settings.weekStart : 'monday';
    }
    return normalized;
  }

  function isValidLoop(loop) {
    return Boolean(loop && loop.id && loop.title && /^\d{4}-\d{2}-\d{2}$/.test(String(loop.due || '')));
  }

  function clampNumber(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, Math.round(number)));
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      console.error('Could not save data.', error);
      showToast('Could not save on this device.');
    }
  }

  function makeId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function todayISO() {
    const date = new Date();
    return localISO(date);
  }

  function localISO(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function parseLocalDate(iso) {
    const [year, month, day] = iso.split('-').map(Number);
    return new Date(year, month - 1, day, 12, 0, 0, 0);
  }

  function addDaysISO(iso, days) {
    const date = parseLocalDate(iso);
    date.setDate(date.getDate() + days);
    return localISO(date);
  }

  function addMonthsISO(iso, months) {
    const original = parseLocalDate(iso);
    const targetDay = original.getDate();
    const target = new Date(original.getFullYear(), original.getMonth() + months, 1, 12);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0, 12).getDate();
    target.setDate(Math.min(targetDay, lastDay));
    return localISO(target);
  }

  function dayDiff(fromISO, toISO) {
    const ms = parseLocalDate(toISO) - parseLocalDate(fromISO);
    return Math.round(ms / 86400000);
  }

  function formatFullDate(date = new Date()) {
    return new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(date);
  }

  function formatDue(iso) {
    const diff = dayDiff(todayISO(), iso);
    if (diff < 0) return `${Math.abs(diff)} day${Math.abs(diff) === 1 ? '' : 's'} overdue`;
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    if (diff < 7) return new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(parseLocalDate(iso));
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(parseLocalDate(iso));
  }

  function repeatLabel(loop) {
    switch (loop.repeat) {
      case 'daily': return 'Every day';
      case 'weekly': return 'Every week';
      case 'monthly': return 'Every month';
      case 'custom': return `Every ${loop.interval} days`;
      default: return 'One-time';
    }
  }

  function nextDue(loop) {
    switch (loop.repeat) {
      case 'daily': return addDaysISO(loop.due, 1);
      case 'weekly': return addDaysISO(loop.due, 7);
      case 'monthly': return addMonthsISO(loop.due, 1);
      case 'custom': return addDaysISO(loop.due, loop.interval);
      default: return loop.due;
    }
  }

  function sortByDue(a, b) {
    return a.due.localeCompare(b.due) || a.title.localeCompare(b.title);
  }

  function applyTheme() {
    const preference = state.settings.theme;
    const effective = preference === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : preference;
    els.root.dataset.theme = effective;
    els.appearanceValue.textContent = preference[0].toUpperCase() + preference.slice(1);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', effective === 'dark' ? '#15181c' : '#f4f5f6');
  }

  function render() {
    applyTheme();
    els.todayDateLabel.textContent = formatFullDate();
    els.weekStartValue.textContent = state.settings.weekStart === 'monday' ? 'Monday' : 'Sunday';
    renderToday();
    renderLoops();
    renderHistory();
    updateOnlineStatus();
  }

  function renderToday() {
    const today = todayISO();
    const active = state.loops.filter(loop => !loop.archived).sort(sortByDue);
    const due = active.filter(loop => loop.due <= today);
    const nextWeek = addDaysISO(today, 7);
    const upcoming = active.filter(loop => loop.due > today && loop.due <= nextWeek).slice(0, 6);

    const overdueCount = due.filter(loop => loop.due < today).length;
    const dueText = `${due.length} due${overdueCount ? ` · ${overdueCount} overdue` : ''}`;
    els.todaySummary.textContent = active.length === 0
      ? 'Add the repeating things you never want to keep in your head.'
      : `${dueText} · ${upcoming.length} coming up`;
    els.dueCountLabel.textContent = due.length ? dueText : 'Nothing due right now';

    els.todayDueList.innerHTML = due.length
      ? due.map(loop => taskRowHTML(loop, true)).join('')
      : emptyStateHTML('✓', 'Clear for now', 'Nothing needs attention today. Your next loops will appear below.', false);

    els.upcomingList.innerHTML = upcoming.length
      ? upcoming.map(loop => taskRowHTML(loop, true)).join('')
      : emptyStateHTML('↻', active.length ? 'No loops in the next week' : 'Build your first loop', active.length ? 'You have breathing room for the next seven days.' : 'Add chores, renewals, care tasks, or anything that repeats.', active.length === 0);

    bindTaskRowActions(els.todayDueList);
    bindTaskRowActions(els.upcomingList);
  }

  function renderLoops() {
    const query = els.loopSearch.value.trim().toLowerCase();
    let loops = state.loops.slice().sort(sortByDue);
    if (loopFilter === 'active') loops = loops.filter(loop => !loop.archived);
    if (query) loops = loops.filter(loop => `${loop.title} ${loop.note} ${repeatLabel(loop)}`.toLowerCase().includes(query));

    els.allLoopsList.innerHTML = loops.length
      ? loops.map(loop => taskRowHTML(loop, !loop.archived)).join('')
      : emptyStateHTML('⌕', query ? 'No matching loops' : 'No loops here yet', query ? 'Try a different search.' : 'Add your first repeating or one-time reminder.', !query);
    bindTaskRowActions(els.allLoopsList);
  }

  function renderHistory() {
    const history = state.history.slice().sort((a, b) => b.completedAt.localeCompare(a.completedAt));
    const today = todayISO();
    const thisWeek = addDaysISO(today, -6);
    const completedToday = history.filter(item => localISO(new Date(item.completedAt)) === today).length;
    const completedWeek = history.filter(item => localISO(new Date(item.completedAt)) >= thisWeek).length;

    els.historySummary.innerHTML = history.length
      ? `<span class="summary-chip"><strong>${completedToday}</strong> today</span><span class="summary-chip"><strong>${completedWeek}</strong> last 7 days</span><span class="summary-chip"><strong>${history.length}</strong> total</span>`
      : '';

    if (!history.length) {
      els.historyList.innerHTML = emptyStateHTML('✓', 'Nothing completed yet', 'Completed loops will quietly collect here.', false);
      return;
    }

    const groups = new Map();
    history.forEach(item => {
      const key = localISO(new Date(item.completedAt));
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    });

    els.historyList.innerHTML = [...groups.entries()].map(([day, items]) => {
      const label = day === today ? 'Today' : new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format(parseLocalDate(day));
      return `<section class="history-day"><h2>${escapeHTML(label)}</h2>${items.map(historyItemHTML).join('')}</section>`;
    }).join('');
  }

  function taskRowHTML(loop, completable) {
    const diff = dayDiff(todayISO(), loop.due);
    const dueClass = diff < 0 ? 'overdue' : diff === 0 ? 'today' : '';
    const note = loop.note ? `<p class="task-note">${escapeHTML(loop.note)}</p>` : '';
    const completion = completable
      ? `<button class="task-complete" type="button" data-complete-loop="${escapeAttr(loop.id)}" aria-label="Complete ${escapeAttr(loop.title)}">✓</button>`
      : `<span class="task-complete" aria-hidden="true" style="opacity:.45">✓</span>`;
    const archivedMeta = loop.archived ? '<span>Completed one-time</span>' : `<span>${escapeHTML(repeatLabel(loop))}</span>`;
    return `
      <article class="task-row" data-loop-row="${escapeAttr(loop.id)}">
        ${completion}
        <div class="task-main">
          <p class="task-title" title="${escapeAttr(loop.title)}">${escapeHTML(loop.title)}</p>
          <div class="task-meta"><span class="${dueClass}">${escapeHTML(formatDue(loop.due))}</span><span aria-hidden="true">·</span>${archivedMeta}</div>
          ${note}
        </div>
        <button class="more-button" type="button" data-manage-loop="${escapeAttr(loop.id)}" aria-label="More options for ${escapeAttr(loop.title)}">•••</button>
      </article>`;
  }

  function historyItemHTML(item) {
    const date = new Date(item.completedAt);
    const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date);
    return `<div class="history-item"><span class="history-check" aria-hidden="true">✓</span><span class="history-item-title">${escapeHTML(item.title)}</span><span class="history-time">${escapeHTML(time)}</span></div>`;
  }

  function emptyStateHTML(icon, title, copy, showAction) {
    return `<div class="empty-state"><div class="empty-state-icon" aria-hidden="true">${escapeHTML(icon)}</div><h3>${escapeHTML(title)}</h3><p>${escapeHTML(copy)}</p>${showAction ? '<button class="button button-primary" type="button" data-add-loop>＋ Add loop</button>' : ''}</div>`;
  }

  function bindTaskRowActions(container) {
    container.querySelectorAll('[data-complete-loop]').forEach(button => {
      button.addEventListener('click', () => completeLoop(button.dataset.completeLoop));
    });
    container.querySelectorAll('[data-manage-loop]').forEach(button => {
      button.addEventListener('click', () => openActionDialog(button.dataset.manageLoop));
    });
    container.querySelectorAll('[data-add-loop]').forEach(button => button.addEventListener('click', () => openLoopDialog()));
  }

  function completeLoop(id) {
    const loop = state.loops.find(item => item.id === id);
    if (!loop || loop.archived) return;

    state.history.unshift({
      id: makeId(),
      loopId: loop.id,
      title: loop.title,
      completedAt: new Date().toISOString(),
      dueAtCompletion: loop.due
    });

    if (loop.repeat === 'none') {
      loop.archived = true;
    } else {
      loop.due = nextDue(loop);
      while (loop.due <= todayISO()) loop.due = nextDue(loop);
    }

    persist();
    render();
    showToast(loop.repeat === 'none' ? 'Completed.' : `Done — next due ${formatDue(loop.due).toLowerCase()}.`);
  }

  function openLoopDialog(loop = null) {
    clearFormErrors();
    if (loop) {
      els.loopDialogEyebrow.textContent = 'Edit reminder';
      els.loopDialogTitle.textContent = 'Edit loop';
      els.loopId.value = loop.id;
      els.loopTitle.value = loop.title;
      els.loopDue.value = loop.due;
      els.loopRepeat.value = loop.repeat;
      els.loopInterval.value = loop.interval || 14;
      els.loopNote.value = loop.note || '';
    } else {
      els.loopDialogEyebrow.textContent = 'New reminder';
      els.loopDialogTitle.textContent = 'Add loop';
      els.loopId.value = '';
      els.loopTitle.value = '';
      els.loopDue.value = todayISO();
      els.loopRepeat.value = 'weekly';
      els.loopInterval.value = '14';
      els.loopNote.value = '';
    }
    syncCustomRepeatVisibility();
    els.loopDialog.showModal();
    requestAnimationFrame(() => els.loopTitle.focus());
  }

  function clearFormErrors() {
    els.titleError.textContent = '';
    els.dueError.textContent = '';
    els.intervalError.textContent = '';
  }

  function validateLoopForm() {
    clearFormErrors();
    let valid = true;
    if (!els.loopTitle.value.trim()) {
      els.titleError.textContent = 'Enter a name.';
      valid = false;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(els.loopDue.value)) {
      els.dueError.textContent = 'Choose a valid date.';
      valid = false;
    }
    if (els.loopRepeat.value === 'custom') {
      const interval = Number(els.loopInterval.value);
      if (!Number.isFinite(interval) || interval < 2 || interval > 365) {
        els.intervalError.textContent = 'Choose 2–365 days.';
        valid = false;
      }
    }
    return valid;
  }

  function saveLoopFromForm() {
    if (!validateLoopForm()) return;
    const id = els.loopId.value || makeId();
    const existing = state.loops.find(loop => loop.id === id);
    const next = {
      id,
      title: els.loopTitle.value.trim().slice(0, 80),
      due: els.loopDue.value,
      repeat: els.loopRepeat.value,
      interval: clampNumber(els.loopInterval.value, 2, 365, 14),
      note: els.loopNote.value.trim().slice(0, 240),
      archived: existing ? existing.archived : false,
      createdAt: existing ? existing.createdAt : new Date().toISOString()
    };
    if (existing) Object.assign(existing, next);
    else state.loops.push(next);
    persist();
    els.loopDialog.close();
    render();
    showToast(existing ? 'Loop updated.' : 'Loop added.');
  }

  function openActionDialog(id) {
    const loop = state.loops.find(item => item.id === id);
    if (!loop) return;
    selectedLoopId = id;
    els.actionDialogTitle.textContent = loop.title;
    document.getElementById('reopenAction').hidden = !loop.archived;
    document.getElementById('tomorrowAction').hidden = loop.archived;
    document.getElementById('nextWeekAction').hidden = loop.archived;
    els.actionDialog.showModal();
  }

  function moveSelectedLoop(days) {
    const loop = state.loops.find(item => item.id === selectedLoopId);
    if (!loop) return;
    loop.due = addDaysISO(todayISO(), days);
    persist();
    els.actionDialog.close();
    render();
    showToast(days === 1 ? 'Moved to tomorrow.' : 'Moved one week.');
  }

  function reopenSelectedLoop() {
    const loop = state.loops.find(item => item.id === selectedLoopId);
    if (!loop) return;
    loop.archived = false;
    loop.due = todayISO();
    persist();
    els.actionDialog.close();
    render();
    showToast('Loop reopened for today.');
  }

  function requestDeleteSelectedLoop() {
    const loop = state.loops.find(item => item.id === selectedLoopId);
    if (!loop) return;
    els.actionDialog.close();
    openConfirmDialog({
      title: `Delete “${loop.title}”?`,
      copy: 'This permanently removes the loop. Existing completion history stays in History.',
      buttonLabel: 'Delete loop',
      onConfirm() {
        state.loops = state.loops.filter(item => item.id !== selectedLoopId);
        persist();
        render();
        showToast('Loop deleted.');
      }
    });
  }

  function switchScreen(name) {
    if (!['today', 'loops', 'history', 'settings'].includes(name)) return;
    currentScreen = name;
    document.querySelectorAll('.screen').forEach(screen => {
      const active = screen.dataset.screen === name;
      screen.hidden = !active;
      screen.classList.toggle('active', active);
    });
    document.querySelectorAll('[data-screen-target]').forEach(button => {
      const active = button.dataset.screenTarget === name;
      button.classList.toggle('active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  function openAppearanceChoice() {
    openChoiceDialog({
      eyebrow: 'Appearance',
      title: 'Choose theme',
      options: [
        { value: 'system', label: 'System', description: 'Match your device' },
        { value: 'light', label: 'Light', description: 'Soft light neutrals' },
        { value: 'dark', label: 'Dark', description: 'Layered dark neutrals' }
      ],
      current: state.settings.theme,
      onSelect(value) {
        state.settings.theme = value;
        persist();
        render();
        els.choiceDialog.close();
        showToast(`Theme set to ${value}.`);
      }
    });
  }

  function openWeekStartChoice() {
    openChoiceDialog({
      eyebrow: 'Calendar',
      title: 'Week starts on',
      options: [
        { value: 'monday', label: 'Monday', description: 'Common work-week view' },
        { value: 'sunday', label: 'Sunday', description: 'Traditional calendar view' }
      ],
      current: state.settings.weekStart,
      onSelect(value) {
        state.settings.weekStart = value;
        persist();
        render();
        els.choiceDialog.close();
        showToast(`Week starts on ${value}.`);
      }
    });
  }

  function openChoiceDialog({ eyebrow, title, options, current, onSelect }) {
    els.choiceDialogEyebrow.textContent = eyebrow;
    els.choiceDialogTitle.textContent = title;
    els.choiceDialogBody.innerHTML = `<div class="choice-list">${options.map(option => `
      <button class="choice-button ${option.value === current ? 'active' : ''}" type="button" data-choice="${escapeAttr(option.value)}">
        <span><strong>${escapeHTML(option.label)}</strong><small style="display:block;color:var(--muted);margin-top:2px">${escapeHTML(option.description)}</small></span>
        <span aria-hidden="true">${option.value === current ? '✓' : '›'}</span>
      </button>`).join('')}</div>`;
    els.choiceDialogBody.querySelectorAll('[data-choice]').forEach(button => {
      button.addEventListener('click', () => onSelect(button.dataset.choice));
    });
    els.choiceDialog.showModal();
  }

  async function installApp() {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      return;
    }
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    if (standalone) {
      openInfoDialog('Installed', '<p class="confirm-copy">Again is already running as an installed app.</p>');
      return;
    }
    const copy = isIOS
      ? '<ol class="install-steps"><li>Open Again in Safari.</li><li>Tap the Share button.</li><li>Choose <strong>Add to Home Screen</strong>.</li><li>Tap <strong>Add</strong>.</li></ol><p class="install-note">Once installed, Again works offline and opens like a standalone app.</p>'
      : '<ol class="install-steps"><li>Open your browser menu.</li><li>Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li><li>Confirm the install.</li></ol><p class="install-note">If your browser supports direct installation, its install option will appear when eligible.</p>';
    openInfoDialog('Install Again', copy);
  }

  function openInfoDialog(title, html) {
    els.choiceDialogEyebrow.textContent = 'App';
    els.choiceDialogTitle.textContent = title;
    els.choiceDialogBody.innerHTML = html;
    els.choiceDialog.showModal();
  }

  function exportBackup() {
    const payload = {
      app: 'Again',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: state
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `again-backup-${todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Backup exported.');
  }

  async function importBackup(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const candidate = parsed && parsed.data ? parsed.data : parsed;
      const normalized = normalizeState(candidate);
      if (!candidate || !Array.isArray(candidate.loops) || !Array.isArray(candidate.history)) {
        throw new Error('Invalid Again backup');
      }
      state = normalized;
      persist();
      render();
      showToast('Backup restored.');
    } catch (error) {
      console.warn(error);
      showToast('That file is not a valid Again backup.');
    } finally {
      els.importFileInput.value = '';
    }
  }

  function openConfirmDialog({ title, copy, buttonLabel, onConfirm }) {
    document.getElementById('confirmDialogTitle').textContent = title;
    document.querySelector('#confirmDialog .confirm-copy').textContent = copy;
    const button = document.getElementById('confirmResetButton');
    button.textContent = buttonLabel;
    confirmAction = onConfirm;
    els.confirmDialog.showModal();
  }

  function resetAllData() {
    state = clone(DEFAULT_STATE);
    persist();
    render();
    showToast('All Again data was reset.');
  }

  function updateOnlineStatus() {
    const online = navigator.onLine;
    els.offlineStatusText.textContent = online ? 'Ready' : 'Offline';
    els.offlinePill.textContent = online ? 'Saved on this device' : 'Offline · still working';
  }

  function showToast(message) {
    clearTimeout(toastTimer);
    els.toastRegion.innerHTML = `<div class="toast">${escapeHTML(message)}</div>`;
    toastTimer = setTimeout(() => { els.toastRegion.innerHTML = ''; }, 2600);
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
  }

  function escapeAttr(value) {
    return escapeHTML(value);
  }

  function syncCustomRepeatVisibility() {
    els.customRepeatField.hidden = els.loopRepeat.value !== 'custom';
  }

  function closeDialogById(id) {
    const dialog = document.getElementById(id);
    if (dialog && dialog.open) dialog.close();
  }

  function bindEvents() {
    document.querySelectorAll('[data-screen-target]').forEach(button => {
      button.addEventListener('click', () => switchScreen(button.dataset.screenTarget));
    });
    document.querySelectorAll('[data-add-loop]').forEach(button => button.addEventListener('click', () => openLoopDialog()));
    document.querySelectorAll('[data-close-dialog]').forEach(button => button.addEventListener('click', () => closeDialogById(button.dataset.closeDialog)));

    els.loopRepeat.addEventListener('change', syncCustomRepeatVisibility);
    els.loopForm.addEventListener('submit', event => {
      event.preventDefault();
      saveLoopFromForm();
    });
    els.loopSearch.addEventListener('input', renderLoops);
    document.querySelectorAll('[data-loop-filter]').forEach(button => {
      button.addEventListener('click', () => {
        loopFilter = button.dataset.loopFilter;
        document.querySelectorAll('[data-loop-filter]').forEach(item => {
          const active = item === button;
          item.classList.toggle('active', active);
          item.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        renderLoops();
      });
    });

    document.getElementById('editAction').addEventListener('click', () => {
      const loop = state.loops.find(item => item.id === selectedLoopId);
      els.actionDialog.close();
      if (loop) openLoopDialog(loop);
    });
    document.getElementById('reopenAction').addEventListener('click', reopenSelectedLoop);
    document.getElementById('tomorrowAction').addEventListener('click', () => moveSelectedLoop(1));
    document.getElementById('nextWeekAction').addEventListener('click', () => moveSelectedLoop(7));
    document.getElementById('deleteAction').addEventListener('click', requestDeleteSelectedLoop);

    document.getElementById('appearanceRow').addEventListener('click', openAppearanceChoice);
    document.getElementById('weekStartRow').addEventListener('click', openWeekStartChoice);
    document.getElementById('installRow').addEventListener('click', installApp);
    document.getElementById('exportRow').addEventListener('click', exportBackup);
    document.getElementById('importRow').addEventListener('click', () => els.importFileInput.click());
    els.importFileInput.addEventListener('change', () => importBackup(els.importFileInput.files[0]));
    document.getElementById('resetRow').addEventListener('click', () => openConfirmDialog({
      title: 'Reset all data?',
      copy: 'This permanently removes your loops and completion history from this device. Export a backup first if you may want them later.',
      buttonLabel: 'Reset everything',
      onConfirm: resetAllData
    }));
    document.getElementById('confirmResetButton').addEventListener('click', () => {
      const action = confirmAction;
      confirmAction = null;
      els.confirmDialog.close();
      if (typeof action === 'function') action();
    });

    [els.loopDialog, els.actionDialog, els.choiceDialog, els.confirmDialog].forEach(dialog => {
      dialog.addEventListener('click', event => {
        if (event.target === dialog) dialog.close();
      });
    });

    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);
    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      deferredInstallPrompt = event;
    });
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (state.settings.theme === 'system') applyTheme();
    });
  }

  async function registerServiceWorker() {
    if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
      try {
        await navigator.serviceWorker.register('./service-worker.js');
      } catch (error) {
        console.warn('Service worker registration failed.', error);
      }
    }
  }

  bindEvents();
  render();
  registerServiceWorker();
})();
