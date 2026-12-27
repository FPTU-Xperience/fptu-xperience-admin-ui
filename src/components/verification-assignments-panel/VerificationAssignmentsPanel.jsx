import { vietnamDateTime } from '../../utils/format.js';
import './VerificationAssignmentsPanel.css';
import { useEffect, useRef, useState } from 'react';
import api, { workflowRequest } from '../../services/api.js';
import { Button, Field, Panel } from '../ui/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { clubDirectoryParams } from '../../utils/club-scope.js';

const blank = {
  userId: '',
  sourceType: 'CLUB',
  clubId: '',
  capabilities: [],
  startsAt: '',
  expiresAt: '',
  reason: '',
};
const capabilities = {
  'contribution.review': 'Duyệt đóng góp',
  'attendance.verify': 'Xác minh điểm danh',
  'experience.adjust': 'Điều chỉnh trải nghiệm',
};
const utc = (value) => (value ? new Date(`${value}:00+07:00`).toISOString() : null);

function scopeLabel(row, clubs) {
  if (row.sourceType === 'CLUB') {
    const name = clubs.find((club) => String(club.id) === String(row.clubId))?.name;
    return name || `CLB #${row.clubId}`;
  }
  return (
    { EXTERNAL: 'Trải nghiệm ngoài CLB', REAL_WORLD: 'Thực chiến' }[row.sourceType] ||
    row.sourceType
  );
}

function grantCapabilities(row) {
  try {
    const keys = row.capabilities ?? JSON.parse(row.capabilitiesJson);
    if (Array.isArray(keys) && keys.length)
      return keys.map((key) => capabilities[key] || key).join(', ');
  } catch {
    /* The API may omit the capability list. */
  }
  return 'Chưa xác định';
}

function grantStatus(row) {
  if (row.isRevoked) return 'Đã thu hồi';
  const now = Date.now();
  if (Date.parse(row.expiresAt) <= now) return 'Đã hết hạn';
  if (Date.parse(row.startsAt) > now) return 'Chưa đến hạn';
  return 'Theo thời hạn phân công';
}

