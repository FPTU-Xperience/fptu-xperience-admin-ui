import test from 'node:test';
import assert from 'node:assert/strict';
import { createImplementedContracts } from '../src/services/implemented-contracts.js';

test('roster preview and commit preserve campus, source version and retry key', async () => {
  const calls = [];
  const client = createImplementedContracts({
    upload: async (...args) => calls.push(args),
    request: async (...args) => calls.push(args),
  });
  const file = new File(['email,studentCode,campusCode,status'], 'roster.csv');
  await client.roster.preview('FA26', file, 'v1', 'HAN');
  assert.equal(calls[0][1].get('expectedRosterVersion'), 'v1');
  assert.deepEqual(calls[0][2], { campusCode: 'HAN' });
  await client.roster.commit(
    'FA26',
    { importId: 'preview', baseVersion: 'v1' },
    'HAN',
    'retry-key',
  );
  assert.deepEqual(calls[1][1].body, { expectedRosterVersion: 'v1' });
  assert.equal(calls[1][1].headers['Idempotency-Key'], 'retry-key');
  assert.throws(
    () => client.roster.preview('FA26', new File(['x'], 'old.xlsx'), 'v1', 'HAN'),
    /CSV/,
  );
});

test('roster previewRows posts JSON RosterPreviewInput and rejects invalid row counts', async () => {
  const calls = [];
  const client = createImplementedContracts({
    post: async (...args) => calls.push(args),
  });
  const rows = [
    { email: 'sv1@fpt.edu.vn', studentCode: 'SE170001', campusCode: 'HAN', status: 'ACTIVE' },
  ];
  await client.roster.previewRows('FA26', rows, 'v2', 'HAN');
  assert.equal(calls[0][0], '/api/v1/semesters/FA26/roster-imports/preview');
  assert.deepEqual(calls[0][1], {
    schemaVersion: 1,
    mode: 'replace',
    expectedRosterVersion: 'v2',
    rows,
  });
  assert.deepEqual(calls[0][2], { campusCode: 'HAN' });
  assert.throws(() => client.roster.previewRows('FA26', [], 'v2', 'HAN'), /10\.000/);
  assert.throws(
    () => client.roster.previewRows('FA26', new Array(10001).fill(rows[0]), 'v2', 'HAN'),
    /10\.000/,
  );
});

test('roster export only returns complete pages from one version and campus', async () => {
  const first = {
    campusCode: 'HAN', semesterId: 'FA26', page: 1, version: 'v1',
    totalPages: 2, totalItems: 2, items: [{ userId: 1 }],
  };
  const second = { ...first, page: 2, items: [{ userId: 2 }] };
  let pages = [first, second];
  const client = createImplementedContracts({
    get: async (_, { page, pageSize, campusCode }) => {
      assert.equal(pageSize, 100);
      assert.equal(campusCode, 'HAN');
      return pages[page - 1];
    },
  });

  assert.deepEqual(await client.roster.exportRows('FA26', 'HAN'), [{ userId: 1 }, { userId: 2 }]);
  pages = [first, { ...second, version: 'v2' }];
  await assert.rejects(client.roster.exportRows('FA26', 'HAN'), /thay đổi/);
  pages = [first, { ...second, items: first.items }];
  await assert.rejects(client.roster.exportRows('FA26', 'HAN'), /thay đổi/);
  pages = [first, { ...second, items: [] }];
  await assert.rejects(client.roster.exportRows('FA26', 'HAN'), /thay đổi/);
  pages = [{ ...first, totalPages: 0, totalItems: 0, items: [] }];
  assert.deepEqual(await client.roster.exportRows('FA26', 'HAN'), []);
});

test('application review sends integer application version and no estimated award payload', async () => {
  let captured;
  const client = createImplementedContracts({
    request: async (...args) => {
      captured = args;
    },
  });
  await client.applications.review(
    { id: 12, version: 3, expectedRawXp: null },
    'APPROVED',
    ' verified ',
    'review-key',
  );
  assert.equal(captured[0], '/api/activity-applications/12/review');
  assert.deepEqual(captured[1].body, {
    expectedVersion: 3,
    decision: 'APPROVED',
    reason: 'verified',
  });
  assert.equal(captured[1].headers['Idempotency-Key'], 'review-key');
});

test('manual student actions use the selected campus, semester and retry key', async () => {
  const calls = [];
  const client = createImplementedContracts({
    request: async (...args) => calls.push(args),
  });
  const password = crypto.randomUUID();
  const student = {
    email: 'student@fpt.edu.vn',
    fullName: 'Nguyễn Minh Anh',
    studentCode: 'SE210081',
    expectedRosterVersion: 'roster-version',
    initialPassword: password,
  };
  await client.roster.addStudent('FALL2026', student, 'HCM', 'create-key');
  await client.roster.setInitialPassword('FALL2026', 123, password, 'HCM', 'password-key');
  assert.deepEqual(calls, [
    ['/api/v1/semesters/FALL2026/student-roster', {
      method: 'POST', body: student, params: { campusCode: 'HCM' },
      headers: { 'Idempotency-Key': 'create-key' },
    }],
    ['/api/v1/semesters/FALL2026/student-roster/123/initial-password', {
      method: 'POST', body: { initialPassword: password }, params: { campusCode: 'HCM' },
      headers: { 'Idempotency-Key': 'password-key' },
    }],
  ]);
});
