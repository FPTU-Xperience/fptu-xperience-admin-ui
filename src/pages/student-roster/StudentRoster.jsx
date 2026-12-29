import './StudentRoster.css';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  KeyRound,
  RefreshCw,
  Search,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useListQuery, usePageBound } from '../../hooks/useListQuery.js';
import '../../components/operations/Operations.css';
import { useAuth } from '../../context/AuthContext.jsx';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';
import api from '../../services/api.js';
import { createImplementedContracts } from '../../services/implemented-contracts.js';
import {
  AlertBanner,
  Badge,
  Button,
  DataTable,
  Panel,
  SideDrawer,
  SkeletonStatGrid,
  StatCard,
} from '../../components/ui/index.js';
import { PageNavigation } from '../../components/operations/operation-state/OperationState.jsx';
import { useCampusScope } from '../../hooks/useCampusScope.js';
import { selectedCampus } from '../../services/campus-scope.js';
import CampusField from '../../components/operations/CampusField.jsx';
import { buildRosterExportCsv, buildRosterTemplateCsv } from '../../utils/roster-csv.js';
import {
  downloadRosterExcelExport,
  downloadRosterExcelTemplate,
  readRosterWorkbook,
} from '../../utils/roster-excel.js';
import { StudentEnrollmentModal } from './StudentEnrollmentModal.jsx';

const contracts = createImplementedContracts(api);
const number = new Intl.NumberFormat('vi-VN');
const expiry = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
const updatedAtFmt = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

const STATUS_FILTERS = [
  { value: '', label: 'Tất cả' },
  { value: 'ACTIVE', label: 'Đang học' },
  { value: 'INACTIVE', label: 'Không hoạt động' },
];

const PAGE_SIZE_OPTIONS = [20, 50, 100];

const rowErrors = {
  SCHOOL_EMAIL_REQUIRED: 'Địa chỉ email không hợp lệ.',
  INVALID_ROW: 'Kiểm tra mã sinh viên, mã campus và trạng thái ACTIVE hoặc INACTIVE.',
  DUPLICATE_IDENTITY: 'Email hoặc mã sinh viên bị trùng trong tệp.',
  IDENTITY_MISMATCH: 'Thông tin trong tệp không khớp tài khoản hoặc campus đang lưu.',
  STUDENT_NOT_ELIGIBLE:
    'Kiểm tra loại tài khoản. Dòng ACTIVE cần tài khoản sinh viên đang hoạt động và không bị khóa.',
};

function formatUpdatedAt(value) {
  if (!value) return '';
  const ts = Date.parse(value);
  return Number.isFinite(ts) ? updatedAtFmt.format(ts) : '';
}