export default function VerificationAssignmentsPanel() {
  const { user } = useAuth();
  const [rows, setRows] = useState(null),
    [clubs, setClubs] = useState([]),
    [users, setUsers] = useState([]);
  const [search, setSearch] = useState(''),
    [draft, setDraft] = useState(blank);
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [attempt, retry] = useState(0);
  const lock = useRef(false),
    searchVersion = useRef(0);
  useEffect(() => {
    let active = true;
    setRows(null);
    setError('');
    Promise.all([
      api.get('/api/verification-assignments'),
      api.clubs.list(clubDirectoryParams(user, { pageSize: 100 })),
    ]).then(
      ([grants, catalog]) => {
        if (active) {
          setRows(grants);
          setClubs(Array.isArray(catalog) ? catalog : catalog.items || []);
        }
      },
      (issue) => {
        if (active) setError(issue.message);
      },
    );
    return () => {
      active = false;
      searchVersion.current++;
    };
  }, [attempt, user?.id, user?.campusCode]);
  const change = (key, value) => setDraft((current) => ({ ...current, [key]: value }));
  const run = async (path, method, body) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await workflowRequest(path, method, body);
      setDraft(blank);
      retry((value) => value + 1);
    } catch (issue) {
      setError(issue.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return (
    <Panel
      title="Phân công người xác minh"
      description="Quyền xác minh có phạm vi và thời hạn riêng; chức danh CLB không tự cấp quyền này."
    >
      <div className="verification-assignments-panel-content">
        {error && <p role="alert">{error}</p>}
        <Button onClick={() => retry((value) => value + 1)} disabled={busy}>
          Tải lại
        </Button>
        {!rows && !error && <p role="status">Đang tải phân công…</p>}
        <div className="verification-assignments-panel-content-2">
          <Field label="Tìm tài khoản theo tên hoặc email">
            <input value={search} onChange={(event) => setSearch(event.target.value)} />
          </Field>
          <Button
            onClick={async () => {
              const ticket = ++searchVersion.current;
              try {
                const result = await api.users.list({ search, page: 1, pageSize: 50 });
                if (ticket === searchVersion.current) {
                  setUsers(result.items || []);
                  change('userId', '');
                }
              } catch (issue) {
                if (ticket === searchVersion.current) setError(issue.message);
              }
            }}
          >
            Tìm tài khoản
          </Button>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            try {
              run('/api/verification-assignments', 'POST', {
                ...draft,
                userId: Number(draft.userId),
                clubId: draft.sourceType === 'CLUB' ? Number(draft.clubId) : null,
                startsAt: utc(draft.startsAt),
                expiresAt: utc(draft.expiresAt),
              });
            } catch (issue) {
              setError(issue.message);
            }
          }}
        >
          <fieldset disabled={busy} className="verification-assignments-panel-fieldset">
            <Field label="Tài khoản (kết quả tìm kiếm, tối đa 50; thu hẹp từ khóa nếu cần)">
              <select
                required
                value={draft.userId}
                onChange={(event) => change('userId', event.target.value)}
              >
                <option value="">Chọn tài khoản</option>
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.fullName} · {user.email}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Phạm vi nguồn">
              <select
                value={draft.sourceType}
                onChange={(event) => change('sourceType', event.target.value)}
              >
                <option value="CLUB">CLB</option>
                <option value="EXTERNAL">Trải nghiệm ngoài CLB</option>
                <option value="REAL_WORLD">Thực chiến</option>
              </select>
            </Field>
            {draft.sourceType === 'CLUB' && (
              <Field label="CLB">
                <select
                  required
                  value={draft.clubId}
                  onChange={(event) => change('clubId', event.target.value)}
                >
                  <option value="">Chọn CLB</option>
                  {clubs.map((club) => (
                    <option key={club.id} value={club.id}>
                      {club.name} · {club.code}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Hiệu lực từ (giờ Việt Nam)">
              <input
                type="datetime-local"
                required
                value={draft.startsAt}
                onChange={(event) => change('startsAt', event.target.value)}
              />
            </Field>
            <Field label="Hết hạn (để trống nếu chưa đặt)">
              <input
                type="datetime-local"
                value={draft.expiresAt}
                onChange={(event) => change('expiresAt', event.target.value)}
              />
            </Field>
            <div>
              {Object.entries(capabilities).map(([key, label]) => (
                <label key={key} className="verification-assignments-panel-field">
                  <input
                    id={`assignment-cap-${key}`}
                    name={`capability-${key}`}
                    type="checkbox"
                    checked={draft.capabilities.includes(key)}
                    onChange={(event) =>
                      change(
                        'capabilities',
                        event.target.checked
                          ? [...draft.capabilities, key]
                          : draft.capabilities.filter((item) => item !== key),
                      )
                    }
                  />{' '}
                  {label}
                </label>
              ))}
            </div>
            <Field label="Cơ sở phân công">
              <textarea
                required
                maxLength={1000}
                value={draft.reason}
                onChange={(event) => change('reason', event.target.value)}
              />
            </Field>
            <Button type="submit" disabled={!draft.capabilities.length} busy={busy}>
              Lưu phân công
            </Button>
          </fieldset>
        </form>
        <h3>Phân công đã lưu</h3>
        {!rows && !error && <p role="status">Đang tải phân công…</p>}
        {rows?.length === 0 && <p>Chưa có phân công.</p>}
        {rows?.map((row) => (
          <AssignmentCard key={row.id} {...{ row, clubs, users, run, busy }} />
        ))}
      </div>
    </Panel>
  );
}

function AssignmentCard({ row, clubs, users, run, busy }) {
  const [reason, setReason] = useState('');
  const [expiry, setExpiry] = useState('');
  return (
    <article className="verification-assignments-panel-card">
      <h4>
        {row.fullName ||
          users.find((item) => String(item.id) === String(row.userId))?.fullName ||
          `Tài khoản #${row.userId}`}
      </h4>
      <p>
        {scopeLabel(row, clubs)} · <strong>{grantStatus(row)}</strong>
      </p>
      <p>Quyền · {grantCapabilities(row)}</p>
      <p>
        Giờ Việt Nam · {vietnamDateTime(row.startsAt)} →{' '}
        {row.expiresAt ? vietnamDateTime(row.expiresAt) : 'Chưa đặt hạn'}
      </p>
      <p>Lý do · {row.reason}</p>
      <details>
        <summary className="ui-link">Chi tiết và điều chỉnh</summary>
        <p>
          Mã phân công · {row.id} · Tài khoản #{row.userId}
          {row.clubId && ` · CLB #${row.clubId}`}
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Lý do điều chỉnh / thu hồi">
            <input
              maxLength={1000}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <Field label="Hạn mới (để trống giữ hạn hiện tại)">
            <input
              type="datetime-local"
              value={expiry}
              onChange={(event) => setExpiry(event.target.value)}
            />
          </Field>

          <Button
            disabled={busy || !reason.trim()}
            onClick={() =>
              run(`/api/verification-assignments/${row.id}`, 'PATCH', {
                expectedVersion: row.version,
                isRevoked: !row.isRevoked,
                reason,
                ...(expiry ? { expiresAt: utc(expiry) } : {}),
              })
            }
          >
            {row.isRevoked ? 'Khôi phục phân công' : 'Thu hồi phân công'}
          </Button>
          <Button
            disabled={busy || !reason.trim() || !expiry}
            onClick={() =>
              run(`/api/verification-assignments/${row.id}`, 'PATCH', {
                expectedVersion: row.version,
                isRevoked: row.isRevoked,
                reason,
                expiresAt: utc(expiry),
              })
            }
          >
            Đổi hạn
          </Button>
        </div>
      </details>
    </article>
  );
}
