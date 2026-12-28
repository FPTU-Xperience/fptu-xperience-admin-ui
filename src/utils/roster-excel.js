import { createWorkbookBuffer, downloadBuffer } from './excel.js';
import { normalize } from './format.js';

export const MAX_ROSTER_ROWS = 10000;
export const MAX_ROSTER_BYTES = 5 * 1024 * 1024;
export const ROSTER_SHEET_NAME = 'DanhSachSinhVien';
export const ROSTER_EXCEL_TEMPLATE_HEADERS = ['email', 'studentCode', 'campusCode', 'status'];
export const ROSTER_EXCEL_EXPORT_HEADERS = [
  'email',
  'studentCode',
  'campusCode',
  'status',
  'fullName',
];

const HEADER_ALIASES = {
  email: ['email', 'email truong', 'email fpt', 'dia chi email'],
  studentCode: ['studentcode', 'student code', 'ma sinh vien', 'mssv', 'ma sv'],
  campusCode: ['campuscode', 'campus code', 'campus', 'co so', 'ma co so', 'ma campus'],
  status: ['status', 'trang thai', 'tinh trang'],
  userId: ['userid', 'user id'],
};

const CAMPUS_ALIASES = {
  han: 'HAN',
  'ha noi': 'HAN',
  hcm: 'HCM',
  'ho chi minh': 'HCM',
  'tp ho chi minh': 'HCM',
  'thanh pho ho chi minh': 'HCM',
  dan: 'DAN',
  'da nang': 'DAN',
  can: 'CAN',
  'can tho': 'CAN',
  qnh: 'QNH',
  'quy nhon': 'QNH',
};

const STATUS_ALIASES = {
  active: 'ACTIVE',
  'dang hoc': 'ACTIVE',
  'hoat dong': 'ACTIVE',
  inactive: 'INACTIVE',
  'khong hoat dong': 'INACTIVE',
  'nghi hoc': 'INACTIVE',
  'bao luu': 'INACTIVE',
  'tam ngung': 'INACTIVE',
};

