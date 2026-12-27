import { normalize } from '../../utils/format.js';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useOperationQuery } from '../../hooks/useOperationQuery.js';
import { clubDirectoryParams } from '../../utils/club-scope.js';
import api from '../../services/api.js';
import { Button, Field, Modal, Panel } from '../../components/ui/index.js';
import { WorkflowActions, WorkflowBody, WorkflowTable } from '../../components/workflow/workflow-primitives/WorkflowPrimitives.jsx';

const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const status = { Submitted: 'Chờ duyệt', ManagerApproved: 'Chờ CTSV duyệt', Approved: 'Đã duyệt', Rejected: 'Từ chối', Settled: 'Đã quyết toán' };

export default function ClubFinanceReview() {
  const { user } = useAuth();
  const clubs = useOperationQuery(() => api.clubs.list(clubDirectoryParams(user)), `${user?.id}:${user?.campusCode}:finance-clubs`);
  const options = Array.isArray(clubs.data) ? clubs.data : clubs.data?.items || [];
  const [club, setClub] = useState('');
  const [page, setPage] = useState(1);
  const [review, setReview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const lock = useRef(false);
  const selectedClub = options.some((row) => String(row.id) === club) ? club : '';
  const rows = useOperationQuery(async () => {
    if (!selectedClub) return null;
    const result = await api.finance.proposals.list({ clubId: selectedClub, page, pageSize: 20 });
    if (!Array.isArray(result?.items)) throw new Error('Không đọc được danh sách đề xuất ngân sách.');
    return result;
  }, `${user?.id}:${selectedClub}:${page}:finance`);
  const [filterText, setFilterText] = useState('');
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!rows.loading || !selectedClub) return;
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, [rows.loading, selectedClub, page]);
  const matches = options.filter((row) => normalize(row.name).includes(normalize(filterText)));
  const open = (mode, type, row) => { setError(''); setReview({ mode, type, row }); };
  const save = async (event) => {
    event.preventDefault();
    if (lock.current) return;
    const fields = new FormData(event.currentTarget);
    const note = fields.get('note').trim();
    const { mode, type, row } = review;
    const body = type === 'proposals' && mode === 'approve' ? { approvedAmount: Number(fields.get('amount')), note } : { note };
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await api.post(`/api/finance/${type}/${row.id}/${mode}`, body);
      setReview(null);
      setNotice('Đã lưu kết quả xét duyệt.');
      rows.retry();
    } catch (issue) {
      setError(issue.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return <Panel title="Tài chính VND" description="Xét đề xuất ngân sách đã qua cấp CLB và quyết toán có chứng từ. Dữ liệu tài chính được lọc theo CLB.">
    <WorkflowBody>
      {options.length > 10 && <Field label="Lọc danh sách CLB theo tên">
          <input type="search" value={filterText} onChange={(e) => { setFilterText(e.target.value); setClub(''); setPage(1); setNotice(''); }} />
        </Field>}
        <Field label="Câu lạc bộ"><select value={selectedClub} onChange={(event) => { setClub(event.target.value); setPage(1); setNotice(''); }}>
        <option value="">{filterText && !matches.length ? 'Không có CLB phù hợp' : 'Chọn CLB'}</option>{matches.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></Field>
      {clubs.loading && <p role="status">Đang tải CLB…</p>}
      {clubs.error && <><p role="alert">{clubs.error.message}</p><Button onClick={clubs.retry}>Thử lại</Button></>}
      {selectedClub && rows.loading && <p role="status">{slow ? 'Đang chờ phản hồi. Bạn có thể tiếp tục chờ hoặc chọn CLB khác.' : 'Đang tải đề xuất…'}</p>}
      {rows.error && <><p role="alert">{rows.error.message}</p><Button onClick={rows.retry}>Thử lại</Button></>}
      {notice && <p role="status">{notice}</p>}
      {rows.data?.items.length === 0 && <p>CLB chưa có đề xuất ngân sách.</p>}
      {!!rows.data?.items.length && <WorkflowTable label="Đề xuất ngân sách và quyết toán" columns={['Hồ sơ', 'Số tiền', 'Trạng thái', 'Quyết toán và thao tác']}>
        {rows.data.items.map((row) => <tr key={row.id}>
          <td><strong>{row.title}</strong><div>{row.description}</div></td><td>{vnd.format(row.approvedAmount ?? row.requestedAmount)}</td><td>{status[row.status] || row.status}</td>
          <td>
            {row.sourceReportId && <a className="ui-link" href={`#/ctsv/reports/${row.sourceReportId}`}>Mở báo cáo liên kết</a>}
            {row.status === 'ManagerApproved' && !row.sourceReportId && String(user?.id) !== String(row.proposedByUserId) && <WorkflowActions>
              <Button onClick={() => open('approve', 'proposals', row)}>Duyệt ngân sách</Button><Button onClick={() => open('reject', 'proposals', row)}>Từ chối</Button>
            </WorkflowActions>}
            {row.settlements?.map((item) => <div key={item.id}>
              <p>{vnd.format(item.totalSpent)} · {status[item.status] || item.status}</p>
              {/^https:\/\//i.test(item.receiptUrl) && <a className="ui-link" href={item.receiptUrl} target="_blank" rel="noreferrer">Xem chứng từ</a>}
              {item.status === 'Submitted' && <WorkflowActions>
                <Button onClick={() => open('approve', 'settlements', item)}>Duyệt quyết toán</Button><Button onClick={() => open('reject', 'settlements', item)}>Từ chối quyết toán</Button>
              </WorkflowActions>}
            </div>)}
          </td>
        </tr>)}
      </WorkflowTable>}
      {rows.data?.total > 20 && <WorkflowActions><Button disabled={page <= 1} onClick={() => setPage(page - 1)}>Trước</Button><span>Trang {page}</span><Button disabled={page * 20 >= rows.data.total} onClick={() => setPage(page + 1)}>Sau</Button></WorkflowActions>}
    </WorkflowBody>
    {review && <Modal title={review.mode === 'approve' ? 'Xác nhận phê duyệt' : 'Xác nhận từ chối'} onClose={() => !busy && setReview(null)}>
      <form onSubmit={save}>
        <WorkflowBody>
          {review.type === 'proposals' && review.mode === 'approve' && <Field label="Ngân sách duyệt (VND)"><input name="amount" type="number" min="1" max="1000000000" defaultValue={review.row.requestedAmount} required /></Field>}
          <Field label="Nhận xét"><textarea name="note" maxLength={1000} required /></Field>
          {error && <p role="alert">{error}</p>}
          <WorkflowActions><Button type="button" onClick={() => setReview(null)} disabled={busy}>Hủy</Button><Button type="submit" disabled={busy}>{busy ? 'Đang lưu…' : 'Xác nhận'}</Button></WorkflowActions>
        </WorkflowBody>
      </form>
    </Modal>}
  </Panel>;
}
