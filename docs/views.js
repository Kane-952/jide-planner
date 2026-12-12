import { isoDate } from './engine.js?v=1.1';

export const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

function fmtDate(value) {
  if (!value) return '日期待定';
  const year = value.slice(0, 4) === isoDate().slice(0, 4) ? undefined : 'numeric';
  return new Intl.DateTimeFormat('zh-CN', {
    year,
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  }).format(new Date(value + 'T12:00:00'));
}

function whenWhere(record) {
  const date = record.date || record.kind === 'event' ? fmtDate(record.date) : '';
  return esc([date, record.time, record.place].filter(Boolean).join(' · '));
}

function editFields(d) {
  return `<div class="fields">
    <label class="wide">名称<input id="edit-title" maxlength="100" value="${esc(d.title)}"></label>
    <label>日期<input id="edit-date" type="date" value="${esc(d.date)}"></label>
    <label>时间<input id="edit-time" type="time" value="${esc(d.time)}"></label>
    <label class="wide">地点<input id="edit-place" maxlength="100" value="${esc(d.place)}"></label>
    <label class="wide">我的待办（每行一项）<textarea id="edit-tasks">${esc(d.tasks.join('\n'))}</textarea></label>
  </div>`;
}

function timing(d) {
  if (d.kind === 'tasks' && !d.date && !d.time && !d.place) return '';
  return `<div class="schedule-meta">
    <p><span>时间</span><b>${esc(fmtDate(d.date))}</b>${d.previousTime && d.previousTime !== d.time && d.time ? `<del aria-label="原定时间">${esc(d.previousTime)}</del>` : ''}${d.time ? `<strong>${esc(d.time)}</strong>` : ''}</p>
    ${d.place ? `<p><span>地点</span><b>${esc(d.place)}</b></p>` : ''}
  </div>`;
}
function changes(d, old) {
  if (d.type === 'cancel') return '<p class="change">日程将取消，勾选的待办会继续保留。</p>';
  if (d.type !== 'update' || !old) return '';
  const fields = { date: '日期', time: '时间', place: '地点', title: '名称' };
  const diffs = Object.keys(fields)
    .filter((k) => old[k] !== d[k])
    .map(
      (k) =>
        `${fields[k]}由 <del>${esc(old[k] || '待定')}</del> 改为 <b>${esc(d[k] || '待定')}</b>`,
    );
  return diffs.length ? `<div class="change">${diffs.join('<br>')}</div>` : '';
}
function draftTasks(d) {
  if (!d.tasks.length) return '';
  const label = d.type === 'cancel' ? '取消后保留' : '一起保存的待办';
  return `<fieldset class="task-group"><legend>${label}</legend>
    ${d.tasks.map((text, i) => `<label class="task-check"><input type="checkbox" data-task-index="${i}" checked> ${esc(text)}</label>`).join('')}
  </fieldset>`;
}

export function draftView(d, records, editing, confirmation) {
  if (!d || d.type === 'none') {
    const title = confirmation || d?.message || '等待提取安排';
    let action = '';
    if (confirmation) action = '<a class="minor" href="#agenda">查看我的安排</a>';
    else if (d) action = '<button class="minor" id="manual">手动整理</button>';
    else action = '<span>输入对话后，点击「提取安排」。</span>';
    return `<div class="empty draft-empty"><span class="empty-symbol" aria-hidden="true">${confirmation ? '✓' : '☷'}</span>
      <strong>${esc(title)}</strong>${action}</div>`;
  }
  if (d.type === 'choose') {
    const options = records.filter((r) => d.options.includes(r.id));
    return `<div class="draft-content"><h3>想更新哪项安排？</h3>
      ${options
        .map(
          (r) => `<button data-choose="${esc(r.id)}" class="minor choice">
      <strong>${esc(r.title)}</strong><br>${whenWhere(r)}</button>`,
        )
        .join('')}
      <button class="link-btn" id="dismiss">忽略草稿</button></div>`;
  }
  const old = records.find((r) => r.id === d.target);
  const cancelling = d.type === 'cancel';
  const tag = cancelling
    ? '取消日程'
    : d.type === 'update'
      ? '修改安排'
      : d.tentative
        ? '提议 · 待敲定'
        : d.kind === 'tasks'
          ? '待办清单'
          : '日程';
  const saveText = cancelling ? '确认取消' : d.type === 'update' ? '确认更新' : '确认添加';
  const edit = cancelling
    ? ''
    : `<button class="link-btn" id="edit">${editing ? '预览修改' : '编辑草稿'}</button>`;
  const source = d.source
    ? `<details class="detail" ${d.simulated ? 'open' : ''}><summary>${d.simulated ? '后续消息' : '查看对话原文'}</summary><p>${esc(d.source)}</p></details>`
    : '';
  const content = editing
    ? editFields(d)
    : `<h3>${esc(d.title)}</h3>
    ${timing(cancelling && old ? old : d)}${changes(d, old)}${draftTasks(d)}`;
  return `<div class="draft-content"><div class="draft-head"><span class="tag">${tag}</span>${edit}</div>
    ${content}${source}</div>
    <div class="draft-actions"><button class="link-btn" id="dismiss">${old ? '放弃变更' : '忽略草稿'}</button>
    <button class="primary" id="save">${saveText}</button></div>`;
}

function recordActions(r) {
  const actions = [];
  if (r.active) {
    if (r.demo && r.kind === 'event')
      actions.push('<button class="minor" data-action="move">试试改期</button>');
    actions.push('<button class="minor" data-action="edit">编辑安排</button>');
    if (r.kind === 'event') {
      if (r.date) actions.push('<button class="minor" data-action="export">导出日历</button>');
      actions.push(
        `<button class="minor" data-action="cancel">${r.demo ? '试试取消' : '取消日程'}</button>`,
      );
    }
  }
  actions.push('<button class="link-btn remove" data-action="remove">移除记录</button>');
  return actions.join('');
}

export function agendaView(records) {
  if (!records.length)
    return '<div class="empty"><strong>还没有确认的安排</strong><span>确认一张草稿，日程和待办会出现在这里。</span></div>';
  const ordered = [...records]
    .reverse()
    .sort(
      (a, b) =>
        Number(b.active) - Number(a.active) ||
        ((a.date || '9999') + a.time).localeCompare((b.date || '9999') + b.time),
    );
  return `<div class="agenda-list">${ordered
    .map((r) => {
      const meta = whenWhere(r);
      const status = !r.active ? '已取消' : r.kind === 'tasks' ? '待办清单' : '已确认';
      const tasks = r.tasks
        .map(
          (task, i) =>
            `<label class="task-check"><input type="checkbox" data-done="${i}" ${task.done ? 'checked' : ''}> ${esc(task.text)}</label>`,
        )
        .join('');
      return `<article class="saved-card" data-record="${esc(r.id)}" tabindex="-1">
      <div class="agenda-head"><h3>${esc(r.title)}</h3><span class="tag">${status}</span></div>
      ${meta ? `<p class="agenda-data">${meta}</p>` : ''}
      ${tasks}<div class="agenda-actions">${recordActions(r)}</div></article>`;
    })
    .join('')}</div>`;
}
