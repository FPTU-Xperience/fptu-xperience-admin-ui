import './Dashboard.css';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Briefcase,
  ChevronRight,
  FileCheck2,
  FileText,
  GraduationCap,
  Inbox,
  Layers,
  LayersPlus,
  ShieldAlert,
  Target,
  TrendingUp,
  UsersRound,
} from 'lucide-react';
import api from '../../services/api.js';
import { reportWorkflows } from '../../services/report-workflows.js';
import { loadWorkInbox } from '../../workflows/work-inbox.js';
import { number, seasonLabel } from '../../utils/format.js';
import { clubDirectoryParams } from '../../utils/club-scope.js';
import { useAction } from '../../hooks/useAction.js';
import {
  useAuth,
  isAdmin,
  getCampusFromUser,
  getCampusName,
  CAMPUS_OPTIONS,
} from '../../context/AuthContext.jsx';
import {
  AlertBanner,
  Badge,
  Button,
  Empty,
  PageHeader,
  Panel,
  RadarChart,
  SkeletonStatGrid,
  StatCard,
} from '../../components/ui/index.js';

function normalizeList(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
}

function extractTotal(payload, fallbackList) {
  const candidates = [
    payload?.pagination?.totalItems,
    payload?.totalItems,
    payload?.totalCount,
    payload?.total,
  ];
  for (const val of candidates) {
    if (typeof val === 'number' && Number.isFinite(val)) return val;
  }
  return fallbackList.length;
}

