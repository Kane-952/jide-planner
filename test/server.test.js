import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
test('local model adapter returns validated JSON and handles a failed upstream', async (t) => {
  let upstreamFails = false,
    received,
    modelDate = '2027-01-01';
  const provider = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    received = JSON.parse(Buffer.concat(chunks));
    if (upstreamFails) {
      res.writeHead(503);
      return res.end();
    }
    const value = {
      type: 'create',
      kind: 'event',
      title: '修理单车',
      date: modelDate,
      time: '09:30',
      place: '车行',
      tasks: ['带钥匙'],
      tentative: false,
    };
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(value) } }] }));
  });
  provider.listen(0, '127.0.0.1');
  await once(provider, 'listening');
  t.after(() => provider.close());
  const child = spawn(process.execPath, [fileURLToPath(new URL('../server.js', import.meta.url))], {
    env: {
      ...process.env,
      PORT: '0',
      JIDE_MODEL: 'fixture-model',
      JIDE_API_KEY: 'test-only',
      JIDE_BASE_URL: 'http://127.0.0.1:' + provider.address().port,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => child.kill());
  const [chunk] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(10000) });
  const origin = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0];
  assert.deepEqual(await (await fetch(origin + '/api/status')).json(), { model: true });
  const payload = { text: '明天九点半到车行修理单车，我带钥匙。', base: '2026-12-31' };
  const post = () =>
    fetch(origin + '/api/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify(payload),
    });
  const draft = await (await post()).json();
  assert.equal(draft.title, '修理单车');
  assert.deepEqual(draft.tasks, ['带钥匙']);
  assert.equal(JSON.parse(received.messages[1].content).conversation, payload.text);
  modelDate = '2027-02-29';
  assert.equal((await post()).status, 502);
  modelDate = '2027-01-01';
  upstreamFails = true;
  assert.equal((await post()).status, 502);
  payload.base = '2026-02-30';
  assert.equal((await post()).status, 400);
});
