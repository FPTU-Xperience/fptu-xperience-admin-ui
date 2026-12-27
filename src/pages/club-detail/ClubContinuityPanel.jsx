import { seasonLabel } from '../../utils/format.js';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';
import { useEffect, useRef, useState } from 'react';
import api from '../../services/api.js';
import '../feature-hubs/RawFundingPanel.css';

const actions = {
  RETAIN_OWNER: 'Giữ Chủ nhiệm hiện tại',
  PROMOTE_VICE: 'Phó chủ nhiệm kế nhiệm',
  PAUSE: 'Tạm dừng CLB',
};
const statuses = {
  PENDING: 'Chờ sinh viên phản hồi',
  ACCEPTED: 'Đã chấp nhận',
  DECLINED: 'Đã từ chối',
  CANCELLED: 'Đã thu hồi',
};
function Plan({ plan }) {
  return (
    <div>
      <p>
        {plan.fromSemesterId} → {plan.toSemesterId} · {actions[plan.leadershipAction]}
      </p>
      {plan.successorName && <p>Chủ nhiệm kế nhiệm: {plan.successorName}</p>}
      <details>
        <summary>
          {plan.endedMemberCount} thành viên kết thúc tư cách do vắng hai kỳ liên tiếp
        </summary>
        <ul>
          {plan.members
            .filter((x) => x.willEnd)
            .map((x) => (
              <li key={x.id}>{x.displayName || `Thành viên #${x.userId}`}</li>
            ))}
        </ul>
      </details>
      {plan.leadershipAction === 'PAUSE' && (
        <p>
          Các hoạt động chưa diễn ra sẽ được xử lý không tổ chức và hoàn quỹ. Kết quả đã hoàn thành
          được giữ nguyên.
        </p>
      )}
    </div>
  );
}
export default function ClubContinuityPanel({ clubId, club, onChanged }) {
  const { season } = useWorkspace();
  const [state, setState] = useState({}),
    [revision, setRevision] = useState(0);
  const [from, setFrom] = useState(''),
    [to, setTo] = useState('');
  const [preview, setPreview] = useState(null),
    [reason, setReason] = useState('');
  const [expiredPreview, setExpiredPreview] = useState(null);
  const previewDeadline = Date.parse(preview?.expiresAtUtc);
  const previewExpired = Boolean(preview && (expiredPreview === preview || !(previewDeadline > Date.now())));
  const [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const [historyPage, setHistoryPage] = useState(1),
    [offerPage, setOfferPage] = useState(1);
  const [search, setSearch] = useState(''),
    [candidates, setCandidates] = useState(null),
    [candidate, setCandidate] = useState('');
  const [effects, setEffects] = useState({});
  const lock = useRef(false),
    pending = useRef(null),
    alive = useRef(true),
    searchVersion = useRef(0);
  const base = `/api/clubs/${clubId}`;
  useEffect(() => {
    if (!preview || previewExpired) return;
    const timeout = setTimeout(() => setExpiredPreview(preview), Math.max(0, previewDeadline - Date.now()));
    return () => clearTimeout(timeout);
  }, [preview, previewDeadline, previewExpired]);
  useEffect(() => {
    setFrom(season);
    setPreview(null);
  }, [season]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      searchVersion.current++;
    };
  }, []);
  useEffect(() => {
    let active = true;
    setState({});
    Promise.all([
      api.request('/api/v1/semesters'),
      api.request(`${base}/rollovers?page=${historyPage}`),
      api.request(`${base}/emergency-nominations?page=${offerPage}`),
    ])
      .then(([semesters, history, offers]) => {
        if (
          !Array.isArray(semesters) ||
          !Array.isArray(history?.items) ||
          !Array.isArray(offers?.items)
        )
          throw new Error('Dữ liệu chuyển kỳ hoặc kế nhiệm không hợp lệ.');
        if (active) {
          setState({ semesters, history, offers });
          setTo((current) => current || semesters.find((x) => x.isActive)?.semesterCode || '');
        }
      })
      .catch((error) => {
        if (active) setState({ error });
      });
    return () => {
      active = false;
    };
  }, [base, historyPage, offerPage, revision]);
  useEffect(() => {
    searchVersion.current++;
    setCandidates(null);
    setCandidate('');
  }, [clubId, to]);
  const write = async (path, body, apply, refreshClub = true) => {
    if (lock.current) return;
    const fingerprint = JSON.stringify([path, body]);
    if (pending.current?.fingerprint !== fingerprint)
      pending.current = { fingerprint, key: crypto.randomUUID() };
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api.request(path, {
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': pending.current.key },
      });
      if (!alive.current) return;
      apply(result);
      pending.current = null;
      setRevision((x) => x + 1);
      if (refreshClub) onChanged?.();
    } catch (issue) {
      if (alive.current) {
        setError(issue.message);
        if (issue.status === 409) {
          setPreview(null);
          setRevision((x) => x + 1);
          onChanged?.();
        }
      }
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  };
  const lookup = async (page = 1) => {
    const ticket = ++searchVersion.current;
    setError('');
    setCandidate('');
    try {
      const data = await api.request(
        `${base}/emergency-candidates?${new URLSearchParams({ semesterId: to, search: search.trim(), page })}`,
      );
      if (!Array.isArray(data?.items) || !data.version)
        throw new Error('Danh sách sinh viên đủ điều kiện không hợp lệ.');
      if (alive.current && ticket === searchVersion.current) setCandidates(data);
    } catch (issue) {
      if (alive.current && ticket === searchVersion.current) {
        setCandidates(null);
        setError(issue.message);
      }
    }
  };
  const checkEffects = async (id) => {
    try {
      const data = await api.request(`/api/activities/clubs/${clubId}/pause-effects/${id}`);
      if (!['PENDING', 'APPLIED'].includes(data?.status))
        throw new Error('Chưa xác nhận được trạng thái xử lý hoạt động.');
      if (alive.current) setEffects((current) => ({ ...current, [id]: data.status }));
    } catch (issue) {
      if (alive.current) setError(issue.message);
    }
  };
  const semesters = state.semesters || [];
  return (
    <section className="raw-funding-panel" aria-label="Chuyển kỳ và kế nhiệm CLB">
      <h3>Chuyển kỳ và kế nhiệm</h3>
      {(error || state.error) && (
        <p role="alert">
          {error || state.error.message}{' '}
          <button type="button" disabled={busy} onClick={() => setRevision((x) => x + 1)}>
            Tải lại
          </button>
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {!state.history && !state.error && <p role="status">Đang tải lịch sử chuyển kỳ…</p>}
      {club.lifecycleStatus === 'PAUSED' && (
        <p>
          CLB đang tạm dừng: {club.pausedReason}. CLB chỉ hoạt động trở lại sau khi sinh viên đủ
          điều kiện chấp nhận đề cử.
        </p>
      )}
      {club.isActive && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            write(
              `${base}/rollovers/preview`,
              { fromSemesterId: from, toSemesterId: to, expectedClubVersion: club.version },
              (data) => {
                if (!data.previewId || !data.plan?.sourceFingerprint)
                  throw new Error('Chưa xác nhận được bản xem trước.');
                setPreview(data);
              },
              false,
            );
          }}
        >
          <h4>Xem trước chuyển kỳ</h4>
          <label>
            Kỳ trước{' '}
            <select
              required
              value={from}
              disabled={busy}
              onChange={(e) => {
                setFrom(e.target.value);
                setPreview(null);
              }}
            >
              <option value="">Chọn kỳ trước</option>
              {semesters.map((x) => (
                <option key={x.id} value={x.semesterCode}>
                  {seasonLabel(x.semesterCode)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Kỳ mới đang hoạt động{' '}
            <select
              required
              value={to}
              disabled={busy}
              onChange={(e) => {
                setTo(e.target.value);
                setPreview(null);
              }}
            >
              <option value="">Chọn kỳ mới</option>
              {semesters
                .filter((x) => x.isActive)
                .map((x) => (
                  <option key={x.id} value={x.semesterCode}>
                    {seasonLabel(x.semesterCode)}
                  </option>
                ))}
            </select>
          </label>
          <p>
            Hai danh sách sinh viên phải được chốt và thuộc hai kỳ liền nhau. Xem trước chưa thay đổi tư cách
            thành viên.
          </p>
          {(!from || !to || from === to || !club.version) && (
            <p role="status">{!club.version ? 'Thiếu phiên bản CLB. Hãy tải lại hồ sơ.'
              : !to ? 'Chưa chọn kỳ mới đang hoạt động.'
              : 'Chọn kỳ liền trước kỳ mới. Hai học kỳ phải khác nhau.'}</p>
          )}
          <button disabled={busy || !club.version || !from || !to || from === to}>
            Xem trước tác động
          </button>
        </form>
      )}
      {preview && (
        <section aria-label="Tác động chuyển kỳ">
          <h4>Tác động dự kiến</h4>
          <Plan plan={preview.plan} />
          <p>
            Bản xem trước có hiệu lực đến {new Date(preview.expiresAtUtc).toLocaleString('vi-VN')}.
          </p>
          {previewExpired && <p role="alert">Bản xem trước đã hết hạn. Hãy xem trước tác động lần nữa.</p>}
          <label>
            Lý do áp dụng
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={1000}
              disabled={busy}
            />
          </label>
          <button
            type="button"
            disabled={busy || previewExpired || reason.trim().length < 5}
            onClick={() => {
              if (!(previewDeadline > Date.now())) {
                setExpiredPreview(preview);
                return;
              }
              write(
                `${base}/rollovers/${preview.previewId}/commit`,
                {
                  expectedSourceFingerprint: preview.plan.sourceFingerprint,
                  reason: reason.trim(),
                },
                (result) => {
                  if (
                    !result.transitionId ||
                    !['ACTIVE', 'PAUSED'].includes(result.lifecycleStatus)
                  )
                    throw new Error('Chưa xác nhận được kết quả chuyển kỳ.');
                  setPreview(null);
                  setNotice(
                    result.lifecycleStatus === 'PAUSED'
                      ? 'Đã chuyển kỳ; CLB tạm dừng và đang chờ xử lý hoạt động liên quan.'
                      : 'Đã chuyển kỳ và cập nhật thành viên, lãnh đạo.',
                  );
                },
              );
            }}
          >
            Áp dụng chuyển kỳ
          </button>
        </section>
      )}
      {club.lifecycleStatus === 'PAUSED' && (
        <section aria-label="Đề cử Chủ nhiệm">
          <h4>Đề cử Chủ nhiệm khẩn cấp</h4>
          <label>
            Học kỳ đang hoạt động{' '}
            <select value={to} disabled={busy} onChange={(e) => setTo(e.target.value)}>
              <option value="">Chọn học kỳ</option>
              {semesters
                .filter((x) => x.isActive)
                .map((x) => (
                  <option key={x.id} value={x.semesterCode}>
                    {seasonLabel(x.semesterCode)}
                  </option>
                ))}
            </select>
          </label>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              lookup();
            }}
          >
            <label>
              Tìm sinh viên theo tên hoặc mã
              <input
                value={search}
                minLength={2}
                maxLength={100}
                required
                onChange={(e) => {
                  searchVersion.current++;
                  setSearch(e.target.value);
                  setCandidates(null);
                  setCandidate('');
                }}
                disabled={busy}
              />
            </label>
            <button disabled={busy || !to}>Tìm sinh viên</button>
          </form>
          {candidates && (
            <>
              <label>
                Sinh viên đủ điều kiện{' '}
                <select
                  value={candidate}
                  disabled={busy}
                  onChange={(e) => setCandidate(e.target.value)}
                >
                  <option value="">Chọn sinh viên</option>
                  {candidates.items.map((x) => (
                    <option key={x.userId} value={x.userId}>
                      {x.fullName} · {x.studentCode}
                    </option>
                  ))}
                </select>
              </label>
              {!candidates.items.length && <p>Không tìm thấy sinh viên phù hợp.</p>}
              <nav aria-label="Trang sinh viên đủ điều kiện">
                <button
                  type="button"
                  disabled={busy || candidates.page <= 1}
                  onClick={() => lookup(candidates.page - 1)}
                >
                  Trang trước
                </button>{' '}
                Trang {candidates.page}{' '}
                <button
                  type="button"
                  disabled={busy || candidates.page >= candidates.totalPages}
                  onClick={() => lookup(candidates.page + 1)}
                >
                  Trang sau
                </button>
              </nav>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const fields = new FormData(event.currentTarget);
                  write(
                    `${base}/emergency-nominations`,
                    {
                      userId: Number(candidate),
                      semesterId: candidates.semesterId,
                      expectedRosterVersion: candidates.version,
                      expectedClubVersion: club.version,
                      reason: fields.get('reason').trim(),
                    },
                    (result) => {
                      if (result.nomination?.status !== 'PENDING')
                        throw new Error('Chưa xác nhận được đề cử.');
                      setCandidate('');
                      setNotice('Đã gửi đề cử; đang chờ sinh viên chấp nhận.');
                    },
                  );
                }}
              >
                <label>
                  Lý do đề cử
                  <textarea name="reason" minLength={5} maxLength={1000} required disabled={busy} />
                </label>
                <button disabled={busy || !candidate || !club.version}>Gửi đề cử</button>
              </form>
            </>
          )}
        </section>
      )}
      <h4>Lịch sử đề cử</h4>
      {state.offers?.total === 0 && <p>Chưa có đề cử khẩn cấp.</p>}
      {state.offers?.items.map((row) => (
        <article key={row.id}>
          <strong>{row.studentName}</strong>
          <p>
            {statuses[row.status] || row.status} · {row.reason}
          </p>
          {row.status === 'PENDING' && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const reason = new FormData(event.currentTarget).get('reason').trim();
                write(
                  `${base}/emergency-nominations/${row.id}/cancel`,
                  { expectedVersion: row.version, reason },
                  () => setNotice('Đã thu hồi đề cử. CLB tiếp tục tạm dừng.'),
                );
              }}
            >
              <label>
                Lý do thu hồi
                <textarea name="reason" minLength={5} maxLength={1000} required disabled={busy} />
              </label>
              <button disabled={busy}>Thu hồi đề cử</button>
            </form>
          )}
        </article>
      ))}
      {state.offers?.total > 20 && (
        <nav aria-label="Trang lịch sử đề cử">
          <button
            type="button"
            disabled={busy || offerPage === 1}
            onClick={() => setOfferPage((x) => x - 1)}
          >
            Trang trước
          </button>{' '}
          Trang {offerPage}{' '}
          <button
            type="button"
            disabled={busy || offerPage * 20 >= state.offers.total}
            onClick={() => setOfferPage((x) => x + 1)}
          >
            Trang sau
          </button>
        </nav>
      )}
      <h4>Lịch sử chuyển kỳ</h4>
      {state.history?.total === 0 && <p>Chưa áp dụng chuyển kỳ.</p>}
      {state.history?.items.map((row) => (
        <article key={row.id}>
          <Plan plan={row.plan} />
          <p>
            {new Date(row.committedAtUtc).toLocaleString('vi-VN')} · {row.reason}
          </p>
          {row.plan.leadershipAction === 'PAUSE' && (
            <>
              <button type="button" disabled={busy} onClick={() => checkEffects(row.id)}>
                Kiểm tra xử lý hoạt động
              </button>
              {effects[row.id] && (
                <p role="status">
                  {effects[row.id] === 'APPLIED'
                    ? 'Đã xử lý hoạt động liên quan.'
                    : 'Đang chờ xử lý hoạt động liên quan.'}
                </p>
              )}
            </>
          )}
        </article>
      ))}
      {state.history?.total > 20 && (
        <nav aria-label="Trang lịch sử chuyển kỳ">
          <button
            type="button"
            disabled={busy || historyPage === 1}
            onClick={() => setHistoryPage((x) => x - 1)}
          >
            Trang trước
          </button>{' '}
          Trang {historyPage}{' '}
          <button
            type="button"
            disabled={busy || historyPage * 20 >= state.history.total}
            onClick={() => setHistoryPage((x) => x + 1)}
          >
            Trang sau
          </button>
        </nav>
      )}
    </section>
  );
}
