import { validDate } from './engine.js?v=1.1';

export const storageKey = 'jide.agenda.v1';

function isRecord(record) {
  return (
    record &&
    ['event', 'tasks'].includes(record.kind) &&
    ['id', 'title', 'time', 'date', 'place'].every((field) => typeof record[field] === 'string') &&
    typeof record.active === 'boolean' &&
    (!record.date || validDate(record.date)) &&
    (record.revision === undefined || Number.isSafeInteger(record.revision)) &&
    Array.isArray(record.tasks) &&
    record.tasks.every((t) => typeof t?.text === 'string' && typeof t.done === 'boolean')
  );
}

export function openAgenda(getStorage = () => window.localStorage) {
  let storage,
    records = [];
  function read() {
    if (!storage) return records;
    const value = storage.getItem(storageKey);
    if (value === null) return [];
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed) || !parsed.every(isRecord)) throw Error('无法读取已有安排。');
    return parsed;
  }
  try {
    storage = getStorage();
    records = read();
  } catch {
    // Do not replace unreadable saved data with an empty agenda.
    storage = null;
  }
  const agenda = {
    get temporary() {
      return !storage;
    },
    get records() {
      return records;
    },
    reload() {
      records = read();
    },
    async update(change) {
      const write = () => {
        const latest = read();
        const next = change(latest);
        if (storage && next !== latest) {
          try {
            storage.setItem(storageKey, JSON.stringify(next));
          } catch {
            throw Error('保存失败，请检查浏览器存储空间后重试。');
          }
        }
        records = next;
        return next !== latest;
      };
      if (storage && globalThis.window?.navigator.locks)
        return window.navigator.locks.request(storageKey, write);
      return write();
    },
  };
  return agenda;
}

export function changeRecord(records, snapshot, change) {
  const index = records.findIndex((r) => r.id === snapshot.id);
  const current = records[index];
  if (!current || current.revision !== snapshot.revision)
    throw Error('这项安排已更新，请核对后重试。');
  const next = records.slice();
  const revised = change(current);
  if (revised) next[index] = { ...revised, revision: (current.revision ?? 0) + 1 };
  else next.splice(index, 1);
  return next;
}