export default function Dashboard() {
  const run = useAction();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Radar overview data
  const [radarData, setRadarData] = useState(null);
  const [radarLoading, setRadarLoading] = useState(false);
  const [radarError, setRadarError] = useState(null);

  // Global season from Topbar ContextBar
  const { season } = useWorkspace();
  const [campusCode, setCampusCode] = useState('GLOBAL');
  const isAdminUser = isAdmin(user);
  const userCampus = getCampusFromUser(user);
  const userCampusName = getCampusName(userCampus);

  const [summary, setSummary] = useState({
    usersCount: 0,
    clubsCount: 0,
    clubsTotal: 0,
    pendingApplications: 0,
    actionableTotal: 0,
    overdueCount: 0,
    actionBreakdown: { reports: 0, declarations: 0, clubRequests: 0 },
    anomaliesCount: 0,
    questsPublished: 0,
    questsDraft: 0,
  });
  const [clubs, setClubs] = useState([]);

  const fetchRadarOverview = useCallback(async () => {
    setRadarLoading(true);
    setRadarError(null);
    try {
      const params = {};
      if (season) params.semester = season;
      if (isAdminUser && campusCode !== 'GLOBAL') {
        params.campusCode = campusCode;
      }
      const data = await api.studentAffairs.radar.overview(params);
      setRadarData(data);
    } catch (err) {
      console.error('Failed to fetch radar overview:', err);
      setRadarError(err.message);
    } finally {
      setRadarLoading(false);
    }
  }, [season, campusCode, isAdminUser]);

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [
        usersResponse,
        clubsResponse,
        appsResponse,
        questsResponse,
        anomaliesResponse,
        inboxResult,
      ] = await Promise.all([
        api.users.list({ page: 1, pageSize: 20 }),
        api.clubs.list(clubDirectoryParams(user, { page: 1, pageSize: 100 })),
        api.clubs.applications.list({ page: 1, pageSize: 50 }),
        api.studentAffairs.quests.list({ semesterCode: season }),
        api.studentAffairs.anomalies.list(),
        loadWorkInbox(api, reportWorkflows, { bucket: 'actionable', semester: season }).catch(() => []),
      ]);

      const usersData = normalizeList(usersResponse);
      const clubsData = normalizeList(clubsResponse);
      const appsData = normalizeList(appsResponse);
      const questsData = normalizeList(questsResponse);
      const anomaliesData = normalizeList(anomaliesResponse);

      const totalUsers = extractTotal(usersResponse, usersData);
      const totalClubs = extractTotal(clubsResponse, clubsData);
      const pendingApps = appsData.filter((app) => app.status?.toLowerCase() === 'pending');
      const publishedQuests = questsData.filter(
        (r) => r.status === 'Published' || r.status === 'published',
      );
      const draftQuests = questsData.filter((r) => r.status === 'Draft' || r.status === 'draft');
      const openAnomalies = anomaliesData.filter(
        (item) => String(item.status).toLowerCase() === 'open',
      ).length;

      const inboxSources = Array.isArray(inboxResult) ? inboxResult : [];
      const now = Date.now();
      const allInboxRows = inboxSources.flatMap((source) =>
        (source.rows || []).map((row) => ({ ...row, sourceId: source.id })),
      );
      const overdueCount = allInboxRows.filter((row) => {
        if (!row.deadline) return false;
        const ts = Date.parse(row.deadline);
        return Number.isFinite(ts) && ts <= now;
      }).length;

      const reportsCount = inboxSources.find((s) => s.id === 'reports')?.rows?.length ?? 0;
      const declarationsCount = inboxSources.find((s) => s.id === 'declarations')?.rows?.length ?? 0;
      const clubRequestsCount = inboxSources
        .filter((s) => !['reports', 'declarations'].includes(s.id))
        .reduce((sum, s) => sum + (s.rows?.length ?? 0), 0);

      setClubs(
        clubsData.map((club) => ({
          id: String(club.id),
          name: club.name || '',
          code: club.code || '',
          category: club.category || '',
          color: club.color || '#255387',
          symbol: (club.code || 'CL').slice(0, 2).toUpperCase(),
          health: club.healthScore ?? club.health ?? null,
          memberCount: club.memberCount || 0,
        })),
      );

      setSummary({
        usersCount: totalUsers,
        clubsCount: clubsData.filter((c) => c.isActive !== false).length,
        clubsTotal: totalClubs,
        pendingApplications: pendingApps.length,
        actionableTotal: allInboxRows.length + openAnomalies,
        overdueCount,
        actionBreakdown: {
          reports: reportsCount,
          declarations: declarationsCount,
          clubRequests: Math.max(clubRequestsCount, pendingApps.length),
        },
        anomaliesCount: openAnomalies,
        questsPublished: publishedQuests.length,
        questsDraft: draftQuests.length,
      });
    } catch (err) {
      console.error('Failed to fetch dashboard data:', err);
      setError(err.message || 'Không thể tải dữ liệu tổng quan');
    } finally {
      setLoading(false);
    }
  }, [season, user]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  useEffect(() => {
    fetchRadarOverview();
  }, [fetchRadarOverview]);

  useEffect(() => {
    if (!isAdminUser && userCampus) {
      setCampusCode(userCampus);
    }
  }, [isAdminUser, userCampus]);

  const pillarsList = radarData?.pillars || [];
  const profileTitles = radarData?.profileTitlesDistribution || [];

  return (
    <>
      <PageHeader
        eyebrow="TỔNG QUAN ĐIỀU HÀNH"
        title="Tổng quan trải nghiệm"
        description={`Theo dõi công việc cần xử lý và chỉ số trải nghiệm sinh viên${season ? ` · ${seasonLabel(season)}` : ''}.`}
      >
        <Button
          icon={ArrowDownToLine}
          onClick={() =>
            run(() => api.exports.create({ type: 'dashboard' }), 'Đang chuẩn bị xuất báo cáo...')
          }
        >
          Xuất báo cáo
        </Button>
      </PageHeader>

      {error && (
        <AlertBanner variant="error" className="dashboard-alert" onRetry={fetchDashboardData}>
          {error}
        </AlertBanner>
      )}

      {/* Top KPI Grid (real server metrics, no dead placeholders) */}
      {loading ? (
        <SkeletonStatGrid count={4} />
      ) : (
        <div className="dashboard-content-2">
          <StatCard
            label="Hồ sơ cần xử lý"
            value={error ? '—' : number(summary.actionableTotal)}
            note={
              summary.overdueCount > 0
                ? `${number(summary.overdueCount)} hồ sơ quá hạn xử lý`
                : 'Đồng bộ từ hộp thư CTSV'
            }
            icon={Inbox}
            tone={summary.overdueCount > 0 ? 'red' : 'orange'}
          />
          <StatCard
            label="Tài khoản hệ thống"
            value={error ? '—' : number(summary.usersCount)}
            note="Tổng người dùng theo cơ sở"
            icon={GraduationCap}
            tone="blue"
          />
          <StatCard
            label="Câu lạc bộ hoạt động"
            value={error ? '—' : number(summary.clubsCount)}
            note={`Trên tổng số ${number(summary.clubsTotal)} CLB`}
            icon={UsersRound}
            tone="green"
          />
          <StatCard
            label="Nhiệm vụ đang diễn ra"
            value={error ? '—' : number(summary.questsPublished)}
            note={`${number(summary.questsDraft)} bản nháp trong học kỳ`}
            icon={Target}
            tone="purple"
          />
        </div>
      )}

      {/* Campus Context Bar (single source of truth for season stays in Topbar) */}
      <div className="dashboard-content-3">
        <div className="dashboard-content-4">
          <label className="dashboard-field" htmlFor="dashboard-campus">
            Phạm vi cơ sở:
          </label>
          {isAdminUser ? (
            <select
              id="dashboard-campus"
              name="campusCode"
              className="dashboard-select-2"
              value={campusCode}
              onChange={(e) => setCampusCode(e.target.value)}
            >
              {CAMPUS_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="dashboard-text-2">{userCampusName}</span>
          )}
        </div>

        <div className="dashboard-context-meta">
          {season && (
            <Badge tone="neutral">Học kỳ: {seasonLabel(season)}</Badge>
          )}
          {radarData?.semesterCode && (
            <Badge tone="orange">
              {radarData.semesterCode} · {radarData.academicYear}
            </Badge>
          )}
        </div>
      </div>

      {/* Radar 6+1 Section */}
      {radarLoading ? (
        <SkeletonStatGrid count={4} />
      ) : radarError ? (
        <AlertBanner variant="error" className="dashboard-alert" onRetry={fetchRadarOverview}>
          Không tải được dữ liệu radar: {radarError}
        </AlertBanner>
      ) : radarData ? (
        <>
          <div className="dashboard-content-2">
            <StatCard
              label="Chỉ số ERI trung bình"
              value={radarData.averageERI?.toFixed(1) || '0.0'}
              note="Thang 0 – 130"
              icon={TrendingUp}
              tone="orange"
            />
            <StatCard
              label="Độ sâu D"
              value={radarData.averageD?.toFixed(1) || '0.0'}
              note="Thang 0 – 100"
              icon={Layers}
              tone="blue"
            />
            <StatCard
              label="Độ cân bằng J"
              value={radarData.averageJ?.toFixed(3) || '0.000'}
              note="Thang 0 – 1"
              icon={LayersPlus}
              tone="green"
            />
            <StatCard
              label="Hệ số thực chiến M"
              value={radarData.averageM?.toFixed(2) || '1.00'}
              note="Thang 1.0 – 1.3"
              icon={Briefcase}
              tone="purple"
            />
          </div>

          <div className="dashboard-content-8">
            <Panel
              title="Biểu đồ Radar 6+1"
              description="Phân bố điểm bão hòa theo 6 trục lõi và trục thực chiến"
            >
              <div className="dashboard-content-9">
                <RadarChart data={pillarsList} title="" height={280} />
              </div>
            </Panel>

            <Panel
              title="Phân bố danh hiệu"
              description="Số lượng và tỷ lệ sinh viên theo nhóm hồ sơ trải nghiệm"
            >
              <div className="dashboard-content-9">
                {profileTitles.length > 0 ? (
                  <ul className="dashboard-bar-list">
                    {profileTitles.map((item, idx) => {
                      const pct = Math.max(0, Math.min(100, Number(item.percentage) || 0));
                      return (
                        <li key={item.title || idx} className="dashboard-bar-item">
                          <div className="dashboard-bar-meta">
                            <strong>{item.title}</strong>
                            <span>
                              {number(item.count || 0)} SV ({pct.toFixed(1)}%)
                            </span>
                          </div>
                          <div className="dashboard-bar-track" aria-hidden="true">
                            <span className="dashboard-bar-fill" style={{ width: `${pct}%` }} />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <Empty
                    title="Chưa có phân bố danh hiệu"
                    description="Chưa có dữ liệu xếp hạng danh hiệu trong phạm vi đang xem."
                  />
                )}
              </div>
            </Panel>
          </div>

          {isAdminUser &&
            campusCode === 'GLOBAL' &&
            radarData.campusesComparison &&
            radarData.campusesComparison.length > 0 && (
              <Panel
                title="So sánh 5 cơ sở"
                description="Chỉ số trải nghiệm theo từng cơ sở FPT"
                className="dashboard-panel"
              >
                <div className="dashboard-content-10">
                  <table className="dashboard-table">
                    <thead>
                      <tr>
                        <th className="dashboard-column">Cơ sở</th>
                        <th className="dashboard-column">Sinh viên</th>
                        <th className="dashboard-column">ERI</th>
                        <th className="dashboard-column">Độ sâu (D)</th>
                        <th className="dashboard-column">Độ cân bằng (J)</th>
                        <th className="dashboard-column">Thực chiến (M)</th>
                        <th className="dashboard-column">Trục thế mạnh</th>
                      </tr>
                    </thead>
                    <tbody>
                      {radarData.campusesComparison.map((campus) => (
                        <tr key={campus.campusCode}>
                          <td className="dashboard-cell">{campus.campusName}</td>
                          <td className="dashboard-cell-2">
                            {campus.totalStudents?.toLocaleString() || '—'}
                          </td>
                          <td className="dashboard-cell-3">
                            {campus.averageERI?.toFixed(1) || '—'}
                          </td>
                          <td className="dashboard-cell-2">{campus.averageD?.toFixed(1) || '—'}</td>
                          <td className="dashboard-cell-2">{campus.averageJ?.toFixed(3) || '—'}</td>
                          <td className="dashboard-cell-2">{campus.averageM?.toFixed(2) || '—'}</td>
                          <td className="dashboard-cell-4">
                            {campus.topStrengthPillar && (
                              <Badge tone="green">{campus.topStrengthPillar}</Badge>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            )}
        </>
      ) : null}

      {/* Two Column Decision-First Layout */}
      <div className="dashboard-content-8">
        {/* Pillar Score Breakdown (replaces previously empty Engagement panel) */}
        <Panel
          title="Điểm trung bình theo trục năng lực"
          description={`Chi tiết điểm bão hòa 6+1 trục · ${season ? seasonLabel(season) : 'Học kỳ hiện tại'}`}
          action={
            <Link className="dashboard-link" to="/ctsv/monitoring?view=engagement">
              Chi tiết <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          }
        >
          <div className="dashboard-content-9">
            {pillarsList.length > 0 ? (
              <ul className="dashboard-bar-list">
                {pillarsList.map((pillar, idx) => {
                  const score = Number(pillar.averageSaturatedScore ?? pillar.value ?? 0);
                  const pct = Math.max(0, Math.min(100, score));
                  return (
                    <li key={pillar.pillarName || pillar.name || idx} className="dashboard-bar-item">
                      <div className="dashboard-bar-meta">
                        <strong>{pillar.pillarName || pillar.name}</strong>
                        <span>{score.toFixed(1)} / 100</span>
                      </div>
                      <div className="dashboard-bar-track" aria-hidden="true">
                        <span
                          className="dashboard-bar-fill dashboard-bar-fill-accent"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Empty
                title="Chưa có dữ liệu trục năng lực"
                description="Xem chi tiết danh sách gắn kết sinh viên để kiểm tra đóng góp đã xác thực."
              />
            )}
          </div>
        </Panel>

        {/* Action Queue Breakdown synced with WorkInbox */}
        <Panel
          title="Cần bạn xử lý"
          description="Danh sách ưu tiên đồng bộ trực tiếp với Hộp thư công việc"
          action={
            <Badge tone="orange">
              {loading || error ? '—' : number(summary.actionableTotal)} việc
            </Badge>
          }
        >
          <div className="dashboard-content-11">
            <Link to="/ctsv/clubs?view=requests&type=formation" className="dashboard-link-2">
              <span className="dashboard-text-4">
                <FileCheck2 size={20} aria-hidden="true" />
              </span>
              <div>
                <strong className="dashboard-value">Hồ sơ thành lập & quản trị CLB</strong>
                <small className="dashboard-caption">
                  {loading ? '—' : number(summary.actionBreakdown.clubRequests)} hồ sơ chờ phê duyệt
                </small>
              </div>
              <ChevronRight size={17} className="dashboard-chevron-right" aria-hidden="true" />
            </Link>
            <Link to="/ctsv/activities?view=club" className="dashboard-link-2">
              <span className="dashboard-text-6">
                <FileText size={20} aria-hidden="true" />
              </span>
              <div>
                <strong className="dashboard-value">Kế hoạch & báo cáo hoạt động CLB</strong>
                <small className="dashboard-caption">
                  {loading ? '—' : number(summary.actionBreakdown.reports)} hồ sơ cần thẩm định
                </small>
              </div>
              <ChevronRight size={17} className="dashboard-chevron-right" aria-hidden="true" />
            </Link>
            <Link to="/ctsv/declarations" className="dashboard-link-2">
              <span className="dashboard-text-4">
                <Inbox size={20} aria-hidden="true" />
              </span>
              <div>
                <strong className="dashboard-value">Trải nghiệm tự khai chờ duyệt</strong>
                <small className="dashboard-caption">
                  {loading ? '—' : number(summary.actionBreakdown.declarations)} hồ sơ chờ xét điểm
                </small>
              </div>
              <ChevronRight size={17} className="dashboard-chevron-right" aria-hidden="true" />
            </Link>
            <Link to="/ctsv/monitoring?view=anomalies" className="dashboard-link-2">
              <span className="dashboard-text-5">
                <ShieldAlert size={20} aria-hidden="true" />
              </span>
              <div>
                <strong className="dashboard-value">Báo cáo Xperience Point bất thường</strong>
                <small className="dashboard-caption">
                  {loading ? '—' : number(summary.anomaliesCount)} trường hợp cần xem xét
                </small>
              </div>
              <ChevronRight size={17} className="dashboard-chevron-right" aria-hidden="true" />
            </Link>
            <Link to="/ctsv/activities?view=quests" className="dashboard-link-3">
              <span className="dashboard-text-6">
                <Target size={20} aria-hidden="true" />
              </span>
              <div>
                <strong className="dashboard-value">Nhiệm vụ chờ công bố</strong>
                <small className="dashboard-caption">
                  {loading ? '—' : number(summary.questsDraft)} bản nháp trong học kỳ
                </small>
              </div>
              <ChevronRight size={17} className="dashboard-chevron-right" aria-hidden="true" />
            </Link>
          </div>
        </Panel>
      </div>

      {/* Bottom Section */}
      <div className="dashboard-content-12">
        <Panel
          title="Sức khỏe câu lạc bộ"
          description="Chỉ số gắn kết chuẩn hóa"
          action={
            <Link className="dashboard-link" to="/ctsv/clubs">
              Xem tất cả <ArrowRight size={14} aria-hidden="true" />
            </Link>
          }
        >
          {loading ? (
            <div className="dashboard-content-9">
              <Empty title="Đang tải danh sách CLB…" description="Vui lòng đợi trong giây lát." />
            </div>
          ) : clubs.length === 0 ? (
            <div className="dashboard-content-9">
              <Empty title="Chưa có dữ liệu CLB" description="Chưa ghi nhận câu lạc bộ nào trong phạm vi này." />
            </div>
          ) : (
            <div className="dashboard-content-10">
              <table className="dashboard-table">
                <thead>
                  <tr>
                    <th className="dashboard-column">Câu lạc bộ</th>
                    <th className="dashboard-column">Thành viên</th>
                    <th className="dashboard-column">Chỉ số gắn kết</th>
                    <th className="dashboard-column">Tình trạng</th>
                  </tr>
                </thead>
                <tbody>
                  {clubs.slice(0, 5).map((club) => (
                    <tr key={club.id}>
                      <td className="dashboard-cell-4">
                        <Link className="dashboard-link-4" to={`/ctsv/clubs/${encodeURIComponent(club.id)}`}>
                          <span className="dashboard-text-7">{club.symbol}</span>
                          <span>
                            <strong className="dashboard-value-2">{club.name}</strong>
                            <small className="dashboard-caption-2">{club.category}</small>
                          </span>
                        </Link>
                      </td>
                      <td className="dashboard-cell-2">{number(club.memberCount)}</td>
                      <td className="dashboard-cell-4">
                        <div className="dashboard-link-4">
                          <span className="dashboard-text-8">
                            <i
                              className="dashboard-indicator"
                              style={{ width: `${club.health ?? 0}%` }}
                            />
                          </span>
                          <b className="dashboard-b">{club.health ?? '—'}</b>
                        </div>
                      </td>
                      <td className="dashboard-cell-4">
                        <Badge
                          tone={
                            club.health == null ? 'neutral' : club.health > 60 ? 'green' : 'orange'
                          }
                          dot
                        >
                          {club.health == null
                            ? 'Chưa có đánh giá'
                            : club.health > 60
                              ? 'Ổn định'
                              : 'Cần quan tâm'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        {/* Outreach Action Card (no dead placeholder number) */}
        <section className="dashboard-section" aria-label="Kết nối sinh viên chưa tham gia">
          <span className="dashboard-text-9">
            <UsersRound size={24} aria-hidden="true" />
          </span>
          <div className="dashboard-content-15">KHÔNG AI BỊ BỎ LẠI</div>
          <h2 className="dashboard-heading">
            Chủ động kết nối
            <br />
            sinh viên chưa tham gia
          </h2>
          <p className="dashboard-description">
            Lọc nhóm sinh viên chưa gia nhập câu lạc bộ hoặc chưa có hoạt động trong học kỳ để gửi lời mời phù hợp.
          </p>
          <Link to="/ctsv/monitoring?view=engagement&group=no-club" className="dashboard-link-5">
            <span>Mở danh sách sinh viên cần kết nối</span>
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </section>
      </div>
    </>
  );
}
