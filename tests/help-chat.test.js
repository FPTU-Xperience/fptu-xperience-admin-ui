import test from 'node:test';
import assert from 'node:assert/strict';
import { askAdminHelp, resolveAdminHelpTarget } from '../src/components/help-chat/help-targets.js';

test('Admin help sends the current tab and retains conversation context', async () => {
  const signal = new AbortController().signal;
  const question = { message: 'Xử lý thế nào?', context: { topicId: 'roster' }, recentQuestions: ['Import danh sách'] };
  const api = { request(path, request) {
    assert.equal(path, '/api/help/chat');
    assert.equal(request.method, 'POST');
    assert.equal(request.signal, signal);
    assert.equal(request.body.screen, 'school-terms');
    assert.equal(request.body.app, 'admin');
    assert.deepEqual(request.body.screenContext, { tab: 'students' });
    assert.equal(request.body.context, question.context);
    assert.equal(request.body.recentQuestions, question.recentQuestions);
    return { status: 'answer' };
  } };
  assert.deepEqual(await askAdminHelp(api, { pathname: '/ctsv/semesters', search: '?view=students' }, question, signal), { status: 'answer' });
});

test('Admin help recognizes report ownership, individual club context and governance tabs', () => {
  const signal = new AbortController().signal;
  const api = { request: (_path, { body }) => [body.screen, body.screenContext.tab] };
  const ask = (pathname, search = '', state) => askAdminHelp(api, { pathname, search, state }, { message: 'Mục này làm gì?' }, signal);
  assert.deepEqual(ask('/ctsv/reports/42', '', { navigationOwner: 'clubs' }), ['school-clubs', 'reports']);
  assert.deepEqual(ask('/ctsv/reports/42'), ['school-activities', 'club']);
  assert.deepEqual(ask('/ctsv/clubs/42', '?view=raw-funding'), ['school-clubs', 'bonus']);
  assert.deepEqual(ask('/ctsv/clubs', '?view=requests&type=formation'), ['school-clubs', 'requests']);
  assert.deepEqual(ask('/ctsv/clubs', '?view=requests&type=transfer'), ['school-clubs', 'requests-governance']);
  assert.deepEqual(ask('/admin/configuration', '?view=identity'), ['system-configuration', 'identity']);
});

test('An aborted Admin help request is skipped, and target navigation is restricted to the current role', () => {
  const controller = new AbortController();
  controller.abort();
  assert.equal(askAdminHelp({ request() { assert.fail('should not request'); } }, { pathname: '/admin/accounts' }, {}, controller.signal), undefined);
  assert.equal(resolveAdminHelpTarget(true, { targetKey: 'admin-identity' }), '/admin/configuration?view=identity');
  assert.equal(resolveAdminHelpTarget(false, { targetKey: 'admin-identity' }), null);
  assert.equal(resolveAdminHelpTarget(false, { targetKey: 'affairs-work' }), '/ctsv/work?view=actionable');
  assert.equal(resolveAdminHelpTarget(true, { targetKey: 'affairs-work' }), null);
  assert.equal(resolveAdminHelpTarget(false, { targetKey: 'https://unknown.invalid' }), null);
});

test('Admin help no longer offers navigation to removed monitoring tabs', () => {
  assert.equal(resolveAdminHelpTarget(false, { targetKey: 'affairs-kpi' }), null);
  assert.equal(resolveAdminHelpTarget(false, { targetKey: 'affairs-reconcile' }), null);
  assert.equal(
    resolveAdminHelpTarget(false, { targetKey: 'affairs-anomalies' }),
    '/ctsv/monitoring?view=anomalies',
  );
});

test('Admin help keeps policy history and drops the retired effective-policy target', () => {
  assert.equal(resolveAdminHelpTarget(false, { targetKey: 'affairs-policies' }), null);
  assert.equal(
    resolveAdminHelpTarget(false, { targetKey: 'affairs-policy-history' }),
    '/ctsv/policies?view=history',
  );
  const result = askAdminHelp(
    { request: (_path, { body }) => [body.screen, body.screenContext.tab] },
    { pathname: '/ctsv/policies', search: '?view=effective' },
    { message: 'Mục này làm gì?' },
    new AbortController().signal,
  );
  assert.deepEqual(result, ['school-policies', 'history']);
});
