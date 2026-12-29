export function contestAvailabilityMessage(contest, campusActivity, now = Date.now()) {
  if (contest.enabled || contest.canSetContestType) return '';
  if (!campusActivity) return 'Chế độ cuộc thi được xác định trong đơn tạo hoạt động đã duyệt.';
  if (campusActivity.status === 'Cancelled') return 'Hoạt động đã hủy.';
  if (campusActivity.handover?.status === 'PENDING') return 'Hãy đợi CLB phản hồi đề nghị bàn giao trước khi bật cuộc thi.';
  if (Date.parse(campusActivity.startTimeUtc) <= now) return 'Giờ bắt đầu đã qua. Nếu hoạt động vẫn là bản nháp, hãy lưu lại lịch mới trước khi bật cuộc thi.';
  if (campusActivity.publicationStatus !== 'DRAFT') return 'Chỉ có thể bật cuộc thi trước khi công khai hoạt động.';
  if (campusActivity.status !== 'Scheduled') return 'Trạng thái hiện tại của hoạt động chưa cho phép bật cuộc thi.';
  if (!contest.canManage) return 'Bạn chưa có quyền bật cuộc thi cho hoạt động này.';
  if (typeof contest.canSetContestType !== 'boolean') return 'Máy chủ hiện chưa hỗ trợ bật cuộc thi cho bản nháp cấp trường. Bản nháp và lịch hiện tại vẫn hợp lệ để bật sau khi API được cập nhật.';
  return 'Máy chủ chưa cho phép bật cuộc thi cho bản nháp này. Hãy tải lại để kiểm tra trạng thái mới nhất.';
}