function cleanLookupKey(value) {
  return normalize(value)
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function readCellText(cell) {
  const raw = cell?.value;
  if (raw == null) return '';
  if (typeof raw === 'object') {
    if (typeof raw.text === 'string') return raw.text.trim();
    if (raw.text && Array.isArray(raw.text.richText)) {
      return raw.text.richText
        .map((part) => part.text || '')
        .join('')
        .trim();
    }
    if (Array.isArray(raw.richText)) {
      return raw.richText
        .map((part) => part.text || '')
        .join('')
        .trim();
    }
    if (typeof cell.text === 'string') return cell.text.trim();
  }
  return String(cell.text ?? raw).trim();
}

function normalizeCampus(value, fallbackCampus = '') {
  const cleaned = cleanLookupKey(value);
  if (!cleaned) return fallbackCampus;
  if (Object.hasOwn(CAMPUS_ALIASES, cleaned)) return CAMPUS_ALIASES[cleaned];
  return String(value).trim().toUpperCase();
}

function normalizeStatus(value) {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return '';
  const cleaned = cleanLookupKey(trimmed);
  if (Object.hasOwn(STATUS_ALIASES, cleaned)) return STATUS_ALIASES[cleaned];
  return trimmed.toUpperCase();
}

function normalizeFallbackCampus(campusCode) {
  const normalized = String(campusCode || '')
    .trim()
    .toUpperCase();
  if (!normalized || normalized === 'GLOBAL') return '';
  return normalized;
}

export async function readRosterWorkbook(file, fallbackCampus = '') {
  if (!file || !file.name) {
    throw new Error('Vui lòng chọn tệp Excel .xlsx hoặc CSV (.csv).');
  }
  if (/\.xls$/i.test(file.name)) {
    throw new Error(
      'Định dạng .xls cũ chưa được hỗ trợ. Vui lòng lưu lại tệp thành .xlsx hoặc .csv UTF-8.',
    );
  }
  if (!/\.xlsx$/i.test(file.name)) {
    throw new Error('Vui lòng chọn tệp Excel .xlsx hoặc CSV (.csv).');
  }
  if (file.size > MAX_ROSTER_BYTES) {
    throw new Error('Dung lượng tệp tối đa là 5 MB.');
  }

  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  try {
    await book.xlsx.load(await file.arrayBuffer());
  } catch {
    throw new Error(
      'Không đọc được tệp Excel. Tệp có thể bị hỏng hoặc đang được bảo vệ bằng mật khẩu.',
    );
  }

  const sheet = book.getWorksheet(ROSTER_SHEET_NAME) || book.worksheets[0];
  if (!sheet || sheet.actualRowCount < 2) {
    throw new Error('Tệp Excel chưa có dòng dữ liệu sinh viên.');
  }
  if (sheet.actualRowCount > MAX_ROSTER_ROWS + 1) {
    throw new Error(`Mỗi lần nhập tối đa ${MAX_ROSTER_ROWS} dòng sinh viên.`);
  }

  const headerRow = sheet.getRow(1);
  const columns = {};
  headerRow.eachCell((cell, colNumber) => {
    const key = cleanLookupKey(readCellText(cell));
    if (!key) return;
    const field = Object.keys(HEADER_ALIASES).find((candidate) =>
      HEADER_ALIASES[candidate].includes(key),
    );
    if (field) {
      if (columns[field]) throw new Error(`Cột ${field} bị lặp trong dòng tiêu đề.`);
      columns[field] = colNumber;
    }
  });

  const normalizedFallback = normalizeFallbackCampus(fallbackCampus);
  const requiredFields = ['email', 'studentCode', 'status'];
  if (!columns.campusCode && !normalizedFallback) requiredFields.push('campusCode');
  const missing = requiredFields.filter((field) => !columns[field]);
  if (missing.length) {
    throw new Error(
      `Thiếu cột bắt buộc: ${missing.join(', ')}. Hãy tải mẫu Excel để dùng đúng cấu trúc.`,
    );
  }

  const rows = [];
  sheet.eachRow((row, rowIndex) => {
    if (rowIndex === 1) return;
    const rawValues = {};
    for (const [field, colNumber] of Object.entries(columns)) {
      const cell = row.getCell(colNumber);
      if (cell.formula || cell.value?.sharedFormula) {
        throw new Error(
          `Dòng ${rowIndex} chứa công thức Excel. Hãy dán dạng giá trị văn bản (Paste Values) trước khi tải lên.`,
        );
      }
      rawValues[field] = readCellText(cell);
    }

    const hasAnyValue = Object.values(rawValues).some(Boolean);
    if (!hasAnyValue) return;

    const entry = {
      email: rawValues.email || '',
      studentCode: rawValues.studentCode || '',
      campusCode: normalizeCampus(rawValues.campusCode, normalizedFallback),
      status: normalizeStatus(rawValues.status),
    };

    if (columns.userId && rawValues.userId) {
      const parsedUserId = /^\d+$/.test(rawValues.userId) ? Number(rawValues.userId) : NaN;
      if (Number.isSafeInteger(parsedUserId) && parsedUserId > 0) {
        entry.userId = parsedUserId;
      }
    }

    rows.push(entry);
  });

  if (!rows.length) {
    throw new Error('Tệp Excel chưa có dòng dữ liệu sinh viên.');
  }
  if (rows.length > MAX_ROSTER_ROWS) {
    throw new Error(`Mỗi lần nhập tối đa ${MAX_ROSTER_ROWS} dòng sinh viên.`);
  }

  return rows;
}

export function buildRosterTemplateWorkbookBuffer(campusCode = 'HAN') {
  const exampleCampus = normalizeFallbackCampus(campusCode) || 'HAN';
  return createWorkbookBuffer(ROSTER_SHEET_NAME, ROSTER_EXCEL_TEMPLATE_HEADERS, [
    ['se180001@fpt.edu.vn', 'SE180001', exampleCampus, 'ACTIVE'],
    ['se180002@fpt.edu.vn', 'SE180002', exampleCampus, 'INACTIVE'],
  ]);
}

export function buildRosterExportWorkbookBuffer(rows = [], fallbackCampus = '') {
  const normalizedFallback = normalizeFallbackCampus(fallbackCampus);
  const sheetRows = (rows || []).map((row) => [
    row?.email ?? '',
    row?.studentCode ?? '',
    String(row?.campusCode || normalizedFallback || '')
      .trim()
      .toUpperCase(),
    row?.active ? 'ACTIVE' : 'INACTIVE',
    row?.fullName ?? '',
  ]);
  return createWorkbookBuffer(ROSTER_SHEET_NAME, ROSTER_EXCEL_EXPORT_HEADERS, sheetRows);
}

export async function downloadRosterExcelTemplate(campusCode = 'HAN') {
  const buffer = await buildRosterTemplateWorkbookBuffer(campusCode);
  downloadBuffer(buffer, 'student-roster-template.xlsx');
}

export async function downloadRosterExcelExport(rows = [], season = '', campus = '') {
  const buffer = await buildRosterExportWorkbookBuffer(rows, campus);
  const suffix = [season, campus].filter(Boolean).join('-');
  downloadBuffer(buffer, suffix ? `student-roster-${suffix}.xlsx` : 'student-roster.xlsx');
}
