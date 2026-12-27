import './DeclarationsQueue.css';
import { useListQuery, usePageBound } from '../../hooks/useListQuery.js';
import { useEffect, useRef, useState } from 'react';
import { ExternalLink, FileCheck2, RefreshCw, ShieldAlert, ShieldCheck, X, AlertCircle, CheckCircle } from 'lucide-react';
import api from '../../services/api.js';
import { mapDeclaration, declarationReview } from '../../utils/declaration-contract.js';
import { date } from '../../utils/format.js';
import { useAction } from '../../hooks/useAction.js';
import {
  Badge,
  Button,
  Empty,
  Field,
  Modal,
  PageHeader,
  Panel,
  StatCard,
  Tabs,
} from '../../components/ui/index.js';

const CAPABILITIES = [
  { code: 'Academic', label: 'Học thuật', color: '#5b8dd9' },
  { code: 'Research', label: 'Nghiên cứu', color: '#7c6fcd' },
  { code: 'Global', label: 'Hội nhập quốc tế', color: '#c85fa8' },
  { code: 'CultureSports', label: 'Văn hóa & thể thao', color: '#d97b3e' },
  { code: 'Community', label: 'Cộng đồng', color: '#3fa87b' },
  { code: 'Entrepreneurship', label: 'Khởi nghiệp', color: '#8a6f3f' },
  { code: 'RealWorldWork', label: 'Kinh nghiệm làm việc thực tế', color: '#64748b' },
  { code: 'ACAD', label: 'Học thuật', color: '#5b8dd9' },
  { code: 'PROF', label: 'Kỹ năng nghề nghiệp', color: '#7c6fcd' },
  { code: 'COMM', label: 'Cộng đồng', color: '#3fa87b' },
  { code: 'PHYS', label: 'Thể chất', color: '#d97b3e' },
  { code: 'GLOB', label: 'Công dân toàn cầu', color: '#c85fa8' },
  { code: 'ETHI', label: 'Đạo đức & Kỹ năng sống', color: '#8a6f3f' },
];

const STATUS_LABELS = {
  SUBMITTED: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
  NEED_CLARIFICATION: 'Cần làm rõ',
};

const STATUS_TONES = {
  SUBMITTED: 'orange',
  APPROVED: 'green',
  REJECTED: 'red',
  NEED_CLARIFICATION: 'neutral',
};