function downloadCsvFile(content, filename) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function RosterPreview({ preview, expired, stale, busy, onCancel, onCommit }) {
  const valid = preview.canCommit && preview.rowCount > 0;
  const unchanged = preview.unchanged ?? preview.rowCount - preview.additions - preview.updates;
  const hasChanges = preview.additions > 0 || preview.updates > 0 || preview.omissions > 0;

  return (
    <section className="student-roster-preview" aria-labelledby="student-roster-preview-title">
      <div className="roster-preview-heading">
        <h3 id="student-roster-preview-title">Xem trước thay đổi</h3>
        <span>{number.format(preview.rowCount)} dòng trong tệp</span>
      </div>
      {valid && (
        <>
          <dl className="roster-change-counts" aria-label="Thay đổi dự kiến">
            <div>
              <dt>Thêm vào danh sách</dt>
              <dd>{number.format(preview.additions)}</dd>
            </div>
            <div>
              <dt>Cập nhật</dt>
              <dd>{number.format(preview.updates)}</dd>
            </div>
            <div>
              <dt>Bỏ khỏi danh sách</dt>
              <dd>{number.format(preview.omissions)}</dd>
            </div>
            <div>
              <dt>Giữ nguyên</dt>
              <dd>{number.format(unchanged)}</dd>
            </div>
          </dl>
          {hasChanges ? (
            <>
              {preview.newAccounts > 0 && (
                <p className="roster-preview-note">
                  Sẽ tạo {number.format(preview.newAccounts)} tài khoản sinh viên khi xác nhận.
                </p>
              )}
              {preview.omissions > 0 && (
                <AlertBanner variant="warning">
                  {number.format(preview.omissions)} sinh viên vắng mặt trong tệp sẽ bị bỏ khỏi danh sách của kỳ này.
                  Tài khoản và lịch sử của họ vẫn được lưu.
                </AlertBanner>
              )}
            </>
          ) : (
            <AlertBanner variant="success">
              Tệp trùng với danh sách hiện tại. Không có dữ liệu sinh viên thay đổi.
            </AlertBanner>
          )}
        </>
      )}
      {preview.errors?.length > 0 && (
        <div className="roster-preview-alert" role="alert">
          <AlertTriangle size={17} aria-hidden="true" />
          <div>
            <strong>Cần sửa {number.format(preview.errors.length)} lỗi trước khi xác nhận</strong>
            <ul tabIndex={0} aria-label="Lỗi trong tệp CSV">
              {preview.errors.map((issue) => (
                <li key={`${issue.row}:${issue.code}`}>
                  <strong>Bản ghi {issue.row}.</strong> {rowErrors[issue.code] ?? issue.message}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {preview.rowCount === 0 && (
        <AlertBanner variant="error">CSV chưa có bản ghi sinh viên.</AlertBanner>
      )}
      {expired && (
        <AlertBanner variant="error">
          Bản xem trước đã hết hạn. Chọn lại tệp để xem trước mới.
        </AlertBanner>
      )}
      {stale && (
        <AlertBanner variant="error">
          Danh sách đã thay đổi. Chọn lại tệp để đối chiếu với bản mới nhất.
        </AlertBanner>
      )}
      <div className="roster-preview-footer">
        <span>{!expired && `Có hiệu lực đến ${expiry.format(new Date(preview.expiresAt))}`}</span>
        <div className="roster-import-actions">
          <Button type="button" onClick={onCancel} disabled={busy}>
            Hủy xem trước
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={onCommit}
            busy={busy}
            disabled={!valid || expired || stale}
          >
            {busy ? 'Đang xác nhận…' : 'Xác nhận thay danh sách'}
          </Button>
        </div>
      </div>
    </section>
  );
}

export function StudentRoster() {
  const { user } = useAuth();
  const { season } = useWorkspace();
  const campusAuthority = useCampusScope(user);
  const defaultCampus = user?.campusCode === 'GLOBAL' ? '' : user?.campusCode || '';
  const {
    campus: requestedCampus,
    setCampus,
    q,
    status,
    page,
    setPage,
    pageSize,
    update,
  } = useListQuery({
    campus: defaultCampus,
    q: '',
    status: '',
    page: 1,
    pageSize: 20,
  });

  const campus = selectedCampus(campusAuthority.data, requestedCampus);
  const safeStatus = status === 'ACTIVE' || status === 'INACTIVE' ? status : '';
  const safePageSize = PAGE_SIZE_OPTIONS.includes(pageSize) ? pageSize : 20;
  const scope = `${user?.id}:${season}:${campus}`;
  const listKey = `${scope}:${page}:${safePageSize}:${q}:${safeStatus}`;

  const [result, setResult] = useState(null);
  const [preview, setPreview] = useState(null);
  const [fileName, setFileName] = useState('');
  const [expiredPreview, setExpiredPreview] = useState(null);
  const [revision, setRevision] = useState(0);
  const [operation, setOperation] = useState(null);
  const [exportFormat, setExportFormat] = useState(null);
  const [templateBusy, setTemplateBusy] = useState(false);
  const [enrollment, setEnrollment] = useState(null);
  const [listError, setListError] = useState('');
  const [importError, setImportError] = useState('');
  const [exportError, setExportError] = useState('');
  const [notice, setNotice] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [searchDraft, setSearchDraft] = useState(q);
  const [sort, setSort] = useState(null);
  const [density, setDensity] = useState('comfortable');

  const generation = useRef(0);
  const lock = useRef(false);
  const input = useRef(null);
  const dragDepth = useRef(0);
  const previousSeason = useRef(season);

  const previewDeadline = Date.parse(preview?.expiresAt);
  const previewExpired = Boolean(
    preview && (expiredPreview === preview || !(previewDeadline > Date.now())),
  );
  const currentList = result?.key === listKey ? result : null;
  const currentPreview = preview?.scope === scope ? preview : null;
  const stalePreview = Boolean(
    currentList && currentPreview && currentPreview.baseVersion !== currentList.version,
  );
  const busy = Boolean(operation);
  const exporting = Boolean(exportFormat);

  const currentEnrollment = enrollment?.scope === scope ? enrollment : null;
  usePageBound(page, currentList?.totalPages, Boolean(currentList), setPage);

  useEffect(() => {
    setSearchDraft(q);
  }, [q]);

  useEffect(() => {
    const trimmed = searchDraft.trim();
    if (trimmed === q) return undefined;
    const timer = setTimeout(() => {
      update({ q: trimmed, page: 1 }, { replace: true });
    }, 250);
    return () => clearTimeout(timer);
  }, [searchDraft, q]);

  useEffect(() => {
    if (!preview || previewExpired) return undefined;
    const timeout = setTimeout(
      () => setExpiredPreview(preview),
      Math.max(0, previewDeadline - Date.now()),
    );
    return () => clearTimeout(timeout);
  }, [preview, previewDeadline, previewExpired]);

  useEffect(() => {
    if (previousSeason.current && previousSeason.current !== season) setPage(1);
    previousSeason.current = season;
    setPreview(null);
    setFileName('');
    setImportError('');
    setExportError('');
    setNotice('');
    setEnrollment(null);
    dragDepth.current = 0;
    setDragActive(false);
    return () => {
      generation.current++;
    };
  }, [season, campus, user?.id]);

  useEffect(() => {
    let active = true;
    setResult(null);
    setListError('');
    if (season && campus) {
      const requestParams = { campusCode: campus, page, pageSize: safePageSize };
      if (q.trim()) requestParams.search = q.trim();
      if (safeStatus) requestParams.status = safeStatus;
      contracts.roster
        .get(season, requestParams)
        .then((value) => {
          if (!active) return;
          if (value.campusCode !== campus || value.semesterId !== season) {
            throw new Error('Roster không khớp campus/học kỳ đang chọn.');
          }
          setResult({ ...value, key: listKey });
        })
        .catch((issue) => {
          if (active) setListError(issue.message);
        });
    }
    return () => {
      active = false;
    };
  }, [season, campus, page, safePageSize, q, safeStatus, revision, user?.id]);

  const activeCampusOption = campusAuthority.data?.campuses?.find((item) => item.code === campus);
  const campusLabel = activeCampusOption?.name || campus;
  const canSelectCampus = Boolean(campusAuthority.data?.canSelectCampus);
  const loadingList = Boolean(season && campus && !currentList && !listError);
  const hasFilters = Boolean(q.trim() || safeStatus);

  const upload = async (file) => {
    if (!file || !currentList || lock.current) return;
    lock.current = true;
    setOperation('preview');
    setPreview(null);
    setFileName(file.name);
    setImportError('');
    setNotice('');
    const current = generation.current;
    try {
      let value;
      if (/\.xlsx$/i.test(file.name)) {
        const rows = await readRosterWorkbook(file, campus);
        if (generation.current !== current) return;
        value = await contracts.roster.previewRows(season, rows, currentList.version, campus);
      } else if (/\.csv$/i.test(file.name)) {
        value = await contracts.roster.preview(season, file, currentList.version, campus);
      } else if (/\.xls$/i.test(file.name)) {
        throw new Error(
          'Định dạng .xls cũ chưa được hỗ trợ. Vui lòng lưu lại tệp thành .xlsx hoặc .csv UTF-8.',
        );
      } else {
        throw new Error('Vui lòng chọn tệp Excel (.xlsx) hoặc CSV (.csv) tối đa 5 MB.');
      }
      if (generation.current === current) {
        setPreview({ ...value, scope, commitKey: crypto.randomUUID() });
      }
    } catch (issue) {
      if (generation.current === current) {
        setImportError(
          issue.status === 409 ? 'Danh sách đã thay đổi. Vui lòng chọn lại tệp.' : issue.message,
        );
        if (issue.status === 409) setRevision((x) => x + 1);
      }
    } finally {
      lock.current = false;
      setOperation(null);
    }
  };

  const commit = async () => {
    if (!currentPreview?.canCommit || !(currentPreview.rowCount > 0) || stalePreview || lock.current) {
      return;
    }
    if (previewExpired || previewDeadline <= Date.now()) {
      setExpiredPreview(preview);
      return;
    }
    lock.current = true;
    setOperation('commit');
    setImportError('');
    const current = generation.current;
    try {
      const saved = await contracts.roster.commit(
        season,
        currentPreview,
        campus,
        currentPreview.commitKey,
      );
      if (generation.current === current) {
        setPreview(null);
        setFileName('');
        setImportOpen(false);
        setNotice(
          `Đã xác nhận danh sách. ${number.format(saved.activeCount)} đang học · ${number.format(saved.inactiveCount)} không hoạt động.`,
        );
        setRevision((x) => x + 1);
      }
    } catch (issue) {
      if (generation.current === current) {
        setImportError(
          issue.status === 409
            ? 'Danh sách hoặc tài khoản đã thay đổi. Vui lòng chọn lại tệp.'
            : issue.message,
        );
        if ([409, 410, 422].includes(issue.status)) setPreview(null);
        if (issue.status === 409) setRevision((x) => x + 1);
      }
    } finally {
      lock.current = false;
      setOperation(null);
    }
  };

  const templateCsv = () => {
    downloadCsvFile(buildRosterTemplateCsv(), 'student-roster.csv');
  };

  const templateExcel = async () => {
    if (templateBusy) return;
    setTemplateBusy(true);
    setImportError('');
    try {
      await downloadRosterExcelTemplate();
    } catch (issue) {
      setImportError(issue?.message || 'Không thể tạo tệp mẫu Excel.');
    } finally {
      setTemplateBusy(false);
    }
  };

  const exportRoster = async (format) => {
    if (!season || !campus || busy || exporting) return;
    setExportFormat(format);
    setExportError('');
    const current = generation.current;
    try {
      const allRows = await contracts.roster.exportRows(season, campus);
      if (generation.current !== current) return;
      if (!allRows.length) {
        setExportError('Chưa có sinh viên nào trong danh sách để xuất tệp.');
        return;
      }
      if (format === 'xlsx') {
        await downloadRosterExcelExport(allRows, season, campus);
      } else {
        downloadCsvFile(
          buildRosterExportCsv(allRows, campus),
          `student-roster-${season}-${campus}.csv`,
        );
      }
    } catch (issue) {
      if (generation.current === current) {
        setExportError(issue?.message || 'Không thể xuất danh sách sinh viên.');
      }
    } finally {
      setExportFormat(null);
    }
  };

  const columns = useMemo(
    () => [
      {
        key: 'studentCode',
        label: 'Mã sinh viên',
        sortable: true,
        sortValue: (row) => row.studentCode || '',
        render: (row) => <span className="roster-student-code">{row.studentCode}</span>,
      },
      {
        key: 'fullName',
        label: 'Họ tên',
        sortable: true,
        sortValue: (row) => row.fullName || '',
        render: (row) => <span className="roster-student-name">{row.fullName || 'Chưa có tên'}</span>,
      },
      {
        key: 'email',
        label: 'Email',
        sortable: true,
        sortValue: (row) => row.email || '',
        render: (row) => <span className="roster-email">{row.email}</span>,
      },
      {
        key: 'status',
        label: 'Trạng thái',
        sortable: true,
        sortValue: (row) => (row.active ? 1 : 0),
        render: (row) => (
          <div className="roster-status-cell">
            <Badge tone={row.active ? 'green' : 'neutral'} dot>
              {row.active ? 'Đang học' : 'Không hoạt động'}
            </Badge>
            {row.accountAvailable === false && (
              <Badge tone="red">Tài khoản không khả dụng</Badge>
            )}
          </div>
        ),
      },
      {
        key: 'account-actions',
        label: 'Tài khoản',
        render: (row) => row.canSetInitialPassword ? (
          <Button type="button" icon={KeyRound} disabled={busy} onClick={() => setEnrollment({ scope, student: row })}>
            Cấp mật khẩu lần đầu
          </Button>
        ) : '—',
      },
    ],
    [busy, scope],
  );

  const hasFullCounts = typeof currentList?.totalRosterCount === 'number';
  const totalRosterCount = hasFullCounts
    ? currentList.totalRosterCount
    : hasFilters
      ? null
      : currentList?.totalItems ?? 0;
  const activeCount = typeof currentList?.activeCount === 'number' ? currentList.activeCount : null;
  const inactiveCount =
    typeof currentList?.inactiveCount === 'number' ? currentList.inactiveCount : null;
  const formattedUpdatedAt = formatUpdatedAt(currentList?.importedAt);
  const sourceLabel =
    currentList?.availability === 'AVAILABLE'
      ? currentList.source === 'CARRY_FORWARD'
        ? 'Danh sách chuyển từ kỳ trước'
        : 'Danh sách chính thức của campus'
      : 'Học kỳ chưa có danh sách được nhập';

  const exportDisabled =
    busy ||
    exporting ||
    !currentList ||
    (hasFullCounts ? currentList.totalRosterCount === 0 : currentList.totalItems === 0 && !hasFilters);

  const resetFilters = () => {
    setSearchDraft('');
    update({ q: '', status: '', page: 1 }, { replace: true });
  };

  const openImportDrawer = () => {
    setImportError('');
    setImportOpen(true);
  };

  const closeImportDrawer = () => {
    if (busy) return;
    dragDepth.current = 0;
    setDragActive(false);
    setImportOpen(false);
  };

  const handleDropZoneDragEnter = (event) => {
    if (busy || !currentList) return;
    event.preventDefault();
    dragDepth.current += 1;
    setDragActive(true);
  };

  const handleDropZoneDragOver = (event) => {
    if (busy || !currentList) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  };

  const handleDropZoneDragLeave = (event) => {
    if (busy || !currentList) return;
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragActive(false);
  };

  const handleDropZoneDrop = (event) => {
    event.preventDefault();
    dragDepth.current = 0;
    setDragActive(false);
    if (busy || !currentList) return;
    const file = event.dataTransfer?.files?.[0];
    if (file) upload(file);
  };

  return (
    <div className="student-roster-page">
      {campusAuthority.error && (
        <AlertBanner
          className="student-roster-banner"
          variant="error"
          onRetry={campusAuthority.retry}
          retryLabel="Tải lại phạm vi campus"
        >
          {campusAuthority.error}
        </AlertBanner>
      )}

      {notice && (
        <AlertBanner className="student-roster-banner" variant="success">
          {notice}
        </AlertBanner>
      )}

      {exportError && (
        <AlertBanner className="student-roster-banner" variant="error">
          {exportError}
        </AlertBanner>
      )}

      {loadingList ? (
        <div className="student-roster-stats-skeleton">
          <SkeletonStatGrid count={4} />
        </div>
      ) : currentList ? (
        <div className="student-roster-stats">
          <StatCard
            label="Tổng sinh viên"
            value={totalRosterCount !== null ? number.format(totalRosterCount) : '—'}
            note={season ? `Học kỳ ${season}` : 'Chưa chọn học kỳ'}
            icon={Users}
            tone="blue"
          />
          <StatCard
            label="Đang học"
            value={activeCount !== null ? number.format(activeCount) : '—'}
            note={
              activeCount !== null && totalRosterCount
                ? `${Math.round((activeCount / totalRosterCount) * 100)}% tổng danh sách`
                : 'Đủ điều kiện tham gia'
            }
            icon={UserCheck}
            tone="green"
          />
          <StatCard
            label="Không hoạt động"
            value={inactiveCount !== null ? number.format(inactiveCount) : '—'}
            note="Không đủ điều kiện học kỳ"
            icon={UserX}
            tone="orange"
          />
          <div className="student-roster-stat-updated">
            <StatCard
              label="Cập nhật gần nhất"
              value={
                formattedUpdatedAt ||
                (currentList.availability === 'AVAILABLE' ? 'Đã đồng bộ' : 'Chưa nhập')
              }
              note={campusLabel ? `${sourceLabel} · ${campusLabel}` : sourceLabel}
              icon={CalendarClock}
              tone="purple"
            />
          </div>
        </div>
      ) : null}

      <Panel
        className="student-roster-list"
        title={season ? `Danh sách sinh viên · ${season}` : 'Danh sách sinh viên'}
        description={
          <span>
            {currentList ? sourceLabel : 'Quản lý danh sách sinh viên theo học kỳ và campus.'}
            {!canSelectCampus && campusLabel && (
              <>
                {' · '}
                <Badge tone="blue">{campusLabel}</Badge>
              </>
            )}
          </span>
        }
        action={
          <div className="roster-panel-actions">
            <Button
              type="button"
              variant="primary"
              icon={FileUp}
              disabled={busy || !season || !campus || !currentList}
              onClick={openImportDrawer}
            >
              Nhập danh sách
            </Button>
            <Button
              type="button"
              icon={FileSpreadsheet}
              disabled={exportDisabled}
              busy={exportFormat === 'xlsx'}
              onClick={() => exportRoster('xlsx')}
            >
              {exportFormat === 'xlsx' ? 'Đang xuất Excel…' : 'Xuất Excel'}
            </Button>
            <Button
              type="button"
              icon={Download}
              disabled={exportDisabled}
              busy={exportFormat === 'csv'}
              onClick={() => exportRoster('csv')}
            >
              {exportFormat === 'csv' ? 'Đang xuất CSV…' : 'Xuất CSV'}
            </Button>
            <Button
              type="button"
              icon={RefreshCw}
              disabled={busy || exporting || !season || !campus}
              onClick={() => setRevision((x) => x + 1)}
            >
              Tải lại
            </Button>
            <Button type="button" icon={UserPlus} variant="primary" disabled={busy || !currentList} onClick={() => {
              setEnrollment({ scope, version: currentList.version });
            }}>
              Thêm sinh viên
            </Button>
          </div>
        }
      >
        <div className="student-roster-body" aria-busy={busy || loadingList || undefined}>
          {(!season || (!campus && !campusAuthority.error && campusAuthority.data)) && (
            <AlertBanner variant="info">
              Chọn học kỳ và campus để xem hoặc nhập danh sách sinh viên.
            </AlertBanner>
          )}

          {season && campus && (
            <div className="roster-toolbar">
              {canSelectCampus && (
                <div className="roster-toolbar-campus">
                  <CampusField
                    scope={campusAuthority}
                    value={campus}
                    onChange={(nextCampus) => setCampus(nextCampus)}
                    busy={busy}
                  />
                </div>
              )}

              <form
                className="roster-search-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  update({ q: searchDraft.trim(), page: 1 }, { replace: true });
                }}
              >
                <label className="roster-search-box" aria-label="Tìm sinh viên">
                  <Search size={16} aria-hidden="true" />
                  <input
                    type="search"
                    value={searchDraft}
                    onChange={(event) => setSearchDraft(event.target.value)}
                    placeholder="Tìm theo mã SV, họ tên hoặc email…"
                    disabled={busy}
                  />
                  {searchDraft && (
                    <button
                      type="button"
                      className="roster-search-clear"
                      aria-label="Xóa từ khóa tìm kiếm"
                      onClick={() => {
                        setSearchDraft('');
                        update({ q: '', page: 1 }, { replace: true });
                      }}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  )}
                </label>
              </form>

              <div className="roster-filter-chips" role="group" aria-label="Lọc trạng thái sinh viên">
                {STATUS_FILTERS.map((opt) => (
                  <button
                    key={opt.value || 'all'}
                    type="button"
                    className="roster-filter-chip"
                    aria-pressed={safeStatus === opt.value}
                    disabled={busy}
                    onClick={() => update({ status: opt.value, page: 1 }, { replace: true })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {listError && (
            <AlertBanner variant="error" onRetry={() => setRevision((x) => x + 1)}>
              {listError}
            </AlertBanner>
          )}

          {season && campus && !listError && (
            <>
              <DataTable
                columns={columns}
                rows={currentList?.items || []}
                rowKey={(row) => row.userId}
                ariaLabel="Bảng sinh viên theo học kỳ"
                tableClassName="student-roster-data-table"
                sort={sort}
                onSortChange={setSort}
                density={density}
                onDensityChange={setDensity}
                pageSize={safePageSize}
                pageSizeOptions={PAGE_SIZE_OPTIONS}
                onPageSizeChange={(nextSize) => update({ pageSize: nextSize, page: 1 })}
                loading={loadingList}
                skeletonRows={6}
                toolbarExtra={
                  currentList && hasFilters ? (
                    <span className="roster-filter-summary">
                      Đang hiển thị{' '}
                      <strong>{number.format(currentList.totalItems)}</strong> kết quả phù hợp ·{' '}
                      <button type="button" className="roster-reset-link" onClick={resetFilters}>
                        Xóa bộ lọc
                      </button>
                    </span>
                  ) : null
                }
                empty={
                  currentList ? (
                    <div className="roster-empty-state">
                      {hasFilters ? (
                        <>
                          <p>Không tìm thấy sinh viên phù hợp với bộ lọc hiện tại.</p>
                          <Button type="button" onClick={resetFilters}>
                            Xóa bộ lọc
                          </Button>
                        </>
                      ) : (
                        <>
                          <p>
                            {currentList.availability === 'AVAILABLE'
                              ? 'Chưa có sinh viên trong danh sách.'
                              : 'Học kỳ chưa có danh sách được nhập.'}
                          </p>
                          <Button
                            type="button"
                            variant="primary"
                            icon={FileUp}
                            disabled={busy}
                            onClick={openImportDrawer}
                          >
                            Nhập danh sách
                          </Button>
                        </>
                      )}
                    </div>
                  ) : null
                }
              />

              {currentList?.items.length > 0 && (
                <PageNavigation
                  page={page}
                  totalPages={Math.max(1, currentList.totalPages)}
                  total={currentList.totalItems}
                  onChange={setPage}
                  disabled={busy}
                />
              )}
            </>
          )}
        </div>
      </Panel>

      {importOpen && (
        <SideDrawer
          title="Nhập danh sách sinh viên"
          subtitle={[season || 'Chưa chọn kỳ', campusLabel].filter(Boolean).join(' · ')}
          size="lg"
          onClose={closeImportDrawer}
        >
          <div className="roster-drawer-body" aria-busy={busy || undefined}>
            <AlertBanner variant="info">
              Tệp Excel (.xlsx) hoặc CSV tải lên sẽ thay thế toàn bộ danh sách sinh viên của campus trong học kỳ{' '}
              <strong>{season}</strong>. Hệ thống luôn hiển thị bản xem trước để bạn kiểm tra trước khi áp dụng.
            </AlertBanner>

            {canSelectCampus && (
              <div className="student-roster-campus">
                <CampusField
                  scope={campusAuthority}
                  value={campus}
                  onChange={(nextCampus) => setCampus(nextCampus)}
                  busy={busy}
                />
              </div>
            )}

            <div
              className={`roster-file${dragActive ? ' roster-file-dragging' : ''}`}
              onDragEnter={handleDropZoneDragEnter}
              onDragOver={handleDropZoneDragOver}
              onDragLeave={handleDropZoneDragLeave}
              onDrop={handleDropZoneDrop}
            >
              <div className="roster-file-detail">
                <FileUp className="roster-file-icon" size={22} aria-hidden="true" />
                <div>
                  <strong>
                    {fileName || 'Kéo thả tệp Excel (.xlsx) hoặc CSV vào đây'}
                  </strong>
                  <p id="roster-file-hint">
                    Hỗ trợ Excel (.xlsx) hoặc CSV UTF-8, tối đa 5 MB (tối đa 10.000 sinh viên).
                    Dùng địa chỉ email hợp lệ (mọi tên miền) và trạng thái ACTIVE / INACTIVE (hoặc Đang học / Không hoạt động).
                  </p>
                </div>
              </div>
              <div className="roster-import-actions">
                <Button
                  type="button"
                  icon={FileSpreadsheet}
                  onClick={templateExcel}
                  busy={templateBusy}
                  disabled={busy || templateBusy}
                >
                  Tải mẫu Excel
                </Button>
                <Button type="button" icon={Download} onClick={templateCsv} disabled={busy}>
                  Tải mẫu CSV
                </Button>
                <Button
                  type="button"
                  icon={FileUp}
                  variant={currentPreview ? 'secondary' : 'primary'}
                  disabled={busy || !currentList}
                  busy={operation === 'preview'}
                  onClick={() => input.current?.click()}
                  aria-describedby="roster-file-hint"
                >
                  {operation === 'preview'
                    ? 'Đang kiểm tra tệp…'
                    : fileName
                      ? 'Chọn tệp khác'
                      : 'Chọn tệp Excel / CSV'}
                </Button>
                <input
                  ref={input}
                  type="file"
                  aria-label="Tệp Excel hoặc CSV danh sách sinh viên"
                  accept=".xlsx,.csv"
                  disabled={busy || !currentList}
                  hidden
                  onChange={(event) => {
                    const file = event.currentTarget.files[0];
                    event.currentTarget.value = '';
                    upload(file);
                  }}
                />
              </div>
            </div>

            {importError && <AlertBanner variant="error">{importError}</AlertBanner>}

            {currentPreview && (
              <RosterPreview
                preview={currentPreview}
                expired={previewExpired}
                stale={stalePreview}
                busy={operation === 'commit'}
                onCommit={commit}
                onCancel={() => {
                  setPreview(null);
                  setFileName('');
                  setImportError('');
                }}
              />
            )}
          </div>
        </SideDrawer>
      )}
      {currentEnrollment && (
        <StudentEnrollmentModal
          student={currentEnrollment.student}
          season={season}
          campusName={campusAuthority.data?.campuses.find((item) => item.code === campus)?.name ?? campus}
          onClose={() => setEnrollment(null)}
          onSave={async (details, initialPassword, key) => {
            const student = currentEnrollment.student;
            try {
              const result = student
                ? await contracts.roster.setInitialPassword(season, student.userId, initialPassword, campus, key)
                : await contracts.roster.addStudent(season, {
                  ...details, initialPassword, expectedRosterVersion: currentEnrollment.version,
                }, campus, key);
              setRevision((x) => x + 1);
              return result;
            } catch (error) {
              if (error.code === 'ROSTER_CHANGED') setRevision((x) => x + 1);
              throw error;
            }
          }}
        />
      )}
    </div>
  );
}
