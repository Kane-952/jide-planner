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
  if (/^零[一二三四五六七八九]$/.test(text)) return digits.indexOf(text[1]);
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
    /(?<![\d:：])(?:(\d{4})[-年/])?(\d{1,2})[月/-](\d{1,2})(?![\d:：])(?:日|号)?|大后天|后天|明天|明早|明晚|今天|今晚|今早|(?:(下下|下|本|这)?(?:周|星期|礼拜))([一二三四五六日天末])/g;
  let value = '';
  for (const m of line.matchAll(pattern)) {
    if (m[2]) {
      const nextYear = line.slice(0, m.index).trimEnd().endsWith('明年');
      const year = m[1] ? Number(m[1]) : Number(base.slice(0, 4)) + Number(nextYear),
        month = Number(m[2]),
        day = Number(m[3]);
      const d = new Date(year, month - 1, day, 12);
      if (d.getMonth() !== month - 1 || d.getDate() !== day) return null;
      value = isoDate(d);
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
const clockPattern =
  /(?<!\d)(\d{1,2})\s*[:：]\s*(\d{2})(?!\d)|([零一二三四五六七八九十两\d]{1,3})[点时](半|一刻|三刻|[零一二三四五六七八九十两\d]{1,3}分|[零一二三四五六七八九十两\d]{2,3}|十)?/g;
const clock = (h, m) => String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
function readTime(line, previous = '', times) {
  // Remove weekday numerals before reading adjacent hours, e.g. 周六六点半.
  line = line.replace(/(?:星期|周|礼拜)[一二三四五六日天]/g, ' ');
  let value = '',
    start = 0;
  for (const m of line.matchAll(clockPattern)) {
    const separator = line.slice(start, m.index);
    const period = separator.match(/下午|傍晚|晚|上午|早|凌晨|中午/g)?.at(-1);
    start = m.index + m[0].length;
    // A range describes one appointment. The agenda stores its starting time.
    if (value && /^\s*(?:-|–|—|至|到|~|～)\s*(?:上午|下午|晚上)?\s*$/.test(separator)) continue;
    let hour = number(m[1] || m[3]);
    const tail = m[2] || m[4] || '0';
    const minute = { 半: 30, 一刻: 15, 三刻: 45 }[tail] ?? number(tail.replace('分', ''));
    const prior = value || previous;
    // Explicit 24-hour numbers such as 08:30 override a previous evening slot.
    const inheritEvening =
      !period && !m[1]?.startsWith('0') && prior && Number(prior.slice(0, 2)) >= 12;
    if (hour < 12 && (/晚|下午/.test(period) || (period === '中午' && hour <= 5) || inheritEvening))
      hour += 12;
    if (hour === 12 && period === '凌晨') hour = 0;
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
    value = clock(hour, minute);
    times?.push(value);
  }
  return value;
}

function shiftTime(text, event) {
  const m = text.match(
    /(提前|推迟|延后|延迟)\s*(半|[一二三四五六七八九十两\d]+)\s*(?:个)?(小时|分钟|分|天)/,
  );
  if (!m || !event?.time) return null;
  const unit = { 小时: 60, 分钟: 1, 分: 1, 天: 1440 }[m[3]];
  const duration = (m[2] === '半' ? 0.5 : number(m[2])) * unit;
  if (!Number.isInteger(duration) || duration <= 0 || duration > 365 * 1440) return null;
  const [hours, minutes] = event.time.split(':').map(Number);
  const total = hours * 60 + minutes + (m[1] === '提前' ? -duration : duration);
  const days = Math.floor(total / 1440);
  if (days && !event.date) return null;
  const rest = total - days * 1440;
  return {
    date: days ? offset(event.date, days) : event.date,
    time: clock(Math.floor(rest / 60), rest % 60),
  };
}
const themes = [
  [/吃饭|约饭|聚餐|晚饭|午饭|火锅|餐厅|饭局|饭改天/, '朋友聚餐'],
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
  const places = line.matchAll(
    /(?:地点(?:换到|改到|改在|在|是|为|：|:)?|改在|改到|换到|约在|还是在|(?<![现正])在)\s*([^，,。！？?！\n]{2,24})/g,
  );
  const place = [...places]
    .at(-1)?.[1]
    ?.replace(/(?:碰面|集合|见面|见|吃饭|开会|打球).*$/, '')
    .trim();
  if (
    place &&
    !readTime(place) &&
    !/^(?:今天|明天|后天|大后天|明早|明晚|今早|今晚|(?:下下|下|本|这)?(?:周|星期|礼拜)|上午|下午|晚上|\d+[月/-])/.test(
      place,
    )
  )
    return place;
  return (
    line.match(/(?:东|南|西|北|正|大)门(?:那家)?(?=店|吃饭|见|碰面|集合|[，。？！]|$)/)?.[0] || ''
  );
}
const agreed = /^(?:行|可以|好|没问题|确定|收到|有的|没错|嗯|放心)/;
const leadingClock = new RegExp('^(?:' + clockPattern.source + ')');
const taskStart =
  /^(?:买|带|准备|还书|订位|订座|取快递|拿快递|提交|交材料|打印|取票|预约|发给|寄出|缴费)/;
const leadingDate =
  /^(?:大后天|后天|明天|明早|明晚|今天|今晚|今早|(?:下下|下|本|这)?(?:周|星期|礼拜)[一二三四五六日天末])?(?:上午|中午|下午|晚上|早上|傍晚|凌晨)?/;
function myTasks(rows) {
  const result = [];
  for (const [index, row] of rows.entries()) {
    const reply = rows[index + 1];
    const accepted = reply?.mine && agreed.test(reply.body);
    for (let clause of row.body.split(/[，,。；！!？?\n]/)) {
      clause = clause.trim().replace(leadingDate, '').replace(leadingClock, '').trim();
      if (row.other && /[？?]/.test(row.body) && !accepted) continue;
      if (row.other && !/^(?:请你|麻烦你|你|记得)/.test(clause)) continue;
      if (!row.other && /^你/.test(clause)) continue;
      clause = clause
        .replace(/^(?:好的?|可以|记得|麻烦你|请你|提醒我|你(?:来|负责)?)/, '')
        .replace(/^(?:我(?:会|来|要|负责|顺便|顺路)?|帮我)/, '')
        .replace(/(?:可以吗|好吗|行吗|可以么|吗|吧)$/, '')
        .trim();
      if (/^(?:把.*书带给你|带上次借的书)/.test(clause)) clause = '带上借的书';
      if (
        taskStart.test(clause) &&
        clause.length >= 2 &&
        clause.length < 60 &&
        !/不用|别买|下次|改天|已经|好了|买了|带了/.test(clause)
      )
        result.push(clause);
    }
  }
  return [...new Set(result)];
}
export function propose(text, records = [], base = isoDate(), targetId = '') {
  const source = text.trim();
  if (!source) return { type: 'none', message: '先输入一段对话。' };
  const clarify = (message) => ({ type: 'none', blocked: true, source, message });
  const rows = source
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(
        /^(?!(?:时间|地点|地址|日期|主题)\s*[:：])([^：:\d，,。！？?！]{1,14})[：:]\s*(.+)$/,
      );
      const mine = !!m && /^(?:我|你|自己|本人)$/.test(m[1].trim());
      return { body: (m ? m[2] : line).trim(), mine, other: !!m && !mine };
    });
  const spoken = rows.map((r) => r.body).join('\n');
  const topics = themes.filter(([pattern]) => pattern.test(spoken)).map(([, title]) => title);
  const theme = topics[0] || '';
  const changes =
    /改到|改成|改在|换到|推迟|提前|延后|延迟|改(?:周|下周|明|后|[零一二三四五六七八九十两\d])/;
  const changing = changes.test(spoken);
  const cancelPhrase =
    /取消|不去了|不聚了|不开会了|不打球了|不吃饭了|不见面了|改天吧|改天再约|下次再约/;
  const cancelRow = rows.findLastIndex((r) => cancelPhrase.test(r.body));
  const cancelling =
    cancelRow >= 0 &&
    !/(?:不|别|不要|不用|无需|没有|没|不能|不会|不必|不打算)取消|照常|照旧|如期/.test(spoken);
  if (cancelRow >= 0 && !cancelling && !changing)
    return clarify('原安排暂时保留。要调整时间，请写明新的日期或时间。');
  if (
    cancelling &&
    /[?？]|要不要|是否|取消吗|取消么|如果|要是/.test(rows[cancelRow].body) &&
    !rows.slice(cancelRow + 1).some((r) => agreed.test(r.body))
  )
    return clarify('还没确定是否取消。确认后再更新原安排。');
  if (/改天(?:再)?(?:一起|去|吃饭|见|聊)/.test(spoken) && !changing)
    return clarify('这还是一个提议。等时间敲定再记录。');
  const extraErrand =
    topics.length === 2 &&
    topics[1] === '顺路采购' &&
    [...spoken.matchAll(clockPattern)].length <= 1;
  if (topics.length > 1 && !extraErrand)
    return clarify('对话中有多件事，请一次整理一项，分别确认时间和待办。');
  const active = records.filter((r) => r.active && r.kind === 'event');
  const matching = active.filter(
    (r) => (theme && titleFor(r.title) === theme) || (r.title && spoken.includes(r.title)),
  );
  // A full conversation can include an initial proposal and a later correction.
  const firstPart = spoken.split(changes, 1)[0];
  const selfContained =
    changing && !matching.length && readTime(firstPart) && readDate(firstPart, base);
  const isFollow = Boolean(targetId) || cancelling || (changing && !selfContained);
  let target = null;
  if (isFollow) {
    const originDate = readDate(cancelling ? rows[cancelRow].body : firstPart, base);
    if (originDate === null) return clarify('消息里的日期无效，请核对后再试。');
    let candidates = theme || matching.length ? matching : active;
    if (originDate) candidates = candidates.filter((r) => r.date === originDate);
    const options = targetId ? candidates.filter((r) => r.id === targetId) : candidates;
    if (!options.length) return clarify('没有找到对应的日程。请核对原安排，或先添加这件事。');
    if (options.length > 1 || (options.length === 1 && !targetId && !matching.length))
      return { type: 'choose', source, options: options.map((r) => r.id), base };
    target = options[0];
  }
  let date = target?.date || '',
    time = target?.time || '',
    place = target?.place || '';
  const times = [];
  for (const row of rows) {
    const day = readDate(row.body, base),
      nextTime = readTime(row.body, time, times);
    if (day === null || nextTime === null) return clarify('消息里的日期或时间无效，请核对后再试。');
    date = day || date;
    time = nextTime || time;
    place = parsePlace(row.body) || place;
  }
  const tasks = myTasks(rows);
  if (cancelling && target)
    return {
      type: 'cancel',
      target: target.id,
      revision: target.revision ?? 0,
      source,
      title: target.title,
      tasks: target.tasks.filter((t) => !t.done).map((t) => t.text),
    };
  if (target) {
    if (/(?:提前|推迟|延后|延迟)\s*(?:半|[一二三四五六七八九十两\d]+)/.test(spoken)) {
      const shifted = shiftTime(spoken, target);
      if (!shifted) return clarify('请写明新的日期和时间，再更新这项安排。');
      ({ date, time } = shifted);
    }
    if (date === target.date && time === target.time && place === target.place && !tasks.length)
      return clarify('没有识别到具体变化。请写明新的时间或地点。');
    return {
      type: 'update',
      target: target.id,
      revision: target.revision ?? 0,
      source,
      title: target.title,
      kind: target.kind,
      date,
      time,
      place,
      tasks: [...new Set([...target.tasks.map((t) => t.text), ...tasks])],
    };
  }
  const action =
    theme ||
    place ||
    time ||
    /约|见面|集合|报名|办理|出发|出门|到店|考试|签到|上课|上班|放假|体检|接人|去|提醒/.test(spoken);
  if (!tasks.length && (!action || (!date && !time)))
    return {
      type: 'none',
      source,
      message: '这段话还没有明确的安排。等时间敲定，或手动记一件事。',
    };
  const tentative = /[？?]|要不要|要不/.test(spoken) && !rows.some((r) => agreed.test(r.body));
  const kind = !date && !time && tasks.length ? 'tasks' : 'event';
  const fallback = spoken.split(/[，。\n]/).find((s) => s.length > 2) || '新安排';
  return {
    type: 'create',
    kind,
    title: theme || (kind === 'tasks' ? tasks[0] : fallback.slice(0, 26)),
    previousTime: changing && times[0] !== time ? times[0] : '',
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
  const original = draft.type === 'create' ? null : records.find((x) => x.id === draft.target);
  if (
    draft.type !== 'create' &&
    (!original?.active || (draft.revision ?? 0) !== (original.revision ?? 0))
  )
    throw Error('原安排已更改，请重新打开后核对。');
  if (draft.type === 'cancel') {
    if (original.kind !== 'event') throw Error('请选择要取消的日程。');
    const tasks = original.tasks.filter((t) => t.done || draft.tasks.includes(t.text));
    return records.map((r) =>
      r === original ? { ...r, active: false, tasks, revision: (r.revision ?? 0) + 1 } : r,
    );
  }
  const title = draft.title.trim();
  if (!title) throw Error('请为安排填写名称。');
  if (draft.date && !validDate(draft.date)) throw Error('请核对日期。');
  if (draft.time && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(draft.time)) throw Error('请核对时间。');
  const tasks = [...new Set(draft.tasks.map((t) => t.trim()).filter(Boolean))].map(
    (text) => original?.tasks.find((t) => t.text === text) || { text, done: false },
  );
  if (draft.kind === 'tasks' && !tasks.length) throw Error('请至少保留一项待办。');
  const fields = {
    title,
    kind: draft.kind,
    date: draft.date,
    time: draft.time,
    place: draft.place.trim(),
    tasks,
    active: true,
    revision: (original?.revision ?? 0) + 1,
    demo: original?.demo ?? Boolean(draft.demo),
  };
  if (original) return records.map((r) => (r === original ? { ...r, ...fields } : r));
  const same = records.find(
    (r) =>
      r.active &&
      r.kind === fields.kind &&
      r.title === title &&
      r.date === draft.date &&
      r.time === draft.time &&
      r.place === fields.place &&
      r.tasks.length === tasks.length &&
      r.tasks.every((t, i) => t.text === tasks[i].text),
  );
  return same ? records : [...records, { id: makeId(), ...fields }];
}

export function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T12:00:00');
  return !Number.isNaN(date.getTime()) && isoDate(date) === value;
}
