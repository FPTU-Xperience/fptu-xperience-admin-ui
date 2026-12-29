import { useRef, useState } from 'react';
import { FileUp, ImagePlus, Link2 } from 'lucide-react';
import { Button, Field, Modal, Panel } from '../../components/ui/index.js';
import { WorkflowActions, WorkflowBody, WorkflowTable } from '../../components/workflow/workflow-primitives/WorkflowPrimitives.jsx';
import { useOperationQuery } from '../../hooks/useOperationQuery.js';

const operations = { CREATE: 'Thêm mới', UPDATE: 'Cập nhật', DETACH: 'Gỡ khỏi hoạt động' };
const documentAccept = '.pdf,.doc,.docx,.xls,.xlsx';
const mediaAccept = '.jpg,.jpeg,.png,.webp,.mp4,.webm';
const time = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });

export default function CampusActivityResources({ api, activityId, category }) {
  const base = `/api/activities/${activityId}/resources`;
  const gallery = useOperationQuery(() => api.get(base), base);
  const [historyPage, setHistoryPage] = useState(0);
  const history = useOperationQuery(() => historyPage ? api.get(`${base}/history`, { page: historyPage, pageSize: 20 }) : null, `${base}:${historyPage}`);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const lock = useRef(false);
  const requestKey = useRef(null);
  const caps = gallery.data?.resourceCapabilities;
  const canEdit = caps?.canManage === true;
  const documents = category === 'documents';
  const fileKind = documents ? 'DOCUMENT' : 'MEDIA';
  const rows = (gallery.data?.items ?? []).filter((row) => documents ? row.kind === 'DOCUMENT' : row.kind !== 'DOCUMENT');
  const uploadLabel = documents ? 'Tải tài liệu lên' : 'Tải ảnh hoặc video lên';
  const open = (mode, row) => {
    requestKey.current = null;
    setError('');
    setDialog({ mode, row });
  };
  const save = async (event) => {
    event.preventDefault();
    if (lock.current || !canEdit) return;
    const fields = new FormData(event.currentTarget);
    const { mode, row } = dialog;
    let path = row ? `${base}/${row.id}` : base;
    let method = 'POST';
    let body;
    if (mode === 'upload') {
      path += '/upload';
      body = fields;
    } else if (mode === 'detach') {
      method = 'DELETE';
      body = { expectedVersion: row.version, reason: fields.get('reason').trim() };
    } else {
      body = { title: fields.get('title').trim(), visibility: fields.get('visibility') };
      if (mode === 'embed') body = { ...body, kind: 'EMBED', url: fields.get('url').trim() };
      else {
        method = 'PATCH';
        body = { ...body, expectedVersion: row.version, position: Number(fields.get('position')) };
      }
    }
    if (mode === 'embed' && !body.url.startsWith('https://')) {
      setError('Liên kết phải dùng HTTPS.');
      return;
    }
    const fingerprint = body instanceof FormData
      ? JSON.stringify([...body].map(([k, v]) => [k, typeof v === 'string' ? v : [v.name, v.size, v.lastModified]]))
      : JSON.stringify(body);
    if (requestKey.current?.fingerprint !== fingerprint) requestKey.current = { fingerprint, key: crypto.randomUUID() };
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await api.request(path, { method, body, headers: { 'Idempotency-Key': requestKey.current.key } });
      setDialog(null);
      setMessage(mode === 'detach' ? 'Đã gỡ tài nguyên.' : 'Đã lưu tài nguyên.');
      gallery.retry();
      if (historyPage) history.retry();
    } catch (issue) {
      setError(issue.message);
      if (issue.status === 409) gallery.retry();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const download = async (row) => {
    try { await api.downloadBlob(`${base}/${row.id}/download`, row.fileName || row.title); }
    catch (issue) { setError(issue.message); }
  };
  return (
    <Panel title={documents ? 'Tài liệu hoạt động' : 'Media hoạt động'}>
      <WorkflowBody>
        {gallery.loading && <p role="status">Đang tải tài nguyên…</p>}
        {gallery.error && <><p role="alert">{gallery.error.message}</p><Button onClick={gallery.retry}>Thử lại</Button></>}
        {message && <p role="status">{message}</p>}
        {!dialog && error && <p role="alert">{error}</p>}
        {canEdit && <WorkflowActions>
          {caps.canUpload && caps.supportedKinds?.includes(fileKind) && (
            <Button variant="primary" icon={documents ? FileUp : ImagePlus} onClick={() => open('upload')}>{uploadLabel}</Button>
          )}
          {!documents && caps.supportedKinds?.includes('EMBED') && <Button icon={Link2} onClick={() => open('embed')}>Thêm liên kết</Button>}
          <Button onClick={() => setHistoryPage(historyPage ? 0 : 1)}>{historyPage ? 'Ẩn lịch sử' : 'Lịch sử thay đổi'}</Button>
        </WorkflowActions>}
        {gallery.data && rows.length === 0 && <p>{documents ? 'Chưa có tài liệu.' : 'Chưa có ảnh, video hoặc liên kết.'}</p>}
        {rows.length > 0 && <WorkflowTable label={documents ? 'Tài liệu' : 'Media'} columns={['Tên', 'Phạm vi', 'Thao tác']}>
          {rows.map((row) => <tr key={row.id}>
            <td>{row.title}</td><td>{row.visibility === 'PUBLIC' ? 'Công khai tại cơ sở' : 'Nội bộ quản lý'}</td>
            <td><WorkflowActions>
              {row.fileName && <Button onClick={() => download(row)}>Tải tệp</Button>}
              {row.kind === 'EMBED' && /^https:\/\//i.test(row.url) && <a href={row.url} target="_blank" rel="noreferrer">Mở liên kết</a>}
              {canEdit && <><Button onClick={() => open('edit', row)}>Chỉnh sửa</Button><Button onClick={() => open('detach', row)}>Gỡ</Button></>}
            </WorkflowActions></td>
          </tr>)}
        </WorkflowTable>}
        {historyPage > 0 && <>
          {history.loading && <p role="status">Đang tải lịch sử…</p>}
          {history.error && <><p role="alert">{history.error.message}</p><Button onClick={history.retry}>Thử lại</Button></>}
          {history.data?.items.length === 0 && <p>Chưa có thay đổi.</p>}
          {!!history.data?.items.length && <WorkflowTable label="Lịch sử tài nguyên" columns={['Thời gian', 'Thao tác', 'Người thực hiện', 'Lý do']}>
            {history.data.items.map((entry) => <tr key={entry.id}><td>{time.format(new Date(entry.createdAtUtc))}</td><td>{operations[entry.action] || entry.action}</td><td>#{entry.actorId}</td><td>{entry.reason || '—'}</td></tr>)}
          </WorkflowTable>}
          {history.data?.total > 20 && <WorkflowActions>
            <Button disabled={historyPage <= 1} onClick={() => setHistoryPage(historyPage - 1)}>Trang trước</Button>
            <span>Trang {historyPage}</span><Button disabled={historyPage * 20 >= history.data.total} onClick={() => setHistoryPage(historyPage + 1)}>Trang sau</Button>
          </WorkflowActions>}
        </>}
      </WorkflowBody>
      {dialog && <Modal title={dialog.mode === 'detach' ? `Gỡ ${dialog.row.title}`
        : dialog.mode === 'upload' ? uploadLabel : 'Lưu tài nguyên hoạt động'} onClose={() => !busy && setDialog(null)}>
        <form onSubmit={save} onChange={() => setError('')}>
          <WorkflowBody>
            {dialog.mode === 'detach' ? <Field label="Lý do gỡ"><textarea name="reason" maxLength={500} required /></Field> : <>
              <Field label="Tiêu đề"><input name="title" maxLength={160} defaultValue={dialog.row?.title || ''} required /></Field>
              <Field label="Phạm vi"><select name="visibility" defaultValue={dialog.row?.visibility || 'CLUB'}><option value="CLUB">Nội bộ quản lý</option><option value="PUBLIC">Công khai tại cơ sở</option></select></Field>
              {dialog.mode === 'embed' && <Field label="Địa chỉ HTTPS"><input name="url" type="url" required /></Field>}
              {dialog.mode === 'edit' && <Field label="Thứ tự"><input name="position" type="number" min="0" max="9999" defaultValue={dialog.row.position} required /></Field>}
              {dialog.mode === 'upload' && <>
                <input type="hidden" name="kind" value={fileKind} />
                <Field label="Tệp đính kèm" hint={documents ? 'Tài liệu tối đa 20 MB.' : 'Ảnh tối đa 5 MB, video tối đa 100 MB.'}>
                  <input type="file" name="file" accept={documents ? documentAccept : mediaAccept} required />
                </Field>
              </>}
            </>}
            {error && <p role="alert">{error}</p>}
            <WorkflowActions><Button type="button" disabled={busy} onClick={() => setDialog(null)}>Hủy</Button><Button type="submit" disabled={busy}>{busy ? 'Đang lưu…' : dialog.mode === 'detach' ? 'Xác nhận gỡ' : 'Lưu tài nguyên'}</Button></WorkflowActions>
          </WorkflowBody>
        </form>
      </Modal>}
    </Panel>
  );
}
