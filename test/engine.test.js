import test from 'node:test';
import assert from 'node:assert/strict';
import { demoText, propose, applyDraft } from '../docs/engine.js';
const date = '2026-12-11';
const parse = (text, records = [], id = '') => propose(text, records, date, id);
const dinner = parse(demoText('dinner'));
const first = () => applyDraft([], dinner, () => 'dinner');
test('the final agreed evening time supersedes the rejected slot', () => {
  assert.deepEqual(
    [dinner.date, dinner.time, dinner.place, dinner.tasks],
    ['2026-12-12', '19:00', '南门那家', ['带上借的书']],
  );
});
test('repairs and shopping use the speaker’s own commitments', () => {
  const repair = parse(demoText('repair')),
    shopping = parse(demoText('groceries'));
  assert.deepEqual(
    [repair.date, repair.time, repair.tasks],
    ['2026-12-12', '15:00', ['准备保修卡']],
  );
  assert.equal(shopping.kind, 'tasks');
  assert.deepEqual(shopping.tasks, ['买牛奶和鸡蛋']);
});
test('unconfirmed suggestions and casual text are handled separately', () => {
  assert.equal(parse('朋友：周六晚上七点聚餐？').tentative, true);
  assert.equal(parse('回头一起吃饭').type, 'none');
});
test('role assignment ignores the other person’s own commitment', () => {
  assert.deepEqual(parse('朋友：明天下午三点聚餐，我来订位，你带蛋糕。').tasks, ['带蛋糕']);
});
test('edited event and its completed tasks preserve identity', () => {
  const saved = first();
  saved[0].tasks[0].done = true;
  const edit = parse('聚餐改到下周二晚上八点', saved);
  const changed = applyDraft(saved, edit);
  assert.deepEqual(
    [changed.length, changed[0].id, changed[0].date, changed[0].time, changed[0].tasks[0].done],
    [1, 'dinner', '2026-12-15', '20:00', true],
  );
  assert.equal(saved[0].time, '19:00');
});
test('ambiguous events require selection, even when a follow-up has no topic', () => {
  const two = applyDraft(first(), parse(demoText('repair')), () => 'repair');
  const proposal = parse('改到明天晚上九点', two);
  assert.equal(proposal.type, 'choose');
  assert.equal(proposal.options.length, 2);
  assert.equal(parse(proposal.source, two, 'repair').target, 'repair');
});
test('cancellation keeps checked tasks open and supports discarding them', () => {
  const saved = first(),
    cancel = parse('聚餐取消，还书下次再说。', saved);
  const kept = applyDraft(saved, cancel)[0];
  assert.equal(kept.active, false);
  assert.equal(kept.tasks[0].done, false);
  assert.equal(applyDraft(saved, { ...cancel, tasks: [] })[0].tasks.length, 0);
});
test('duplicate confirmations and stale cancellations cannot add a second event', () => {
  const saved = applyDraft(first(), dinner);
  assert.equal(saved.length, 1);
  const cancel = parse('聚餐取消', saved);
  assert.throws(() => applyDraft(applyDraft(saved, cancel), cancel));
});
test('reference dates drive relative dates across month and year boundaries', () => {
  assert.equal(propose('明天下午三点开会', [], '2026-12-31').date, '2027-01-01');
  assert.equal(parse('12月20日 09:30 开会').time, '09:30');
});
