// Exercise the production bundle entirely offline. No API requests leave the test.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright';

const dist = path.resolve(process.argv[2] || 'dist');
const site = 'http://localhost:5173';
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined });
const items = (rows) => ({ page: 1, totalItems: rows.length, totalPages: 1, items: rows });
const semester = { semesterCode: 'FALL2026', isActive: true, label: 'Fall 2026' };
const club = { id: 1, name: 'CLB mẫu', code: 'TEST', campusCode: 'HCM', isActive: true };
const plan = {
  id: 9,
  clubId: 1,
  title: 'Ngày hội sinh viên và câu lạc bộ',
  status: 'SUBMITTED',
  startTimeUtc: '2099-10-02T04:00:00Z',
  endTimeUtc: '2099-10-02T08:00:00Z',
  capabilities: { canReview: true },
};
const audit = {
  id: 'sample',
  actorRoles: ['SYSTEM_ADMIN'],
  action: 'UPDATE_PLATFORM_SETTINGS',
  outcome: 'SUCCESS',
  metadata: { key: 'a'.repeat(200) },
  correlationId: 'sample-correlation',
};
const problems = [];
async function fixture(role) {
  const page = await browser.newPage({
    viewport: { width: 512, height: 576 },
    serviceWorkers: 'block',
  });
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => problems.push(e.message));
  await page.addInitScript(() =>
    localStorage.setItem(
      'fptux:session:v1',
      JSON.stringify({ id: 'offline-qa', accessToken: 'fixture' }),
    ),
  );
  await page.route('**/*', (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      key = url.pathname;
    if (request.method() !== 'GET') {
      problems.push(request.method() + ' ' + key);
      return route.abort();
    }
    if (url.origin === site && (key === '/' || key.startsWith('/assets/')))
      return route.fulfill({ path: path.join(dist, key === '/' ? 'index.html' : key) });
    if (!key.startsWith('/api/')) return route.abort();
    const ok = (json) => route.fulfill({ json });
    if (key === '/api/users/me')
      return ok({ id: 1, fullName: 'Kiểm thử', campusCode: 'HCM', roles: [role], isActive: true });
    if (key === '/api/v1/semesters') return ok([semester]);
    if (key === '/api/v1/semesters/active') return ok(semester);
    if (key === '/api/v1/student-affairs/campuses')
      return ok({
        actorId: 1,
        canSelectCampus: role === 'SYSTEM_ADMIN',
        campusCode: 'HCM',
        campuses: [{ code: 'HCM', name: 'HCM' }],
      });
    if (key === '/api/users')
      return ok(
        items(
          Array.from({ length: 32 }, (_, i) => ({
            id: i + 1,
            fullName: 'Sinh viên ' + i,
            roles: ['STUDENT'],
            email: i + '@example.test',
          })),
        ),
      );
    if (key === '/api/notifications') return ok(items([]));
    if (key.endsWith('/HCM/queue'))
      return ok(
        Array.from({ length: 92 }, (_, index) => ({
          id: index + 1,
          activityTitle: 'Đặt phòng ' + (index + 1),
          status: 'PENDING',
          equipment: [],
          venueStatus: 'PENDING',
          startsAtUtc: plan.startTimeUtc,
          endsAtUtc: plan.endTimeUtc,
          clubName: club.name,
        })),
      );
    if (key.endsWith('/HCM/catalog'))
      return ok({
        layouts: [],
        venues: [{ building: 'Tòa A' }],
        equipment: [],
        attendanceLocations: { '': { latitude: 10.1234, longitude: 106.5678 } },
      });
    if (key === '/api/v1/raw-funding/0') {
      const pageIndex = Number(url.searchParams.get('page')) || 1;
      return ok({
        unit: 'RAW_POINTS',
        entries: [],
        reserved: 0,
        spent: 0,
        granted: 0,
        available: 0,
        total: 0,
        reservationTotal: 115,
        pageSize: 20,
        campus: 'HCM',
        capabilities: { canGrant: false },
        reservations: Array.from({ length: pageIndex === 6 ? 15 : 20 }, (_, i) => {
          const id = (pageIndex - 1) * 20 + i + 1;
          return {
            id: 'ref-' + id,
            sourceKey: 'CAMPUS:' + id,
            budget: 1,
            spent: 0,
            status: 'RESERVED',
          };
        }),
      });
    }
    if (key === '/api/v1/student-affairs/benchmarks')
      return ok([{ id: 42, semesterCode: 'FALL2026' }]);
    if (key.endsWith('/benchmarks/42/policy'))
      return ok({
        approvalStatus: 'APPROVED',
        versions: [
          {
            semesterId: 'FALL2026',
            policyVersion: 'test-id-uuid',
            environment: 'PROJECT',
            scope: 'PERIOD',
            effectiveAt: plan.startTimeUtc,
          },
        ],
      });
    if (key === '/api/verification-assignments')
      return ok(
        [2, 3].map((id) => ({
          id,
          userId: id,
          clubId: 1,
          sourceType: 'CLUB',
          capabilitiesJson: '["attendance.verify"]',
          startsAt: '2026-01-01T00:00:00Z',
        })),
      );
    if (key === '/api/finance/proposals') return ok(items([]));
    if (key === '/api/v1/admin/health/stats') return ok({ accounts: 0, clubs: 1, audit: 2 });
    if (key === '/api/clubs') return ok([club]);
    if (key === '/api/clubs/1') return ok(club);
    if (key === '/api/clubs/disband-requests')
      return ok(
        [club, { ...club, id: 2, name: 'CLB khác' }].map((c) => ({
          id: c.id,
          clubName: c.name,
          clubId: c.id,
          status: 'PENDING',
        })),
      );
    if (key === '/api/activities/closing-reports')
      return ok({
        totalPages: 2,
        totalItems: 6,
        page: 1,
        items: Array.from({ length: 5 }, (_, i) => ({
          activityId: i + 1,
          clubId: 1,
          title: 'Recap ' + i,
          submittedAtUtc: '2026-10-02T04:00:00Z',
          status: 'SUBMITTED',
        })),
      });
    if (key.endsWith('/closing-report'))
      return ok({
        available: true,
        totals: {},
        report: { status: 'SUBMITTED' },
        canApprove: true,
        canReturn: true,
      });
    if (key.endsWith('/final-roles')) return ok(items([]));
    if (key.endsWith('/review-queue')) return ok(items([plan]));
    if (key === '/api/activity-applications/9') return ok(plan);
    if (key === '/api/campus-rewards')
      return ok(
        items(
          Array.from({ length: 6 }, (_, i) => ({
            id: i + 1,
            grants: [],
            status: 'RETIRED',
            label: 'Quà ' + i,
            granted: 0,
            remaining: null,
          })),
        ),
      );
    if (key.endsWith('/grants')) return ok(items([]));
    if (key === '/api/v1/admin/audit-events')
      return ok({ items: [audit], pagination: { totalItems: 1 } });
    if (key === '/api/v1/admin/settings') return ok({});
    if (key === '/api/reports' || key === '/api/deadlines')
      return route.fulfill({ status: 500, json: { message: 'SQL TCP Provider' } });
    return ok([]);
  });
  return page;
}

