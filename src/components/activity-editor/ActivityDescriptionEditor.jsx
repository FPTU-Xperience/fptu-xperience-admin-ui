import { useEffect, useId, useRef, useState } from 'react';
import { Bold, Italic, Link2, List, ListOrdered, Pilcrow } from 'lucide-react';
import { activityClipboardHtml, activityDescriptionLink, loadActivityDescription, serializeActivityDescription } from '../../utils/activity-rich-text.js';
import './ActivityDescriptionEditor.css';

const tools = [
  ['bold', undefined, 'In đậm', Bold],
  ['italic', undefined, 'In nghiêng', Italic],
  ['formatBlock', 'p', 'Đoạn văn', Pilcrow],
  ['formatBlock', 'h3', 'Tiêu đề'],
  ['insertUnorderedList', undefined, 'Danh sách gạch đầu dòng', List],
  ['insertOrderedList', undefined, 'Danh sách đánh số', ListOrdered],
];

export default function ActivityDescriptionEditor({ initialValue = '', maxLength = 2000, disabled = false }) {
  const labelId = useId();
  const countId = useId();
  const root = useRef(null);
  const selection = useRef(null);
  const [body, setBody] = useState(initialValue);
  const [showLink, setShowLink] = useState(false);
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    loadActivityDescription(root.current, initialValue);
    setBody(initialValue);
    selection.current = null;
  }, [initialValue]);

  function remember() {
    const selected = window.getSelection();
    if (selected?.rangeCount && root.current.contains(selected.getRangeAt(0).commonAncestorContainer)) {
      selection.current = selected.getRangeAt(0).cloneRange();
    }
  }

  function saveBody() {
    setBody(serializeActivityDescription(root.current));
    remember();
  }

  function command(action, value) {
    if (disabled) return;
    const editor = root.current;
    editor.focus();
    if (selection.current && editor.contains(selection.current.commonAncestorContainer)) {
      const selected = window.getSelection();
      selected.removeAllRanges();
      selected.addRange(selection.current);
    }
    document.execCommand(action, false, value);
    saveBody();
  }

  function addLink() {
    const url = activityDescriptionLink(address.trim());
    if (!url) { setError('Nhập địa chỉ HTTPS hợp lệ.'); return; }
    if (selection.current && !selection.current.collapsed) {
      command('createLink', url);
    } else {
      const wrapper = document.createElement('div');
      const link = document.createElement('a');
      link.href = url;
      link.textContent = url;
      wrapper.append(link, ' ');
      command('insertHTML', wrapper.innerHTML);
    }
    setAddress('');
    setError('');
    setShowLink(false);
  }

  return (
    <div className="activity-description-editor">
      <span id={labelId}>Mô tả <span aria-hidden="true">*</span></span>
      <div className="activity-description-toolbar" role="group" aria-label="Định dạng mô tả">
        {tools.map(([action, value, label, Icon]) => (
          <button key={label} type="button" title={label} aria-label={label} disabled={disabled}
            onMouseDown={(event) => event.preventDefault()} onClick={() => command(action, value)}>
            {Icon ? <Icon size={16} aria-hidden="true" /> : 'H'}
          </button>
        ))}
        <button type="button" title="Thêm liên kết" aria-label="Thêm liên kết" aria-expanded={showLink}
          disabled={disabled} onMouseDown={(event) => event.preventDefault()} onClick={() => { remember(); setShowLink(!showLink); }}>
          <Link2 size={16} aria-hidden="true" />
        </button>
      </div>
      <div ref={root} className="activity-description-input" role="textbox" aria-labelledby={labelId}
        aria-describedby={countId} aria-multiline="true" aria-required="true"
        aria-invalid={body.length > maxLength || undefined} contentEditable={!disabled}
        onInput={saveBody} onMouseUp={remember} onKeyUp={remember} onBlur={remember}
        onDrop={(event) => event.preventDefault()}
        onPaste={(event) => {
          event.preventDefault();
          remember();
          const html = activityClipboardHtml(event.clipboardData.getData('text/html'));
          if (html) command('insertHTML', html);
          else command('insertText', event.clipboardData.getData('text/plain'));
        }} />
      <input type="hidden" name="description" value={body} />
      {showLink && (
        <div className="activity-description-link">
          <input aria-label="Địa chỉ liên kết" type="url" placeholder="https://" value={address}
            disabled={disabled} onChange={(event) => setAddress(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addLink(); } }} />
          <button type="button" disabled={disabled} onClick={addLink}>Chèn liên kết</button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <small id={countId}>{body.length}/{maxLength} ký tự, gồm cả định dạng.</small>
    </div>
  );
}
