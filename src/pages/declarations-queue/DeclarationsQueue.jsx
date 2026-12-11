import './DeclarationsQueue.css';
import { useListQuery, usePageBound } from '../../hooks/useListQuery.js';
import { useEffect, useRef, useState } from 'react';
import { Download, ExternalLink, FileCheck2, ShieldAlert, ShieldCheck } from 'lucide-react';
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

const REVIEW_FIELDS = {
  tier: {
    label: 'Mức công sức',
    options: { T1: 'T1', T2: 'T2', T3: 'T3', T4: 'T4', T5: 'T5' },
  },
  role: {
    label: 'Vai trò đóng góp',
    options: {
      Participant: 'Người tham gia',
      Contributor: 'Người đóng góp',
      Product: 'Người tạo sản phẩm',
      Organizer: 'Người tổ chức',
      Leader: 'Người dẫn dắt',
    },
  },
  scale: {
    label: 'Quy mô',
    options: {
      Club: 'Câu lạc bộ',
      Campus: 'Campus',
      FptEducation: 'Tổ chức Giáo dục FPT',
      National: 'Quốc gia',
      International: 'Quốc tế',
    },
  },
  result: {
    label: 'Kết quả',
    options: {
      None: 'Không có',
      Finalist: 'Vào vòng chung kết',
      Prize: 'Đạt giải',
      RealWorldOutput: 'Kết quả ứng dụng thực tế',
    },
  },
};

const REVIEW_PILLARS = [
  'Academic', 'Research', 'Global', 'CultureSports', 'Community', 'Entrepreneurship', 'RealWorldWork',
];

