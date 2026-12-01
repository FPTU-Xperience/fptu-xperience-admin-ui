import { isAdmin } from './access.js';

export function clubDirectoryParams(user, params = {}) {
  if (isAdmin(user)) return params;
  if (!['HAN', 'HCM', 'DAN', 'CAN', 'QNH'].includes(user?.campusCode))
    throw new Error(
      'Không xác định được campus của tài khoản. Đăng nhập lại để tải danh sách CLB.',
    );
  return { ...params, campus: user.campusCode };
}
