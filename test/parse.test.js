import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDraft, demoText, propose } from '../docs/engine.js';

const base = '2026-12-12';
const parse = (text, records = [], target = '') => propose(text, records, base, target);
const dinner = applyDraft([], parse(demoText('dinner')), () => 'dinner');

test('the text input example yields the gate, the evening slot, and the book', () => {
  const d = parse('小林：明晚七点，南门吃饭？\n我：好，我带上借的书。');
  assert.deepEqual(
    [d.date, d.time, d.place, d.tasks],
    ['2026-12-13', '19:00', '南门', ['带上借的书']],
  );
});

test('a day on its own does not create an actionable draft', () => {
  assert.equal(parse('明天是星期天，天气挺好。').type, 'none');
  assert.equal(parse('今天').type, 'none');
  assert.equal(parse('明天去图书馆').type, 'create');
});

test('periods apply to each individual time and the final correction wins', () => {
  const example = parse(demoText('dinner'));
  assert.deepEqual([example.previousTime, example.time], ['18:30', '19:00']);
  const plan = parse('我：下周一晚上七点一起吃饭吗？\n小张：好，地点在东门。');
  assert.deepEqual([plan.time, plan.place], ['19:00', '东门']);
  assert.equal(parse('明天下午3:30在东门开会').time, '15:30');
  assert.equal(parse('明天下午三点改上午十点开会').time, '10:00');
  assert.equal(parse('周六六点半开会').time, '06:30');
  assert.equal(parse('晚饭改到晚上8:30', dinner).time, '20:30');
  assert.equal(parse('聚餐改到明天08:30', dinner).time, '08:30');
});

test('ranges use the start time and explicit next-year dates cross New Year', () => {
  const range = parse('周六下午2:10-4:00开会');
  assert.deepEqual([range.date, range.time], ['2026-12-12', '14:10']);
  assert.equal(parse('明年1月3号上午十点面试').date, '2027-01-03');
  assert.equal(parse('2月30日晚上八点吃饭').type, 'none');
  assert.equal(parse('明天25:00开会').type, 'none');
});

test('an explicit date selects the correct existing event without becoming its location', () => {
  const other = { ...dinner[0], id: 'later', date: '2026-12-13' };
  assert.equal(parse('明天的聚餐取消', [...dinner, other]).target, 'later');
  assert.equal(parse('明天的聚餐取消', dinner).type, 'none');
  assert.equal(parse('聚餐改在周日', dinner).place, '南门那家');
});

test('a labelled location is not confused with the speaker or the change verb', () => {
  const d = parse('周一下午三点开会，地点：东门');
  assert.deepEqual([d.date, d.time, d.place], ['2026-12-14', '15:00', '东门']);
  assert.equal(parse('聚餐地点换到北门', dinner).place, '北门');
});

test('time prefixes, accepted requests and shopping lists preserve task ownership', () => {
  assert.deepEqual(parse('我：周六我买鸡蛋，你带牛奶。').tasks, ['买鸡蛋']);
  assert.deepEqual(parse('我：明天下午三点我来准备材料。').tasks, ['准备材料']);
  assert.deepEqual(parse('朋友：明天中午聚餐，你带蛋糕可以吗？\n我：好！').tasks, ['带蛋糕']);
  assert.deepEqual(parse('我：我买鸡蛋、牛奶和面包。').tasks, ['买鸡蛋、牛奶和面包']);
});

test('vague invitations, cancellation questions and negations leave the record alone', () => {
  for (const text of [
    '聚餐不用取消了，照常进行',
    '聚餐取消？',
    '我：改天一起吃饭',
    '不取消聚餐了',
  ]) {
    const d = parse(text, dinner);
    assert.equal(d.type, 'none', text);
    assert.equal(d.blocked, true);
  }
  const changed = parse('聚餐不要取消，改到下周三', dinner);
  assert.deepEqual([changed.type, changed.date], ['update', '2026-12-16']);
  assert.equal(parse('饭改天吧，书下次再拿。', dinner).type, 'cancel');
});

test('shared places and unrelated event mentions cannot override conflicting topics', () => {
  for (const text of [
    '下周面试改到南门那家',
    '晚饭还是原来的时间，取消打球就好了。',
    '取消明天的打球',
    '下周二上午十点开会，下午两点看电影。',
  ]) {
    assert.equal(parse(text, dinner).type, 'none', text);
  }
  assert.equal(parse('面试改到明天', dinner, 'dinner').type, 'none');
});

test('relative changes require an original time and roll over midnight', () => {
  assert.equal(parse('聚餐提前半个小时', dinner).time, '18:30');
  const shifted = parse('晚饭推迟六小时', dinner);
  assert.deepEqual([shifted.date, shifted.time], ['2026-12-13', '01:00']);
  assert.equal(parse('晚饭提前30分钟').type, 'none');
  assert.equal(parse('晚饭提前30分钟', [{ ...dinner[0], time: '' }]).type, 'none');
});

test('both kinds of changes preserve the revision the user reviewed', () => {
  const versioned = [{ ...dinner[0], revision: 8 }];
  assert.equal(parse('聚餐取消', versioned).revision, 8);
  assert.equal(parse('聚餐改到明晚八点', versioned).revision, 8);
  assert.equal(parse('聚餐改到明晚八点', [{ ...dinner[0], revision: undefined }]).revision, 0);
});
