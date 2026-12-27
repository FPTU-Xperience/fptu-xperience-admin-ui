import { systemRolesFor } from '../../utils/roles.js';
import { useListQuery } from '../../hooks/useListQuery.js';
import { loadUserDirectory } from '../../services/user-directory.js';
import './Accounts.css';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  CircleAlert,
  ChevronDown,
  SlidersHorizontal,
  Plus,
  RefreshCw,
  RotateCcw,
  GraduationCap,
  Users,
  UserCheck,
  LockKeyhole,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { ROLES, date, normalize, number } from '../../utils/format.js';
import api from '../../services/api.js';
import { CAMPUS_OPTIONS, useAuth } from '../../context/AuthContext.jsx';
import { isAdmin } from '../../utils/access.js';
import { ctsvAccountPayload, validateAccount } from '../../utils/accounts.js';
import {
  Avatar,
  Badge,
  Button,
  Empty,
  Field,
  Modal,
  PageHeader,
  Pagination,
  Panel,
  SearchBox,
  StatCard,
  Tabs,
} from '../../components/ui/index.js';

const accountColumns = [
  { key: 'fullName', label: 'Người dùng' },
  { key: 'role', label: 'Vai trò' },
  { key: 'status', label: 'Trạng thái' },
  { key: 'joinedAt', label: 'Ngày thêm' },
];
const accountStatuses = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'active', label: 'Đang hoạt động' },
  { value: 'locked', label: 'Đã khóa' },
  { value: 'inactive', label: 'Ngừng hoạt động' },
];
const accountCollator = new Intl.Collator('vi', { sensitivity: 'base', numeric: true });
const statusLabel = (value) =>
  ({ active: 'Hoạt động', locked: 'Đã khóa', inactive: 'Ngừng hoạt động' })[value] || value;

