import { demos, demoText, isoDate, propose, applyDraft } from './engine.js';
const el = (id) => document.getElementById(id);
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const key = 'jide.agenda.v1';
function readRecords() {
  const raw = localStorage.getItem(key);
  return raw ? JSON.parse(raw) : [];
}
let records = readRecords(),
  mode = 'demo',
  sample = 'dinner',
  input = '',
  imageText = '',
  imageUrl = '',
  base = isoDate();
let targetId = '',
  draft = propose(demoText(sample), [], base),
  editing = false,
  busy = false,
  ocrBusy = false,
  model = false;
let toastTimer,
  savedSource = '',
  generation = 0;
const fmtDate = (v) =>
  v
    ? new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' }).format(
        new Date(v + 'T12:00:00'),
      )
    : '日期待定';
const currentText = () =>
  mode === 'demo' ? demoText(sample) : mode === 'text' ? input : imageText;
function notify(msg) {
  el('toast').textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el('toast').textContent = ''), 2600);
}
function status(msg = '') {
  el('input-status').textContent = msg;
}
function disabledButtons() {
  el('extract').disabled = busy || ocrBusy;
}
function invalidate() {
  generation++;
  draft = null;
  editing = false;
  savedSource = '';
  renderDraft();
  status();
}
function activate(next, clear = true) {
  mode = next;
  if (clear) {
    targetId = '';
    invalidate();
  }
  document
    .querySelectorAll('[data-mode]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  renderInput();
}
function button(text, attrs = '', cls = 'minor') {
  return '<button class="' + cls + '" ' + attrs + '>' + esc(text) + '</button>';
}
function displayInput() {
  return (
    '<label class="field-label">消息日期<input id="base-date" type="date" value="' +
    esc(base) +
    '"></label>'
  );
}
function renderInput() {
  const box = el('input-content');
  if (mode === 'demo') {
    box.innerHTML =
      '<div class="samples">' +
      Object.entries(demos)
        .map(([id, d]) =>
          button(
            d.label,
            'data-sample="' + id + '" aria-pressed="' + (sample === id) + '"',
            'chip' + (id === sample ? ' active' : ''),
          ),
        )
        .join('') +
      '</div><div class="conversation">' +
      demos[sample].lines
        .map(
          ([name, body]) =>
            '<div class="bubble-row ' +
            (name === '我' ? 'mine' : '') +
            '"><span class="avatar" title="' +
            esc(name) +
            '">' +
            esc(name.slice(-1)) +
            '</span><div class="bubble">' +
            esc(body) +
            '</div></div>',
        )
        .join('') +
      '</div>';
  } else {
    const img = mode === 'image';
    box.innerHTML =
      (img
        ? '<div class="upload"><label for="upload">选择聊天截图</label><input id="upload" type="file" accept="image/*">' +
          (imageUrl ? '<img alt="已选聊天截图预览" src="' + esc(imageUrl) + '">' : '') +
          '<span id="ocr-state" role="status">在本机识别简体中文与英文，可在下方校对。</span></div>'
        : '') +
      '<label class="field-label">' +
      (img ? '校对识别文字' : '聊天内容') +
      '<textarea id="source-text" maxlength="12000" placeholder="小林：明晚七点，南门吃饭？&#10;我：好，我带上借的书。">' +
      esc(img ? imageText : input) +
      '</textarea></label>' +
      '<p class="caption">用“我：”标记自己的话。相对日期按消息当天计算。</p>' +
      displayInput();
    el('source-text').addEventListener('input', (e) => {
      if (img) imageText = e.target.value;
      else input = e.target.value;
      invalidate();
    });
    el('base-date').onchange = (e) => {
      base = e.target.value || isoDate();
      invalidate();
    };
    if (img) el('upload').onchange = (e) => recognize(e.target.files?.[0]);
  }
}
let ocrLibrary;
function loadOCR() {
  if (!ocrLibrary)
    ocrLibrary = new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = './assets/ocr/tesseract.min.js';
      s.onload = ok;
      s.onerror = () => {
        ocrLibrary = null;
        s.remove();
        fail(Error('加载识别引擎失败。'));
      };
      document.head.append(s);
    });
  return ocrLibrary;
}
async function recognize(file) {
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    status('请选择图片文件。');
    return;
  }
  if (file.size > 12 * 1024 * 1024) {
    status('请选择小于 12 MB 的截图。');
    return;
  }
  const id = ++recognize.version;
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = URL.createObjectURL(file);
  imageText = '';
  invalidate();
  renderInput();
  ocrBusy = true;
  disabledButtons();
  let worker;
  const progress = (msg) => {
    if (id === recognize.version && el('ocr-state')) el('ocr-state').textContent = msg;
  };
  try {
    progress('正在加载本地识别引擎…');
    await loadOCR();
    const root = new URL('./assets/ocr/', location.href).href;
    worker = await window.Tesseract.createWorker('chi_sim+eng', 1, {
      workerPath: root + 'worker.min.js',
      corePath: root + 'tesseract-core-lstm.wasm.js',
      langPath: root,
      logger: (m) => {
        if (m.status === 'recognizing text')
          progress('正在识别 ' + Math.round(m.progress * 100) + '%');
      },
    });
    const { data } = await worker.recognize(file);
    if (id !== recognize.version) return;
    imageText = data.text
      .replace(/(?<=[\u3400-\u9fff]) +(?=[\u3400-\u9fff])/g, '')
      .replace(/\s*([，。！？]) */g, '$1')
      .trim();
    if (mode === 'image') {
      el('source-text').value = imageText;
      progress(
        imageText
          ? '识别完成。请核对说话人和时间，再提取安排。'
          : '未识别出文字，可换一张截图或手动输入。',
      );
    }
  } catch {
    progress('识别失败，可更换清晰截图，或直接在下方填写文字。');
  } finally {
    if (worker) await worker.terminate();
    if (id === recognize.version) {
      ocrBusy = false;
      disabledButtons();
    }
  }
}
recognize.version = 0;
function taskBoxes(tasks, label) {
  return tasks.length
    ? '<div class="field-label">' +
        label +
        '</div>' +
        tasks
          .map(
            (t, i) =>
              '<label class="task-check"><input type="checkbox" data-task-index="' +
              i +
              '" checked> ' +
              esc(t) +
              '</label>',
          )
          .join('')
    : '';
}
function evidence(source) {
  return (
    '<details class="detail"><summary>查看依据原文</summary><p>' + esc(source) + '</p></details>'
  );
}
function renderDraft() {
  const d = draft,
    box = el('draft');
  el('draft-count').textContent =
    d && ['create', 'update', 'cancel'].includes(d.type) ? '等待你确认' : '';
  if (!d || d.type === 'none') {
    const emptyTitle = savedSource ? '已记进「我的安排」' : d?.message || '等待提取安排';
    box.innerHTML =
      '<div class="empty draft-empty"><span class="empty-symbol" aria-hidden="true">' +
      (savedSource ? '✓' : '☷') +
      '</span><strong>' +
      esc(emptyTitle) +
      '</strong><span>' +
      (savedSource
        ? '可以继续输入后续消息，更新同一件事。'
        : d
          ? '也可以手动补全一张卡片。'
          : '选择示例，或粘贴聊天后点击「提取安排」。') +
      '</span>' +
      (d ? button('手动整理', 'id="manual"') : '') +
      '</div>';
    return;
  }
  if (d.type === 'choose') {
    box.innerHTML =
      '<div class="draft-content"><h3>要更新哪项安排？</h3><p class="caption">选中后可核对变更。</p>' +
      d.options
        .map((id) => {
          const r = records.find((x) => x.id === id);
          return r
            ? button(
                r.title + ' · ' + fmtDate(r.date) + ' ' + r.time,
                'data-choose="' + esc(id) + '"',
                'minor choice',
              )
            : '';
        })
        .join('') +
      '</div>';
    return;
  }
  const old = records.find((r) => r.id === d.target);
  const change = d.type === 'update',
    cancel = d.type === 'cancel',
    kind = d.kind === 'tasks' ? '待办' : '日程';
  const tag = cancel
    ? '取消日程'
    : change
      ? '更新日程'
      : d.tentative
        ? '提议 · 待敲定'
        : kind + '草稿';
  let body =
    '<div class="draft-content"><div class="draft-head"><span class="tag">' +
    tag +
    '</span>' +
    (!cancel ? button(editing ? '收起编辑' : '编辑', 'id="edit"', 'link-btn') : '') +
    '</div>';
  if (editing && !cancel) {
    body +=
      '<div class="fields"><label class="wide">名称<input id="edit-title" maxlength="100" value="' +
      esc(d.title) +
      '"></label><label>日期<input id="edit-date" type="date" value="' +
      esc(d.date) +
      '"></label><label>时间<input id="edit-time" type="time" value="' +
      esc(d.time) +
      '"></label><label class="wide">地点<input id="edit-place" maxlength="100" value="' +
      esc(d.place) +
      '"></label><label class="wide">我的待办（每行一项）<textarea id="edit-tasks">' +
      esc(d.tasks.join('\n')) +
      '</textarea></label></div>';
  } else {
    body += '<h3>' + esc(d.title) + '</h3>';
    if (!cancel && (d.kind !== 'tasks' || d.date || d.time || d.place))
      body +=
        '<div class="schedule-meta"><p><span>时间</span><b>' +
        esc([fmtDate(d.date), d.time].filter(Boolean).join(' · ')) +
        '</b></p>' +
        (d.place ? '<p><span>地点</span><b>' + esc(d.place) + '</b></p>' : '') +
        '</div>';
    if (change && old) {
      const diffs = [
        ['日期', old.date, d.date],
        ['时间', old.time, d.time],
        ['地点', old.place, d.place],
        ['名称', old.title, d.title],
      ].filter(([, a, b]) => a !== b);
      body +=
        '<div class="change">' +
        (diffs.length
          ? diffs
              .map(
                ([k, a, b]) =>
                  esc(k) +
                  '：<del>' +
                  esc(a || '待定') +
                  '</del> → <b>' +
                  esc(b || '待定') +
                  '</b>',
              )
              .join('<br>')
          : '保留现有时间和地点，核对下方待办。') +
        '</div>';
    }
    if (cancel) body += '<div class="change">确认后移出有效日程。勾选仍要保留的待办。</div>';
    body += taskBoxes(d.tasks, cancel ? '取消后保留' : '我的待办');
  }
  body +=
    evidence(d.source) +
    '<div class="draft-actions">' +
    button('忽略草稿', 'id="dismiss"', 'link-btn') +
    button(cancel ? '确认取消' : change ? '确认更新' : '确认添加', 'id="save"', 'primary') +
    '</div></div>';
  box.innerHTML = body;
}
function collect() {
  const d = { ...draft, tasks: [...draft.tasks] };
  if (el('edit-title')) {
    d.title = el('edit-title').value;
    d.date = el('edit-date').value;
    d.time = el('edit-time').value;
    d.place = el('edit-place').value;
    d.tasks = el('edit-tasks')
      .value.split('\n')
      .map((t) => t.trim())
      .filter(Boolean);
  } else
    d.tasks = d.tasks.filter(
      (_, i) => el('draft').querySelector('[data-task-index="' + i + '"]')?.checked,
    );
  return d;
}
function saveRecords(next) {
  try {
    localStorage.setItem(key, JSON.stringify(next));
    records = next;
    renderSaved();
    return true;
  } catch {
    notify('未能保存，请检查浏览器存储空间。');
    return false;
  }
}
function renderSaved() {
  const active = records.filter((r) => r.active && r.kind === 'event'),
    todos = records.flatMap((r) => r.tasks).filter((t) => !t.done);
  el('nav-count').textContent = active.length + todos.length;
  el('agenda-count').textContent = active.length + ' 项日程 · ' + todos.length + ' 项待办';
  const box = el('saved');
  if (!records.length) {
    box.innerHTML =
      '<div class="empty"><strong>还没有确认的安排</strong><span>确认第一张草稿后，可以在这里尝试改期和取消。</span></div>';
    return;
  }
  box.innerHTML =
    '<div class="agenda-list">' +
    [...records]
      .reverse()
      .map((r) => {
        const controls =
          r.active && r.kind === 'event'
            ? button('试试改期', 'data-follow="move"') + button('试试取消', 'data-follow="cancel"')
            : '';
        return (
          '<article class="saved-card" data-record="' +
          esc(r.id) +
          '"><div class="agenda-head"><h3>' +
          esc(r.title) +
          '</h3><span class="tag">' +
          (!r.active ? '日程已取消' : r.kind === 'tasks' ? '待办' : '已确认') +
          '</span></div>' +
          (r.kind === 'event'
            ? '<p class="agenda-data">' +
              esc([fmtDate(r.date), r.time, r.place].filter(Boolean).join(' · ')) +
              '</p>'
            : '') +
          r.tasks
            .map(
              (t, i) =>
                '<label class="task-check"><input type="checkbox" data-done="' +
                i +
                '" ' +
                (t.done ? 'checked' : '') +
                '> ' +
                esc(t.text) +
                '</label>',
            )
            .join('') +
          '<div class="agenda-actions">' +
          controls +
          button('移除记录', 'data-remove="ask"', 'link-btn') +
          '</div></article>'
        );
      })
      .join('') +
    '</div>';
}
async function extract(target = targetId) {
  const text = currentText().trim();
  if (!text) {
    status('先输入一段对话。');
    return;
  }
  const request = ++generation;
  busy = true;
  disabledButtons();
  status();
  savedSource = '';
  editing = false;
  const local = propose(text, mode === 'demo' ? [] : records, base, target);
  try {
    if (model && !target && local.type !== 'choose' && !['update', 'cancel'].includes(local.type)) {
      const res = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, base }),
        signal: AbortSignal.timeout(35000),
      });
      if (!res.ok) throw Error();
      const result = await res.json();
      if (generation !== request) return;
      draft =
        result.type === 'create'
          ? { ...result, source: text }
          : { type: 'none', source: text, message: '这段对话还没有明确的行动。' };
    } else draft = local;
  } catch {
    if (generation === request) {
      draft = local;
      status('模型暂时不可用，已切换到本地规则。');
    }
  } finally {
    busy = false;
    disabledButtons();
    renderDraft();
    if (generation === request && matchMedia('(max-width:650px)').matches)
      document.querySelector('.draft-panel').scrollIntoView({ block: 'start' });
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.mode) {
    activate(b.dataset.mode);
    if (mode === 'demo') {
      base = isoDate();
      draft = propose(demoText(sample), [], base);
      renderDraft();
    }
    return;
  }
  if (b.dataset.sample) {
    generation++;
    sample = b.dataset.sample;
    targetId = '';
    base = isoDate();
    savedSource = '';
    draft = propose(demoText(sample), [], base);
    editing = false;
    renderInput();
    renderDraft();
    return;
  }
  if (b.id === 'extract') {
    extract();
    return;
  }
  if (b.id === 'manual') {
    draft = {
      type: 'create',
      kind: 'event',
      source: currentText().trim(),
      title: '',
      date: '',
      time: '',
      place: '',
      tasks: [],
    };
    editing = true;
    renderDraft();
    el('edit-title').focus();
    return;
  }
  if (b.dataset.choose) {
    targetId = b.dataset.choose;
    extract(targetId);
    return;
  }
  if (b.id === 'edit') {
    draft = collect();
    editing = !editing;
    renderDraft();
    return;
  }
  if (b.id === 'dismiss') {
    invalidate();
    notify('草稿已忽略');
    return;
  }
  if (b.id === 'save') {
    try {
      const value = collect(),
        latest = readRecords();
      if (!saveRecords(applyDraft(latest, value))) return;
      savedSource = value.source || 'manual';
      draft = null;
      targetId = '';
      editing = false;
      renderDraft();
      notify(
        value.type === 'cancel'
          ? '日程已取消，待办已按选择保留'
          : value.type === 'update'
            ? '安排已更新'
            : '已添加到我的安排',
      );
    } catch (err) {
      notify(err.message);
    }
    return;
  }
  const card = b.closest('[data-record]');
  if (!card) return;
  const r = records.find((item) => item.id === card.dataset.record);
  if (!r) return;
  if (b.dataset.follow) {
    base = isoDate();
    input =
      b.dataset.follow === 'move'
        ? '朋友：' + r.title + '改到明天' + (r.time === '20:00' ? '晚上八点半' : '晚上八点') + '。'
        : '朋友：' + r.title + '取消，其他事情下次再办。';
    activate('text');
    targetId = r.id;
    renderInput();
    extract(r.id);
    el('workspace').scrollIntoView({ block: 'start' });
  }
  if (b.dataset.remove === 'ask') {
    b.dataset.remove = 'yes';
    b.textContent = '确认移除';
    return;
  }
  if (b.dataset.remove === 'yes') {
    if (saveRecords(readRecords().filter((item) => item.id !== r.id))) {
      invalidate();
      notify('记录已移除');
    }
  }
});
el('saved').addEventListener('change', (e) => {
  if (!e.target.hasAttribute('data-done')) return;
  const id = e.target.closest('[data-record]').dataset.record,
    i = Number(e.target.dataset.done);
  const latest = readRecords(),
    task = latest.find((r) => r.id === id)?.tasks[i];
  if (task) {
    task.done = e.target.checked;
    saveRecords(latest);
  }
});
window.addEventListener('storage', (e) => {
  if (e.key === key) {
    records = readRecords();
    invalidate();
    renderSaved();
  }
});
el('today').textContent = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  weekday: 'long',
}).format(new Date());
renderInput();
renderDraft();
renderSaved();
if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname))
  fetch('/api/status')
    .then((r) => (r.ok ? r.json() : null))
    .then((v) => {
      if (v?.model) {
        model = true;
        el('engine-label').textContent = '本地服务 · 模型解析';
      }
    })
    .catch(() => {});
