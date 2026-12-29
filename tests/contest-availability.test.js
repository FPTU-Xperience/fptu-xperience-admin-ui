import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contestAvailabilityMessage } from '../src/components/activity-contest/contest-availability.js';

const now = Date.parse('2026-12-29T06:15:00Z');
const bookExchangeDraft = { publicationStatus: 'DRAFT', status: 'Scheduled', startTimeUtc: '2026-12-31T02:00:00Z' };
const oldResponse = { enabled: false, canManage: true, canConfigure: false };

test('explains the older API response for an upcoming campus draft', () => {
  assert.match(contestAvailabilityMessage(oldResponse, bookExchangeDraft, now), /Máy chủ hiện chưa hỗ trợ/);
  assert.equal(contestAvailabilityMessage({ ...oldResponse, canConfigure: true, canSetContestType: true }, bookExchangeDraft, now), '');
});

test('distinguishes a late draft, publication, handover and missing permission', () => {
  const locked = { ...oldResponse, canSetContestType: false };
  assert.match(contestAvailabilityMessage(locked, bookExchangeDraft, Date.parse('2026-12-31T02:00:00Z')), /Giờ bắt đầu đã qua/);
  assert.match(contestAvailabilityMessage(locked, { ...bookExchangeDraft, publicationStatus: 'PUBLISHED' }, now), /trước khi công khai/);
  assert.match(contestAvailabilityMessage(locked, { ...bookExchangeDraft, handover: { status: 'PENDING' } }, now), /bàn giao/);
  assert.match(contestAvailabilityMessage({ ...locked, canManage: false }, bookExchangeDraft, now), /chưa có quyền/);
  assert.match(contestAvailabilityMessage(locked, undefined, now), /đơn tạo hoạt động/);
});
