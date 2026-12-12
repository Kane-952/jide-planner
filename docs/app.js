import { demos, demoText, isoDate, propose, applyDraft } from './engine.js?v=1.1';
import { downloadCalendar } from './calendar.js';
import { openAgenda, storageKey, changeRecord } from './agenda.js';
import { draftView, agendaView, esc } from './views.js';
import { recognize } from './ocr.js';

const el = (id) => document.getElementById(id);
const agenda = openAgenda();
const fields = { text: { value: '', date: isoDate() }, image: { value: '', date: isoDate() } };
let mode = 'demo',
  sample = 'dinner',
  hasModel = false;
let draft,
  editing = false,
  confirmation = '',
  toastTimer;
let extraction,
  ocr,
  imageUrl = '',
  imageStatus = '在本机识别简体中文与英文，可在下方校对。';

function notify(msg) {
  el('toast').textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el('toast').textContent = ''), 3000);
}
function status(message = '') {
  el('input-status').textContent = message;
}
function reveal(node) {
  if (!node) return;
  node.focus({ preventScroll: true });
  const rect = node.getBoundingClientRect();
  if (rect.top < 0 || rect.bottom > innerHeight) node.scrollIntoView({ block: 'start' });
}
function showDraft() {
  reveal(document.querySelector('.draft-panel'));
}
function refreshActions() {
  const demo = mode === 'demo';
  const ready = demo && draft?.demo && draft.type === 'create';
  el('engine-label').textContent = demo
    ? '示例对话'
    : hasModel
      ? '本地服务 · 模型解析'
      : '本地规则解析';
  el('extract').disabled = !!extraction || (mode === 'image' && !!ocr);
  el('extract').textContent = extraction ? '正在整理…' : ready ? '查看草稿' : '提取安排';
  el('extract').className = demo ? 'minor' : 'primary';
  document.querySelector('.input-footer').classList.toggle('preview-ready', !!ready);
}
function renderDraft() {
  el('draft-count').textContent =
    draft && ['create', 'update', 'cancel'].includes(draft.type) ? '等待确认' : '';
  el('draft').innerHTML = draftView(draft, agenda.records, editing, confirmation);
  refreshActions();
}
function setDraft(next, { edit = false, message = '' } = {}) {
  draft = next;
  editing = edit;
  confirmation = message;
  renderDraft();
}
function invalidate() {
  extraction?.abort();
  extraction = null;
  status();
  setDraft(null);
}
function renderSaved() {
  const active = agenda.records.filter((r) => r.active && r.kind === 'event').length;
  const pending = agenda.records.flatMap((r) => r.tasks).filter((t) => !t.done).length;
  el('nav-count').textContent = active + pending;
  el('agenda-count').textContent = active + ' 项日程 · ' + pending + ' 项待办';
  el('saved').innerHTML = agendaView(agenda.records);
}
function cardById(id) {
  return Array.from(el('saved').querySelectorAll('[data-record]')).find(
    (card) => card.dataset.record === id,
  );
}
function sampleDraft() {
  return { ...propose(demoText(sample)), demo: true };
}
function renderConversation() {
  const chips = Object.entries(demos)
    .map(
      ([id, d]) =>
        `<button data-sample="${id}" aria-pressed="${id === sample}" class="chip${id === sample ? ' active' : ''}">${esc(d.label)}</button>`,
    )
    .join('');
  const bubbles = demos[sample].lines
    .map(
      ([name, body]) =>
        `<div class="bubble-row ${name === '我' ? 'mine' : ''}"><span class="avatar" aria-label="${esc(name)}" title="${esc(name)}">${esc(name.slice(-1))}</span><div class="bubble">${esc(body)}</div></div>`,
    )
    .join('');
  el('input-content').innerHTML =
    `<div class="samples" role="group" aria-label="选择生活场景">${chips}</div><div class="conversation">${bubbles}</div>`;
}
function renderInput() {
  if (mode === 'demo') return renderConversation();
  const image = mode === 'image';
  const field = fields[mode];
  const upload = image
    ? `<div class="upload">
    <label for="upload">选择聊天截图</label><input id="upload" type="file" accept="image/*">
    ${imageUrl ? `<img alt="聊天截图预览" src="${esc(imageUrl)}">` : ''}
    <span id="ocr-state" role="status">${esc(imageStatus)}</span>
    ${ocr ? '<button id="stop-ocr" class="minor">停止识别</button>' : ''}</div>`
    : '';
  el('input-content').innerHTML = `${upload}
    <label class="field-label">${image ? '校对识别文字' : '聊天内容'}
    <textarea id="source-text" maxlength="12000" ${image && ocr ? 'readonly' : ''} placeholder="小林：明晚七点，南门吃饭？&#10;我：好，我带上借的书。">${esc(field.value)}</textarea></label>
    <p class="caption">用“我：”标记自己的话。相对日期按消息当天计算。</p>
    <div class="input-options"><label class="field-label">消息日期<input type="date" id="base-date" value="${esc(field.date)}"></label>
    <button id="clear-input" class="link-btn">清空输入</button></div>`;
  el('source-text').oninput = (e) => {
    field.value = e.target.value;
    invalidate();
  };
  el('base-date').onchange = (e) => {
    field.date = e.target.value || isoDate();
    e.target.value = field.date;
    invalidate();
  };
  if (image) el('upload').onchange = (e) => readImage(e.target.files?.[0]);
}
function selectMode(next) {
  invalidate();
  mode = next;
  document
    .querySelectorAll('[data-mode]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  renderInput();
  if (mode === 'demo') setDraft(sampleDraft());
  else refreshActions();
}
function stopOCR() {
  ocr?.abort();
  ocr = null;
  imageStatus = '识别已停止，可重新选择截图或手动输入。';
}
function clearInput() {
  invalidate();
  fields[mode] = { value: '', date: isoDate() };
  if (mode === 'image') {
    stopOCR();
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = '';
    imageStatus = '在本机识别简体中文与英文，可在下方校对。';
  }
  renderInput();
  refreshActions();
  el('source-text').focus();
}
async function readImage(file) {
  if (!file) return;
  if (!file.type.startsWith('image/') || file.size > 12 * 1024 * 1024) {
    status('请选择不超过 12 MB 的聊天截图。');
    return;
  }
  stopOCR();
  const request = new AbortController();
  ocr = request;
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = URL.createObjectURL(file);
  fields.image.value = '';
  imageStatus = '正在加载本地识别引擎…';
  invalidate();
  renderInput();
  const timeout = setTimeout(() => request.abort(), 90000);
  try {
    const progress = (p) => {
      if (ocr !== request) return;
      imageStatus = '正在识别 ' + p + '%';
      if (mode === 'image') el('ocr-state').textContent = imageStatus;
    };
    const text = await recognize(file, request.signal, progress);
    if (ocr !== request) return;
    fields.image.value = text;
    imageStatus = text
      ? '识别完成。请核对说话人和时间。'
      : '未识别出文字，可换一张截图或手动输入。';
  } catch {
    if (ocr === request) imageStatus = '识别未完成，可换一张截图，或直接填写文字。';
  } finally {
    clearTimeout(timeout);
    if (ocr === request) {
      ocr = null;
      if (mode === 'image') renderInput();
      refreshActions();
    }
  }
}
async function extract(target = '') {
  if (mode === 'demo') {
    if (!draft?.demo || draft.type !== 'create') setDraft(sampleDraft());
    showDraft();
    return;
  }
  const { value, date } = fields[mode];
  const text = value.trim();
  if (!text) {
    status('请先输入一段对话。');
    return;
  }
  invalidate();
  const local = propose(text, agenda.records, date, target);
  if (!hasModel || local.blocked || target || !['none', 'create'].includes(local.type)) {
    setDraft(local);
    showDraft();
    return;
  }
  const request = new AbortController();
  extraction = request;
  refreshActions();
  const timeout = setTimeout(() => request.abort(), 35000);
  try {
    const response = await fetch('/api/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, base: date }),
      signal: request.signal,
    });
    if (!response.ok) throw Error();
    const result = await response.json();
    if (extraction === request)
      setDraft(
        result.type === 'create'
          ? { ...result, source: text }
          : { type: 'none', message: '这段对话还没有明确的行动。' },
      );
  } catch {
    if (extraction === request) {
      setDraft(local);
      status('模型暂时不可用，已用本地规则整理。');
    }
  } finally {
    clearTimeout(timeout);
    if (extraction === request) {
      extraction = null;
      refreshActions();
      showDraft();
    }
  }
}
function collect() {
  if (editing) {
    for (const input of el('draft').querySelectorAll('input')) {
      if (!input.reportValidity()) return null;
    }
    return {
      ...draft,
      title: el('edit-title').value,
      date: el('edit-date').value,
      time: el('edit-time').value,
      place: el('edit-place').value,
      tasks: el('edit-tasks')
        .value.split('\n')
        .map((t) => t.trim())
        .filter(Boolean),
    };
  }
  const selected = Array.from(
    el('draft').querySelectorAll('[data-task-index]:checked'),
    (box) => draft.tasks[Number(box.dataset.taskIndex)],
  );
  return { ...draft, tasks: selected };
}
async function saveDraft() {
  const value = collect();
  if (!value) return;
  const saveButton = el('save');
  saveButton.disabled = true;
  let id = value.target;
  try {
    const changed = await agenda.update((latest) =>
      applyDraft(latest, value, () => {
        id = crypto.randomUUID();
        return id;
      }),
    );
    renderSaved();
    const message = !changed
      ? '这项安排已保存过'
      : value.type === 'cancel'
        ? '日程已取消'
        : value.type === 'update'
          ? '安排已更新'
          : '已添加到我的安排';
    if (el('save') === saveButton) {
      setDraft(null, { message });
      const card = cardById(id);
      reveal(card || el('draft').querySelector('a'));
    }
    notify(message);
  } catch (error) {
    saveButton.disabled = false;
    notify(error.message);
  }
}
function openRecord(record, action) {
  invalidate();
  if (action === 'edit') {
    setDraft(
      {
        type: 'update',
        target: record.id,
        revision: record.revision ?? 0,
        title: record.title,
        date: record.date,
        time: record.time,
        place: record.place,
        kind: record.kind,
        tasks: record.tasks.map((t) => t.text),
      },
      { edit: true },
    );
  } else if (record.demo) {
    const source =
      action === 'move'
        ? '朋友：改到明天' + (record.time === '20:00' ? '晚上八点半' : '晚上八点') + '。'
        : '朋友：临时有事，这次取消吧。';
    setDraft({ ...propose(source, agenda.records, isoDate(), record.id), simulated: true });
  } else {
    setDraft({
      type: 'cancel',
      target: record.id,
      revision: record.revision ?? 0,
      title: record.title,
      tasks: record.tasks.filter((t) => !t.done).map((t) => t.text),
    });
  }
  showDraft();
  if (editing) el('edit-title').focus({ preventScroll: true });
}
async function savedAction(b) {
  const card = b.closest('[data-record]');
  const record = agenda.records.find((r) => r.id === card.dataset.record);
  if (!record) return;
  switch (b.dataset.action) {
    case 'export':
      downloadCalendar(record);
      break;
    case 'remove':
      card.querySelector('.agenda-actions').innerHTML =
        '<span>移除这条记录和待办？</span><button class="minor" data-action="keep">保留</button><button class="minor remove" data-action="delete">确认移除</button>';
      card.querySelector('[data-action=keep]').focus();
      break;
    case 'keep':
      renderSaved();
      reveal(cardById(record.id));
      break;
    case 'delete':
      await agenda.update((latest) => changeRecord(latest, record, () => null));
      if (draft?.target === record.id || draft?.type === 'choose') invalidate();
      renderSaved();
      notify('记录已移除');
      break;
    default:
      openRecord(record, b.dataset.action);
  }
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.mode) {
    if (mode !== b.dataset.mode) selectMode(b.dataset.mode);
    return;
  }
  if (b.dataset.sample) {
    sample = b.dataset.sample;
    selectMode('demo');
    document.querySelector('[data-sample="' + sample + '"]').focus({ preventScroll: true });
    return;
  }
  if (b.dataset.choose) return extract(b.dataset.choose);
  if (b.dataset.action) {
    try {
      await savedAction(b);
    } catch (error) {
      notify(error.message);
    }
    return;
  }
  switch (b.id) {
    case 'extract':
      return extract();
    case 'clear-input':
      return clearInput();
    case 'stop-ocr':
      stopOCR();
      renderInput();
      refreshActions();
      break;
    case 'manual':
      setDraft(
        {
          type: 'create',
          kind: 'event',
          source: fields[mode]?.value || '',
          title: '',
          date: '',
          time: '',
          place: '',
          tasks: [],
        },
        { edit: true },
      );
      el('edit-title').focus();
      break;
    case 'edit': {
      const value = collect();
      if (!value) return;
      setDraft(value, { edit: !editing });
      if (editing) el('edit-title').focus();
      else showDraft();
      break;
    }
    case 'dismiss':
      invalidate();
      notify('草稿已忽略');
      break;
    case 'save':
      return saveDraft();
  }
});
el('saved').addEventListener('change', async (e) => {
  const checkbox = e.target;
  if (!checkbox.hasAttribute('data-done')) return;
  const id = checkbox.closest('[data-record]').dataset.record,
    index = Number(checkbox.dataset.done);
  const snapshot = agenda.records.find((r) => r.id === id);
  const checked = checkbox.checked;
  checkbox.disabled = true;
  try {
    await agenda.update((latest) =>
      changeRecord(latest, snapshot, (r) => ({
        ...r,
        tasks: r.tasks.map((task, i) => (i === index ? { ...task, done: checked } : task)),
      })),
    );
    renderSaved();
    cardById(id)
      ?.querySelector('[data-done="' + index + '"]')
      ?.focus({ preventScroll: true });
  } catch (error) {
    checkbox.checked = !checked;
    checkbox.disabled = false;
    notify(error.message);
  }
});
window.addEventListener('storage', (e) => {
  if (agenda.temporary || (e.key !== storageKey && e.key !== null)) return;
  try {
    agenda.reload();
    renderSaved();
    if (draft?.type === 'choose') invalidate();
    if (draft?.target) {
      const saved = agenda.records.find((r) => r.id === draft.target);
      if (!saved || (saved.revision ?? 0) !== draft.revision)
        notify('原安排已在其他页面更改，请重新核对。');
    }
  } catch (error) {
    notify(error.message);
  }
});
el('today').textContent = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  weekday: 'long',
}).format(new Date());
if (agenda.temporary) {
  el('storage-state').textContent = '临时会话';
  el('storage-warning').hidden = false;
  el('storage-warning').textContent = '当前浏览器无法读取存储，新增安排会在关闭或刷新页面后清除。';
}
selectMode('demo');
renderSaved();
if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
  fetch('/api/status')
    .then((r) => (r.ok ? r.json() : null))
    .then((v) => {
      hasModel = Boolean(v?.model);
      refreshActions();
    })
    .catch(() => {});
}
