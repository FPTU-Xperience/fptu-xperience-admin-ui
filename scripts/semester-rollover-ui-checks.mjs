import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function checkSemesterRollover({ open, evaluate, delay, call, directory }) {
  const route = '/ctsv/semesters?view=rollover';
  const base = '/api/v1/semesters/transition';
  const refresh = `document.querySelector('.semester-transition-schedule-tools button').click()`;
  const confirm = `document.querySelector('.semester-transition-actions button')`;
  await open(route, 'staff');
  assert.match(await evaluate(`document.querySelector('.semester-transition').textContent`), /Chưa có học kỳ sắp tới/);
  await evaluate(`
    data['${base}'] = {
      id: 'term-qa', label: 'Spring 2027', semesterCode: 'SPRING2027', campus: 'HCM',
      preparationStarts: '2026-12-18T17:00:00Z', starts: '2026-12-31T17:00:00Z', phase: 'PLANNED',
      reviewed: false, rosterReady: true, policyReady: false, fundingReady: false, deadlineReady: true,
    };
    data['${base}/term-qa/review'] = ({ method }) => {
      if (method !== 'POST') throw new Error('Expected POST');
      if (window.__failReview) throw new Error('Không thể xác nhận (kiểm thử)');
      data['${base}'].reviewed = true;
    };
    data['/api/v1/raw-funding/0?semesterId=SPRING2027&page=1&campus=HCM'] = {
      unit: 'RAW_POINTS', entries: [], reservations: [], capabilities: {}, granted: 0, reserved: 0, spent: 0, available: 0,
    };
    data['/api/v1/semesters'] = semesters;
    data['/api/clubs/1/rollovers?page=1'] = { items: [], total: 0 };
    data['/api/clubs/1/emergency-nominations?page=1'] = { items: [], total: 0 };
  `);
  await open('/ctsv/work', 'staff', 1280, '', true);
  await open(route, 'staff', 1280, '', true);
  assert.match(await evaluate(`document.querySelector('.semester-transition').textContent`), /Sắp đến đợt chuẩn bị/);
  assert.equal(await evaluate(confirm), null);
  await evaluate(`data['${base}'].phase = 'PREPARATION'; ${refresh}`);
  await delay(150);

  for (const width of [1280, 320]) {
    await open('/ctsv/work', 'staff', width, '', true);
    await open(route, 'staff', width, '', true);
    const layout = await evaluate(`(() => {
      const panel = document.querySelector('.semester-transition');
      const items = [...panel.querySelectorAll('.semester-transition-requirements li')];
      const bounds = panel.getBoundingClientRect();
      const tabs = document.querySelector('.feature-workspace-tabs');
      const selected = tabs.querySelector('[aria-current="page"]').getBoundingClientRect();
      return {
        dates: panel.querySelectorAll('time').length,
        statuses: items.map(item => item.querySelector('.badge-root').textContent),
        sameRow: items[0].offsetTop === items[1].offsetTop,
        fits: document.documentElement.scrollWidth <= innerWidth && items.every(item => item.getBoundingClientRect().right <= bounds.right),
        selectedTabVisible: selected.left >= tabs.getBoundingClientRect().left - 1 && selected.right <= tabs.getBoundingClientRect().right + 1,
        count: panel.querySelector('.semester-transition-checklist-heading strong').textContent,
        disabled: ${confirm}.disabled,
      };
    })()`);
    assert.deepEqual(layout, {
      dates: 2, statuses: ['Đã có dữ liệu', 'Cần cập nhật', 'Cần cập nhật', 'Đã có dữ liệu'],
      sameRow: width === 1280, fits: true, selectedTabVisible: true, count: '2/4', disabled: true,
    });
    const screenshot = await call('Page.captureScreenshot', { format: 'png' });
    await writeFile(path.join(directory, `semester-rollover-${width}.png`), Buffer.from(screenshot.data, 'base64'));
  }

  await evaluate(`document.querySelector('.semester-transition-funding > summary').click()`);
  assert.equal(await evaluate(`document.querySelector('.semester-transition-funding').open`), true);
  await evaluate(`
    const picker = document.querySelector('.semester-rollover-club-picker select');
    picker.value = '1'; picker.dispatchEvent(new Event('change', { bubbles: true }));
  `);
  await delay(150);
  assert.match(await evaluate(`document.querySelector('.club-continuity-preview')?.textContent`), /Xem trước tác động/);

  await evaluate(`Object.assign(data['${base}'], { policyReady: true, fundingReady: true }); ${refresh}`);
  await delay(150);
  assert.equal(await evaluate(`${confirm}.disabled`), false);
  await evaluate(`window.__failReview = true; ${confirm}.click()`);
  await delay(150);
  assert.match(await evaluate(`document.querySelector('.semester-transition [role="alert"]').textContent`), /Không thể xác nhận \(kiểm thử\)/);
  await evaluate(`window.__failReview = false; ${confirm}.click()`);
  await delay(150);
  assert.match(await evaluate(`document.querySelector('.semester-transition [role="status"]').textContent`), /Đã xác nhận dữ liệu chuyển kỳ/);
  assert.equal(await evaluate(`window.__calls.filter(({args}) => args[0] === '${base}/term-qa/review' && args[1]?.method === 'POST').length`), 2);
  await evaluate(`data['${base}'].phase = 'START_PENDING'; ${refresh}`);
  await delay(150);
  assert.match(await evaluate(`document.querySelector('.semester-transition').textContent`), /Đang kích hoạt/);
  assert.equal(await evaluate(confirm), null);
  console.log('PASS semester rollover at 320/1280px, phase checklist, read-only preview form and review retry');
}