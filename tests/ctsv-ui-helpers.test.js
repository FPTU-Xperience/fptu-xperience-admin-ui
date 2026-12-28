import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {
  PILLARS,
  RESULTS,
  RESULT_LABELS,
  ROLES,
  ROLE_LABELS,
  SCALES,
  SCALE_LABELS,
  TIERS,
  TIER_LABELS,
  balanceRemainingPercent,
  calculateRawPoints,
  equalizePercents,
  percentUnits,
  percentsToWeights,
  pillarLabel,
  sumPercentUnits,
  weightsToPercents,
} from '../src/utils/scoring-weights.js';
import { resolveBreadcrumb } from '../src/utils/breadcrumb.js';
import { nextSortState, sortRows } from '../src/utils/table-sort.js';
import {
  ROSTER_CSV_HEADERS,
  buildRosterExportCsv,
  buildRosterTemplateCsv,
  escapeCsvCell,
} from '../src/utils/roster-csv.js';
import {
  buildRosterExportWorkbookBuffer,
  buildRosterTemplateWorkbookBuffer,
  readRosterWorkbook,
} from '../src/utils/roster-excel.js';

test('scoring weights preserve four decimal places and translate all enum options', () => {
  for (const t of TIERS) assert.ok(TIER_LABELS[t]);
  for (const r of ROLES) assert.ok(ROLE_LABELS[r]);
  for (const s of SCALES) assert.ok(SCALE_LABELS[s]);
  for (const res of RESULTS) assert.ok(RESULT_LABELS[res]);
  for (const p of PILLARS) assert.notEqual(pillarLabel(p), p);

  for (const count of [1, 2, 3]) {
    const equal = equalizePercents(count);
    assert.equal(equal.length, count);
    const split = equal.map((percent, i) => ({ pillar: PILLARS[i], percent }));
    assert.equal(sumPercentUnits(split), 10000);
    const weights = percentsToWeights(split);
    const total = Number(weights.reduce((sum, item) => sum + item.weight, 0).toFixed(4));
    assert.equal(total, 1);
  }

  const oddPercents = [
    { pillar: 'Academic', percent: 33 },
    { pillar: 'Research', percent: 33 },
    { pillar: 'Global', percent: 34 },
  ];
  const weights = percentsToWeights(oddPercents);
  assert.deepEqual(weights, [
    { pillar: 'Academic', weight: 0.33 },
    { pillar: 'Research', weight: 0.33 },
    { pillar: 'Global', weight: 0.34 },
  ]);

  const blueprint = [
    { pillar: 'Academic', weight: 0.3333 },
    { pillar: 'Research', weight: 0.3333 },
    { pillar: 'Global', weight: 0.3334 },
  ];
  const displayed = weightsToPercents(blueprint);
  assert.deepEqual(displayed.map(({ percent }) => percent), [33.33, 33.33, 33.34]);
  assert.deepEqual(percentsToWeights(displayed), blueprint);
  assert.equal(weightsToPercents([{ pillar: 'Academic', weight: 0.0001 }])[0].percent, 0.01);
  assert.equal(percentUnits('0.01'), 1);
  assert.ok(Number.isNaN(percentUnits('33.333')));
  assert.equal(sumPercentUnits(displayed.map((item) => ({ ...item, percent: 33.33 }))), 9999);

  const balanced = balanceRemainingPercent(
    [
      { pillar: 'Academic', percent: 65.01 },
      { pillar: 'Community', percent: 10 },
    ],
    1,
  );
  assert.equal(balanced[1].percent, 34.99);

  assert.equal(
    calculateRawPoints({ tier: 'T3', role: 'Organizer', scale: 'International', result: 'Prize' }),
    768,
  );
});

test('resolveBreadcrumb returns level-1 section and level-2 tab labels for CTSV and Admin', () => {
  assert.deepEqual(resolveBreadcrumb('/ctsv/work', ''), {
    spaceLabel: 'Công tác sinh viên',
    sectionLabel: 'Việc cần xử lý',
    tabLabel: 'Cần xử lý',
  });
  assert.deepEqual(resolveBreadcrumb('/ctsv/clubs', '?view=requests&type=transfer'), {
    spaceLabel: 'Công tác sinh viên',
    sectionLabel: 'Câu lạc bộ',
    tabLabel: 'Hồ sơ & yêu cầu',
  });
  assert.deepEqual(resolveBreadcrumb('/ctsv/reports/42', '', { navigationOwner: 'clubs' }), {
    spaceLabel: 'Công tác sinh viên',
    sectionLabel: 'Câu lạc bộ',
    tabLabel: 'Chi tiết hồ sơ',
  });
  assert.deepEqual(resolveBreadcrumb('/ctsv/clubs/1', '?view=overview'), {
    spaceLabel: 'Công tác sinh viên',
    sectionLabel: 'Câu lạc bộ',
    tabLabel: 'Chi tiết câu lạc bộ',
  });
  assert.deepEqual(resolveBreadcrumb('/admin/configuration', '?view=verifiers', null, true), {
    spaceLabel: 'Quản trị hệ thống',
    sectionLabel: 'Cấu hình & tích hợp',
    tabLabel: 'Phân công xác minh',
  });
});

