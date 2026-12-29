import { CheckCircle2, Copy } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button, Field, Modal } from '../../components/ui/index.js';

export function StudentEnrollmentModal({ student, season, campusName, onClose, onSave }) {
  const attempt = useRef(null);
  const sending = useRef(false);
  const passwordField = useRef(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState(null);
  const [saved, setSaved] = useState(null);
  const [copyStatus, setCopyStatus] = useState('');
  const stale = issue?.code === 'ROSTER_CHANGED';

  const close = (event) => {
    if (sending.current) {
      event?.preventDefault();
      return;
    }
    onClose();
  };

  const submit = async (event) => {
    event.preventDefault();
    if (sending.current || saved || stale) return;
    const form = new FormData(event.currentTarget);
    const details = student ? null : {
      fullName: form.get('fullName').trim(),
      email: form.get('email').trim().toLowerCase(),
      studentCode: form.get('studentCode').trim().toUpperCase(),
    };
    if (details && Object.values(details).some((value) => !value)) {
      setIssue({ message: 'Nhập đầy đủ họ tên, email trường và mã sinh viên.' });
      return;
    }
    sending.current = true;
    setBusy(true);
    setIssue(null);
    try {
      const submission = JSON.stringify(details);
      if (attempt.current?.submission !== submission) {
        attempt.current = { submission, key: crypto.randomUUID(), password: crypto.randomUUID() };
      }
      const { key, password } = attempt.current;
      const result = await onSave(details, password, key);
      setSaved({ email: result.email, password: result.initialPasswordSet ? password : null });
      attempt.current = null;
    } catch (error) {
      setIssue({ code: error.code, message: error.code === 'ROSTER_CHANGED'
        ? 'Danh sách đã thay đổi. Mở lại hộp thoại sau khi danh sách tải xong.'
        : error.message });
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const copyPassword = async () => {
    try {
      await navigator.clipboard.writeText(saved.password);
      setCopyStatus('Đã sao chép mật khẩu.');
    } catch {
      passwordField.current?.focus();
      passwordField.current?.select();
      setCopyStatus('Mật khẩu đã được chọn. Nhấn Ctrl+C để sao chép.');
    }
  };

  return (
    <Modal
      title={student ? 'Cấp mật khẩu lần đầu' : 'Thêm sinh viên'}
      description={`${campusName} · ${season}`}
      onClose={close}
    >
      {saved ? (
        <>
          <div className="student-enrollment-body">
            <p className="roster-preview-status" role="status">
              <CheckCircle2 size={17} aria-hidden="true" />
              {student ? 'Đã cấp mật khẩu cho' : 'Đã thêm'} {saved.email}
            </p>
            {saved.password ? (
              <>
                <Field label="Mật khẩu ban đầu">
                  <input className="student-enrollment-password" ref={passwordField} value={saved.password} readOnly autoComplete="off" />
                </Field>
                <p>Sao chép mật khẩu và gửi riêng cho sinh viên. Mật khẩu chỉ hiển thị trong hộp thoại này.</p>
                {copyStatus && <p role="status">{copyStatus}</p>}
              </>
            ) : <p>Tài khoản đã tồn tại. Bạn có thể kiểm tra trạng thái cấp mật khẩu trong danh sách.</p>}
          </div>
          <div className="student-enrollment-actions">
            <Button type="button" onClick={close}>Đóng</Button>
            {saved.password && <Button type="button" variant="primary" icon={Copy} onClick={copyPassword}>Sao chép mật khẩu</Button>}
          </div>
        </>
      ) : (
        <form onSubmit={submit}>
          <div className="student-enrollment-body">
            {student ? (
              <p>Cấp mật khẩu để <strong>{student.fullName || student.email}</strong> đăng nhập ClubHub bằng email <strong>{student.email}</strong>.</p>
            ) : (
              <>
                <Field label="Họ và tên" required>
                  <input name="fullName" maxLength={200} required disabled={busy} />
                </Field>
                <Field label="Email trường" required>
                  <input name="email" type="email" maxLength={200} required disabled={busy} />
                </Field>
                <Field label="Mã sinh viên" required>
                  <input name="studentCode" maxLength={40} required disabled={busy} />
                </Field>
                <p>Tài khoản mới được cấp mật khẩu riêng để đăng nhập ClubHub khi học kỳ này hoạt động.</p>
              </>
            )}
            {issue && <p className="roster-preview-alert" role="alert">{issue.message}</p>}
          </div>
          <div className="student-enrollment-actions">
            <Button type="button" disabled={busy} onClick={close}>Hủy</Button>
            <Button type="submit" variant="primary" busy={busy} disabled={stale}>{student ? 'Cấp mật khẩu' : 'Thêm sinh viên'}</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
