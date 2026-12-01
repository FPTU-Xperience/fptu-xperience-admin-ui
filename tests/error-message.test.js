import assert from 'node:assert/strict';
import test from 'node:test';
import { errorMessage } from '../src/services/error-message.js';
import { statusLabel } from '../src/utils/format.js';

test('nested API errors render readable text instead of objects', () => {
    assert.equal(errorMessage({ error: { message: 'Không có quyền truy cập' } }), 'Không có quyền truy cập');
    assert.equal(errorMessage({ message: { code: 'DENIED' } }, 'Lỗi đăng nhập'), 'Lỗi đăng nhập');
    assert.equal(errorMessage('[object Object]', 'Lỗi đăng nhập'), 'Lỗi đăng nhập');
    assert.equal(errorMessage({ error: 'An unexpected error occurred.' }), 'Đã xảy ra lỗi không mong muốn trên máy chủ.');
});

test('workflow statuses map cleanly to Vietnamese labels', () => {
    assert.equal(statusLabel('SUBMITTED'), 'Chờ duyệt');
    assert.equal(statusLabel('Under Review'), 'Đang xét duyệt');
    assert.equal(statusLabel('NeedsRevision'), 'Cần bổ sung');
    assert.equal(statusLabel('Approved'), 'Đã duyệt');
    assert.equal(statusLabel('Rejected'), 'Đã từ chối');
});