export function DeclarationsQueue() {
  const run = useAction();

  const [declarations, setDeclarations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters
  const { tab, setTab, query, setQuery, page, setPage } = useListQuery({
    tab: 'SUBMITTED',
    query: '',
    page: 1,
  });

  // Review modal
  const [review, setReview] = useState(null);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewDecision, setReviewDecision] = useState('APPROVED');
  const [submitting, setSubmitting] = useState(false);
  const [reviewAttributes, setReviewAttributes] = useState(null);
  const [reviewLoading, setReviewLoading] = useState(false),
    [reviewError, setReviewError] = useState('');
  const detailVersion = useRef(0);
  const reviewLock = useRef(false);
  const [reference, setReference] = useState('ALL');
  const [totalPages, setTotalPages] = useState(1);
  usePageBound(page, totalPages, !loading && !error, setPage);
  const requestVersion = useRef(0);
  const canReview = !reviewLoading && !reviewError && review?.canFinalReview;

  // Scoring attributes for VerifiedContributions (CTSV input)
  const [scoringAttrs, setScoringAttrs] = useState(null);
  const [scoringError, setScoringError] = useState('');

  const TIERS = ['T1', 'T2', 'T3', 'T4', 'T5'];
  const ROLES = ['Participant', 'Contributor', 'Product', 'Organizer', 'Leader'];
  const SCALES = ['Club', 'Campus', 'FptEducation', 'National', 'International'];
  const RESULTS = ['None', 'Finalist', 'Prize', 'RealWorldOutput'];
  const PILLARS = ['Academic', 'Research', 'Global', 'CultureSports', 'Community', 'Entrepreneurship', 'RealWorldWork'];

  // Scoring constants matching backend ExperienceScoringCalculator.cs
  const TIER_BASE = { T1: 10, T2: 25, T3: 60, T4: 150, T5: 400 };
  const ROLE_MULTIPLIER = { Participant: 1.0, Contributor: 1.6, Product: 2.2, Organizer: 3.0, Leader: 4.0 };
  const SCALE_MULTIPLIER = { Club: 1.0, Campus: 1.3, FptEducation: 1.6, National: 2.2, International: 3.0 };
  const RESULT_BONUS = { None: 0.0, Finalist: 0.3, Prize: 0.6, RealWorldOutput: 1.0 };

  function calculateRawPoints(attrs) {
    if (!attrs) return 0;
    const B = TIER_BASE[attrs.tier] || 0;
    const R = ROLE_MULTIPLIER[attrs.role] || 1.0;
    const Q = SCALE_MULTIPLIER[attrs.scale] || 1.0;
    const K = RESULT_BONUS[attrs.result] || 0.0;
    const cappedRQ = Math.min(R * Q, 8.0);
    return Math.round(B * cappedRQ * (1.0 + K) * 10000) / 10000; // 4 decimal places like backend
  }

  function isVerifiedContribution(d) {
    return d && d.isAuthoritative === true && d.sourceNamespace !== 'LEGACY_DECLARATION' && d.version;
  }

  function getDefaultScoringAttrs(d) {
    // Pre-fill from proposed attributes if available
    const proposed = d.proposedAttributes;
    if (proposed) {
      return {
        tier: proposed.tier || 'T3',
        role: proposed.role || 'Contributor',
        scale: proposed.scale || 'Club',
        result: proposed.result || 'None',
        pillarWeights: proposed.pillarWeights?.map(p => ({ pillar: p.pillar, weight: p.weight })) ||
          PILLARS.map(p => ({ pillar: p, weight: 1 / PILLARS.length })),
      };
    }
    // Default values
    return {
      tier: 'T3',
      role: 'Contributor',
      scale: 'Club',
      result: 'None',
      pillarWeights: PILLARS.map(p => ({ pillar: p, weight: 1 / PILLARS.length })),
    };
  }

  function validateScoringAttrs(attrs) {
    if (!attrs) return 'Vui lòng nhập thuộc tính chấm điểm.';
    if (!TIERS.includes(attrs.tier)) return 'Mức công sức không hợp lệ.';
    if (!ROLES.includes(attrs.role)) return 'Vai trò đóng góp không hợp lệ.';
    if (!SCALES.includes(attrs.scale)) return 'Quy mô không hợp lệ.';
    if (!RESULTS.includes(attrs.result)) return 'Kết quả không hợp lệ.';
    if (!Array.isArray(attrs.pillarWeights) || attrs.pillarWeights.length === 0) return 'Phải có ít nhất 1 trụ cột.';
    const sum = attrs.pillarWeights.reduce((s, p) => s + (Number(p.weight) || 0), 0);
    if (Math.abs(sum - 1) > 0.0001) return `Tổng tỷ trọng phải bằng 1 (hiện tại: ${sum.toFixed(4)}).`;
    if (attrs.pillarWeights.some(p => !PILLARS.includes(p.pillar) || Number(p.weight) <= 0 || Number(p.weight) > 1)) {
      return 'Trụ cột hoặc tỷ trọng không hợp lệ.';
    }
    return null;
  }

  async function fetchData() {
    const ticket = ++requestVersion.current;
    setLoading(true);
    setError(null);
    try {
      const params = { page, pageSize: 20 };
      if (reference !== 'ALL') params.viaClub = reference === 'CLUB';
      if (tab !== 'ALL')
        params.status = {
          SUBMITTED: 'Submitted',
          APPROVED: 'Approved',
          REJECTED: 'Rejected',
          NEED_CLARIFICATION: 'RevisionRequested',
        }[tab];
      const res = await api.studentAffairs.declarations.list(params);
      if (ticket !== requestVersion.current) return;
      setDeclarations((Array.isArray(res) ? res : res?.items || []).map(mapDeclaration));
      setTotalPages(res?.pagination?.totalPages || res?.totalPages || 1);
    } catch (err) {
      if (ticket !== requestVersion.current) return;
      console.error('Failed to fetch declarations:', err);
      setError(err.message || 'Không thể tải danh sách trải nghiệm');
      setDeclarations([]);
    } finally {
      if (ticket === requestVersion.current) setLoading(false);
    }
  }

  useEffect(() => {
    fetchData();
    return () => {
      requestVersion.current++;
    };
  }, [tab, page, reference]);

  // Stats
  const pendingCount = declarations.filter((d) => d.canFinalReview).length;
  const approvedCount = declarations.filter((d) => d.status === 'APPROVED').length;
  const rejectedCount = declarations.filter((d) => d.status === 'REJECTED').length;
  const clarificationCount = declarations.filter((d) => d.status === 'NEED_CLARIFICATION').length;

  // Filter by query
  const filtered = declarations.filter((d) => {
    const q = query.toLowerCase();
    return (
      !q ||
      (d.studentName || '').toLowerCase().includes(q) ||
      (d.studentCode || '').toLowerCase().includes(q) ||
      (d.activityName || '').toLowerCase().includes(q)
    );
  });

  async function submitDecision(e) {
    e.preventDefault();
    const isVC = isVerifiedContribution(review);
    const needsScoring = isVC && reviewDecision === 'APPROVED';

    if (reviewLock.current || submitting || !canReview || (needsScoring && !scoringAttrs))
      return;

    if (!needsScoring && reviewDecision === 'APPROVED' && !reviewAttributes)
      return;

    if (reviewNote.trim().length < 10) {
      run(() => {
        throw new Error('Nhận xét phải từ 10 ký tự trở lên.');
      });
      return;
    }

    if (needsScoring) {
      const err = validateScoringAttrs(scoringAttrs);
      if (err) {
        setScoringError(err);
        return;
      }
    }

    reviewLock.current = true;
    setSubmitting(true);
    const currentDetail = detailVersion.current;
    try {
      const ok = await run(
        async () => {
          try {
            if (isVC) {
              // Use contributions review endpoint for VerifiedContributions
              const payload = {
                Decision: reviewDecision === 'APPROVED' ? 'APPROVE' : reviewDecision === 'REJECTED' ? 'REJECT' : 'REQUEST_REVISION',
                Reason: reviewNote.trim(),
                ExpectedVersion: review.version,
                ...(needsScoring ? { VerifiedAttributes: scoringAttrs } : {}),
              };
              await api.studentAffairs.contributions.review(review.id, payload);
            } else {
              // Legacy declarations
              await api.studentAffairs.declarations.review(
                review.id,
                declarationReview(review, reviewDecision, reviewNote.trim(), reviewAttributes),
              );
            }
          } catch (issue) {
            if (issue.status === 409 && currentDetail === detailVersion.current) {
              await openReview(review);
            }
            throw issue;
          }
          setReview(null);
          setReviewNote('');
          setReviewDecision('APPROVED');
          setScoringAttrs(null);
          setScoringError('');
          await fetchData();
        },
        `Đã ${reviewDecision === 'APPROVED' ? 'phê duyệt' : reviewDecision === 'REJECTED' ? 'từ chối' : 'yêu cầu làm rõ'} trải nghiệm.`,
      );
      if (ok) setReview(null);
    } finally {
      reviewLock.current = false;
      setSubmitting(false);
    }
  }

  async function openReview(d) {
    const ticket = ++detailVersion.current;
    setReview(d);
    setReviewLoading(true);
    setReviewError('');
    setReviewAttributes(null);
    setReviewNote('');
    setReviewDecision('APPROVED');
    setScoringAttrs(null);
    setScoringError('');
    try {
      // Check if this is a VerifiedContribution (versioned) or legacy SelfDeclaration
      const isVC = isVerifiedContribution(d);
      let data;
      if (isVC) {
        // Load from contributions endpoint for full details
        data = await api.studentAffairs.contributions.get(d.id);
      } else {
        data = await api.studentAffairs.declarations.get(d.id);
      }
      const detail = data.contribution || data;
      const current = mapDeclaration({
        ...detail,
        calculationBreakdown: detail.calculationBreakdown ?? data.calculationBreakdown,
        studentName: detail.studentName || d.studentName,
        studentCode: detail.studentCode || d.studentCode,
      });
      if (String(current.id) !== String(d.id))
        throw new Error('Không xác nhận được hồ sơ đang mở.');
      if (ticket !== detailVersion.current) return;
      setReview(current);
      if (isVC) {
        // For VerifiedContributions, set up scoring attributes for CTSV input
        setScoringAttrs(getDefaultScoringAttrs(current));
        setReviewAttributes(null); // Not used for VC
      } else {
        // For legacy declarations, use existing reviewAttributes pattern
        setReviewAttributes(
          Array.isArray(current.proposedAttributes?.pillarWeights) ? structuredClone(current.proposedAttributes) : null,
        );
      }
    } catch (error) {
      if (ticket === detailVersion.current)
        setReviewError(error.message || 'Không tải được hồ sơ hiện tại.');
    } finally {
      if (ticket === detailVersion.current) setReviewLoading(false);
    }
  }

  function capabilityLabel(code) {
    const found = CAPABILITIES.find((c) => c.code === code);
    return found ? found.label : code || '—';
  }

  function capabilityColor(code) {
    const found = CAPABILITIES.find((c) => c.code === code);
    return found ? found.color : '#888';
  }

  return (
    <>
      <PageHeader
        eyebrow="TRẢI NGHIỆM CÁ NHÂN"
        title="Xét duyệt trải nghiệm tự khai"
        description="Kiểm tra minh chứng thi đấu, văn bằng, chứng chỉ và trải nghiệm bên ngoài để xét ghi nhận Xperience Point. Sinh viên có thể gửi trực tiếp hoặc đề nghị tham chiếu qua CLB trực thuộc; CTSV quyết định ghi nhận cuối cùng."
      />

      {/* Stats */}
      <div className="declarations-queue-content">
        <StatCard
          label="Có thể duyệt (trang này)"
          value={pendingCount}
          icon={ShieldAlert}
          note="Trải nghiệm tự khai có minh chứng"
          tone="orange"
        />
        <StatCard
          label="Đã duyệt (trang này)"
          value={approvedCount}
          icon={ShieldCheck}
          note="Xperience Point đã xác nhận"
          tone="green"
        />
        <StatCard
          label="Từ chối / Cần làm rõ (trang này)"
          value={rejectedCount + clarificationCount}
          icon={FileCheck2}
          note="Cần bổ sung minh chứng"
          tone="neutral"
        />
      </div>

      {/* Tabs + Search */}
      <Panel className="declarations-queue-panel">
        <div className="declarations-queue-content-2">
          <div className="declarations-queue-content-3">
            <select
              id="declarations-reference"
              name="referenceFilter"
              aria-label="Hình thức gửi hồ sơ"
              value={reference}
              onChange={(e) => {
                setReference(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">Tất cả hình thức gửi</option>
              <option value="DIRECT">Sinh viên gửi trực tiếp</option>
              <option value="CLUB">CLB đã chuyển lên</option>
            </select>
            <Tabs
              active={tab}
              onChange={(t) => {
                setTab(t);
                setQuery('');
                setPage(1);
              }}
              items={[
                { id: 'SUBMITTED', label: 'Đã nộp' },
                { id: 'APPROVED', label: 'Đã duyệt', count: approvedCount },
                { id: 'REJECTED', label: 'Từ chối', count: rejectedCount },
                { id: 'NEED_CLARIFICATION', label: 'Cần làm rõ' },
                { id: 'ALL', label: 'Tất cả' },
              ]}
            />
            <div className="declarations-queue-search-wrapper">
              <input
                id="declarations-query"
                name="query"
                className="declarations-queue-input"
                aria-label="Tìm sinh viên, mã SV, trải nghiệm trong trang này"
                placeholder="Tìm sinh viên, mã SV, trải nghiệm…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <Button
                variant="secondary"
                icon={RefreshCw}
                className="declarations-queue-reload-btn"
                title="Tải lại danh sách"
                onClick={fetchData}
                disabled={loading}
              />
            </div>
          </div>

          {error && (
            <div className="declarations-queue-content-4">
              <span className="declarations-queue-text">⚠️</span>
              {error}
              <button className="declarations-queue-button" onClick={fetchData}>
                Thử lại
              </button>
            </div>
          )}

          {loading ? (
            <div className="declarations-queue-content-5">
              <div className="declarations-queue-content-6" />
              Đang tải trải nghiệm…
            </div>
          ) : error ? null : filtered.length === 0 ? (
            <Empty
              title="Không có trải nghiệm"
              description="Không có trải nghiệm nào phù hợp với bộ lọc hiện tại."
            />
          ) : (
            <div className="declarations-queue-content-7">
              <table className="declarations-queue-table" role="table" aria-label="Trải nghiệm tự khai">
                <thead role="rowgroup">
                  <tr role="row">
                    <th scope="col" role="columnheader">Xử lý</th>
                    <th scope="col" role="columnheader">Sinh viên</th>
                    <th scope="col" role="columnheader">Trải nghiệm</th>
                    <th scope="col" role="columnheader">Năng lực</th>
                    <th scope="col" role="columnheader" title="Xperience Point">XP</th>
                    <th scope="col" role="columnheader">Minh chứng</th>
                    <th scope="col" role="columnheader">Trạng thái</th>
                    <th scope="col" role="columnheader">Ngày nộp</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {filtered.map((d) => (
                    <tr key={d.id} role="row">
                      <td role="cell" className="declaration-action">
                        <Button variant={d.canFinalReview ? 'primary' : 'secondary'} onClick={() => openReview(d)}>
                          {d.canFinalReview ? 'Xét duyệt' : 'Chi tiết'}
                        </Button>
                      </td>
                      <td role="cell" className="declaration-student" data-label="Sinh viên">
                        <strong className="declarations-queue-value">{d.studentName || '—'}</strong>
                        {d.studentCode && <small className="declarations-queue-caption">{d.studentCode}</small>}
                      </td>
                      <td role="cell" className="declaration-experience">
                        <span className="declarations-queue-text-2">
                          {d.activityName || d.activity || '—'}
                        </span>
                        <small className="declarations-queue-caption">
                          {d.referringClubId ? `${d.referenceLabel} · ${d.referenceStateLabel}` : d.referenceLabel}
                        </small>
                      </td>
                      <td role="cell" data-label="Năng lực">
                        <span
                          className="declarations-queue-text-3"
                          style={{ borderColor: capabilityColor(d.capability) }}
                        >
                          {capabilityLabel(d.capability)}
                        </span>
                      </td>
                      <td role="cell" data-label="XP">
                        <span className="declarations-queue-text-4">
                          {typeof d.awardedScore === 'number'
                            ? d.awardedScore
                            : d.suggestedScore || '—'}
                        </span>
                        <span className="declarations-queue-text-5">{d.proposedFormula || ''}</span>
                      </td>
                      <td role="cell" data-label="Minh chứng">
                        {(d.evidenceUrls || []).length > 0 ? (
                          <div className="declarations-queue-content-8">
                            {(d.evidenceUrls || []).slice(0, 2).map((url, i) => (
                              <a
                                key={i}
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="declarations-queue-link"
                              >
                                <ExternalLink size={11} />
                                Minh chứng {i + 1}
                              </a>
                            ))}
                            {(d.evidenceUrls || []).length > 2 && (
                              <span className="declarations-queue-text-6">
                                +{(d.evidenceUrls || []).length - 2} khác
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="declarations-queue-text-7">
                            {d.evidenceRefs?.length
                              ? `${d.evidenceRefs.length} tệp riêng tư`
                              : 'Không có'}
                          </span>
                        )}
                      </td>
                      <td role="cell" className="declaration-status" data-label="Trạng thái">
                        <Badge tone={STATUS_TONES[d.status] || 'neutral'}>
                          {d.status === 'SUBMITTED' && !d.canFinalReview ? 'Đã nộp' : STATUS_LABELS[d.status] || d.status}
                        </Badge>
                        {d.reviewBlocker && <small className="declarations-queue-review-note">{d.reviewBlocker}</small>}
                      </td>
                      <td role="cell" data-label="Ngày nộp">
                        {date(d.submittedAt || d.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Panel>

      {/* Review Modal */}
      {!loading && !error && <nav aria-label="Trang trải nghiệm" className="declarations-queue-navigation">
        <Button disabled={loading || page <= 1} onClick={() => setPage((value) => value - 1)}>
          Trước
        </Button>
        <span>
          Trang {page}/{totalPages}
        </span>
        <Button
          disabled={loading || page >= totalPages}
          onClick={() => setPage((value) => value + 1)}
        >
          Sau
        </Button>
      </nav>}
      {review && (
        <Modal
          title={review.studentName || 'Trải nghiệm tự khai'}
          description={`${review.studentCode || ''} · ${review.activityName || review.activity || ''}`}
          wide
          onClose={() => {
            detailVersion.current++;
            setReview(null);
          }}
        >
          <form onSubmit={submitDecision}>
            {reviewLoading && <p role="status">Đang tải trạng thái và quyền xét duyệt hiện tại…</p>}
            {reviewError && (
              <p role="alert">
                {reviewError}{' '}
                <button type="button" onClick={() => openReview(review)}>
                  Thử lại
                </button>
              </p>
            )}
            <div className="declarations-queue-content-9">
              {!reviewLoading && !reviewError && review.reviewBlocker && (
                <p role="status" className="declarations-queue-content-16">{review.reviewBlocker}</p>
              )}
              {/* Score details */}
              <div className="declarations-queue-content-10">
                <div className="declarations-queue-content-11">
                  <p className="declarations-queue-description">XPERIENCE POINT</p>
                  <p className="declarations-queue-description-2">
                    {typeof review.awardedScore === 'number'
                      ? review.awardedScore
                      : review.suggestedScore || '—'}
                  </p>
                </div>
                <div className="declarations-queue-content-12">
                  <p className="declarations-queue-description-3">CHIỀU NĂNG LỰC</p>
                  <span
                    className="declarations-queue-text-8"
                    style={{ background: capabilityColor(review.capability) }}
                  >
                    {capabilityLabel(review.capability)}
                  </span>
                </div>
                <div className="declarations-queue-content-12">
                  <p className="declarations-queue-description-3">CÔNG THỨC</p>
                  <p className="declarations-queue-description-4">
                    {review.calculation
                      ? `${review.calculation.tierBase} × ${review.calculation.cappedRoleScale} × (1 + ${review.calculation.resultBonus}) = ${review.calculation.rawPoints} XP`
                      : review.status === 'APPROVED' ? 'Chưa có bảng tính đã xác minh' : review.proposedFormula || 'Chưa có bảng tính'}
                  </p>
                </div>
              </div>
              {review.reviewedWeights.length > 0 && (
                <dl>
                  {review.reviewedWeights.map(({ pillar, weight }) => {
                    const points = review.calculation?.allocatedPoints?.[pillar];
                    return (
                      <div key={pillar}>
                        <dt>{capabilityLabel(pillar)}</dt>
                        <dd>Tỷ trọng {weight}{typeof points === 'number' ? ` · ${points} XP` : ''}</dd>
                      </div>
                    );
                  })}
                </dl>
              )}

              {/* Evidence */}
              <p className="declarations-queue-description-5">
                {review.referenceLabel}. Cần kiểm tra minh chứng trước khi quyết định.
              </p>
              {review.referringClubId && (
                <aside className="declarations-queue-description-5">
                  <strong>{review.referenceStateLabel}</strong>
                  <p>
                    Nhận xét của CLB: {review.clubReviewReason || 'Chưa có nhận xét được trả về.'}
                  </p>
                  <p>
                    Người xét tại CLB: #{review.clubReviewedBy || '—'} · Người chuyển hồ sơ: #
                    {review.ctsvSubmittedBy || '—'}
                  </p>
                  <p>
                    Tham chiếu CLB chưa cộng điểm. CTSV kiểm tra độc lập trước quyết định cuối cùng.
                  </p>
                </aside>
              )}
              <h3 className="declarations-queue-subheading">Minh chứng đính kèm</h3>
              {(review.evidenceUrls || []).length > 0 ? (
                <div className="declarations-queue-content-13">
                  {(review.evidenceUrls || []).map((url, i) => (
                    <a
                      key={i}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="declarations-queue-link-2"
                    >
                      <ExternalLink size={13} />
                      Minh chứng {i + 1}
                    </a>
                  ))}
                </div>
              ) : (
                <p className="declarations-queue-description-5">
                  {review.evidenceRefs?.length
                    ? 'Minh chứng được lưu riêng tư. Tải từng tệp bên dưới để kiểm tra.'
                    : 'Không có minh chứng đính kèm.'}
                </p>
              )}

              {review.evidenceRefs?.map((id, index) => (
                <Button
                  type="button"
                  key={id}
                  onClick={() =>
                    run(() =>
                      api.downloadBlob(
                        `/api/contributions/evidence/${encodeURIComponent(id)}/download`,
                        `evidence-${id}`,
                      ),
                    )
                  }
                >
                  Tải minh chứng riêng tư {index + 1}
                </Button>
              ))}
              {canReview && reviewDecision === 'APPROVED' && isVerifiedContribution(review) && scoringAttrs && (
                <fieldset className="declarations-queue-fieldset" disabled={submitting}>
                  <legend style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, fontSize: '12px' }}>
                    <ShieldCheck size={14} style={{ color: '#ed641c' }} />
                    XPERIENCE POINT (CTSV quyết định)
                  </legend>
                  <p style={{ fontSize: '10px', color: '#9caab8', margin: '0 0 12px' }}>
                    Chọn thuộc tính chấm điểm. Điểm XP sẽ được tính tự động theo công thức chính sách và cộng vào ví sinh viên khi phê duyệt.
                  </p>
                  {scoringError && (
                    <p role="alert" style={{ fontSize: '10px', color: '#c25151', background: '#fff3f2', border: '1px solid #f5dbd9', borderRadius: '6px', padding: '8px', margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <AlertCircle size={12} />
                      {scoringError}
                    </p>
                  )}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px', marginBottom: '14px' }}>
                    <Field label="Mức công sức (Tier)">
                      <select
                        id="scoring-tier"
                        name="scoring-tier"
                        value={scoringAttrs.tier}
                        onChange={(e) => setScoringAttrs((c) => ({ ...c, tier: e.target.value }))}
                      >
                        {TIERS.map((t) => <option key={t} value={t}>{t} (điểm nền: {TIER_BASE[t]})</option>)}
                      </select>
                    </Field>
                    <Field label="Vai trò đóng góp">
                      <select
                        id="scoring-role"
                        name="scoring-role"
                        value={scoringAttrs.role}
                        onChange={(e) => setScoringAttrs((c) => ({ ...c, role: e.target.value }))}
                      >
                        {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </Field>
                    <Field label="Quy mô">
                      <select
                        id="scoring-scale"
                        name="scoring-scale"
                        value={scoringAttrs.scale}
                        onChange={(e) => setScoringAttrs((c) => ({ ...c, scale: e.target.value }))}
                      >
                        {SCALES.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </Field>
                    <Field label="Kết quả (Bonus)">
                      <select
                        id="scoring-result"
                        name="scoring-result"
                        value={scoringAttrs.result}
                        onChange={(e) => setScoringAttrs((c) => ({ ...c, result: e.target.value }))}
                      >
                        {RESULTS.map((r) => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </Field>
                  </div>

                  {/* Live calculated XP preview */}
                  <div style={{
                    background: '#f0faf5',
                    border: '1px solid #d0e8de',
                    borderRadius: '8px',
                    padding: '12px',
                    marginBottom: '14px'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                      <span style={{ fontWeight: 600, color: '#5a9078', fontSize: '11px' }}>XPERIENCE POINT DỰ KIẾN</span>
                      <span style={{
                        background: '#5a9078',
                        color: 'white',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        fontSize: '18px',
                        fontWeight: 700,
                        fontFamily: 'monospace'
                      }}>
                        {calculateRawPoints(scoringAttrs).toLocaleString('vi-VN', { minimumFractionDigits: 4, maximumFractionDigits: 4 })} XP
                      </span>
                    </div>
                    <div style={{ fontSize: '10px', color: '#7a8799', fontFamily: 'monospace', lineHeight: 1.8 }}>
                      Công thức: P = B × min(R × Q, 8) × (1 + K)
                      <br />
                      B (Tier {scoringAttrs.tier}) = {TIER_BASE[scoringAttrs.tier]}
                      | R (Role {scoringAttrs.role}) = {ROLE_MULTIPLIER[scoringAttrs.role]}
                      | Q (Scale {scoringAttrs.scale}) = {SCALE_MULTIPLIER[scoringAttrs.scale]}
                      | K (Result {scoringAttrs.result}) = {RESULT_BONUS[scoringAttrs.result]}
                      <br />
                      min(R × Q, 8) = {Math.min((ROLE_MULTIPLIER[scoringAttrs.role] || 1) * (SCALE_MULTIPLIER[scoringAttrs.scale] || 1), 8).toFixed(4)}
                      | (1 + K) = {(1 + (RESULT_BONUS[scoringAttrs.result] || 0)).toFixed(2)}
                      | P = {TIER_BASE[scoringAttrs.tier]} × {Math.min((ROLE_MULTIPLIER[scoringAttrs.role] || 1) * (SCALE_MULTIPLIER[scoringAttrs.scale] || 1), 8).toFixed(4)} × {(1 + (RESULT_BONUS[scoringAttrs.result] || 0)).toFixed(2)} = {calculateRawPoints(scoringAttrs).toFixed(4)}
                    </div>
                  </div>

                  <Field label="Tỷ trọng trụ cột (tổng = 1)">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {scoringAttrs.pillarWeights.map((w, i) => (
                        <div key={i} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                          <select
                            style={{ flex: 1 }}
                            value={w.pillar}
                            onChange={(e) =>
                              setScoringAttrs((c) => ({
                                ...c,
                                pillarWeights: c.pillarWeights.map((item, idx) =>
                                  idx === i ? { ...item, pillar: e.target.value } : item,
                                ),
                              }))
                            }
                          >
                            {PILLARS.map((p) => <option key={p} value={p}>{p}</option>)}
                          </select>
                          <input
                            type="number"
                            min="0.0001"
                            max="1"
                            step="0.0001"
                            style={{ width: '80px' }}
                            value={w.weight}
                            onChange={(e) =>
                              setScoringAttrs((c) => ({
                                ...c,
                                pillarWeights: c.pillarWeights.map((item, idx) =>
                                  idx === i ? { ...item, weight: Number(e.target.value) } : item,
                                ),
                              }))
                            }
                          />
                          <button
                            type="button"
                            style={{ background: 'none', border: 'none', color: '#c25151', cursor: 'pointer', padding: '2px' }}
                            onClick={() =>
                              setScoringAttrs((current) => ({
                                ...current,
                                pillarWeights: current.pillarWeights.filter((_, idx) => idx !== i),
                              }))
                            }
                            disabled={scoringAttrs.pillarWeights.length <= 1}
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                    {scoringAttrs.pillarWeights.length < 7 && (
                      <button
                        type="button"
                        style={{ marginTop: '6px', fontSize: '10px', color: '#5b8dd9', background: 'none', border: 'none', cursor: 'pointer' }}
                        onClick={() =>
                          setScoringAttrs((c) => ({
                            ...c,
                            pillarWeights: [...c.pillarWeights, { pillar: PILLARS[0], weight: 0 }],
                          }))
                        }
                      >
                        + Thêm trụ cột
                      </button>
                    )}
                    <p style={{ fontSize: '10px', color: '#adb3bc', marginTop: '6px' }}>
                      Tổng: {(scoringAttrs.pillarWeights.reduce((s, w) => s + (Number(w.weight) || 0), 0)).toFixed(4)} / 1.0000
                    </p>
                  </Field>
                </fieldset>
              )}
              {canReview && reviewDecision === 'APPROVED' && !isVerifiedContribution(review) && reviewAttributes && (
                <fieldset
                  className="declarations-queue-fieldset"
                  disabled={submitting}
                >
                  <legend>Thuộc tính xác minh</legend>
                  {Object.entries({
                    tier: ['T1', 'T2', 'T3', 'T4', 'T5'],
                    role: ['Participant', 'Contributor', 'Product', 'Organizer', 'Leader'],
                    scale: ['Club', 'Campus', 'FptEducation', 'National', 'International'],
                    result: ['None', 'Finalist', 'Prize', 'RealWorldOutput'],
                  }).map(([field, values]) => (
                    <Field
                      key={field}
                      label={
                        {
                          tier: 'Mức công sức',
                          role: 'Vai trò đóng góp',
                          scale: 'Quy mô',
                          result: 'Kết quả',
                        }[field]
                      }
                    >
                      <select
                        id={`review-attribute-${field}`}
                        name={`review-${field}`}
                        value={reviewAttributes[field]}
                        onChange={(event) =>
                          setReviewAttributes((current) => ({
                            ...current,
                            [field]: event.target.value,
                          }))
                        }
                      >
                        {values.map((value) => (
                          <option key={value}>{value}</option>
                        ))}
                      </select>
                    </Field>
                  ))}
                  {reviewAttributes.pillarWeights.map((weight, index) => (
                    <div key={index} className="declarations-queue-content-14">
                      <Field label="Trụ cột">
                        <select
                          value={weight.pillar}
                          onChange={(event) =>
                            setReviewAttributes((current) => ({
                              ...current,
                              pillarWeights: current.pillarWeights.map((item, i) =>
                                i === index ? { ...item, pillar: event.target.value } : item,
                              ),
                            }))
                          }
                        >
                          {[
                            'Academic',
                            'Research',
                            'Global',
                            'CultureSports',
                            'Community',
                            'Entrepreneurship',
                            'RealWorldWork',
                          ].map((pillar) => (
                            <option key={pillar}>{pillar}</option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Tỷ trọng">
                        <input
                          type="number"
                          min="0.0001"
                          max="1"
                          step="0.0001"
                          required
                          value={weight.weight}
                          onChange={(event) =>
                            setReviewAttributes((current) => ({
                              ...current,
                              pillarWeights: current.pillarWeights.map((item, i) =>
                                i === index
                                  ? { ...item, weight: Number(event.target.value) }
                                  : item,
                              ),
                            }))
                          }
                        />
                      </Field>
                    </div>
                  ))}
                  <p>Kiểm tra thuộc tính và minh chứng; tổng tỷ trọng phải bằng 1.</p>
                </fieldset>
              )}
              {canReview ? (
                <>
                  {!reviewAttributes && <p role="status">Hồ sơ thiếu thuộc tính để ghi nhận điểm. Có thể yêu cầu bổ sung hoặc từ chối.</p>}
                  <Field label="Quyết định" className="declarations-queue-field">
                    <select
                      className="declarations-queue-select"
                      value={reviewDecision}
                      onChange={(e) => setReviewDecision(e.target.value)}
                    >
                      <option value="APPROVED">Phê duyệt — ghi nhận điểm</option>
                      <option value="REJECTED">Từ chối — không ghi nhận điểm</option>
                      <option value="NEED_CLARIFICATION">Cần làm rõ — yêu cầu bổ sung</option>
                    </select>
                  </Field>
                  <Field
                    label="Nhận xét phê duyệt"
                    hint="Tối thiểu 10 ký tự"
                    required
                    className="declarations-queue-fieldset"
                  >
                    <textarea
                      required
                      rows={3}
                      minLength={10}
                      maxLength={1000}
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      placeholder="Mô tả kết quả kiểm tra minh chứng, cơ sở quyết định…"
                    />
                  </Field>
                  <div
                    className={`declarations-queue-content-15 ${reviewDecision === 'APPROVED'
                        ? 'declarations-queue-content-state-active'
                        : reviewDecision === 'REJECTED'
                          ? 'declarations-queue-content-state-inactive-active'
                          : 'declarations-queue-content-state-inactive-inactive'
                      }`}
                  >
                    {reviewDecision === 'APPROVED'
                      ? 'Xperience Point sẽ được ghi nhận theo chính sách đã phê duyệt.'
                      : reviewDecision === 'REJECTED'
                        ? 'Trải nghiệm sẽ bị từ chối, sinh viên có thể nộp lại với minh chứng bổ sung.'
                        : 'Sinh viên sẽ nhận được thông báo yêu cầu làm rõ cùng nhận xét của bạn.'}
                  </div>
                </>
              ) : review.status !== 'SUBMITTED' && (
                <div className="declarations-queue-content-16">
                  <b className="declarations-queue-b">
                    {STATUS_LABELS[review.status] || review.status}
                  </b>
                  <p className="declarations-queue-description-6">
                    {review.reviewNote || review.review?.reviewNote || '—'}
                  </p>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="declarations-queue-content-17">
              <Button type="button" onClick={() => setReview(null)}>
                Đóng
              </Button>
              {canReview && (
                <Button
                  type="submit"
                  variant="primary"
                  icon={ShieldCheck}
                  busy={submitting}
                  disabled={
                    submitting ||
                    reviewNote.trim().length < 10 ||
                    (reviewDecision === 'APPROVED' && isVerifiedContribution(review) && (!scoringAttrs || validateScoringAttrs(scoringAttrs))) ||
                    (reviewDecision === 'APPROVED' && !isVerifiedContribution(review) && !reviewAttributes)
                  }
                >
                  {reviewDecision === 'APPROVED'
                    ? 'Phê duyệt'
                    : reviewDecision === 'REJECTED'
                      ? 'Từ chối trải nghiệm'
                      : 'Yêu cầu bổ sung'}
                </Button>
              )}
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