async function checkReturn(page, opener, content) {
  await opener.focus();
  const before = await page.evaluate(() => window.scrollY);
  await page.keyboard.press('Enter');
  await page.locator('dialog[open]').waitFor();
  await content.waitFor();
  await page.keyboard.press('Escape');
  await page.locator('dialog').waitFor({ state: 'detached' });
  assert.ok(
    await opener.evaluate((el) => el === document.activeElement && el.matches(':focus-visible')),
  );
  assert.equal(await page.evaluate(() => window.scrollY), before);
}

try {
  const staff = await fixture('STUDENT_AFFAIR');
  await staff.goto(site + '/#/ctsv/activities?view=club');
  const buttons = staff.locator('.activity-recap-row button');
  for (const index of [0, 2, 4]) {
    await checkReturn(staff, buttons.nth(index), staff.locator('dialog textarea'));
    await staff.keyboard.press('Enter');
    await staff.locator('dialog[open]').waitFor();
    await staff.keyboard.press('Escape');
    await staff.locator('dialog').waitFor({ state: 'detached' });
    await staff.keyboard.press('Tab');
    if (index < 4)
      assert.ok(await buttons.nth(index + 1).evaluate((el) => el === document.activeElement));
    else assert.equal(await staff.evaluate(() => document.activeElement.textContent.trim()), 'Sau');
  }
  console.log('PASS recap focus, scroll, reopen and Tab sequence');
  await buttons.first().focus();
  await staff.keyboard.press('Space');
  await staff.locator('dialog textarea').waitFor();
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let i = 0; i < 8; i++) {
      await staff.keyboard.press(key);
      assert.ok(
        await staff.evaluate(
          () => !document.hasFocus() || !!document.activeElement.closest('dialog'),
        ),
      );
    }
  }
  await staff.locator('dialog .modal-icon-button').click();
  assert.ok(await buttons.first().evaluate((el) => el === document.activeElement));
  await staff.locator('.plan-queue button').click();
  await staff.locator('.activity-review-decision').waitFor();
  assert.equal(await staff.locator('.plan-queue li[aria-current=true]').count(), 1);
  for (const width of [320, 512, 768, 1024, 1280]) {
    await staff.setViewportSize({ width, height: 576 });
    const layout = await staff.locator('.activity-review-grid').evaluate((el) => ({
      columns: getComputedStyle(el).gridTemplateColumns.split(' ').length,
      overflow: el.scrollWidth - el.clientWidth,
    }));
    assert.ok(layout.overflow <= 1, JSON.stringify({ width, layout }));
    if (width <= 512) assert.equal(layout.columns, 1);
    console.log('PASS activity layout', width, layout.columns);
  }
  await staff.setViewportSize({ width: 512, height: 576 });
  await staff.goto(site + '/#/ctsv/activities?view=rewards');
  await checkReturn(
    staff,
    staff.getByRole('button', { name: 'Lịch sử trao' }).last(),
    staff.getByText(/Chưa có lượt trao/),
  );
  console.log('PASS rewards history focus and scroll');
  await staff.goto(site + '/#/ctsv/activities?view=bookings');
  await staff.getByText('Đặt phòng 20', { exact: true }).waitFor();
  const requests = staff.locator('.booking-admin-requests article');
  assert.equal(await requests.count(), 20);
  const next = staff.locator('.booking-admin-queue nav').last().getByText('Sau', { exact: true });
  for (let i = 1; i <= 4; i++) await next.click();
  await staff.getByText('Đặt phòng 92', { exact: true }).waitFor();
  assert.equal(await requests.count(), 12);
  await staff.goto(site + '/#/ctsv/activities?view=campus-maps');
  await staff.getByText('Dùng tọa độ mặc định').waitFor();
  await staff.goto(site + '/#/ctsv/clubs?view=finance');
  await staff.locator('.workflow-body select').first().selectOption('1');
  await staff.getByText('CLB chưa có đề xuất ngân sách.').waitFor();
  console.log('PASS weekly pagination 92 requests, campus fallback and empty finance');
  await staff.goto(site + '/#/ctsv/semesters?view=deadlines');
  await staff
    .getByText(/Không tải được dữ liệu/)
    .first()
    .waitFor();
  assert.doesNotMatch(await staff.locator('body').innerText(), /SQL|TCP|Chưa có deadline/);
  await staff.goto(site + '/#/ctsv/clubs/1?view=requests');
  await staff.getByText(/Chỉ hiển thị hồ sơ của/).waitFor();
  await staff.getByRole('button', { name: 'Đọc hồ sơ' }).waitFor();
  assert.doesNotMatch(await staff.locator('main').innerText(), /CLB khác/);
  for (const view of ['activities', 'reports']) {
    await staff.goto(site + '/#/ctsv/clubs/1?view=' + view);
    await staff
      .getByText(view === 'activities' ? 'Loại hồ sơ' : 'Loại báo cáo', { exact: true })
      .waitFor();
    await staff
      .getByText(/Không tải được dữ liệu/)
      .first()
      .waitFor();
    assert.doesNotMatch(await staff.locator('main').innerText(), /SQL|TCP/);
  }
  console.log('PASS deadline and report errors and club scope');
  await staff.goto(site + '/#/ctsv/clubs?view=bonus');
  const jump = staff.getByLabel('Trang phân bổ và lịch sử quỹ').and(staff.locator('select'));
  await jump.selectOption('6');
  await staff.getByText('Hoạt động #115', { exact: true }).waitFor();
  await staff.getByLabel('Tìm tên hoặc mã hồ sơ trên trang này').fill('#115');
  assert.equal(await staff.locator('.raw-funding-reservations tbody tr').count(), 1);
  for (const view of ['effective', 'history']) {
    await staff.goto(site + '/#/ctsv/policies?view=' + view);
    await staff.getByText(/Trạng thái phê duyệt · Đã phê duyệt/).waitFor();
    const card = staff.locator('.experience-policy-panel-card');
    assert.doesNotMatch(await card.innerText(), /test-id-uuid|PROJECT|PERIOD|T04:00/);
    await card.locator('summary').click();
    assert.match(await card.innerText(), /test-id-uuid/);
  }
  console.log('PASS funding jump and page search, policy and history details');
  const admin = await fixture('SYSTEM_ADMIN');
  await admin.goto(site + '/#/admin/accounts');
  await checkReturn(
    admin,
    admin.getByRole('button', { name: 'Thông tin vai trò' }),
    admin.locator('.role-matrix-info'),
  );
  console.log('PASS role dialog focus and scroll');
  await admin.setViewportSize({ width: 1024, height: 576 });
  await admin.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  assert.ok(await admin.evaluate(() => window.scrollY > 0));
  await admin.locator('#app-sidebar a[href*="/admin/configuration"]').first().click();
  await admin.getByText(/Chức năng lưu tạm khóa/).waitFor();
  assert.equal(await admin.getByRole('button', { name: 'Lưu cấu hình' }).count(), 0);
  assert.equal(await admin.evaluate(() => window.scrollY), 0);
  await admin.goto(site + '/#/admin/configuration?view=campus-maps');
  await admin.getByText('Dùng tọa độ mặc định').waitFor();
  await admin.goto(site + '/#/admin/operations?view=overview');
  await admin.getByText(/Tải số liệu lúc/).waitFor();
  assert.equal(await admin.locator('.stat-card-value').first().innerText(), '0');
  await admin.goto(site + '/#/admin/configuration?view=verifiers');
  const cards = admin.locator('.verification-assignments-panel-card');
  await cards
    .first()
    .getByText(/Xác minh điểm danh/)
    .waitFor();
  await cards.first().locator('summary').click();
  await cards.last().locator('summary').click();
  await cards.first().getByLabel('Lý do điều chỉnh / thu hồi').fill('Mock');
  assert.equal(await cards.last().getByLabel('Lý do điều chỉnh / thu hồi').inputValue(), '');
  assert.ok(await cards.last().getByRole('button', { name: 'Thu hồi phân công' }).isDisabled());
  await admin.goto(site + '/#/admin/audit');
  await admin.getByText('Chi tiết kiểm toán').click();
  assert.deepEqual(JSON.parse(await admin.locator('pre').innerText()), audit);
  for (const width of [320, 512, 1024, 1280]) {
    await admin.setViewportSize({ width, height: 576 });
    assert.ok(
      await admin
        .locator('.audit-content-5')
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
  }
  console.log('PASS settings guard and responsive audit details');
  assert.deepEqual(problems, []);
} finally {
  await browser.close();
}
