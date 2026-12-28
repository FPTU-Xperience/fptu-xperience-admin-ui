import './DeclarationsQueue.css';
import { useListQuery, usePageBound } from '../../hooks/useListQuery.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  FileCheck2,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import api from '../../services/api.js';
import { mapDeclaration, declarationReview } from '../../utils/declaration-contract.js';
import { date } from '../../utils/format.js';
import {
  PILLARS,
  RESULTS,
  RESULT_BONUS,
  RESULT_LABELS,
  ROLES,
  ROLE_LABELS,
  ROLE_MULTIPLIER,
  SCALES,
  SCALE_LABELS,
  SCALE_MULTIPLIER,
  TIERS,
  TIER_BASE,
  TIER_LABELS,
  balanceRemainingPercent,
  calculateRawPoints,
  equalizePercents,
  percentUnits,
  percentsToWeights,
  pillarLabel,
  sumPercentUnits,
  weightsToPercents,
} from '../../utils/scoring-weights.js';
import { useAction } from '../../hooks/useAction.js';
import FeatureWorkspace from '../../components/workflow/feature-workspace/FeatureWorkspace.jsx';
import {
  AlertBanner,
  Badge,
  Button,
  Empty,
  Field,
  Panel,
  SideDrawer,
  SkeletonTable,
  StatCard,
  Tabs,
} from '../../components/ui/index.js';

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

function isVerifiedContribution(d) {
  return d && d.isAuthoritative === true && d.sourceNamespace !== 'LEGACY_DECLARATION' && d.version;
}

function getDefaultScoringAttrs(d) {
  const proposed = d.proposedAttributes;
  const pillarPercents = weightsToPercents(proposed?.pillarWeights);
  const defaultPillar = d.sourceType === 'REAL_WORLD' ? 'RealWorldWork' : '';
  return {
    tier: proposed?.tier || 'T3',
    role: proposed?.role || 'Contributor',
    scale: proposed?.scale || 'Club',
    result: proposed?.result || 'None',
    pillarPercents: pillarPercents.length ? pillarPercents : [{ pillar: defaultPillar, percent: 100 }],
  };
}

function validateScoringAttrs(attrs) {
  if (!attrs) return 'Vui lòng nhập thuộc tính chấm điểm.';
  if (!TIERS.includes(attrs.tier)) return 'Mức công sức không hợp lệ.';
  if (!ROLES.includes(attrs.role)) return 'Vai trò đóng góp không hợp lệ.';
  if (!SCALES.includes(attrs.scale)) return 'Quy mô không hợp lệ.';
  if (!RESULTS.includes(attrs.result)) return 'Kết quả không hợp lệ.';
  if (!Array.isArray(attrs.pillarPercents) || attrs.pillarPercents.length < 1 || attrs.pillarPercents.length > 3)
    return 'Phải chọn từ 1 đến 3 trụ cột.';
  const seen = new Set();
  for (const item of attrs.pillarPercents) {
    if (!PILLARS.includes(item.pillar)) return 'Trụ cột không hợp lệ.';
    if (seen.has(item.pillar)) return 'Không chọn trùng trụ cột.';
    seen.add(item.pillar);
    const units = percentUnits(item.percent);
    if (!Number.isInteger(units) || units < 1 || units > 10000) {
      return 'Mỗi trụ cột cần tỷ trọng từ 0,01% đến 100%, tối đa hai chữ số thập phân.';
    }
  }
  const sum = sumPercentUnits(attrs.pillarPercents);
  if (sum !== 10000) return `Tổng tỷ trọng phải bằng 100% (hiện tại: ${sum / 100}%).`;
  return null;
}

async function fetchOptionalSummary(params) {
  try {
    const response = await api.studentAffairs.declarations.summary?.(params);
    if (response && typeof response.total === 'number') return response;
  } catch {
    // Browser fixtures or legacy proxies may not implement /summary.
  }
  return null;
}