export default function Accounts({ roleInfo }) {
  const { user } = useAuth();
  const requestSequence = useRef(0);
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const {
    tab,
    setTab,
    query,
    setQuery,
    status,
    setStatus,
    sortBy,
    sortDir,
    page,
    setPage,
    update,
  } = useListQuery({ tab: 'all', query: '', status: 'all', sortBy: '', sortDir: 'asc', page: 1 });
  const sort = {
    key: accountColumns.some((column) => column.key === sortBy) ? sortBy : null,
    direction: sortDir === 'desc' ? 'desc' : 'asc',
  };
  const [creating, setCreating] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  async function fetchAccounts() {
    const current = ++requestSequence.current;
    setLoading(true);
    setError(null);
    try {
      const response = await loadUserDirectory(api);
      if (current !== requestSequence.current) return;
      const items = response?.items || response;
      if (!Array.isArray(items)) throw new Error('Danh sách tài khoản trả về không hợp lệ.');
      setAccounts(items.map(mapUserToAccount));
    } catch (error) {
      if (current !== requestSequence.current) return;
      setError(error.message || 'Không thể tải danh sách tài khoản.');
      setAccounts([]);
    } finally {
      if (current === requestSequence.current) setLoading(false);
    }
  }
  useEffect(() => {
    fetchAccounts();
    setCreating(false);
    return () => {
      requestSequence.current++;
    };
  }, [user?.id]);
  const filtered = accounts.filter(
    (a) =>
      (tab === 'all' || a.role === tab) &&
      (status === 'all' || a.status === status) &&
      normalize(`${a.fullName} ${a.username} ${a.email}`).includes(normalize(query)),
  );
  const sorted = sort.key
    ? [...filtered].sort((a, b) => {
        const direction = sort.direction === 'asc' ? 1 : -1;
        if (sort.key === 'joinedAt') {
          const first = a.joinedAt ? Date.parse(a.joinedAt) : NaN;
          const second = b.joinedAt ? Date.parse(b.joinedAt) : NaN;
          if (!Number.isFinite(first) || !Number.isFinite(second))
            return Number.isFinite(first) ? -1 : Number.isFinite(second) ? 1 : 0;
          return (first - second) * direction;
        }
        const value = (account) =>
          sort.key === 'role'
            ? ROLES[account.role] || account.role
            : sort.key === 'status'
              ? statusLabel(account.status)
              : account.fullName;
        return accountCollator.compare(value(a), value(b)) * direction;
      })
    : filtered;
  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / 8)));
  const visible = sorted.slice((safePage - 1) * 8, safePage * 8);
  function changeSort(key) {
    update({ sortBy: key, sortDir: sort.key === key && sort.direction === 'asc' ? 'desc' : 'asc' });
  }
  return (
    <>
      <PageHeader
        title="Tài khoản"
        description="Tra cứu người dùng, vai trò và trạng thái truy cập hệ thống."
      >
        {roleInfo}
        <Button icon={Plus} variant="primary" onClick={() => setCreating(true)}>
          Tạo tài khoản CTSV
        </Button>
      </PageHeader>
      <div className="accounts-content">
        <StatCard
          label="Tổng tài khoản"
          value={loading ? <span className="ui-placeholder" aria-label="Đang tải" /> : error ? '—' : number(accounts.length)}
          icon={Users}
          tone="blue"
        />
        <StatCard
          label="Đang hoạt động"
          value={loading ? <span className="ui-placeholder" aria-label="Đang tải" /> : error ? '—' : number(accounts.filter((a) => a.status === 'active').length)}
          icon={UserCheck}
          tone="green"
        />
        <StatCard
          label="Đã khóa"
          value={loading ? <span className="ui-placeholder" aria-label="Đang tải" /> : error ? '—' : number(accounts.filter((a) => a.status === 'locked').length)}
          icon={LockKeyhole}
          tone="red"
        />
        <StatCard
          label="Tài khoản CTSV"
          value={loading ? <span className="ui-placeholder" aria-label="Đang tải" /> : error ? '—' : number(accounts.filter((a) => a.role === 'STUDENT_AFFAIR').length)}
          icon={GraduationCap}
          tone="purple"
        />
      </div>
      <Panel className={`accounts-directory${toolsOpen ? ' tools-open' : ''}`}>
        <div className="accounts-content-3">
          <nav className="feature-workspace-tabs accounts-directory-nav" aria-label="Các mục Tài khoản">
            <h2 className="accounts-heading">
              <Link to="?view=accounts" aria-current="page" title="Xem toàn bộ tài khoản">
                Danh sách tài khoản
              </Link>
            </h2>
          </nav>
          <Button icon={RefreshCw} onClick={fetchAccounts} busy={loading}>
            Tải lại
          </Button>
        </div>
        {error && (
          <div className="accounts-content-4" role="alert">
            <CircleAlert size={16} className="accounts-circle-alert" />
            {error}
            <button className="accounts-button-3" onClick={fetchAccounts}>
              Thử lại
            </button>
          </div>
        )}
        <Tabs
          active={tab}
          onChange={setTab}
          items={[
            { id: 'all', label: 'Tất cả', count: loading ? <span className="ui-placeholder" aria-label="Đang tải" /> : error ? undefined : accounts.length },
            ...Object.entries(ROLES).map(([id, label]) => ({
              id,
              label,
              count: loading ? <span className="ui-placeholder" aria-label="Đang tải" /> : error ? undefined : accounts.filter((a) => a.role === id).length,
            })),
          ]}
        />
        <div className="accounts-content-5">
          <SearchBox
            className="accounts-search-box"
            value={query}
            onChange={setQuery}
            placeholder="Tìm tên, mã hoặc email…"
            label="Tìm tài khoản"
          />
          <Button
            className="accounts-tools-toggle"
            icon={SlidersHorizontal}
            aria-expanded={toolsOpen}
            aria-controls={filtered.length && !loading ? 'accounts-status-options accounts-sort-options' : 'accounts-status-options'}
            onClick={() => setToolsOpen((open) => !open)}
          >
            {status !== 'all' ? statusLabel(status) : 'Lọc và sắp xếp'}
            {sort.key && (sort.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
            <ChevronDown size={15} aria-hidden="true" />
          </Button>
          <div
            id="accounts-status-options"
            className="accounts-status-filters"
            role="group"
            aria-label="Lọc trạng thái tài khoản"
          >
            {accountStatuses.map((item) => (
              <button
                key={item.value}
                type="button"
                className="accounts-status-chip"
                aria-pressed={status === item.value}
                onClick={() => setStatus(item.value)}
              >
                {status === item.value && <Check size={13} aria-hidden="true" />}
                {item.label}
              </button>
            ))}
          </div>
          {(query || status !== 'all' || tab !== 'all' || sort.key) && (
            <Button icon={RotateCcw} onClick={() => update({ query: '', status: 'all', tab: 'all', sortBy: '', sortDir: 'asc' })}>
              Đặt lại
            </Button>
          )}
        </div>
        {loading ? (
          <div className="accounts-content-7">
            <div className="accounts-content-8" />
            Đang tải danh sách tài khoản...
          </div>
        ) : error ? null : filtered.length ? (
          <div className="accounts-content-9">
            <table className="accounts-table" role="table" aria-label="Danh sách tài khoản">
              <thead role="rowgroup" id="accounts-sort-options">
                <tr role="row">
                  {accountColumns.map((column) => {
                    const active = sort.key === column.key;
                    const nextDirection =
                      active && sort.direction === 'asc' ? 'giảm dần' : 'tăng dần';
                    const SortIcon = active
                      ? sort.direction === 'asc'
                        ? ArrowUp
                        : ArrowDown
                      : ArrowUpDown;
                    return (
                      <th
                        key={column.key}
                        role="columnheader"
                        scope="col"
                        className="accounts-column-2 accounts-column-sortable"
                        aria-sort={
                          active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'
                        }
                      >
                        <button
                          type="button"
                          className="accounts-sort-button"
                          onClick={() => changeSort(column.key)}
                          aria-label={`Sắp xếp ${column.label.toLowerCase()} ${nextDirection}`}
                          title={`Sắp xếp ${nextDirection}`}
                        >
                          {column.label}
                          <SortIcon size={14} aria-hidden="true" />
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody role="rowgroup">
                {visible.map((account) => (
                  <tr key={account.id} role="row">
                    <td className="accounts-cell" role="cell">
                      <div className="accounts-content-10">
                        <Avatar
                          name={account.fullName}
                          color={
                            account.role === 'SYSTEM_ADMIN'
                              ? '#69449e'
                              : account.role === 'STUDENT_AFFAIR'
                                ? '#a74512'
                                : '#2f6399'
                          }
                        />
                        <div>
                          <strong className="accounts-value">
                            {account.fullName}
                            {account.id === String(user?.id) && (
                              <span className="accounts-text-3">Bạn</span>
                            )}
                          </strong>
                          <span className="accounts-text-4">{account.email}</span>
                          <small className="accounts-caption">{account.username}</small>
                        </div>
                      </div>
                    </td>
                    <td className="accounts-cell" role="cell">
                      <Badge
                        tone={
                          account.role === 'SYSTEM_ADMIN'
                            ? 'purple'
                            : account.role === 'STUDENT_AFFAIR'
                              ? 'orange'
                              : 'neutral'
                        }
                      >
                        {ROLES[account.role] || 'Chưa có vai trò hợp lệ'}
                      </Badge>
                    </td>
                    <td className="accounts-cell" role="cell">
                      <Badge tone={account.status === 'active' ? 'green' : account.status === 'locked' ? 'red' : 'neutral'} dot>
                        {statusLabel(account.status)}
                      </Badge>
                    </td>
                    <td className="accounts-cell-2" role="cell">
                      <span className="accounts-date-label">Ngày thêm </span>{date(account.joinedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="Không tìm thấy tài khoản"
            description="Thử tìm theo email, mã tài khoản hoặc bỏ bớt bộ lọc."
          />
        )}
        {!loading && !error && <Pagination page={safePage} total={filtered.length} onChange={setPage} />}
      </Panel>
      {creating && (
        <CreateCTSVAccount
          accounts={accounts}
          onClose={() => setCreating(false)}
          onSave={(saved) => {
            setAccounts((previous) => [saved, ...previous]);
            setCreating(false);
          }}
        />
      )}
    </>
  );
}
function mapUserToAccount(user) {
  const roles = systemRolesFor(user);
  return {
    id: String(user.id ?? user.userId),
    username: user.username ?? user.studentCode ?? '',
    fullName: user.fullName ?? user.name ?? '',
    email: user.email ?? '',
    role: roles[0] ?? '',
    status:
      user.isLocked || user.locked ? 'locked' : user.isActive === false ? 'inactive' : 'active',
    joinedAt: user.createdAt ?? user.createdAtUtc ?? null,
  };
}
function CreateCTSVAccount({ accounts, onClose, onSave }) {
  const { user } = useAuth();
  const [campusCode, setCampusCode] = useState(
    user?.campusCode === 'GLOBAL' ? '' : user?.campusCode || '',
  );
  const [values, setValues] = useState({ username: '', fullName: '', email: '' });
  const [errors, setErrors] = useState([]);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const update = (key) => (event) =>
    setValues((previous) => ({ ...previous, [key]: event.target.value }));
  async function submit(event) {
    event.preventDefault();
    if (lock.current || !isAdmin(user)) return;
    const input = {
      username: values.username.trim(),
      fullName: values.fullName.trim(),
      email: values.email.trim().toLowerCase(),
      role: 'STUDENT_AFFAIR',
      status: 'active',
    };
    const issues = validateAccount(input, accounts);
    setErrors(issues);
    if (issues.length) return;
    lock.current = true;
    setSaving(true);
    try {
      const payload = ctsvAccountPayload(input, campusCode);
      const saved = await api.users.create(payload);
      if (
        !saved?.id ||
        !Array.isArray(saved.roles) ||
        saved.roles.length !== 1 ||
        !systemRolesFor(saved).includes('STUDENT_AFFAIR') ||
        systemRolesFor(saved).some((role) => role !== 'STUDENT_AFFAIR')
      )
        throw new Error(
          'Chưa xác nhận được tài khoản CTSV đã tạo. Tải lại danh sách trước khi thử tiếp.',
        );
      onSave(mapUserToAccount(saved));
    } catch (error) {
      setErrors([error.message || 'Không thể tạo tài khoản CTSV.']);
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  return (
    <Modal
      title="Tạo tài khoản CTSV"
      description="Tài khoản chỉ có vai trò Công tác sinh viên, tách biệt Admin hệ thống."
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <form onSubmit={submit}>
        <div className="accounts-content-15">
          <Field label="Họ và tên *">
            <input
              autoFocus
              required
              maxLength={100}
              value={values.fullName}
              onChange={update('fullName')}
            />
          </Field>
          <Field label="Mã tài khoản *">
            <input required maxLength={50} value={values.username} onChange={update('username')} />
          </Field>
          <Field label="Email *" className="accounts-field">
            <input
              type="email"
              required
              maxLength={254}
              value={values.email}
              onChange={update('email')}
            />
          </Field>
          <Field label="Vai trò">
            <input value="Công tác sinh viên" readOnly aria-readonly="true" />
          </Field>
          <Field label="Campus *">
            <select
              value={campusCode}
              required
              disabled={saving}
              onChange={(event) => setCampusCode(event.target.value)}
            >
              <option value="">Chọn campus</option>
              {CAMPUS_OPTIONS.filter((item) => item.code !== 'GLOBAL').map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          {errors.length > 0 && (
            <div className="accounts-content-16" role="alert">
              {errors.map((error) => (
                <p key={error}>{error}</p>
              ))}
            </div>
          )}
        </div>
        <div className="accounts-content-14">
          <Button type="button" disabled={saving} onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" variant="primary" icon={Plus} busy={saving}>
            Tạo tài khoản CTSV
          </Button>
        </div>
      </form>
    </Modal>
  );
}
