const SERVER_ERROR_MESSAGES_VI = {
    'an unexpected error occurred.': 'Đã xảy ra lỗi không mong muốn trên máy chủ.',
    'an unexpected error occurred': 'Đã xảy ra lỗi không mong muốn trên máy chủ.',
    'internal server error': 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau.',
    'failed to fetch': 'Không thể kết nối tới máy chủ. Vui lòng thử lại.',
    'network error': 'Lỗi kết nối mạng. Vui lòng kiểm tra lại.',
    'unauthorized': 'Phiên đăng nhập đã hết hạn hoặc chưa được xác thực.',
    'forbidden': 'Bạn không có quyền thực hiện thao tác này.',
    'not found': 'Không tìm thấy dữ liệu được yêu cầu.',
};

export function errorMessage(value, fallback = 'Không thể thực hiện yêu cầu.') {
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed || trimmed === '[object Object]') return fallback;
        return SERVER_ERROR_MESSAGES_VI[trimmed.toLowerCase()] || value;
    }
    if (!value || typeof value !== 'object') return fallback;
    for (const key of ['message', 'detail', 'error', 'title']) {
        const result = errorMessage(value[key], '');
        if (result) return result;
    }
    return fallback;
}
