import './Clubs.css';
import { useListQuery } from '../../hooks/useListQuery.js';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { loadUserDirectory } from '../../services/user-directory.js';
import {
  mapFormationApplications,
  formationReviewBody,
  formationStatusLabels,
} from '../../utils/club-formation.js';
import { useSearchParams, Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Check,
  ChevronRight,
  FileCheck2,
  Plus,
  Settings2,
  UsersRound,
  X,
} from 'lucide-react';
import api from '../../services/api.js';
import { clubDirectoryParams } from '../../utils/club-scope.js';
import { date, normalize } from '../../utils/format.js';
import { useAction } from '../../hooks/useAction.js';
import {
  Badge,
  Button,
  Empty,
  Field,
  Modal,
  PageHeader,
  Panel,
  Pagination,
  SearchBox,
  StatCard,
  Tabs,
} from '../../components/ui/index.js';

// Default club types from backend

export function Clubs({ formationOnly = false, registryOnly = false }) {
  const { user } = useAuth();
  const actorRef = useRef(user?.id);
  actorRef.current = user?.id;
  const sequence = useRef(0),
    reviewLock = useRef(false),
    reviewKey = useRef(null);
  const [managerId, setManagerId] = useState(''),
    [candidates, setCandidates] = useState(null),
    [candidateError, setCandidateError] = useState(''),
    [reviewBusy, setReviewBusy] = useState(false);
  const run = useAction();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();

  // Server-backed list state.
  const [clubs, setClubs] = useState([]);
  const [localApplications, setLocalApplications] = useState([]);
  const [categories, setCategories] = useState([]);
  const types = categories.map((item) => item.name || item.code);
  const categoryName = (value) =>
    categories.find((item) => item.code === value)?.name || value;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // The API response is the single source for the list and counters.
  const applications = localApplications;

  // UI State
  const { tab: selectedTab, setTab, query, setQuery, applicationQuery, setApplicationQuery, category, setCategory, page, setPage } = useListQuery({
    tab: 'registry',
    query: '',
    applicationQuery: '',
    category: 'all',
    page: 1,
  });
  const tab = formationOnly ? 'applications' : selectedTab;
  const [edit, setEdit] = useState(null);
  const [review, setReview] = useState(null);
  const [note, setNote] = useState('');
  const [typesOpen, setTypesOpen] = useState(false);
  const [typeName, setTypeName] = useState('');

  // Fetch data from API
  async function fetchData() {
    const ticket = ++sequence.current;
    setLoading(true);
    setError(null);
    try {
      const [clubsResponse, appsResponse, categoriesResponse] = await Promise.allSettled([
        api.clubs.list(clubDirectoryParams(user, { page: 1, pageSize: 100 })),
        api.clubs.applications.list({ page: 1, pageSize: 100 }),
        api.clubs.categories.list(),
      ]);
      if (sequence.current !== ticket) return;

      const failure = [clubsResponse, appsResponse, categoriesResponse].find(
        (item) => item.status === 'rejected',
      );
      if (failure) throw failure.reason;

      const clubsData =
        clubsResponse.status === 'fulfilled'
          ? clubsResponse.value?.items || clubsResponse.value || []
          : [];
      const appsData =
        appsResponse.status === 'fulfilled'
          ? appsResponse.value?.items || appsResponse.value || []
          : [];

      const mappedClubs = mapClubsFromApi(clubsData);
      const mappedApps = mapFormationApplications(appsData);

      setClubs(mappedClubs);
      setLocalApplications(mappedApps);

      if (categoriesResponse.status === 'fulfilled') {
        const catList = Array.isArray(categoriesResponse.value) ? categoriesResponse.value : [];
        setCategories(catList);
      }
    } catch (err) {
      if (sequence.current !== ticket) return;
      console.error('Failed to fetch clubs:', err);
      setError(err.message || 'Không thể tải danh sách câu lạc bộ');
      setClubs([]);
      setLocalApplications([]);
    } finally {
      if (sequence.current === ticket) setLoading(false);
    }
  }

  useEffect(() => {
    fetchData();
    setReview(null);
    return () => {
      sequence.current++;
    };
  }, [user?.id]);
  useEffect(() => {
    let active = true;
    setCandidates(null);
    setCandidateError('');
    if (review?.status === 'pending')
      loadUserDirectory(api)
        .then((rows) => {
          if (active)
            setCandidates(
              rows.filter(
                (row) =>
                  row.isActive === true &&
                  row.isLocked !== true &&
                  row.campusCode === review.campusCode,
              ),
            );
        })
        .catch((issue) => {
          if (active) setCandidateError(issue.message);
        });
    return () => {
      active = false;
    };
  }, [review?.id, user?.id]);

  useEffect(() => {
    if (params.get('club')) {
      navigate(`/ctsv/clubs/${encodeURIComponent(params.get('club'))}`, { replace: true });
    }
  }, [params, navigate]);

  // Filter clubs
  const clubSearch = normalize(query);
  const filtered = clubs.filter(
    (club) =>
      normalize(`${club.name} ${club.code}`).includes(clubSearch) &&
      (category === 'all' || club.category === category || categoryName(club.category) === category),
  );
  const formationSearch = normalize(applicationQuery);
  const filteredApplications = applications.filter((application) =>
    [application.name, application.applicant, application.id].some((field) =>
      normalize(field).includes(formationSearch),
    ),
  );
  const pending = applications.filter((a) => a.status === 'pending');
  const safePage = Math.min(
    page,
    Math.max(1, Math.ceil((tab === 'registry' ? filtered.length : filteredApplications.length) / 8)),
  );

  // Review application
  async function decide(approved, revision = false) {
    if (reviewLock.current) return;
    if (note.trim().length < 5) {
      run(() => {
        throw new Error('Vui lòng nhập nhận xét ít nhất 5 ký tự.');
      });
      return;
    }
    reviewLock.current = true;
    setReviewBusy(true);
    const actorId = user?.id;
    const ticket = sequence.current;
    const ok = await run(
      async () => {
        const payload = formationReviewBody(review, note, approved ? managerId : null);
        if (approved && !candidates?.some((row) => row.id === Number(managerId)))
          throw new Error('Chọn chủ nhiệm từ danh sách tài khoản cùng cơ sở.');
        const fingerprint = JSON.stringify([review.id, approved, revision, payload]);
        if (reviewKey.current?.fingerprint !== fingerprint)
          reviewKey.current = { fingerprint, key: crypto.randomUUID() };
        let saved;
        if (approved) {
          saved = await api.clubs.applications.approve(review.id, payload, reviewKey.current.key);
        } else if (revision) {
          saved = await api.clubs.applications.requestRevision(
            review.id,
            payload,
            reviewKey.current.key,
          );
        } else {
          saved = await api.clubs.applications.reject(review.id, payload, reviewKey.current.key);
        }
        if (
          String(saved?.id) !== review.id ||
          saved.status !== (approved ? 'Approved' : revision ? 'NeedsRevision' : 'Rejected') ||
          saved.version === review.version ||
          (approved && saved.approvedManagerUserId !== Number(managerId))
        )
          throw new Error('Chưa xác nhận được kết quả. Tải lại hồ sơ trước khi xử lý tiếp.');
        if (ticket === sequence.current) await fetchData();
      },
      approved
        ? 'Đã phê duyệt đơn thành lập CLB.'
        : revision
          ? 'Đã yêu cầu bổ sung hồ sơ.'
          : 'Đã từ chối đơn thành lập CLB.',
    );
    reviewLock.current = false;
    setReviewBusy(false);
    if (ok && actorRef.current === actorId) {
      setReview(null);
      setNote('');
    }
  }

  // Add new club type
  async function addType(e) {
    e.preventDefault();
    const name = typeName.trim();
    if (!name) return;
    if (types.some((t) => normalize(t) === normalize(name))) {
      run(() => {
        throw new Error('Loại CLB đã tồn tại.');
      });
      return;
    }
    const ok = await run(async () => {
      await api.clubs.categories.create({ name });
      await fetchData();
    }, 'Đã thêm loại CLB mới.');
    if (ok) setTypeName('');
  }

  return (
    <>
      {formationOnly ? <PageHeader title="Hồ sơ thành lập câu lạc bộ" /> : <><PageHeader
        eyebrow="CÔNG TÁC SINH VIÊN"
        title="Quản lý câu lạc bộ"
        description="Nuôi dưỡng những cộng đồng tạo nên bản sắc FPTU."
      >
        <Button icon={Settings2} onClick={() => setTypesOpen(true)}>
          Loại câu lạc bộ
        </Button>
        <Button variant="primary" icon={Plus} onClick={() => setEdit({})}>
          Thêm câu lạc bộ
        </Button>
      </PageHeader>

      {/* Stats Grid - 3 columns */}
      <div className="clubs-content">
        <StatCard
          label="Câu lạc bộ hoạt động"
          value={clubs.filter((c) => c.status === 'active').length}
          note={`${types.length} nhóm lĩnh vực`}
          icon={UsersRound}
        />
        <StatCard
          label="Hồ sơ chờ duyệt"
          value={pending.length}
          note="Đề xuất thành lập câu lạc bộ mới"
          icon={FileCheck2}
          tone="blue"
        />
        <StatCard
          label="Tạm dừng hoạt động"
          value={clubs.filter((c) => c.status !== 'active').length}
          note="Theo trạng thái hồ sơ CLB"
          icon={Activity}
          tone="purple"
        />
      </div>

      {/* Tabs */}
      {!registryOnly && (
        <div className="clubs-content-2">
          <Tabs
            active={tab}
            onChange={setTab}
            items={[
              { id: 'registry', label: 'Danh mục câu lạc bộ', count: clubs.length },
              { id: 'applications', label: 'Hồ sơ thành lập', count: pending.length },
            ]}
          />
        </div>
      )}
      </>}

      {error && (
        <div className="clubs-content-3">
          <span className="clubs-text">⚠️</span>
          {error}
          <button className="clubs-button" onClick={fetchData}>
            Thử lại
          </button>
        </div>
      )}

      {tab === 'registry' ? (
        <>
          {/* List Toolbar */}
          <div className="clubs-content-4">
            <SearchBox
              value={query}
              onChange={(value) => setQuery(value, { replace: true })}
              label="Tìm câu lạc bộ"
              placeholder="Tìm tên hoặc mã câu lạc bộ…"
              className="clubs-search-box"
            />
            <select
              className="clubs-select"
              aria-label="Loại câu lạc bộ"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="all">Tất cả loại CLB</option>
              {types.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
            <span className="clubs-text-2">{filtered.length} câu lạc bộ</span>
          </div>

          {/* Loading State */}
          {loading ? (
            <div className="clubs-content-5">
              <div className="clubs-content-6" />
              Đang tải danh sách câu lạc bộ...
            </div>
          ) : (
            <div className="clubs-registry-scroll">
              <table className="clubs-registry" aria-label="Danh sách câu lạc bộ">
                <thead>
                  <tr>
                    <th>Câu lạc bộ</th>
                    <th>Lĩnh vực</th>
                    <th>Thành viên</th>
                    <th>Trạng thái</th>
                    <th>
                      <span className="sr-only">Thao tác</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice((safePage - 1) * 8, safePage * 8).map((club) => (
                    <tr key={club.id}>
                      <td>
                        <Link
                          className="clubs-registry-name"
                          to={`/ctsv/clubs/${encodeURIComponent(club.id)}`}
                          aria-label={`Quản lý ${club.name}`}
                        >
                          <span
                            className="clubs-registry-symbol"
                            style={{ background: `${club.color}15`, color: club.color }}
                          >
                            {club.symbol}
                          </span>
                          <span>
                            <strong>{club.name}</strong>
                            <small>{club.code}</small>
                          </span>
                        </Link>
                      </td>
                      <td>{categoryName(club.category)}</td>
                      <td>
                        <span className="clubs-registry-members">
                          <UsersRound size={15} />
                          {club.memberCount || 0}
                        </span>
                      </td>
                      <td>
                        <Badge tone={club.status === 'active' ? 'green' : 'neutral'} dot>
                          {club.status === 'active' ? 'Hoạt động' : 'Tạm dừng'}
                        </Badge>
                      </td>
                      <td>
                        <Link
                          className="clubs-registry-open"
                          to={`/ctsv/clubs/${encodeURIComponent(club.id)}`}
                          aria-label={`Mở ${club.name}`}
                        >
                          <ArrowRight size={17} />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!loading && !filtered.length && <Empty title={clubSearch ? 'Không tìm thấy câu lạc bộ phù hợp' : undefined} />}
          {!loading && <Pagination page={safePage} total={filtered.length} onChange={setPage} />}
        </>
      ) : (
        <Panel
          title="Hồ sơ đề xuất thành lập"
          description="Xem xét mục tiêu, kế hoạch và nhóm sáng lập trước khi quyết định."
        >
          <div className="clubs-content-4">
            <SearchBox
              value={applicationQuery}
              onChange={(value) => setApplicationQuery(value, { replace: true })}
              label="Tìm hồ sơ thành lập câu lạc bộ"
              placeholder="Tìm tên CLB, người đề xuất hoặc mã hồ sơ…"
              className="clubs-search-box"
            />
          </div>
          {loading ? (
            <div className="clubs-content-5">
              <div className="clubs-content-6" />
              Đang tải hồ sơ...
            </div>
          ) : (
            <div className="clubs-content-12">
              <table className="clubs-table">
                <thead>
                  <tr>
                    <th className="clubs-column">CÂU LẠC BỘ ĐỀ XUẤT</th>
                    <th className="clubs-column">NGƯỜI ĐỀ XUẤT</th>
                    <th className="clubs-column">NGÀY NỘP</th>
                    <th className="clubs-column">TRẠNG THÁI</th>
                    <th className="clubs-column" />
                  </tr>
                </thead>
                <tbody>
                  {filteredApplications.slice((safePage - 1) * 8, safePage * 8).map((a) => (
                    <tr key={a.id}>
                      <td className="clubs-cell">
                        <strong className="clubs-value">{a.name}</strong>
                        <span className="clubs-text-6">
                          {a.category} · {a.members} thành viên sáng lập
                        </span>
                      </td>
                      <td className="clubs-cell-2">{a.applicant}</td>
                      <td className="clubs-cell-2">{date(a.submitted)}</td>
                      <td className="clubs-cell">
                        <Badge
                          tone={
                            a.status === 'pending'
                              ? 'orange'
                              : a.status === 'approved'
                                ? 'green'
                                : 'red'
                          }
                        >
                          {formationStatusLabels[a.status]}
                        </Badge>
                      </td>
                      <td className="clubs-cell">
                        <Button
                          onClick={() => {
                            setReview(a);
                            setManagerId(String(a.requesterUserId));
                            setNote('');
                          }}
                        >
                          {a.status === 'pending' ? 'Xem xét' : 'Chi tiết'}{' '}
                          <ChevronRight size={14} />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!loading && (filteredApplications.length
            ? <Pagination page={safePage} total={filteredApplications.length} onChange={setPage} />
            : <Empty title={formationSearch ? 'Không tìm thấy hồ sơ phù hợp' : 'Chưa có hồ sơ thành lập'} />
          )}
        </Panel>
      )}

      {/* Edit Form */}
      {edit && (
        <ClubForm
          club={edit}
          types={types}
          onClose={() => setEdit(null)}
          onSave={(saved) => {
            if (edit.id) {
              setClubs((prev) => prev.map((c) => (c.id === saved.id ? saved : c)));
            } else {
              setClubs((prev) => [saved, ...prev]);
            }
            setEdit(null);
          }}
        />
      )}

      {/* Review Modal */}
      {review && (
        <Modal
          title={review.name}
          description="Hồ sơ đề xuất thành lập câu lạc bộ"
          onClose={() => !reviewBusy && setReview(null)}
        >
          <div className="clubs-content-13">
            <div className="clubs-content-16">
              <div>
                <small className="clubs-caption">NGƯỜI ĐỀ XUẤT</small>
                <strong className="clubs-definition">{review.applicant}</strong>
              </div>
              <div>
                <small className="clubs-caption">THÀNH VIÊN SÁNG LẬP</small>
                <strong className="clubs-definition">{review.members} sinh viên</strong>
              </div>
            </div>
            <h3 className="clubs-subheading-2">Mục đích hoạt động</h3>
            <p>
              Cơ sở: {review.campusCode} · Viết tắt: {review.code}
            </p>
            <p className="clubs-description-2">{review.purpose}</p>
            <h3 className="clubs-subheading-2">Kế hoạch dự kiến</h3>
            <p className="clubs-description-2">{review.plan}</p>
            <p>
              Tần suất: {review.activityFrequency} · Liên hệ: {review.contactEmail} ·{' '}
              {review.contactPhone}
            </p>
            {review.status === 'pending' && (
              <Field label="Chủ nhiệm CLB">
                <select
                  aria-label="Chủ nhiệm CLB"
                  value={managerId}
                  disabled={reviewBusy || !candidates}
                  onChange={(event) => setManagerId(event.target.value)}
                >
                  <option value="">Chọn tài khoản cùng cơ sở</option>
                  {candidates?.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.fullName} · {row.email}
                    </option>
                  ))}
                </select>
                {candidateError && <p role="alert">{candidateError}</p>}
              </Field>
            )}
            {review.status === 'approved' && (
              <p>Chủ nhiệm đã duyệt: {review.approvedManagerName || 'Xem trong CLB'}</p>
            )}
            {review.status === 'pending' ? (
              <Field label="Nhận xét phê duyệt *">
                <textarea
                  rows={3}
                  minLength={5}
                  maxLength={1000}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ghi nhận xét hoặc lý do cần điều chỉnh…"
                />
              </Field>
            ) : (
              <div className="clubs-content-17">
                <b className="clubs-b">{formationStatusLabels[review.status]}</b>
                <p className="clubs-description-3">{review.note}</p>
              </div>
            )}
          </div>
          <div className="clubs-content-15">
            <Button disabled={reviewBusy} onClick={() => setReview(null)}>
              Đóng
            </Button>
            {review.status === 'pending' && (
              <>
                <Button
                  disabled={reviewBusy}
                  variant="danger-soft"
                  icon={X}
                  onClick={() => decide(false)}
                >
                  Từ chối
                </Button>
                <Button disabled={reviewBusy} onClick={() => decide(false, true)}>
                  Yêu cầu bổ sung
                </Button>
                <Button
                  disabled={reviewBusy || !candidates || !managerId}
                  variant="primary"
                  icon={Check}
                  onClick={() => decide(true)}
                >
                  Phê duyệt thành lập
                </Button>
              </>
            )}
          </div>
        </Modal>
      )}

      {/* Types Modal */}
      {typesOpen && (
        <Modal
          title="Loại câu lạc bộ"
          description="Mỗi loại CLB có một bộ thang điểm Xperience Point phù hợp."
          onClose={() => setTypesOpen(false)}
        >
          <div className="clubs-content-13">
            <div className="clubs-content-18">
              {types.map((type) => (
                <div key={type} className="clubs-content-19">
                  <span>{type}</span>
                  <Badge>{clubs.filter((c) => categoryName(c.category) === type).length} CLB</Badge>
                </div>
              ))}
            </div>
            <form onSubmit={addType} className="clubs-form">
              <input
                id="clubs-new-category"
                name="newCategory"
                required
                maxLength={60}
                aria-label="Tên loại CLB mới"
                value={typeName}
                onChange={(e) => setTypeName(e.target.value)}
                placeholder="Tên loại câu lạc bộ mới"
                className="clubs-input"
              />
              <Button type="submit" variant="primary" icon={Plus}>
                Thêm loại
              </Button>
            </form>
          </div>
        </Modal>
      )}
    </>
  );
}

// Helper to safely convert any value to a renderable string
function safeString(value, fallback = '') {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'object') {
    const candidate =
      value.name || value.title || value.label || value.displayName || value.value || fallback;
    return safeString(candidate, fallback);
  }
  return fallback;
}

function safeNumber(value, fallback = 0) {
  if (typeof value === 'number' && !Number.isNaN(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isNaN(parsed) ? fallback : parsed;
  }
  return fallback;
}

// Map backend club to frontend format
export function mapClubsFromApi(clubs) {
  return clubs.map((club) => ({
    id: String(club.id),
    name: safeString(club.name, ''),
    code: safeString(club.code, ''),
    category: safeString(club.category, ''),
    description: safeString(club.description, ''),
    status: club.isActive ? 'active' : 'paused',
    color: safeString(club.color, '#5c8d80'),
    symbol: safeString(club.code, 'CL').slice(0, 2).toUpperCase(),
    health: safeNumber(club.healthScore ?? club.health, null),
    email: safeString(club.contactEmail, ''),
    phone: safeString(club.contactPhone, ''),
    leader: safeString(club.managerName || club.leader, ''),
    memberCount: safeNumber(club.memberCount, 0),
  }));
}

// Map backend application to frontend format
function mapApplicationsFromApi(apps) {
  return apps.map((app) => ({
    id: String(app.id),
    name: safeString(app.clubName || app.name, ''),
    category: safeString(app.category, ''),
    members: safeNumber(app.founderCount || app.members, 0),
    applicant: safeString(app.applicantName || app.applicant, ''),
    submitted: safeString(app.submittedAt || app.submitted, new Date().toISOString()),
    purpose: safeString(app.description || app.purpose, ''),
    plan: safeString(app.plan, ''),
    code: safeString(app.clubCode, ''),
    status: safeString(app.status, 'pending').toLowerCase(),
    note: safeString(app.reviewNote, ''),
    reviewedAt: app.reviewedAt,
  }));
}

export function ClubForm({ club, types, onClose, onSave }) {
  const run = useAction();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    code: '',
    category: types[0] || '',
    description: '',
    leader: '',
    email: '',
    phone: '',
    status: 'active',
    ...club,
  });
  const bind = (key) => ({
    value: form[key] || '',
    onChange: (e) => setForm({ ...form, [key]: e.target.value }),
  });

  async function submit(e) {
    e.preventDefault();
    const ok = await run(async () => {
      setSaving(true);
      try {
        let saved;
        const payload = {
          name: form.name.trim(),
          code: form.code.trim(),
          category: form.category,
          description: form.description || '',
          contactEmail: form.email || form.contactEmail || '',
          contactPhone: form.phone || form.contactPhone || '',
          isActive: form.status === 'active',
        };

        if (club.id) {
          saved = await api.clubs.update(club.id, payload);
        } else {
          saved = await api.clubs.create(payload);
        }
        if (!saved?.id || !saved.name || (club.id && String(saved.id) !== String(club.id)))
          throw new Error('Chưa xác nhận được hồ sơ đã lưu. Tải lại thông tin trước khi thử tiếp.');
        const mapped = mapClubsFromApi([saved])[0];
        onSave(mapped);
      } finally {
        setSaving(false);
      }
    }, 'Đã lưu thông tin câu lạc bộ.');
    if (ok) onClose();
  }

  return (
    <Modal title={club.id ? 'Chỉnh sửa câu lạc bộ' : 'Thêm câu lạc bộ'} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="clubs-content-20">
          <Field label="Tên câu lạc bộ *" className="clubs-field">
            <input required maxLength={100} {...bind('name')} />
          </Field>
          <Field label="Mã CLB *">
            <input required maxLength={20} {...bind('code')} disabled={!!club.id} />
          </Field>
          <Field label="Loại CLB">
            <select {...bind('category')}>
              {types.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Field>
          <Field label="Trạng thái">
            <select {...bind('status')}>
              <option value="active">Đang hoạt động</option>
              <option value="paused">Tạm dừng</option>
            </select>
          </Field>
          <Field label="Chủ nhiệm">
            <input value={form.leader || 'Chưa bổ nhiệm'} readOnly aria-readonly="true" />
            <small>Thay đổi chủ nhiệm qua hồ sơ chuyển giao hoặc kế nhiệm.</small>
          </Field>
          <Field label="Email liên hệ">
            <input type="email" {...bind('email')} placeholder="clb@fpt.edu.vn" />
          </Field>
          <Field label="Số điện thoại liên hệ">
            <input type="tel" maxLength={20} {...bind('phone')} placeholder="09xxxxxxxx" />
          </Field>
          <Field label="Mô tả hoạt động" className="clubs-field-2">
            <textarea rows={3} maxLength={500} {...bind('description')} />
          </Field>
        </div>
        <div className="clubs-content-15">
          <Button type="button" onClick={onClose} disabled={saving}>
            Hủy
          </Button>
          <Button type="submit" variant="primary" icon={Check} disabled={saving}>
            {saving ? 'Đang lưu...' : 'Lưu câu lạc bộ'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