export function DeclarationsQueue() {
  const run = useAction();

  const [declarations, setDeclarations] = useState([]);
  const [summaryData, setSummaryData] = useState(null);
  const [totalItems, setTotalItems] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters
  const { tab, setTab, query, setQuery, page, setPage } = useListQuery({
    tab: 'SUBMITTED',
    query: '',
    page: 1,
  });
  const [debouncedQuery, setDebouncedQuery] = useState(query);
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setDebouncedQuery('');
      return undefined;
    }
    const timer = setTimeout(() => setDebouncedQuery(trimmed), 280);
    return () => clearTimeout(timer);
  }, [query]);

  // Review drawer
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

  const fetchData = useCallback(async () => {
    const ticket = ++requestVersion.current;
    setLoading(true);
    setError(null);
    try {
      const listParams = { page, pageSize: 20 };
      const summaryParams = {};
      if (reference !== 'ALL') {
        listParams.viaClub = reference === 'CLUB';
        summaryParams.viaClub = reference === 'CLUB';
      }
      if (debouncedQuery) {
        listParams.search = debouncedQuery;
        summaryParams.search = debouncedQuery;
      }
      if (tab !== 'ALL') {
        listParams.status = {
          SUBMITTED: 'Submitted',
          APPROVED: 'Approved',
          REJECTED: 'Rejected',
          NEED_CLARIFICATION: 'RevisionRequested',
        }[tab];
      }

      const [res, summary] = await Promise.all([
        api.studentAffairs.declarations.list(listParams),
        fetchOptionalSummary(summaryParams),
      ]);
      if (ticket !== requestVersion.current) return;
      const items = (Array.isArray(res) ? res : res?.items || []).map(mapDeclaration);
      setDeclarations(items);
      setSummaryData(summary);
      setTotalItems(res?.pagination?.totalItems ?? res?.totalItems ?? items.length);
      setTotalPages(res?.pagination?.totalPages || res?.totalPages || 1);
    } catch (err) {
      if (ticket !== requestVersion.current) return;
      console.error('Failed to fetch declarations:', err);
      setError(err.message || 'Không thể tải danh sách trải nghiệm');
      setDeclarations([]);
      setSummaryData(null);
    } finally {
      if (ticket === requestVersion.current) setLoading(false);
    }
  }, [tab, page, reference, debouncedQuery]);

  useEffect(() => {
    fetchData();
    return () => {
      requestVersion.current++;
    };
  }, [fetchData]);

  // Stats: prefer server summary totals; fallback to page/totalItems when summary endpoint is absent.
  const pendingCount = summaryData
    ? summaryData.submitted
    : declarations.filter((d) => d.canFinalReview).length;
  const approvedCount = summaryData
    ? summaryData.approved
    : declarations.filter((d) => d.status === 'APPROVED').length;
  const rejectedCount = summaryData
    ? summaryData.rejected
    : declarations.filter((d) => d.status === 'REJECTED').length;
  const clarificationCount = summaryData
    ? summaryData.needClarification
    : declarations.filter((d) => d.status === 'NEED_CLARIFICATION').length;

  // Instant client narrowing while typing before server query settles, or in fixture mode.
  const filtered = declarations.filter((d) => {
    if (summaryData && debouncedQuery === query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      !q ||
      (d.studentName || '').toLowerCase().includes(q) ||
      (d.studentCode || '').toLowerCase().includes(q) ||
      (d.activityName || '').toLowerCase().includes(q)
    );
  });

  const scoringValidation =
    canReview && reviewDecision === 'APPROVED' && isVerifiedContribution(review) && scoringAttrs
      ? validateScoringAttrs(scoringAttrs)
      : null;

  useEffect(() => {
    if (!scoringValidation) setScoringError('');
  }, [scoringValidation]);

  async function submitDecision(e) {
    e.preventDefault();
    const isVC = isVerifiedContribution(review);
    const needsScoring = isVC && reviewDecision === 'APPROVED';

    if (reviewLock.current || submitting || !canReview || (needsScoring && !scoringAttrs)) return;
    if (!needsScoring && reviewDecision === 'APPROVED' && !reviewAttributes) return;

    if (reviewNote.trim().length < 10) {
      run(() => {
        throw new Error('Nhận xét phải từ 10 ký tự trở lên.');
      });
      return;
    }

    let verifiedAttributesPayload;
    if (needsScoring) {
      const err = validateScoringAttrs(scoringAttrs);
      if (err) {
        setScoringError(err);
        return;
      }
      verifiedAttributesPayload = {
        tier: scoringAttrs.tier,
        role: scoringAttrs.role,
        scale: scoringAttrs.scale,
        result: scoringAttrs.result,
        pillarWeights: percentsToWeights(scoringAttrs.pillarPercents),
      };
    }

    reviewLock.current = true;
    setSubmitting(true);
    const currentDetail = detailVersion.current;
    try {
      const ok = await run(
        async () => {
          try {
            if (isVC) {
              const payload = {
                Decision:
                  reviewDecision === 'APPROVED'
                    ? 'APPROVE'
                    : reviewDecision === 'REJECTED'
                      ? 'REJECT'
                      : 'REQUEST_REVISION',
                Reason: reviewNote.trim(),
                ExpectedVersion: review.version,
                ...(needsScoring ? { VerifiedAttributes: verifiedAttributesPayload } : {}),
              };
              await api.studentAffairs.contributions.review(review.id, payload);
            } else {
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
      const isVC = isVerifiedContribution(d);
      const data = isVC
        ? await api.studentAffairs.contributions.get(d.id)
        : await api.studentAffairs.declarations.get(d.id);
      const detail = data.contribution || data;
      const current = mapDeclaration({
        ...detail,
        calculationBreakdown: detail.calculationBreakdown ?? data.calculationBreakdown,
        studentName: detail.studentName || d.studentName,
        studentCode: detail.studentCode || d.studentCode,
      });
      if (String(current.id) !== String(d.id)) {
        throw new Error('Không xác nhận được hồ sơ đang mở.');
      }
      if (ticket !== detailVersion.current) return;
      setReview(current);
      if (isVC) {
        setScoringAttrs(getDefaultScoringAttrs(current));
        setReviewAttributes(null);
      } else {
        setReviewAttributes(
          Array.isArray(current.proposedAttributes?.pillarWeights)
            ? structuredClone(current.proposedAttributes)
            : null,
        );
      }
    } catch (err) {
      if (ticket === detailVersion.current) {
        setReviewError(err.message || 'Không tải được hồ sơ hiện tại.');
      }
    } finally {
      if (ticket === detailVersion.current) setReviewLoading(false);
    }
  }

  const reviewIndex = review ? filtered.findIndex((item) => item.id === review.id) : -1;
  const trimmedNoteLen = reviewNote.trim().length;
  const noteValidationError =
    trimmedNoteLen > 0 && trimmedNoteLen < 10
      ? `Nhận xét cần tối thiểu 10 ký tự (hiện có ${trimmedNoteLen}).`
      : '';

  const totalPercent = scoringAttrs
    ? sumPercentUnits(scoringAttrs.pillarPercents) / 100
    : 0;

  return (
    <FeatureWorkspace
      title="Xét duyệt trải nghiệm tự khai"
      description="Kiểm tra minh chứng thi đấu, văn bằng, chứng chỉ và trải nghiệm bên ngoài để xét ghi nhận Xperience Point. Sinh viên có thể gửi trực tiếp hoặc đề nghị tham chiếu qua CLB trực thuộc; CTSV quyết định ghi nhận cuối cùng."
      tabs={[]}
      headerAction={
        <Button icon={RefreshCw} busy={loading} onClick={fetchData}>
          Tải lại
        </Button>
      }
    >
      {/* Stats */}
      <div className="declarations-queue-content">
        <StatCard
          label={summaryData ? 'Hồ sơ chờ duyệt' : 'Có thể duyệt'}
          value={pendingCount}
          icon={ShieldAlert}
          note={summaryData ? 'Tổng hồ sơ chờ xét duyệt' : 'Trong danh sách đang xem'}
          tone="orange"
        />
        <StatCard
          label="Đã duyệt"
          value={approvedCount}
          icon={ShieldCheck}
          note={summaryData ? 'Xperience Point đã xác nhận' : 'Trong danh sách đang xem'}
          tone="green"
        />
        <StatCard
          label="Từ chối / Cần làm rõ"
          value={rejectedCount + clarificationCount}
          icon={FileCheck2}
          note={summaryData ? 'Cần bổ sung hoặc không đạt' : 'Trong danh sách đang xem'}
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
                { id: 'SUBMITTED', label: 'Đã nộp', ...(summaryData ? { count: summaryData.submitted } : {}) },
                { id: 'APPROVED', label: 'Đã duyệt', count: approvedCount },
                { id: 'REJECTED', label: 'Từ chối', count: rejectedCount },
                { id: 'NEED_CLARIFICATION', label: 'Cần làm rõ', ...(summaryData ? { count: summaryData.needClarification } : {}) },
                { id: 'ALL', label: 'Tất cả' },
              ]}
            />
            <div className="declarations-queue-search-wrapper">
              <input
                id="declarations-query"
                name="query"
                className="declarations-queue-input"
                aria-label="Tìm sinh viên, mã SV, trải nghiệm"
                placeholder="Tìm sinh viên, email, trải nghiệm…"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (page !== 1) setPage(1);
                }}
              />
              {query && (
                <Button
                  type="button"
                  variant="secondary"
                  className="declarations-queue-clear-btn"
                  aria-label="Xóa từ khóa tìm kiếm"
                  onClick={() => {
                    setQuery('');
                    setPage(1);
                  }}
                >
                  <X size={15} aria-hidden="true" />
                </Button>
              )}
              <Button
                variant="secondary"
                icon={RefreshCw}
                className="declarations-queue-reload-btn"
                title="Tải lại danh sách"
                aria-label="Tải lại danh sách"
                onClick={fetchData}
                disabled={loading}
              />
            </div>
          </div>

          {error && (
            <AlertBanner variant="error" className="declarations-queue-error" onRetry={fetchData}>
              {error}
            </AlertBanner>
          )}

          {loading ? (
            <SkeletonTable rows={6} columns={8} label="Đang tải trải nghiệm…" />
          ) : filtered.length === 0 ? (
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
                        <Button
                          variant={d.canFinalReview ? 'primary' : 'secondary'}
                          onClick={() => openReview(d)}
                        >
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
                          {d.referringClubId
                            ? `${d.referenceLabel} · ${d.referenceStateLabel}`
                            : d.referenceLabel}
                        </small>
                      </td>
                      <td role="cell" data-label="Năng lực">
                        <span
                          className="declarations-queue-text-3"
                          data-pillar={d.capability || 'default'}
                        >
                          {pillarLabel(d.capability)}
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
                                <ExternalLink size={12} aria-hidden="true" />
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
                          {d.status === 'SUBMITTED' && !d.canFinalReview
                            ? 'Đã nộp'
                            : STATUS_LABELS[d.status] || d.status}
                        </Badge>
                        {d.reviewBlocker && (
                          <small className="declarations-queue-review-note">{d.reviewBlocker}</small>
                        )}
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

      {/* Pagination */}
      <nav aria-label="Trang trải nghiệm" className="declarations-queue-navigation">
        <Button disabled={loading || page <= 1} onClick={() => setPage((value) => value - 1)}>
          Trước
        </Button>
        <span>
          Trang {page}/{totalPages}
          {totalItems != null ? ` (${totalItems} hồ sơ)` : ''}
        </span>
        <Button
          disabled={loading || page >= totalPages}
          onClick={() => setPage((value) => value + 1)}
        >
          Sau
        </Button>
      </nav>

      {/* Split-Pane Review SideDrawer (native <dialog>) */}
      {review && (
        <SideDrawer
          size="xl"
          title={review.studentName || 'Trải nghiệm tự khai'}
          subtitle={`${review.studentCode || 'Chưa có mã SV'} · ${review.activityName || review.activity || ''}`}
          badges={
            <Badge tone={STATUS_TONES[review.status] || 'neutral'}>
              {review.status === 'SUBMITTED' && !review.canFinalReview
                ? 'Đã nộp'
                : STATUS_LABELS[review.status] || review.status}
            </Badge>
          }
          positionLabel={reviewIndex >= 0 ? `${reviewIndex + 1} / ${filtered.length}` : undefined}
          prevAction={
            reviewIndex >= 0
              ? {
                  disabled: submitting || reviewIndex <= 0,
                  onClick: () => openReview(filtered[reviewIndex - 1]),
                }
              : undefined
          }
          nextAction={
            reviewIndex >= 0
              ? {
                  disabled: submitting || reviewIndex >= filtered.length - 1,
                  onClick: () => openReview(filtered[reviewIndex + 1]),
                }
              : undefined
          }
          onClose={() => {
            if (submitting) return;
            detailVersion.current++;
            setReview(null);
          }}
          onSubmit={submitDecision}
          footer={
            <>
              <Button
                type="button"
                disabled={submitting}
                onClick={() => {
                  detailVersion.current++;
                  setReview(null);
                }}
              >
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
                    trimmedNoteLen < 10 ||
                    (reviewDecision === 'APPROVED' &&
                      isVerifiedContribution(review) &&
                      (!scoringAttrs || Boolean(scoringValidation))) ||
                    (reviewDecision === 'APPROVED' &&
                      !isVerifiedContribution(review) &&
                      !reviewAttributes)
                  }
                >
                  {reviewDecision === 'APPROVED'
                    ? 'Phê duyệt'
                    : reviewDecision === 'REJECTED'
                      ? 'Từ chối trải nghiệm'
                      : 'Yêu cầu bổ sung'}
                </Button>
              )}
            </>
          }
        >
          {reviewLoading && (
            <p className="declarations-drawer-status" role="status">
              Đang tải trạng thái và quyền xét duyệt hiện tại…
            </p>
          )}
          {reviewError && (
            <AlertBanner
              variant="error"
              className="declarations-drawer-alert"
              onRetry={() => openReview(review)}
            >
              {reviewError}
            </AlertBanner>
          )}

          {!reviewLoading && !reviewError && review.reviewBlocker && (
            <AlertBanner variant="info" className="declarations-drawer-alert">
              {review.reviewBlocker}
            </AlertBanner>
          )}

          <div className="declarations-drawer-split">
            {/* Left pane: Evidence & Context */}
            <section className="declarations-drawer-pane" aria-label="Thông tin và minh chứng">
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
                    data-pillar={review.capability || 'default'}
                  >
                    {pillarLabel(review.capability)}
                  </span>
                </div>
                <div className="declarations-queue-content-12">
                  <p className="declarations-queue-description-3">CÔNG THỨC</p>
                  <p className="declarations-queue-description-4">
                    {review.calculation
                      ? `${review.calculation.tierBase} × ${review.calculation.cappedRoleScale} × (1 + ${review.calculation.resultBonus}) = ${review.calculation.rawPoints} XP`
                      : review.status === 'APPROVED'
                        ? 'Chưa có bảng tính đã xác minh'
                        : review.proposedFormula || 'Chưa có bảng tính'}
                  </p>
                </div>
              </div>

              {review.reviewedWeights.length > 0 && (
                <dl className="declarations-reviewed-weights">
                  {review.reviewedWeights.map(({ pillar, weight }) => {
                    const points = review.calculation?.allocatedPoints?.[pillar];
                    return (
                      <div key={pillar}>
                        <dt>{pillarLabel(pillar)}</dt>
                        <dd>
                          Tỷ trọng {Math.round(weight * 100)}%
                          {typeof points === 'number' ? ` · ${points} XP` : ''}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              )}

              <p className="declarations-queue-description-5">
                {review.referenceLabel}. Kiểm tra minh chứng trước khi quyết định.
              </p>

              {review.referringClubId && (
                <aside className="declarations-referral-box">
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

              <div className="declarations-evidence-block">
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
                        <ExternalLink size={14} aria-hidden="true" />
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

                {review.evidenceRefs?.length > 0 && (
                  <div className="declarations-private-evidence-list">
                    {review.evidenceRefs.map((id, index) => (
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
                  </div>
                )}
              </div>
            </section>

            {/* Right pane: Scoring & Decision */}
            <section className="declarations-drawer-pane" aria-label="Chấm điểm và quyết định">
              {canReview &&
                reviewDecision === 'APPROVED' &&
                isVerifiedContribution(review) &&
                scoringAttrs && (
                  <fieldset className="declarations-scoring-fieldset" disabled={submitting}>
                    <legend className="declarations-scoring-legend">
                      <ShieldCheck size={16} aria-hidden="true" />
                      <span>Xperience Point (CTSV quyết định)</span>
                    </legend>
                    <p className="declarations-scoring-intro">
                      Chọn thuộc tính chấm điểm. Điểm XP sẽ được tính tự động theo công thức chính sách và cộng vào ví sinh viên khi phê duyệt.
                    </p>
                    {(scoringError || scoringValidation) && (
                      <p role="alert" className="declarations-scoring-error">
                        <AlertCircle size={15} aria-hidden="true" />
                        <span>{scoringError || scoringValidation}</span>
                      </p>
                    )}

                    <div className="declarations-scoring-grid">
                      <Field label="Mức công sức (Tier)">
                        <select
                          id="scoring-tier"
                          name="scoring-tier"
                          value={scoringAttrs.tier}
                          onChange={(e) => setScoringAttrs((c) => ({ ...c, tier: e.target.value }))}
                        >
                          {TIERS.map((t) => (
                            <option key={t} value={t}>
                              {TIER_LABELS[t]}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Vai trò đóng góp">
                        <select
                          id="scoring-role"
                          name="scoring-role"
                          value={scoringAttrs.role}
                          onChange={(e) => setScoringAttrs((c) => ({ ...c, role: e.target.value }))}
                        >
                          {ROLES.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Quy mô">
                        <select
                          id="scoring-scale"
                          name="scoring-scale"
                          value={scoringAttrs.scale}
                          onChange={(e) => setScoringAttrs((c) => ({ ...c, scale: e.target.value }))}
                        >
                          {SCALES.map((s) => (
                            <option key={s} value={s}>
                              {SCALE_LABELS[s]}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Kết quả (Thưởng)">
                        <select
                          id="scoring-result"
                          name="scoring-result"
                          value={scoringAttrs.result}
                          onChange={(e) => setScoringAttrs((c) => ({ ...c, result: e.target.value }))}
                        >
                          {RESULTS.map((r) => (
                            <option key={r} value={r}>
                              {RESULT_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      </Field>
                    </div>

                    <div className="declarations-xp-preview">
                      <div className="declarations-xp-preview-head">
                        <span>XPERIENCE POINT DỰ KIẾN</span>
                        <strong>
                          {calculateRawPoints(scoringAttrs).toLocaleString('vi-VN', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 4,
                          })}{' '}
                          XP
                        </strong>
                      </div>
                      <div className="declarations-xp-preview-formula">
                        P = B ({TIER_BASE[scoringAttrs.tier]}) × min(R{' '}
                        {ROLE_MULTIPLIER[scoringAttrs.role]} × Q {SCALE_MULTIPLIER[scoringAttrs.scale]}, 8) × (1 +{' '}
                        {RESULT_BONUS[scoringAttrs.result]}) ={' '}
                        {calculateRawPoints(scoringAttrs).toFixed(4)} XP
                      </div>
                    </div>

                    <div className="declarations-weights-box">
                      <div className="declarations-weights-toolbar">
                        <span className="declarations-weights-title">
                          Phân bổ tỷ trọng trụ cột (tổng = 100%)
                        </span>
                        <div className="declarations-weights-actions">
                          <Button
                            type="button"
                            icon={Scale}
                            onClick={() =>
                              setScoringAttrs((c) => {
                                const equal = equalizePercents(c.pillarPercents.length);
                                return {
                                  ...c,
                                  pillarPercents: c.pillarPercents.map((item, idx) => ({
                                    ...item,
                                    percent: equal[idx],
                                  })),
                                };
                              })
                            }
                          >
                            Chia đều
                          </Button>
                          {scoringAttrs.pillarPercents.length < 3 && (
                            <Button
                              type="button"
                              onClick={() =>
                                setScoringAttrs((c) => {
                                  const used = new Set(c.pillarPercents.map((item) => item.pillar));
                                  const nextPillar =
                                    PILLARS.find((p) => !used.has(p)) || PILLARS[0];
                                  return {
                                    ...c,
                                    pillarPercents: [
                                      ...c.pillarPercents,
                                      { pillar: nextPillar, percent: 0 },
                                    ],
                                  };
                                })
                              }
                            >
                              + Thêm trụ cột
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="declarations-weights-list">
                        {scoringAttrs.pillarPercents.map((w, i) => (
                          <div key={i} className="declarations-weight-row">
                            <select
                              aria-label={`Trụ cột ${i + 1}`}
                              value={w.pillar}
                              onChange={(e) =>
                                setScoringAttrs((c) => ({
                                  ...c,
                                  pillarPercents: c.pillarPercents.map((item, idx) =>
                                    idx === i ? { ...item, pillar: e.target.value } : item,
                                  ),
                                }))
                              }
                            >
                              <option value="" disabled>Chọn trụ cột</option>
                              {PILLARS.map((p) => (
                                <option key={p} value={p}>
                                  {pillarLabel(p)}
                                </option>
                              ))}
                            </select>
                            <div className="declarations-weight-input-group">
                              <input
                                type="number"
                                aria-label={`Tỷ trọng % trụ cột ${i + 1}`}
                                min="0.01"
                                max="100"
                                step="0.01"
                                value={w.percent}
                                onChange={(e) =>
                                  setScoringAttrs((c) => ({
                                    ...c,
                                    pillarPercents: c.pillarPercents.map((item, idx) =>
                                      idx === i
                                        ? { ...item, percent: e.target.value }
                                        : item,
                                    ),
                                  }))
                                }
                              />
                              <span>%</span>
                            </div>
                            <button
                              type="button"
                              className="declarations-weight-balance-btn"
                              title="Cân bằng phần trăm còn lại để đạt 100%"
                              onClick={() =>
                                setScoringAttrs((c) => ({
                                  ...c,
                                  pillarPercents: balanceRemainingPercent(c.pillarPercents, i),
                                }))
                              }
                            >
                              Bù 100%
                            </button>
                            <button
                              type="button"
                              className="declarations-weight-remove-btn"
                              aria-label={`Xóa trụ cột ${i + 1}`}
                              onClick={() =>
                                setScoringAttrs((current) => ({
                                  ...current,
                                  pillarPercents: current.pillarPercents.filter((_, idx) => idx !== i),
                                }))
                              }
                              disabled={scoringAttrs.pillarPercents.length <= 1}
                            >
                              <X size={15} aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                      </div>

                      <p
                        className={`declarations-weights-total ${totalPercent === 100 ? 'is-valid' : 'is-invalid'}`}
                      >
                        Tổng tỷ trọng: {Number.isFinite(totalPercent) ? `${totalPercent}%` : '—'} / 100%
                      </p>
                    </div>
                  </fieldset>
                )}

              {canReview &&
                reviewDecision === 'APPROVED' &&
                !isVerifiedContribution(review) &&
                reviewAttributes && (
                  <fieldset className="declarations-scoring-fieldset" disabled={submitting}>
                    <legend className="declarations-scoring-legend">Thuộc tính xác minh</legend>
                    <div className="declarations-scoring-grid">
                      {[
                        ['tier', 'Mức công sức', TIERS, TIER_LABELS],
                        ['role', 'Vai trò đóng góp', ROLES, ROLE_LABELS],
                        ['scale', 'Quy mô', SCALES, SCALE_LABELS],
                        ['result', 'Kết quả', RESULTS, RESULT_LABELS],
                      ].map(([field, label, values, labels]) => (
                        <Field key={field} label={label}>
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
                              <option key={value} value={value}>
                                {labels[value] || value}
                              </option>
                            ))}
                          </select>
                        </Field>
                      ))}
                    </div>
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
                            {PILLARS.map((pillar) => (
                              <option key={pillar} value={pillar}>
                                {pillarLabel(pillar)}
                              </option>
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
                    <p className="declarations-weights-total">
                      Kiểm tra thuộc tính và minh chứng; tổng tỷ trọng phải bằng 1.
                    </p>
                  </fieldset>
                )}

              {canReview ? (
                <>
                  {!reviewAttributes && !isVerifiedContribution(review) && (
                    <AlertBanner variant="info" className="declarations-drawer-alert">
                      Hồ sơ thiếu thuộc tính để ghi nhận điểm. Có thể yêu cầu bổ sung hoặc từ chối.
                    </AlertBanner>
                  )}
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
                    error={noteValidationError}
                    charCount={{ current: trimmedNoteLen, min: 10, max: 1000 }}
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
                    className={`declarations-queue-content-15 ${
                      reviewDecision === 'APPROVED'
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
              ) : (
                review.status !== 'SUBMITTED' && (
                  <div className="declarations-queue-content-16">
                    <b className="declarations-queue-b">
                      {STATUS_LABELS[review.status] || review.status}
                    </b>
                    <p className="declarations-queue-description-6">
                      {review.reviewNote || review.review?.reviewNote || '—'}
                    </p>
                  </div>
                )
              )}
            </section>
          </div>
        </SideDrawer>
      )}
    </FeatureWorkspace>
  );
}
