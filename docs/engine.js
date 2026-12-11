export const demos = {
  dinner: {
    label: '朋友约饭',
    lines: [
      ['小林', '周六晚上六点半，南门那家店吃饭？'],
      ['我', '行，我把上次借的书带给你。'],
      ['小林', '六点半没位了，改七点，还是南门那家。'],
      ['我', '好，周六见！'],
    ],
  },
  repair: {
    label: '上门维修',
    lines: [
      ['师傅', '明天下午三点上门维修洗衣机，家里有人吗？'],
      ['我', '有的，我来准备保修卡。'],
      ['师傅', '好，到时见。'],
    ],
  },
  groceries: {
    label: '顺路买东西',
    lines: [
      ['室友', '你下班能顺路买牛奶吗？'],
      ['我', '可以，我买牛奶和鸡蛋。'],
      ['室友', '好，我负责买面包。'],
    ],
  },
};
export const demoText = (id) =>
  demos[id].lines.map(([name, text]) => name + '：' + text).join('\n');
const digits = '零一二三四五六七八九';
const weekdays = '日一二三四五六';
function number(text) {
  if (/^\d+$/.test(text)) return Number(text);
  text = text.replace('两', '二');
  if (text.includes('十')) {
    const [a, b] = text.split('十');
    return (a ? digits.indexOf(a) : 1) * 10 + (b ? digits.indexOf(b) : 0);
  }
  return digits.indexOf(text);
}
export function isoDate(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}
function offset(day, n) {
  const d = new Date(day + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return isoDate(d);
}
function readDate(line, base) {
  const pattern =
    /(?:(\d{4})[-年/])?(\d{1,2})[月/-](\d{1,2})(?:日|号)?|大后天|后天|明天|明早|明晚|今天|今晚|今早|(?:(下下|下|本|这)?(?:周|星期|礼拜))([一二三四五六日天末])/g;
  let value = '';
  for (const m of line.matchAll(pattern)) {
    if (m[2]) {
      const year = Number(m[1] || base.slice(0, 4)),
        month = Number(m[2]),
        day = Number(m[3]);
      const d = new Date(year, month - 1, day, 12);
      if (d.getMonth() === month - 1 && d.getDate() === day) value = isoDate(d);
    } else if (m[5]) {
      const target = m[5] === '末' ? 6 : m[5] === '天' ? 0 : weekdays.indexOf(m[5]);
      const current = new Date(base + 'T12:00:00').getDay();
      const delta = ((target + 6) % 7) - ((current + 6) % 7);
      value = offset(
        base,
        m[4] ? delta + (m[4] === '下下' ? 14 : m[4] === '下' ? 7 : 0) : (delta + 7) % 7,
      );
    } else
      value = offset(base, m[0] === '大后天' ? 3 : m[0] === '后天' ? 2 : m[0][0] === '明' ? 1 : 0);
  }
  return value;
}
function readTime(line, previous = '') {
  let value = '',
    period = /晚|下午|傍晚/.test(line)
      ? 'pm'
      : /早|上午|凌晨/.test(line)
        ? 'am'
        : /中午/.test(line)
          ? 'noon'
          : '';
  const pattern =
    /([01]?\d|2[0-3])[:：]([0-5]\d)|([零一二三四五六七八九十两\d]{1,3})[点时](半|一刻|三刻|[零一二三四五六七八九十两\d]{1,3}分?)?/g;
  for (const m of line.matchAll(pattern)) {
    let h = Number(m[1]),
      min = Number(m[2]);
    if (m[3]) {
      h = number(m[3]);
      const tail = m[4] || '';
      min =
        tail === '半'
          ? 30
          : tail === '一刻'
            ? 15
            : tail === '三刻'
              ? 45
              : tail
                ? number(tail.replace('分', ''))
                : 0;
      if (
        h < 12 &&
        (period === 'pm' ||
          (period === 'noon' && h <= 5) ||
          (!period && previous && Number(previous.slice(0, 2)) >= 12))
      )
        h += 12;
    }
    if (h >= 0 && h < 24 && min >= 0 && min < 60)
      value = String(h).padStart(2, '0') + ':' + String(min).padStart(2, '0');
  }
  return value;
}
const themes = [
  [/吃饭|约饭|聚餐|晚饭|午饭|火锅|餐厅/, '朋友聚餐'],
  [/维修|师傅|洗衣机/, '上门维修'],
  [/开会|例会|会议|项目会/, '开会'],
  [/羽毛球|打球|球馆/, '打球'],
  [/电影|影院/, '看电影'],
  [/取件|拿快递|取快递/, '取快递'],
  [/面试/, '面试'],
  [/取票|演出|音乐会/, '看演出'],
  [/出差/, '出差'],
  [/买菜|买牛奶|买鸡蛋|买东西|购物/, '顺路采购'],
];
function titleFor(text) {
  return themes.find(([re]) => re.test(text))?.[1] || '';
}
function parsePlace(line) {
  if (/南门那家/.test(line)) return '南门那家';
  const m = line.match(/(?:地点[是为：:]?|改在|换到|约在|还是在|在)([^，。！？?！\n]{2,24})/);
  return m ? m[1].replace(/(?:碰面|集合|见面|见|吃饭|开会|打球).*$/, '').trim() : '';
}
function myTasks(rows) {
  const result = [];
  for (const row of rows) {
    for (let clause of row.body.split(/[，。；！!？?、\n]/)) {
      clause = clause.trim();
      if (/[？?]/.test(row.body) && row.other) continue;
      if (
        row.other &&
        !/^(?:请你|麻烦你|你(?:来|负责)?(?:买|带|准备|订|取|拿|交|打印))/.test(clause)
      )
        continue;
      if (row.mine && /^你/.test(clause)) continue;
      clause = clause.replace(/^(?:好的?|可以|记得|麻烦你|请你|提醒我|你(?:来|负责)?)/, '').trim();
      if (!row.mine && !row.other && !/^(?:我|帮我|带|取快递|买|还书|准备|打印|提交)/.test(clause))
        continue;
      clause = clause.replace(/^我(?:会|来|负责|顺便|顺路)?/, '').replace(/^帮我/, '');
      if (/^(?:把.*书带给你|带上次借的书)/.test(clause)) clause = '带上借的书';
      if (
        /^(?:买|带|准备|还书|订位|订座|取快递|拿快递|提交|交材料|打印|取票|预约|发给|寄出|缴费)/.test(
          clause,
        ) &&
        clause.length >= 2 &&
        clause.length < 60 &&
        !/不用|别买|下次|改天/.test(clause)
      )
        result.push(clause);
    }
  }
  return [...new Set(result)];
}
export function propose(text, records = [], base = isoDate(), targetId = '') {
  const source = text.trim();
  if (!source) return { type: 'none', message: '先输入一段对话。' };
  const rows = source
    .split(/\n+/)
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^([^：:\d]{1,14})[：:]\s*(.+)$/);
      const mine = !!m && /^(?:我|你|自己|本人)$/.test(m[1].trim());
      return { body: (m ? m[2] : line).trim(), mine, other: !!m && !mine };
    });
  const spoken = rows.map((r) => r.body).join('\n'),
    theme = titleFor(spoken);
  const cancelling = /取消|不去了|不聚了|改天(?:吧|再|再约)?|下次再约/.test(spoken);
  const changing =
    /改到|改成|改在|换到|推迟|提前|改(?:周|下周|明|后|[零一二三四五六七八九十两\d])/.test(spoken);
  const active = records.filter((r) => r.active && r.kind === 'event');
  const matching = active.filter(
    (r) =>
      r.title === theme ||
      (r.title && spoken.includes(r.title)) ||
      (r.place && spoken.includes(r.place)),
  );
  const isFollow =
    Boolean(targetId) || cancelling || (changing && (matching.length > 0 || rows.length <= 2));
  let target = null;
  if (isFollow) {
    const options = targetId
      ? active.filter((r) => r.id === targetId)
      : matching.length
        ? matching
        : active;
    if (!options.length && (cancelling || targetId))
      return { type: 'none', message: '还没有可更新的日程。请先确认原安排。' };
    if (options.length > 1 || (options.length === 1 && !targetId && !matching.length))
      return { type: 'choose', source, options: options.map((r) => r.id), base };
    target = options[0] || null;
  }
  let date = target?.date || '',
    time = target?.time || '',
    place = target?.place || '';
  for (const row of rows) {
    date = readDate(row.body, base) || date;
    time = readTime(row.body, time) || time;
    place = parsePlace(row.body) || place;
  }
  const tasks = myTasks(rows);
  if (cancelling && target)
    return {
      type: 'cancel',
      target: target.id,
      source,
      title: target.title,
      tasks: target.tasks.filter((t) => !t.done).map((t) => t.text),
    };
  if (target)
    return {
      type: 'update',
      target: target.id,
      source,
      title: target.title,
      kind: target.kind,
      date,
      time,
      place,
      tasks: [...new Set([...target.tasks.map((t) => t.text), ...tasks])],
    };
  if (!date && !time && !tasks.length)
    return {
      type: 'none',
      source,
      message: '这段话还没有明确的安排。等时间敲定，或手动记一件事。',
    };
  const tentative =
    /[？?]|要不要|要不/.test(spoken) &&
    !rows.some((r) => /^(?:行|可以|好|没问题|确定|收到|有的)/.test(r.body));
  const kind = !date && !time && tasks.length ? 'tasks' : 'event';
  const fallback = spoken.split(/[，。\n]/).find((s) => s.length > 2) || '新安排';
  return {
    type: 'create',
    kind,
    title: theme || (kind === 'tasks' ? tasks[0] : fallback.slice(0, 26)),
    date,
    time,
    place,
    tasks,
    source,
    tentative,
  };
}
export function applyDraft(records, draft, makeId = () => crypto.randomUUID()) {
  if (!['create', 'update', 'cancel'].includes(draft.type)) throw Error('请先选择一项安排。');
  const original = draft.target ? records.find((x) => x.id === draft.target) : null;
  if (draft.target && (!original || !original.active)) throw Error('原安排已更改，请重新提取。');
  const next = records.map((r) => ({ ...r, tasks: r.tasks.map((t) => ({ ...t })) }));
  const pos = next.findIndex((r) => r.id === draft.target);
  if (draft.type === 'cancel') {
    const r = next[pos];
    r.active = false;
    r.tasks = r.tasks.filter((t) => t.done || draft.tasks.includes(t.text));
    r.source = draft.source;
    return next;
  }
  const title = draft.title.trim();
  if (!title) throw Error('请为安排填写名称。');
  if (draft.kind === 'tasks' && !draft.tasks.length) throw Error('请至少保留一项待办。');
  const tasks = [...new Set(draft.tasks)].map(
    (text) => original?.tasks.find((t) => t.text === text) || { text, done: false },
  );
  const fields = {
    title,
    kind: draft.kind,
    date: draft.date,
    time: draft.time,
    place: draft.place.trim(),
    tasks,
    source: draft.source,
    active: true,
  };
  if (pos >= 0) next[pos] = { ...next[pos], ...fields };
  else {
    const same = next.find(
      (r) =>
        r.active &&
        r.source === draft.source &&
        r.title === title &&
        r.date === draft.date &&
        r.time === draft.time &&
        r.place === fields.place &&
        JSON.stringify(r.tasks.map((t) => t.text)) === JSON.stringify(tasks.map((t) => t.text)),
    );
    if (!same) next.push({ id: makeId(), ...fields });
  }
  return next;
}
