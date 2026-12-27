const SERVER_ERROR_MESSAGES_VI = {
  'an unexpected error occurred.': 'Đã xảy ra lỗi không mong muốn trên máy chủ.',
  'an unexpected error occurred': 'Đã xảy ra lỗi không mong muốn trên máy chủ.',
  'internal server error': 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau.',
  'failed to fetch': 'Không thể kết nối tới máy chủ. Vui lòng thử lại.',
  'network error': 'Lỗi kết nối mạng. Vui lòng kiểm tra lại.',
  unauthorized: 'Phiên đăng nhập đã hết hạn hoặc chưa được xác thực.',
  forbidden: 'Bạn không có quyền thực hiện thao tác này.',
  'not found': 'Không tìm thấy dữ liệu được yêu cầu.',
};

export function errorMessage(value, fallback = 'Không thể thực hiện yêu cầu.') {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed || trimmed === '[object Object]') return fallback;
    const known =
      Object.hasOwn(SERVER_ERROR_MESSAGES_VI, trimmed.toLowerCase()) &&
      SERVER_ERROR_MESSAGES_VI[trimmed.toLowerCase()];
    if (known) return known;
    if (
      trimmed.length > 500 ||
      /[{}<>\r\n]|https?:|\b(?:sql\w*|tcp|provider|exception|socket|stack trace|connection string|localhost|server|database|port|timeout|failed to fetch)\b|\w+Exception\b|\b(?:\d{1,3}\.){3}\d{1,3}\b/i.test(
        trimmed,
      )
    )
      return fallback;
    return trimmed;
  }
  if (!value || typeof value !== 'object') return fallback;
  for (const key of ['message', 'detail', 'error', 'title']) {
    const result = errorMessage(value[key], '');
    if (result) return result;
  }
  return fallback;
}

const statusMessages = {
  401: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  403: 'Bạn không có quyền thực hiện thao tác này.',
  404: 'Không tìm thấy dữ liệu được yêu cầu.',
  408: 'Yêu cầu quá thời gian chờ. Kiểm tra trạng thái trước khi thử lại.',
  409: 'Dữ liệu đã thay đổi. Vui lòng tải lại để kiểm tra.',
  429: 'Có quá nhiều yêu cầu. Vui lòng chờ một lát.',
  504: 'Yêu cầu quá thời gian chờ. Kiểm tra trạng thái trước khi thử lại.',
};

export function responseMessage(data, status, method = 'GET') {
  if (status < 500) {
    const detail = errorMessage(data, '');
    if (/[À-ỹ]/u.test(detail)) return detail;
  }
  return (
    statusMessages[status] ||
    (method === 'GET'
      ? 'Không tải được dữ liệu. Vui lòng thử lại sau.'
      : 'Chưa xác nhận được kết quả. Vui lòng kiểm tra lại trạng thái trước khi tiếp tục.')
  );
}
