import './StudentRoster.css';
import { useListQuery, usePageBound } from '../../hooks/useListQuery.js';
import '../../components/operations/Operations.css';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';
import api from '../../services/api.js';
import { createImplementedContracts } from '../../services/implemented-contracts.js';
import { Button, Field, PageHeader, Panel } from '../../components/ui/index.js';
import { PageNavigation } from '../../components/operations/operation-state/OperationState.jsx';
import { useCampusScope } from '../../hooks/useCampusScope.js';
import { selectedCampus } from '../../services/campus-scope.js';
import CampusField from '../../components/operations/CampusField.jsx';

const contracts = createImplementedContracts(api);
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
  const context = `${user?.id}:${season}:${campus}:${page}`;
  const [result, setResult] = useState(null),
    [preview, setPreview] = useState(null);
  const [expiredPreview, setExpiredPreview] = useState(null);
  const previewDeadline = Date.parse(preview?.expiresAt);
  const previewExpired = Boolean(preview && (expiredPreview === preview || !(previewDeadline > Date.now())));
  const [revision, setRevision] = useState(0);
  usePageBound(page, result?.totalPages, Boolean(result), setPage);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const ticket = useRef(0),
    lock = useRef(false),
    commitKey = useRef(null),
    input = useRef(null);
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
    commitKey.current = null;
    if (input.current) input.current.value = '';
  }, [season, campus, user?.id]);
  useEffect(() => {
    const current = ++ticket.current;
    setResult(null);
    setError('');
    setNotice('');
    if (season && campus)
      contracts.roster
        .get(season, { campusCode: campus, page, pageSize: 20 })
        .then((value) => {
          if (ticket.current === current) {
            if (value.campusCode !== campus || value.semesterId !== season) throw new Error('Roster không khớp campus/học kỳ đang chọn.');
            setResult({ ...value, context });
          }
        })
        .catch((issue) => {
          if (ticket.current === current) setError(issue.message);
        });
    return () => {
      ticket.current++;
    };
  }, [season, campus, page, revision, user?.id]);
  const upload = async (file) => {
    if (!file || result?.context !== context || lock.current) return;
    lock.current = true;
    setBusy(true);
    setPreview(null);
    setError('');
    setNotice('');
    const current = ticket.current;
    try {
      const value = await contracts.roster.preview(season, file, result.version, campus);
      if (ticket.current === current) {
        setPreview({ ...value, context, fileName: file.name });
        commitKey.current = crypto.randomUUID();
      }
    } catch (issue) {
      if (ticket.current === current) setError(issue.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const commit = async () => {
    if (preview?.context !== context || !preview.canCommit || !(preview.rowCount > 0) || lock.current) return;
    if (previewExpired || previewDeadline <= Date.now()) {
      setExpiredPreview(preview);
      return;
    }
    lock.current = true;
    setBusy(true);
    setError('');
    const current = ticket.current;
    try {
      await contracts.roster.commit(season, preview, campus, commitKey.current);
      if (ticket.current === current) {
        setPreview(null);
        setRevision((x) => x + 1);
      }
    } catch (issue) {
      if (ticket.current === current) {
        setError(issue.message);
        if ([409, 410, 422].includes(issue.status)) setPreview(null);
      }
    } finally {
      lock.current = false;
      setBusy(false);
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
        description="Đọc roster chính thức và xem trước thay thế danh sách theo email trường."
      >
        <Button onClick={template}>Tải mẫu CSV</Button>
      </PageHeader>
      <Panel title={`Danh sách chính thức · ${season || 'Chưa chọn học kỳ'}`}>
        <div className="student-roster-content-2">
          <CampusField scope={campusAuthority} value={campus} onChange={setCampus} busy={busy} />
          {error && <p role="alert">{error}</p>}
          {notice && <p role="status">{notice}</p>}
          {!season || !campus ? (
            <p>Chọn học kỳ ở header và campus để tải roster.</p>
          ) : !result && !error ? (
            <p role="status">Đang tải roster…</p>
          ) : null}
          {result?.context === context && (
            <>
              <p role="status">
                {result.availability === 'AVAILABLE'
                  ? `${result.totalItems} sinh viên · Nguồn ${result.source || 'IMPORT'}`
                  : 'Học kỳ chưa có roster được nhập.'}
              </p>
              <div className="student-roster-content-3" role="region" aria-label="Bảng sinh viên trong roster" tabIndex={0}>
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
                    {result.items.map((row) => (
                      <tr key={row.userId}>
                        <td>{row.studentCode}</td>
                        <td>{row.fullName || '—'}</td>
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
                totalPages={Math.max(1, result.totalPages)}
                total={result.totalItems}
                onChange={setPage}
              />
              <Field
                label="Nhập CSV UTF-8"
                hint="Cột email,studentCode,campusCode,status. ACTIVE/INACTIVE; không tạo tài khoản. Xem trước chưa thay roster."
              >
                <input
                  ref={input}
                  type="file"
                  accept=".csv"
                  disabled={busy}
                  onChange={(event) => {
                    const file = event.currentTarget.files[0];
                    event.currentTarget.value = '';
                    upload(file);
                  }}
                />
              </Field>
            </>
          )}
          {preview?.context === context && (
            <section className="student-roster-preview" aria-labelledby="student-roster-preview-title">
              <h3 id="student-roster-preview-title">Xem trước thay thế toàn bộ roster</h3>
              <p>{preview.fileName}</p>
              <p>
                {preview.rowCount} dòng · thêm {preview.additions} · cập nhật {preview.updates} · bỏ
                khỏi danh sách {preview.omissions}.
              </p>
              <p>Hết hạn: {new Date(preview.expiresAt).toLocaleString('vi-VN')}.</p>
              {preview.errors?.length > 0 && (
                <ul>
                  {preview.errors.map((issue, index) => (
                    <li key={index}>
                      Bản ghi dữ liệu {issue.row} · {issue.field}: {issue.message}
                    </li>
                  ))}
                </ul>
              )}
              {preview.rowCount === 0 && <p role="alert">CSV chưa có bản ghi sinh viên để thay roster.</p>}
              {previewExpired && <p role="alert">Bản xem trước đã hết hạn. Chọn lại tệp CSV để xem trước mới.</p>}
              <Button
                disabled={busy || !preview.canCommit || !(preview.rowCount > 0) || previewExpired}
                onClick={commit}
              >
                Xác nhận thay roster bằng bản xem trước
              </Button>
            </section>
          )}
          <Button
            disabled={busy}
            onClick={() => {
              setPreview(null);
              setRevision((x) => x + 1);
            }}
          >
            Tải lại roster
          </Button>
        </div>
      </Panel>
    </>
  );
}
