import './StudentRoster.css';
import { AlertTriangle, CheckCircle2, Download, FileUp, RefreshCw } from 'lucide-react';
import { useListQuery, usePageBound } from '../../hooks/useListQuery.js';
import '../../components/operations/Operations.css';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';
import api from '../../services/api.js';
import { createImplementedContracts } from '../../services/implemented-contracts.js';
import { Button, PageHeader, Panel } from '../../components/ui/index.js';
import { PageNavigation } from '../../components/operations/operation-state/OperationState.jsx';
import { useCampusScope } from '../../hooks/useCampusScope.js';
import { selectedCampus } from '../../services/campus-scope.js';
import CampusField from '../../components/operations/CampusField.jsx';

const contracts = createImplementedContracts(api);
const number = new Intl.NumberFormat('vi-VN');
const expiry = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
const rowErrors = {
  SCHOOL_EMAIL_REQUIRED: 'Dùng email hợp lệ do trường cấp.',
  INVALID_ROW: 'Kiểm tra mã sinh viên, mã campus và trạng thái ACTIVE hoặc INACTIVE.',
  DUPLICATE_IDENTITY: 'Email hoặc mã sinh viên bị trùng trong tệp.',
  IDENTITY_MISMATCH: 'Thông tin trong tệp không khớp tài khoản hoặc campus đang lưu.',
  STUDENT_NOT_ELIGIBLE: 'Kiểm tra loại tài khoản. Dòng ACTIVE cần tài khoản sinh viên đang hoạt động và không bị khóa.',
};