test('table-sort sorts Vietnamese labels, numbers, and nulls deterministically and cycles sort state', () => {
  const columns = [
    { key: 'name', sortValue: (r) => r.name },
    { key: 'score', sortValue: (r) => r.score },
  ];
  const rows = [
    { id: 1, name: 'Đoàn', score: 20 },
    { id: 2, name: 'An', score: null },
    { id: 3, name: 'Bình', score: 5 },
  ];
  const byNameAsc = sortRows(rows, { key: 'name', direction: 'asc' }, columns);
  assert.deepEqual(
    byNameAsc.map((r) => r.id),
    [2, 3, 1],
  );
  const byScoreDesc = sortRows(rows, { key: 'score', direction: 'desc' }, columns);
  assert.deepEqual(
    byScoreDesc.map((r) => r.id),
    [1, 3, 2],
  );

  let state = nextSortState(null, 'name');
  assert.deepEqual(state, { key: 'name', direction: 'asc' });
  state = nextSortState(state, 'name');
  assert.deepEqual(state, { key: 'name', direction: 'desc' });
  state = nextSortState(state, 'name');
  assert.equal(state, null);
});

test('roster-csv builds BOM-free CRLF template and export CSV compatible with backend parser', () => {
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeCsvCell('a,b'), '"a,b"');
  assert.equal(escapeCsvCell('say "hi"'), '"say ""hi"""');
  assert.equal(escapeCsvCell(null), '');

  assert.equal(buildRosterTemplateCsv(), `${ROSTER_CSV_HEADERS.join(',')}\r\n`);

  const exported = buildRosterExportCsv(
    [
      { email: 'sv1@fpt.edu.vn', studentCode: 'SE170001', active: true },
      { email: 'sv2@fpt.edu.vn', studentCode: 'HE170002', campusCode: 'DAN', active: false },
      { email: 'sv,3@fpt.edu.vn', studentCode: 'SS"3', campusCode: 'HAN', active: true },
    ],
    'hcm',
  );
  assert.ok(!exported.startsWith('\uFEFF'));
  assert.deepEqual(exported.split('\r\n'), [
    'email,studentCode,campusCode,status',
    'sv1@fpt.edu.vn,SE170001,HCM,ACTIVE',
    'sv2@fpt.edu.vn,HE170002,DAN,INACTIVE',
    '"sv,3@fpt.edu.vn","SS""3",HAN,ACTIVE',
    '',
  ]);
});

test('roster-excel round-trips exported workbook, normalizes Vietnamese headers/statuses, and rejects formulas/.xls', async () => {
  const asXlsxFile = (buffer, name = 'roster.xlsx') => ({
    name,
    size: buffer.byteLength,
    arrayBuffer: async () => buffer,
  });

  const exportBuffer = await buildRosterExportWorkbookBuffer(
    [
      {
        email: 'an.nguyen@fpt.edu.vn',
        studentCode: 'SE180001',
        campusCode: 'HAN',
        active: true,
        fullName: 'Nguyễn An',
      },
      {
        email: 'binh.tran@fpt.edu.vn',
        studentCode: 'HE180002',
        active: false,
        fullName: 'Trần Bình',
      },
    ],
    'han',
  );
  const roundTripped = await readRosterWorkbook(asXlsxFile(exportBuffer), 'HAN');
  assert.deepEqual(roundTripped, [
    { email: 'an.nguyen@fpt.edu.vn', studentCode: 'SE180001', campusCode: 'HAN', status: 'ACTIVE' },
    {
      email: 'binh.tran@fpt.edu.vn',
      studentCode: 'HE180002',
      campusCode: 'HAN',
      status: 'INACTIVE',
    },
  ]);

  const templateBuffer = await buildRosterTemplateWorkbookBuffer();
  const template = new ExcelJS.Workbook();
  await template.xlsx.load(templateBuffer);
  assert.equal(template.worksheets[0].actualRowCount, 1);
  assert.deepEqual(template.worksheets[0].getRow(1).values.slice(1), ROSTER_CSV_HEADERS);
  await assert.rejects(readRosterWorkbook(asXlsxFile(templateBuffer), 'HCM'), /chưa có dòng dữ liệu/);

  const vnBook = new ExcelJS.Workbook();
  const vnSheet = vnBook.addWorksheet('Sheet1');
  vnSheet.addRow(['Email trường', 'Mã sinh viên', 'Trạng thái']);
  vnSheet.addRow([{ text: 'chi.le@fpt.edu.vn', hyperlink: 'mailto:chi.le@fpt.edu.vn' }, 'SS180003', 'Đang học']);
  vnSheet.addRow(['dung.pham@fpt.edu.vn', 'AI180004', 'Không hoạt động']);
  const vnRows = await readRosterWorkbook(asXlsxFile(await vnBook.xlsx.writeBuffer()), 'HCM');
  assert.deepEqual(vnRows, [
    { email: 'chi.le@fpt.edu.vn', studentCode: 'SS180003', campusCode: 'HCM', status: 'ACTIVE' },
    { email: 'dung.pham@fpt.edu.vn', studentCode: 'AI180004', campusCode: 'HCM', status: 'INACTIVE' },
  ]);

  const formulaBook = new ExcelJS.Workbook();
  const formulaSheet = formulaBook.addWorksheet('Sheet1');
  formulaSheet.addRow(['email', 'studentCode', 'campusCode', 'status']);
  formulaSheet.addRow(['sv1@fpt.edu.vn', { formula: '1+1', result: 2 }, 'HAN', 'ACTIVE']);
  await assert.rejects(
    readRosterWorkbook(asXlsxFile(await formulaBook.xlsx.writeBuffer()), 'HAN'),
    /công thức Excel/,
  );

  await assert.rejects(
    readRosterWorkbook({ name: 'old.xls', size: 128, arrayBuffer: async () => new ArrayBuffer(8) }, 'HAN'),
    /\.xls/,
  );
});
