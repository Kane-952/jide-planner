import test from 'node:test';
import assert from 'node:assert/strict';
import { openAgenda, changeRecord } from '../docs/agenda.js';
import { applyDraft, demoText, propose } from '../docs/engine.js';

const day = '2026-12-11';
const draft = propose(demoText('dinner'), [], day);
const create = (records) => applyDraft(records, draft, () => 'first');
function memoryStorage(raw) {
  return {
    raw,
    getItem() {
      return this.raw;
    },
    setItem(key, value) {
      this.raw = value;
    },
  };
}

test('new records contain the plan without the transcript and deduplicate reworded input', () => {
  const initial = create([]);
  assert.ok(!('source' in initial[0]));
  assert.equal(applyDraft(initial, { ...draft, source: '另一位同学转述同一安排' }), initial);
});

test('concurrent edits invalidate old change and cancellation drafts', async () => {
  const disk = memoryStorage(null);
  const a = openAgenda(() => disk),
    b = openAgenda(() => disk);
  await a.update(create);
  b.reload();
  const cancellation = propose('聚餐取消', b.records, day),
    move = propose('聚餐推迟半小时', a.records, day);
  await a.update((latest) => applyDraft(latest, move));
  await assert.rejects(
    b.update((latest) => applyDraft(latest, cancellation)),
    /已更改/,
  );
  b.reload();
  assert.equal(b.records[0].time, '19:30');
  assert.equal(b.records[0].active, true);
  const stale = a.records[0];
  await b.update((latest) =>
    changeRecord(latest, b.records[0], (r) => ({
      ...r,
      tasks: [{ text: '带上借的书', done: true }],
    })),
  );
  await assert.rejects(
    a.update((latest) => changeRecord(latest, stale, () => null)),
    /已更新/,
  );
});

test('legacy plans keep their existing tasks and can receive changes', async () => {
  const [record] = create([]);
  delete record.revision;
  delete record.demo;
  record.source = '原有记录';
  record.tasks[0].done = true;
  const disk = memoryStorage(JSON.stringify([record]));
  const a = openAgenda(() => disk);
  const d = propose('聚餐推迟一小时', a.records, day);
  await a.update((latest) => applyDraft(latest, d));
  assert.equal(a.records[0].time, '20:00');
  assert.equal(a.records[0].tasks[0].done, true);
});

test('blocked storage and damaged data permit a temporary session without overwriting the old data', async () => {
  const blocked = openAgenda(() => {
    throw Error('unavailable');
  });
  assert.equal(blocked.temporary, true);
  await blocked.update(create);
  assert.equal(blocked.records.length, 1);
  for (const raw of ['{', '{}', '[{"id":"1"}]']) {
    const disk = memoryStorage(raw);
    const a = openAgenda(() => disk);
    assert.equal(a.temporary, true);
    await a.update(create);
    assert.equal(disk.raw, raw);
  }
});

test('write failures never publish uncommitted changes in memory', async () => {
  const disk = memoryStorage(null);
  const a = openAgenda(() => disk);
  await a.update(create);
  disk.setItem = () => {
    throw Error('quota');
  };
  await assert.rejects(
    a.update(() => []),
    /保存失败/,
  );
  assert.equal(a.records.length, 1);
});

test('invalid input dates are rejected instead of rolling over into the next month', () => {
  assert.throws(() => applyDraft([], { ...draft, date: '2026-02-29' }), /日期/);
  assert.throws(() => applyDraft([], { ...draft, time: '25:00' }), /时间/);
});
