const messages = {
  APPLICATION_SCHEDULE_EXPIRED: 'Lịch bắt đầu đã qua. Yêu cầu CLB cập nhật lịch rồi gửi duyệt lại.',
  ACTION_AWARD_LIMIT_BELOW_PLAN:
    'Giới hạn lượt cấp XP thấp hơn số lượt dự kiến. Kiểm tra từng phần việc và chọn Yêu cầu bổ sung để CLB cập nhật.',
  RAW_FUNDING_NOT_GRANTED:
    'CLB chưa được cấp quỹ điểm thô trong học kỳ của hồ sơ. Kiểm tra và cấp quỹ trước khi duyệt.',
  RAW_BUDGET_EXCEEDED:
    'Dự toán vượt số điểm thô đang khả dụng. Kiểm tra số dư hoặc yêu cầu CLB điều chỉnh dự toán.',
  RAW_POLICY_REQUIRED:
    'Học kỳ của hồ sơ chưa có chính sách đã phê duyệt phù hợp. Kiểm tra chính sách trước khi duyệt.',
  RAW_SOURCE_CHANGED: 'Hồ sơ đã thay đổi. Tải lại phiên bản mới nhất trước khi duyệt.',
  RAW_SOURCE_REVISION_REQUIRED:
    'Phân bổ cũ đã hoàn hoặc quyết toán. Yêu cầu CLB gửi một phiên bản hồ sơ mới.',
  RAW_RESERVATION_CHANGED:
    'Phân bổ điểm đã thay đổi. Tải lại quỹ và yêu cầu một phiên bản hồ sơ mới.',
  RAW_RECONCILIATION_REQUIRED: 'Số dư quỹ chưa khớp sổ điểm. Cần đối soát trước khi duyệt.',
};

export const activityReviewError = (error) =>
  messages[error.code] || error.message || 'Không xử lý được hồ sơ. Thử tải lại.';