const REVIEW_DECISIONS = {
  APPROVED: { label: 'Phê duyệt', action: 'Phê duyệt' },
  NEED_CLARIFICATION: { label: 'Cần làm rõ', action: 'Yêu cầu bổ sung' },
  REJECTED: { label: 'Từ chối', action: 'Từ chối trải nghiệm' },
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
    if (reviewLock.current || submitting || !canReview || (reviewDecision === 'APPROVED' && !reviewAttributes))
      return;
    if (reviewNote.trim().length < 10) {
      run(() => {
        throw new Error('Nhận xét phải từ 10 ký tự trở lên.');
      });
      return;
    }
    reviewLock.current = true;
    setSubmitting(true);
    const currentDetail = detailVersion.current;
    try {
      const ok = await run(
        async () => {
          try {
            await api.studentAffairs.declarations.review(
              review.id,
              declarationReview(review, reviewDecision, reviewNote.trim(), reviewAttributes),
            );
          } catch (issue) {
            if (issue.status === 409 && currentDetail === detailVersion.current) {
              await openReview(review);
            }
            throw issue;
          }
          setReview(null);
          setReviewNote('');
          setReviewDecision('APPROVED');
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
    try {
      const data = await api.studentAffairs.declarations.get(d.id);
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
      setReviewAttributes(
        Array.isArray(current.proposedAttributes?.pillarWeights) ? structuredClone(current.proposedAttributes) : null,
      );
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

  function closeReview() {
    detailVersion.current++;
    setReview(null);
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
            <input
              id="declarations-query"
              name="query"
              className="declarations-queue-input"
              placeholder="Tìm sinh viên, mã SV, trải nghiệm trong trang này…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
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
          ) : filtered.length === 0 ? (
            <Empty
              title="Không có trải nghiệm"
              description="Không có trải nghiệm nào phù hợp với bộ lọc hiện tại."
            />
          ) : (
            <div className="declarations-queue-content-7">
              <table className="declarations-queue-table">
                <thead>
                  <tr>
                    <th className="declarations-queue-column">XỬ LÝ</th>
                    <th className="declarations-queue-column">SINH VIÊN</th>
                    <th className="declarations-queue-column">TRẢI NGHIỆM</th>
                    <th className="declarations-queue-column">CHIỀU NL</th>
                    <th className="declarations-queue-column">XPERIENCE POINT</th>
                    <th className="declarations-queue-column">MINH CHỨNG</th>
                    <th className="declarations-queue-column">TRẠNG THÁI</th>
                    <th className="declarations-queue-column">NGÀY NỘP</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((d) => (
                    <tr key={d.id} className="declarations-queue-row">
                      <td className="declarations-queue-cell">
                        <Button size="sm" variant={d.canFinalReview ? 'primary' : 'secondary'} onClick={() => openReview(d)}>
                          {d.canFinalReview ? 'Xét duyệt' : 'Chi tiết'}
                        </Button>
                      </td>
                      <td className="declarations-queue-cell">
                        <strong className="declarations-queue-value">{d.studentName || '—'}</strong>
                        <small className="declarations-queue-caption">{d.studentCode || '—'}</small>
                      </td>
                      <td className="declarations-queue-cell">
                        <span className="declarations-queue-text-2">
                          {d.activityName || d.activity || '—'}
                        </span>
                        <small className="declarations-queue-caption">
                          {d.referenceLabel} · {d.referenceStateLabel}
                        </small>
                      </td>
                      <td className="declarations-queue-cell">
                        <span
                          className="declarations-queue-text-3"
                          style={{ background: capabilityColor(d.capability) }}
                        >
                          {capabilityLabel(d.capability)}
                        </span>
                      </td>
                      <td className="declarations-queue-cell">
                        <span className="declarations-queue-text-4">
                          {typeof d.awardedScore === 'number'
                            ? d.awardedScore
                            : d.suggestedScore || '—'}
                        </span>
                        <span className="declarations-queue-text-5">{d.proposedFormula || ''}</span>
                      </td>
                      <td className="declarations-queue-cell">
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
                              ? `${d.evidenceRefs.length} tệp riêng tư · mở chi tiết để xem`
                              : 'Không có minh chứng'}
                          </span>
                        )}
                      </td>
                      <td className="declarations-queue-cell">
                        <Badge tone={STATUS_TONES[d.status] || 'neutral'}>
                          {d.status === 'SUBMITTED' && !d.canFinalReview ? 'Đã nộp' : STATUS_LABELS[d.status] || d.status}
                        </Badge>
                        {d.reviewBlocker && <small className="declarations-queue-review-note">{d.reviewBlocker}</small>}
                      </td>
                      <td className="declarations-queue-cell-2">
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
      <nav aria-label="Trang trải nghiệm" className="declarations-queue-navigation">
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
      </nav>
      {review && (
        <Modal
          title={review.activityName || review.activity || 'Trải nghiệm tự khai'}
          description={[review.studentName, review.studentCode].filter(Boolean).join(' · ')}
          wide
          className="declaration-review"
          onClose={closeReview}
        >
          <form className="declaration-review-form" onSubmit={submitDecision}>
            <div className="declaration-review-body">
              {reviewLoading && <p className="declaration-review-notice" role="status">Đang tải hồ sơ…</p>}
              {reviewError && (
                <div className="declaration-review-notice declaration-review-error" role="alert">
                  <p>{reviewError}</p>
                  <Button type="button" onClick={() => openReview(review)}>Thử lại</Button>
                </div>
              )}
              {!reviewLoading && !reviewError && review.reviewBlocker && (
                <p className="declaration-review-notice" role="status">{review.reviewBlocker}</p>
              )}
              <div className="declaration-review-meta">
                <Badge tone={STATUS_TONES[review.status] || 'neutral'}>
                  {review.status === 'SUBMITTED' && !review.canFinalReview
                    ? 'Đã nộp'
                    : STATUS_LABELS[review.status] || review.status}
                </Badge>
                <span>{review.referenceLabel}</span>
              </div>

              <section className="declaration-review-score" aria-label="Thông tin điểm">
                <div className="declaration-review-xp">
                  <span>{typeof review.awardedScore === 'number'
                    ? 'XP đã xác minh'
                    : review.status === 'APPROVED' ? 'XP đã ghi nhận' : 'XP đề xuất'}</span>
                  <strong>{(review.status === 'APPROVED' ? review.awardedScore : review.suggestedScore) ?? '—'}</strong>
                </div>
                <dl className="declaration-review-score-details">
                  <div>
                    <dt>Chiều năng lực</dt>
                    <dd>{review.capability?.split(',').map((pillar) => capabilityLabel(pillar.trim())).join(', ') || '—'}</dd>
                  </div>
                  <div>
                    <dt>Công thức tính điểm</dt>
                    <dd>
                      {review.calculation
                        ? `${review.calculation.tierBase} × ${review.calculation.cappedRoleScale} × (1 + ${review.calculation.resultBonus}) = ${review.calculation.rawPoints} XP`
                        : review.status === 'APPROVED'
                          ? 'Chưa có bảng tính đã xác minh'
                          : review.proposedFormula || 'Chưa có bảng tính'}
                    </dd>
                  </div>
                </dl>
                {review.reviewedWeights.length > 0 && (
                  <dl className="declaration-review-weights">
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
              </section>

              {review.referringClubId && (
                <aside className="declaration-review-notice">
                  <h3>{review.referenceStateLabel}</h3>
                  <p>Nhận xét của CLB: {review.clubReviewReason || 'Chưa có nhận xét được trả về.'}</p>
                  <p>Người xét tại CLB: #{review.clubReviewedBy || '—'} · Người chuyển hồ sơ: #{review.ctsvSubmittedBy || '—'}</p>
                  <p>CTSV kiểm tra minh chứng và quyết định ghi nhận điểm.</p>
                </aside>
              )}
              <section className="declaration-review-section" aria-labelledby="declaration-evidence-heading">
                <h3 id="declaration-evidence-heading">Minh chứng đính kèm</h3>
                {!review.evidenceUrls.length && !review.evidenceRefs?.length && (
                  <p className="declaration-review-hint">Không có minh chứng đính kèm.</p>
                )}
                <div className="declaration-review-evidence">
                  {review.evidenceUrls.map((url, index) => (
                    <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="declaration-review-link">
                      <ExternalLink size={16} aria-hidden="true" />
                      Minh chứng {index + 1}
                    </a>
                  ))}
                  {review.evidenceRefs?.map((id, index) => (
                    <Button
                      type="button"
                      icon={Download}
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
              </section>

              {canReview && reviewAttributes && (
                <fieldset className="declaration-review-section" disabled={submitting}>
                  <legend>Thuộc tính xác minh</legend>
                  <div className="declaration-review-fields">
                    {Object.entries(REVIEW_FIELDS).map(([field, { label, options }]) => (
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
                          {Object.entries(options).map(([value, text]) => (
                            <option key={value} value={value}>{text}</option>
                          ))}
                        </select>
                      </Field>
                    ))}
                  </div>
                  {reviewAttributes.pillarWeights.length > 0 && (
                    <div className="declaration-review-pillar-fields">
                      {reviewAttributes.pillarWeights.map((weight, index) => (
                        <div key={index} className="declaration-review-fields">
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
                              {REVIEW_PILLARS.map((pillar) => (
                                <option key={pillar} value={pillar}>{capabilityLabel(pillar)}</option>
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
                                    i === index ? { ...item, weight: Number(event.target.value) } : item,
                                  ),
                                }))
                              }
                            />
                          </Field>
                        </div>
                      ))}
                      <p className="declaration-review-hint">Tổng tỷ trọng phải bằng 1.</p>
                    </div>
                  )}
                </fieldset>
              )}

              {canReview ? (
                <fieldset className="declaration-review-section" disabled={submitting}>
                  <legend>Quyết định xét duyệt</legend>
                  {!reviewAttributes && (
                    <p className="declaration-review-notice" role="status">
                      Hồ sơ thiếu thuộc tính ghi nhận điểm. Có thể yêu cầu bổ sung hoặc từ chối.
                    </p>
                  )}
                  <div className="declaration-review-decisions">
                    {Object.entries(REVIEW_DECISIONS).map(([value, { label }]) => (
                      <label className="declaration-review-option" key={value}>
                        <input
                          type="radio"
                          name="declaration-decision"
                          value={value}
                          checked={reviewDecision === value}
                          onChange={() => setReviewDecision(value)}
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                  <Field label="Nhận xét" hint="Từ 10 đến 1.000 ký tự.">
                    <textarea
                      required
                      rows={3}
                      minLength={10}
                      maxLength={1000}
                      value={reviewNote}
                      onChange={(event) => setReviewNote(event.target.value)}
                      placeholder="Ghi kết quả kiểm tra minh chứng và cơ sở quyết định"
                    />
                  </Field>
                </fieldset>
              ) : review.status !== 'SUBMITTED' && (
                <section className="declaration-review-section" aria-labelledby="declaration-note-heading">
                  <h3 id="declaration-note-heading">Nhận xét xét duyệt</h3>
                  <p>{review.reviewNote || review.review?.reviewNote || '—'}</p>
                </section>
              )}
            </div>

            <div className="declaration-review-footer">
              <Button type="button" onClick={closeReview}>Đóng</Button>
              {canReview && (
                <Button
                  type="submit"
                  variant={reviewDecision === 'REJECTED' ? 'danger' : 'primary'}
                  icon={reviewDecision === 'APPROVED' ? ShieldCheck : undefined}
                  busy={submitting}
                  disabled={
                    (reviewDecision === 'APPROVED' && !reviewAttributes) ||
                    reviewNote.trim().length < 10
                  }
                >
                  {REVIEW_DECISIONS[reviewDecision].action}
                </Button>
              )}
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
