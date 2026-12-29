import assert from 'node:assert/strict';
import test from 'node:test';
import {
  availableRoomSuggestions, describeRoomCodeConflict, indexRoomCodes, prepareRoomMapping,
} from '../src/pages/feature-hubs/floor-plan-room-mapping.js';

const destination = { building: 'Tòa A', floor: '1' };
const index = indexRoomCodes([
  { code: 'A101', building: 'Tòa A', floor: '1' },
  { code: 'B201', building: 'Tòa B', floor: '2' },
  { code: 'HALL', building: 'Tòa A', floor: '2', planAreasByFloor: { 1: '1,1 3,1 3,3' } },
  { code: 'OLD', building: null, floor: null },
]);
const region = (candidateId, code, suggestedCode = '') => ({ candidateId, code, suggestedCode,
  name: '', suggestedName: '', planArea: '1,1 3,1 3,3', planX: 2, planY: 2, isBookable: false });

test('room detection only saves explicitly entered codes, not unapplied suggestions', () => {
  const candidates = [region(1, '', 'B201'), region(2, ' test-01 ', 'A101'), region(3, '', 'A101')];
  const selection = prepareRoomMapping(candidates, [], destination, index);
  assert.equal(selection.candidateErrors.size, 0);
  assert.deepEqual(selection.rooms, [{ code: 'TEST-01', name: 'Phòng TEST-01', planArea: '1,1 3,1 3,3',
    planX: 2, planY: 2, isBookable: false }]);
  assert.deepEqual([...availableRoomSuggestions(candidates, [], destination, index)], [[3, 'A101']]);
});

test('mapping identifies duplicate inputs, occupied rooms and rooms without a catalog location', () => {
  const result = prepareRoomMapping([region(1, ' b201 '), region(2, 'a101'), region(3, ' A101 '),
    region(4, 'OLD'), region(5, 'HALL')], [], destination, index);
  assert.match(result.candidateErrors.get(1), /Mã B201.*Tòa B · tầng 2/);
  assert.match(result.candidateErrors.get(2), /Mã A101 xuất hiện ở nhiều vùng/);
  assert.match(result.candidateErrors.get(3), /Mã A101 xuất hiện ở nhiều vùng/);
  assert.match(result.candidateErrors.get(4), /Mã OLD.*chưa gắn tòa\/tầng/);
  assert.equal(result.candidateErrors.has(5), false);
});

test('JSON takes precedence and a shared floor requires a polygon to accept updates', () => {
  const candidates = [region(1, 'HALL')];
  const imported = [{ code: ' hall ', name: 'Hội trường', planX: 8, planY: 9 }];
  const result = prepareRoomMapping(candidates, imported, destination, index);
  assert.equal(result.candidateErrors.size, 0);
  assert.match(result.importErrors[0], /Mã HALL.*Tòa A · tầng 2/);
  assert.deepEqual(result.rooms, [{ ...imported[0], code: 'HALL' }]);
});

test('server conflicts retain the rejected room code', () => {
  assert.match(describeRoomCodeConflict({ message: 'Room code 101 belongs to a different location.' }), /Mã 101/);
  assert.match(describeRoomCodeConflict({ message: 'Room code TEST-01 already exists.' }), /Mã TEST-01/);
});