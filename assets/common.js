(function () {
  'use strict';

  var STORAGE_KEY = 'spec-temp.shared-state.v1';
  var APP_VERSION = 1;
  var IMPORT_COMPLETE_EVENT = 'spec-temp:import-complete';
  var STEP_CONFIG = [
    {
      id: 'phase1',
      title: 'Phase 1',
      caption: '採用候補の整理',
      href: './project-working-group-methods-phase1.html'
    },
    {
      id: 'phase2',
      title: 'Phase 2',
      caption: '採用・見送りの固定',
      href: './project-working-group-methods-phase2.html'
    },
    {
      id: 'meeting',
      title: 'Meeting',
      caption: '会議テンプレート',
      href: './project-working-group-meeting-template.html'
    }
  ];
  var fieldRegistry = [
    {
      path: 'meta.projectName',
      label: '共通テーマ',
      page: 'meta'
    },
    {
      path: 'phase1.focusTopic',
      label: 'フェーズ1の検討テーマ',
      page: 'phase1'
    },
    {
      path: 'phase2.adoptionSummary',
      label: 'フェーズ2の採用方針',
      page: 'phase2'
    },
    {
      path: 'meeting.sessionTitle',
      label: '会議名',
      page: 'meeting'
    }
  ];
  var DEFAULT_STATE = {
    meta: {
      projectName: '',
      owner: '',
      updatedAt: '',
      version: APP_VERSION
    },
    phase1: {
      focusTopic: '',
      selectionMemo: ''
    },
    phase2: {
      adoptionSummary: '',
      rolloutNotes: ''
    },
    meeting: {
      sessionTitle: '',
      participants: '',
      actionFocus: ''
    }
  };

  var storage = createStorage();
  var state = null;
  var currentPage = null;
  var saveStatusMode = storage ? 'ready' : 'memory-only';
  var ui = {
    progressFill: null,
    progressText: null,
    saveState: null,
    updatedAt: null,
    importInput: null,
    stepLinks: {}
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  function init() {
    currentPage = detectPage();
    state = loadState();
    mountShell();
    bindFields(document);
    syncBoundFields();
    render();

    window.addEventListener('storage', handleStorageSync);
    window.SpecTempApp = {
      getState: getStateSnapshot,
      setField: setFieldValue,
      save: function () {
        persistState('manual-save');
      },
      exportState: exportState,
      importStateText: importStateText,
      importCompleteEventName: IMPORT_COMPLETE_EVENT,
      bindFields: function (root) {
        bindFields(root || document);
        syncBoundFields();
        render();
      },
      registerRequiredField: registerRequiredField,
      storageKey: STORAGE_KEY
    };
  }

  function detectPage() {
    var explicit = document.body && document.body.getAttribute('data-spec-page');
    if (explicit) {
      return explicit;
    }

    var path = (window.location.pathname || '').toLowerCase();
    if (path.indexOf('phase2') !== -1) {
      return 'phase2';
    }
    if (path.indexOf('meeting') !== -1) {
      return 'meeting';
    }
    return 'phase1';
  }

  function createStorage() {
    try {
      var testKey = '__spec_temp_probe__';
      window.localStorage.setItem(testKey, testKey);
      window.localStorage.removeItem(testKey);
      return window.localStorage;
    } catch (error) {
      return null;
    }
  }

  function createDefaultState() {
    return cloneValue(DEFAULT_STATE);
  }

  function loadState() {
    var base = createDefaultState();

    if (!storage) {
      base.meta.updatedAt = '';
      return base;
    }

    try {
      var raw = storage.getItem(STORAGE_KEY);
      if (!raw) {
        return base;
      }

      saveStatusMode = 'restored';
      return normalizeState(JSON.parse(raw));
    } catch (error) {
      saveStatusMode = 'save-failed';
      return base;
    }
  }

  function normalizeState(candidate) {
    var source = candidate && candidate.state ? candidate.state : candidate;
    var base = createDefaultState();

    if (isPlainObject(source)) {
      deepMerge(base, source);
    }

    base.meta.version = APP_VERSION;
    if (typeof base.meta.updatedAt !== 'string') {
      base.meta.updatedAt = '';
    }

    return base;
  }

  function deepMerge(target, source) {
    var keys;
    var index;
    var key;
    var targetValue;
    var sourceValue;

    if (!isPlainObject(source)) {
      return target;
    }

    keys = Object.keys(source);
    for (index = 0; index < keys.length; index += 1) {
      key = keys[index];
      targetValue = target[key];
      sourceValue = source[key];

      if (isPlainObject(targetValue) && isPlainObject(sourceValue)) {
        deepMerge(targetValue, sourceValue);
        continue;
      }

      target[key] = cloneValue(sourceValue);
    }

    return target;
  }

  function cloneValue(value) {
    var keys;
    var copy;
    var index;

    if (Array.isArray(value)) {
      return value.map(cloneValue);
    }

    if (isPlainObject(value)) {
      keys = Object.keys(value);
      copy = {};
      for (index = 0; index < keys.length; index += 1) {
        copy[keys[index]] = cloneValue(value[keys[index]]);
      }
      return copy;
    }

    return value;
  }

  function isPlainObject(value) {
    return Object.prototype.toString.call(value) === '[object Object]';
  }

  function mountShell() {
    var shell = document.createElement('div');
    var main = document.querySelector('main');
    var stepMarkup = buildStepMarkup();
    var pageTitle = getPageTitle(currentPage);

    shell.className = 'spec-shell';
    shell.innerHTML =
      '<div class="spec-toolbar">' +
        '<div class="spec-toolbar__brand">' +
          '<span class="spec-toolbar__eyebrow">Shared Workspace</span>' +
          '<h2 class="spec-toolbar__title">要件定義ワークスペース</h2>' +
          '<p class="spec-toolbar__description">' + pageTitle + ' を含む3ページで同じstateを共有します。file:// の直開きでも localStorage と JSON で持ち回せます。</p>' +
        '</div>' +
        '<div class="spec-toolbar__field">' +
          '<label class="spec-toolbar__label" for="spec-project-name">共通テーマ</label>' +
          '<input id="spec-project-name" class="spec-input" type="text" placeholder="例: 在庫確認業務の横断改善" data-bind="meta.projectName" data-required="true" data-bind-label="共通テーマ">' +
        '</div>' +
        '<div class="spec-toolbar__progress">' +
          '<div class="spec-progress__summary"><span>必須項目の進捗</span><strong data-progress-text>0 / 0</strong></div>' +
          '<div class="spec-progress__track"><div class="spec-progress__fill" data-progress-fill></div></div>' +
          '<div class="spec-progress__meta"><span data-save-state>未保存</span><span data-updated-at>未保存</span></div>' +
        '</div>' +
        '<div class="spec-toolbar__actions">' +
          '<button type="button" class="spec-button spec-button--primary" data-save-button>ローカル保存</button>' +
          '<button type="button" class="spec-button spec-button--secondary" data-export-button>JSONを書き出し</button>' +
          '<button type="button" class="spec-button spec-button--secondary" data-import-button>JSONを読み込む</button>' +
        '</div>' +
      '</div>' +
      '<nav class="spec-step-nav" aria-label="step navigation">' + stepMarkup + '</nav>' +
      '<input type="file" accept="application/json,.json" hidden data-import-input>';

    if (main) {
      document.body.insertBefore(shell, main);
    } else {
      document.body.insertBefore(shell, document.body.firstChild);
    }

    ui.progressFill = shell.querySelector('[data-progress-fill]');
    ui.progressText = shell.querySelector('[data-progress-text]');
    ui.saveState = shell.querySelector('[data-save-state]');
    ui.updatedAt = shell.querySelector('[data-updated-at]');
    ui.importInput = shell.querySelector('[data-import-input]');

    bindToolbarEvents(shell);
    cacheStepLinks(shell);
  }

  function bindToolbarEvents(shell) {
    shell.querySelector('[data-save-button]').addEventListener('click', function () {
      persistState('manual-save');
    });
    shell.querySelector('[data-export-button]').addEventListener('click', exportState);
    shell.querySelector('[data-import-button]').addEventListener('click', function () {
      ui.importInput.value = '';
      ui.importInput.click();
    });
    ui.importInput.addEventListener('change', handleImportSelection);
  }

  function buildStepMarkup() {
    var markup = '';
    var index;
    var step;

    for (index = 0; index < STEP_CONFIG.length; index += 1) {
      step = STEP_CONFIG[index];
      markup +=
        '<a class="spec-step-link" data-step-id="' + step.id + '" href="' + step.href + '">' +
          '<span class="spec-step-link__index">' + String(index + 1) + '</span>' +
          '<span class="spec-step-link__body">' +
            '<span class="spec-step-link__title">' + step.title + '</span>' +
            '<span class="spec-step-link__caption">' + step.caption + '</span>' +
          '</span>' +
          '<span class="spec-step-link__status" data-step-status>未入力</span>' +
        '</a>';
    }

    return markup;
  }

  function cacheStepLinks(shell) {
    var links = shell.querySelectorAll('[data-step-id]');
    var index;
    var link;
    var stepId;

    for (index = 0; index < links.length; index += 1) {
      link = links[index];
      stepId = link.getAttribute('data-step-id');
      ui.stepLinks[stepId] = link;
      if (stepId === currentPage) {
        link.classList.add('is-active');
        link.setAttribute('aria-current', 'page');
      }
    }
  }

  function bindFields(root) {
    var fields = root.querySelectorAll('[data-bind]');
    var index;
    var field;

    for (index = 0; index < fields.length; index += 1) {
      field = fields[index];

      if (field.getAttribute('data-bound') === 'true') {
        continue;
      }

      field.setAttribute('data-bound', 'true');
      maybeRegisterField(field);
      field.addEventListener('input', handleFieldInput);
      field.addEventListener('change', handleFieldInput);
    }
  }

  function maybeRegisterField(field) {
    if (field.getAttribute('data-required') !== 'true') {
      return;
    }

    registerRequiredField({
      path: field.getAttribute('data-bind'),
      label: field.getAttribute('data-bind-label') || field.getAttribute('aria-label') || field.name || field.id || field.getAttribute('data-bind'),
      page: field.getAttribute('data-bind-page') || currentPage
    });
  }

  function registerRequiredField(definition) {
    var index;

    if (!definition || !definition.path) {
      return;
    }

    for (index = 0; index < fieldRegistry.length; index += 1) {
      if (fieldRegistry[index].path === definition.path) {
        fieldRegistry[index] = {
          path: definition.path,
          label: definition.label || fieldRegistry[index].label,
          page: definition.page || fieldRegistry[index].page
        };
        return;
      }
    }

    fieldRegistry.push({
      path: definition.path,
      label: definition.label || definition.path,
      page: definition.page || currentPage
    });
  }

  function handleFieldInput(event) {
    var element = event.currentTarget;
    var path = element.getAttribute('data-bind');
    setPathValue(state, path, readElementValue(element));
    persistState('autosave');
  }

  function readElementValue(element) {
    if (element.type === 'checkbox') {
      return Boolean(element.checked);
    }

    if (element.tagName === 'TEXTAREA' || element.tagName === 'INPUT' || element.tagName === 'SELECT') {
      return element.value;
    }

    return element.textContent || '';
  }

  function syncBoundFields() {
    var fields = document.querySelectorAll('[data-bind]');
    var index;

    for (index = 0; index < fields.length; index += 1) {
      syncField(fields[index]);
    }
  }

  function syncField(field) {
    var path = field.getAttribute('data-bind');
    var value = getPathValue(state, path);

    if (field.type === 'checkbox') {
      field.checked = Boolean(value);
      return;
    }

    if (field.tagName === 'TEXTAREA' || field.tagName === 'INPUT' || field.tagName === 'SELECT') {
      field.value = value == null ? '' : String(value);
      return;
    }

    field.textContent = value == null ? '' : String(value);
  }

  function persistState(mode) {
    state.meta.version = APP_VERSION;
    state.meta.updatedAt = new Date().toISOString();

    if (storage) {
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(state));
        saveStatusMode = mode || 'saved';
      } catch (error) {
        saveStatusMode = 'save-failed';
      }
    } else {
      saveStatusMode = 'memory-only';
    }

    render();
  }

  function render() {
    var progress = computeProgress();

    if (ui.progressFill) {
      ui.progressFill.style.width = String(progress.percent) + '%';
    }

    if (ui.progressText) {
      ui.progressText.textContent = progress.done + ' / ' + progress.total + ' (' + progress.percent + '%)';
    }

    if (ui.saveState) {
      ui.saveState.textContent = getSaveMessage();
      ui.saveState.classList.toggle('spec-status--warn', saveStatusMode === 'memory-only' || saveStatusMode === 'save-failed');
    }

    if (ui.updatedAt) {
      ui.updatedAt.textContent = state.meta.updatedAt ? '最終更新: ' + formatDateTime(state.meta.updatedAt) : '最終更新: 未保存';
    }

    renderStepStatuses();
  }

  function renderStepStatuses() {
    var index;
    var step;
    var link;
    var status;

    for (index = 0; index < STEP_CONFIG.length; index += 1) {
      step = STEP_CONFIG[index];
      link = ui.stepLinks[step.id];
      status = computeStepProgress(step.id);

      if (!link) {
        continue;
      }

      link.classList.toggle('is-complete', status.complete);
      link.querySelector('[data-step-status]').textContent = status.complete ? '入力済み' : status.done + ' / ' + status.total;
    }
  }

  function computeProgress() {
    var done = 0;
    var total = fieldRegistry.length;
    var index;

    for (index = 0; index < fieldRegistry.length; index += 1) {
      if (isFilled(getPathValue(state, fieldRegistry[index].path))) {
        done += 1;
      }
    }

    return {
      done: done,
      total: total,
      percent: total ? Math.round((done / total) * 100) : 100
    };
  }

  function computeStepProgress(stepId) {
    var required = [];
    var index;
    var done = 0;

    for (index = 0; index < fieldRegistry.length; index += 1) {
      if (fieldRegistry[index].page === stepId) {
        required.push(fieldRegistry[index]);
      }
    }

    for (index = 0; index < required.length; index += 1) {
      if (isFilled(getPathValue(state, required[index].path))) {
        done += 1;
      }
    }

    return {
      done: done,
      total: required.length,
      complete: required.length > 0 && done === required.length
    };
  }

  function isFilled(value) {
    if (typeof value === 'string') {
      return value.trim().length > 0;
    }

    return Boolean(value);
  }

  function getSaveMessage() {
    if (saveStatusMode === 'memory-only') {
      return 'localStorageが使えないため、このタブのメモリ上で保持中';
    }
    if (saveStatusMode === 'save-failed') {
      return '保存に失敗しました';
    }
    if (saveStatusMode === 'restored') {
      return 'localStorage から復元済み';
    }
    if (saveStatusMode === 'imported') {
      return 'JSONを読み込みました';
    }
    if (saveStatusMode === 'exported') {
      return 'JSONを書き出しました';
    }
    if (saveStatusMode === 'synced') {
      return '別タブの更新を反映しました';
    }
    if (saveStatusMode === 'manual-save') {
      return '明示保存しました';
    }
    return 'localStorage に保存済み';
  }

  function getPathValue(source, path) {
    var parts = path.split('.');
    var cursor = source;
    var index;

    for (index = 0; index < parts.length; index += 1) {
      if (!cursor || typeof cursor !== 'object') {
        return '';
      }
      cursor = cursor[parts[index]];
    }

    return cursor;
  }

  function setPathValue(target, path, value) {
    var parts = path.split('.');
    var cursor = target;
    var index;
    var segment;

    for (index = 0; index < parts.length - 1; index += 1) {
      segment = parts[index];
      if (!isPlainObject(cursor[segment])) {
        cursor[segment] = {};
      }
      cursor = cursor[segment];
    }

    cursor[parts[parts.length - 1]] = value;
  }

  function setFieldValue(path, value) {
    setPathValue(state, path, value);
    syncBoundFields();
    persistState('manual-save');
  }

  function getStateSnapshot() {
    return cloneValue(state);
  }

  function exportState() {
    var payload;
    var blob;
    var url;
    var anchor;

    persistState('manual-save');
    payload = JSON.stringify(state, null, 2);
    blob = new Blob([payload], { type: 'application/json' });
    url = window.URL.createObjectURL(blob);
    anchor = document.createElement('a');

    anchor.href = url;
    anchor.download = buildExportFileName();
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.URL.revokeObjectURL(url);

    saveStatusMode = 'exported';
    render();
  }

  function handleImportSelection(event) {
    var file = event.target.files && event.target.files[0];
    var reader;

    if (!file) {
      return;
    }

    reader = new FileReader();
    reader.onload = function () {
      importStateText(String(reader.result || ''));
    };
    reader.onerror = function () {
      saveStatusMode = 'save-failed';
      render();
      window.alert('JSONの読み込みに失敗しました。');
    };
    reader.readAsText(file, 'utf-8');
  }

  function importStateText(text) {
    try {
      state = normalizeState(JSON.parse(text));
      syncBoundFields();
      persistState('imported');
      dispatchImportComplete();
    } catch (error) {
      saveStatusMode = 'save-failed';
      render();
      window.alert('JSONの形式を解釈できませんでした。');
    }
  }

  function dispatchImportComplete() {
    window.dispatchEvent(new CustomEvent(IMPORT_COMPLETE_EVENT, {
      detail: {
        mode: 'imported',
        storageKey: STORAGE_KEY
      }
    }));
  }

  function handleStorageSync(event) {
    if (!event.key || event.key === STORAGE_KEY) {
      state = loadState();
      saveStatusMode = 'synced';
      syncBoundFields();
      render();
    }
  }

  function buildExportFileName() {
    var baseName = state.meta.projectName && state.meta.projectName.trim() ? state.meta.projectName : 'requirements';
    return sanitizeFileName(baseName) + '-workspace-state.json';
  }

  function sanitizeFileName(value) {
    return value.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-').toLowerCase();
  }

  function formatDateTime(value) {
    var date = new Date(value);

    if (String(date) === 'Invalid Date') {
      return value;
    }

    return [
      date.getFullYear(),
      padNumber(date.getMonth() + 1),
      padNumber(date.getDate())
    ].join('/') + ' ' + [
      padNumber(date.getHours()),
      padNumber(date.getMinutes()),
      padNumber(date.getSeconds())
    ].join(':');
  }

  function padNumber(value) {
    return value < 10 ? '0' + String(value) : String(value);
  }

  function getPageTitle(pageId) {
    if (pageId === 'phase2') {
      return 'フェーズ2';
    }
    if (pageId === 'meeting') {
      return '会議テンプレート';
    }
    return 'フェーズ1';
  }
})();