function RosterPreview({ available, context, preview, expired, stale, busy, onCancel, onCommit }) {
  const [confirmed, setConfirmed] = useState(false);
  const valid = available && confirmed && preview.canCommit && preview.rowCount > 0;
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
            <div><dt>Thêm vào danh sách</dt><dd>{number.format(preview.additions)}</dd></div>
            <div><dt>Cập nhật</dt><dd>{number.format(preview.updates)}</dd></div>
            <div><dt>Bỏ khỏi danh sách</dt><dd>{number.format(preview.omissions)}</dd></div>
            <div><dt>Giữ nguyên</dt><dd>{number.format(unchanged)}</dd></div>
          </dl>
          {hasChanges ? (
            <>
              {preview.newAccounts > 0 && (
                <p>Sẽ tạo {number.format(preview.newAccounts)} tài khoản sinh viên khi xác nhận.</p>
              )}
              {preview.omissions > 0 && (
                <p className="roster-preview-alert roster-preview-warning">
                  <AlertTriangle size={17} aria-hidden="true" />
                  <span>
                    {number.format(preview.omissions)} sinh viên vắng mặt trong tệp sẽ bị bỏ khỏi danh sách của kỳ này.
                    Tài khoản và lịch sử của họ vẫn được lưu.
                  </span>
                </p>
              )}
            </>
          ) : (
            <p className="roster-preview-status" role="status">
              <CheckCircle2 size={17} aria-hidden="true" />
              Tệp trùng với danh sách hiện tại. Không có dữ liệu sinh viên thay đổi.
            </p>
          )}
        </>
      )}
      {preview.errors?.length > 0 && (
        <div className="roster-preview-alert" role="alert">
          <div>
            <strong>Cần sửa {number.format(preview.errors.length)} lỗi trước khi xác nhận</strong>
            <ul tabIndex={0} aria-label="Lỗi trong tệp CSV">
              {preview.errors.map((issue) => (
                <li key={issue.row + ':' + issue.code}>
                  <strong>Bản ghi {issue.row}.</strong> {rowErrors[issue.code] ?? issue.message}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {preview.rowCount === 0 && <p className="roster-preview-alert" role="alert">CSV chưa có bản ghi sinh viên.</p>}
      {expired && <p className="roster-preview-alert" role="alert">Bản xem trước đã hết hạn. Chọn lại tệp để xem trước mới.</p>}
      {stale && <p className="roster-preview-alert" role="alert">Danh sách đã thay đổi. Chọn lại tệp để đối chiếu với bản mới nhất.</p>}
      {!available && <p role="status">Cần tải lại danh sách hiện tại để đối chiếu trước khi xác nhận.</p>}
      {preview.canCommit && !expired && !stale && <label className="flex items-start gap-3 py-3">
        <input type="checkbox" checked={confirmed} disabled={busy || !available}
          onChange={(event) => setConfirmed(event.target.checked)} />
        <span>Tôi đã kiểm tra tệp và đồng ý thay toàn bộ danh sách sinh viên trong phạm vi <strong>{context}</strong>.</span>
      </label>}
      <div className="roster-preview-footer">
        <span>{!expired && `Có hiệu lực đến ${expiry.format(new Date(preview.expiresAt))}`}</span>
        <div className="roster-import-actions">
          <Button type="button" onClick={onCancel} disabled={busy}>Hủy xem trước</Button>
          <Button type="button" variant="primary" onClick={onCommit} busy={busy} disabled={!valid || expired || stale}>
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
    page,
    setPage,
  } = useListQuery({ campus: defaultCampus, page: 1 });
  const campus = selectedCampus(campusAuthority.data, requestedCampus);
  const scope = `${user?.id}:${season}:${campus}`;
  const listKey = `${scope}:${page}`;
  const [result, setResult] = useState(null);
  const [preview, setPreview] = useState(null);
  const [fileName, setFileName] = useState('');
  const [expiredPreview, setExpiredPreview] = useState(null);
  const previewDeadline = Date.parse(preview?.expiresAt);
  const previewExpired = Boolean(preview && (expiredPreview === preview || !(previewDeadline > Date.now())));
  const [revision, setRevision] = useState(0);
  const [operation, setOperation] = useState(null);
  const [listError, setListError] = useState('');
  const [importError, setImportError] = useState('');
  const [notice, setNotice] = useState('');
  const generation = useRef(0);
  const lock = useRef(false);
  const input = useRef(null);
  const currentList = result?.key === listKey ? result : null;
  const currentPreview = preview?.scope === scope ? preview : null;
  const stalePreview = Boolean(currentList && currentPreview && currentPreview.baseVersion !== currentList.version);
  const busy = Boolean(operation);
  usePageBound(page, currentList?.totalPages, Boolean(currentList), setPage);
  const previousSeason = useRef(season);
  useEffect(() => {
    if (!preview || previewExpired) return;
    const timeout = setTimeout(() => setExpiredPreview(preview), Math.max(0, previewDeadline - Date.now()));
    return () => clearTimeout(timeout);
  }, [preview, previewDeadline, previewExpired]);
  useEffect(() => {
    if (previousSeason.current && previousSeason.current !== season) setPage(1);
    previousSeason.current = season;
    setPreview(null);
    setFileName('');
    setImportError('');
    setNotice('');
    return () => { generation.current++; };
  }, [season, campus, user?.id]);
  useEffect(() => {
    let active = true;
    setResult(null);
    setListError('');
    if (season && campus)
      contracts.roster
        .get(season, { campusCode: campus, page, pageSize: 20 })
        .then((value) => {
          if (active) {
            if (value.campusCode !== campus || value.semesterId !== season) throw new Error('Roster không khớp campus/học kỳ đang chọn.');
            setResult({ ...value, key: listKey });
          }
        })
        .catch((issue) => {
          if (active) setListError(issue.message);
        });
    return () => { active = false; };
  }, [season, campus, page, revision, user?.id]);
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
      const value = await contracts.roster.preview(season, file, currentList.version, campus);
      if (generation.current === current) {
        setPreview({ ...value, scope, commitKey: crypto.randomUUID() });
      }
    } catch (issue) {
      if (generation.current === current) {
        setImportError(issue.status === 409 ? 'Danh sách đã thay đổi. Vui lòng chọn lại tệp.' : issue.message);
        if (issue.status === 409) setRevision((x) => x + 1);
      }
    } finally {
      lock.current = false;
      setOperation(null);
    }
  };
  const commit = async () => {
    if (!currentList || !currentPreview?.canCommit || !(currentPreview.rowCount > 0) || stalePreview || lock.current) return;
    if (previewExpired || previewDeadline <= Date.now()) {
      setExpiredPreview(preview);
      return;
    }
    lock.current = true;
    setOperation('commit');
    setImportError('');
    const current = generation.current;
    try {
      const saved = await contracts.roster.commit(season, currentPreview, campus, currentPreview.commitKey);
      if (generation.current === current) {
        setPreview(null);
        setFileName('');
        setNotice(`Đã xác nhận danh sách. ${number.format(saved.activeCount)} đang học · ${number.format(saved.inactiveCount)} không hoạt động.`);
        setRevision((x) => x + 1);
      }
    } catch (issue) {
      if (generation.current === current) {
        setImportError(issue.status === 409 ? 'Danh sách hoặc tài khoản đã thay đổi. Vui lòng chọn lại tệp.' : issue.message);
        if ([409, 410, 422].includes(issue.status)) setPreview(null);
        if (issue.status === 409) setRevision((x) => x + 1);
      }
    } finally {
      lock.current = false;
      setOperation(null);
    }
  };
  const template = () => {
    const url = URL.createObjectURL(
      new Blob(['email,studentCode,campusCode,status\r\n'], { type: 'text/csv;charset=utf-8' }),
    );
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'student-roster.csv';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <>
      <PageHeader
        title="Sinh viên theo học kỳ"
        description="Quản lý danh sách sinh viên theo học kỳ và campus."
      />
      <Panel title="Nhập danh sách sinh viên" description="Tải lên danh sách đầy đủ của campus để thay danh sách đang lưu.">
        <div className="student-roster-body" aria-busy={busy || undefined}>
          <div className="student-roster-campus">
            <CampusField scope={campusAuthority} value={campus} onChange={setCampus} busy={busy} />
          </div>
          <div className="roster-file">
            <div className="roster-file-detail">
              <FileUp className="roster-file-icon" size={22} aria-hidden="true" />
              <div>
                <strong>{fileName || 'Tệp danh sách sinh viên'}</strong>
                <p id="roster-file-hint">Tệp sẽ thay toàn bộ danh sách của cơ sở và học kỳ đã chọn sau khi xác nhận. CSV UTF-8, tối đa 5 MB. Dùng email trường và trạng thái ACTIVE hoặc INACTIVE.</p>
              </div>
            </div>
            <div className="roster-import-actions">
              <Button type="button" icon={Download} onClick={template}>Tải mẫu CSV</Button>
              <Button
                type="button"
                icon={FileUp}
                variant={currentPreview ? 'secondary' : 'primary'}
                disabled={busy || !currentList}
                busy={operation === 'preview'}
                onClick={() => input.current?.click()}
                aria-describedby="roster-file-hint"
              >
                {operation === 'preview' ? 'Đang kiểm tra tệp…' : fileName ? 'Chọn tệp khác' : 'Chọn tệp CSV'}
              </Button>
              <input
                ref={input}
                type="file"
                aria-label="Tệp CSV danh sách sinh viên"
                accept=".csv"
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
          {importError && <p className="roster-preview-alert" role="alert">{importError}</p>}
          {notice && <p className="roster-preview-status" role="status"><CheckCircle2 size={17} aria-hidden="true" />{notice}</p>}
          {currentPreview && (
            <RosterPreview
            key={currentPreview.commitKey}
            available={!!currentList}
            context={`${campus} · ${season} · ${fileName}`}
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
          {(!season || !campus) && <p>Chọn học kỳ và campus để nhập danh sách.</p>}
        </div>
      </Panel>
      <Panel
        className="student-roster-list"
        title={season ? `Danh sách đang lưu · ${season}` : 'Danh sách đang lưu'}
        description={currentList?.availability === 'AVAILABLE'
          ? currentList.source === 'CARRY_FORWARD' ? 'Danh sách chuyển từ học kỳ trước.' : 'Danh sách chính thức của campus.'
          : undefined}
        action={
          <Button type="button" icon={RefreshCw} disabled={busy || !season || !campus} onClick={() => setRevision((x) => x + 1)}>
            Tải lại danh sách
          </Button>
        }
      >
        <div className="student-roster-body">
          {listError && <p className="roster-preview-alert" role="alert">{listError}</p>}
          {season && campus && !currentList && !listError && <p role="status">Đang tải danh sách…</p>}
          {currentList && !currentList.items.length && (
            <p>{currentList.availability === 'AVAILABLE' ? 'Chưa có sinh viên trong danh sách.' : 'Học kỳ chưa có danh sách được nhập.'}</p>
          )}
          {currentList?.items.length > 0 && (
            <>
              <div className="student-roster-table" role="region" aria-label="Bảng sinh viên theo học kỳ" tabIndex={0}>
                <table className="operation-table">
                  <thead>
                    <tr>
                      <th>Mã sinh viên</th>
                      <th>Họ tên</th>
                      <th>Email</th>
                      <th>Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentList.items.map((row) => (
                      <tr key={row.userId}>
                        <td>{row.studentCode}</td>
                        <td>{row.fullName || 'Chưa có tên'}</td>
                        <td>{row.email}</td>
                        <td>
                          {row.active ? 'Đang học' : 'Không hoạt động'}
                          {!row.accountAvailable && ' · Tài khoản không khả dụng'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <PageNavigation
                page={page}
                totalPages={Math.max(1, currentList.totalPages)}
                total={currentList.totalItems}
                onChange={setPage}
                disabled={busy}
              />
            </>
          )}
        </div>
      </Panel>
    </>
  );
}
