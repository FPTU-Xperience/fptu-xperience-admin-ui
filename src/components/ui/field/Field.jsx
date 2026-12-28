import { Children, cloneElement, isValidElement, useId } from 'react';
import './Field.css';

const FORM_CONTROL_TAGS = new Set(['input', 'select', 'textarea']);

function attachFieldIdentity(node, fallbackId, state, extraProps) {
  return Children.map(node, (child, index) => {
    if (!isValidElement(child)) return child;

    if (typeof child.type === 'string' && FORM_CONTROL_TAGS.has(child.type)) {
      const assignedId = child.props.id || (state.count === 0 ? fallbackId : `${fallbackId}-${index + 1}`);
      const assignedName = child.props.name || child.props.id || assignedId;
      state.count += 1;
      if (!state.firstId) state.firstId = assignedId;
      const describedBy = [child.props['aria-describedby'], extraProps.describedBy]
        .filter(Boolean)
        .join(' ') || undefined;
      return cloneElement(child, {
        id: child.props.id || assignedId,
        name: assignedName,
        ...(extraProps.invalid ? { 'aria-invalid': 'true' } : {}),
        ...(describedBy ? { 'aria-describedby': describedBy } : {}),
      });
    }

    if (child.props?.children) {
      const nextChildren = attachFieldIdentity(child.props.children, fallbackId, state, extraProps);
      return nextChildren !== child.props.children
        ? cloneElement(child, undefined, nextChildren)
        : child;
    }

    return child;
  });
}

export function Field({ label, hint, error, charCount, children, className = '', required }) {
  const fallbackId = useId();
  const hintId = hint ? `${fallbackId}-hint` : null;
  const errorId = error ? `${fallbackId}-error` : null;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ');
  const state = { count: 0, firstId: null };
  const enhancedChildren = attachFieldIdentity(children, fallbackId, state, {
    invalid: Boolean(error),
    describedBy,
  });

  const currentLen = charCount?.current ?? 0;
  const minLen = charCount?.min;
  const maxLen = charCount?.max;
  const underMin = typeof minLen === 'number' && currentLen < minLen;

  return (
    <label className={`field-root ${error ? 'field-has-error' : ''} ${className}`} htmlFor={state.firstId || undefined}>
      <span className="field-label">
        {label}
        {required && <span className="field-required" aria-hidden="true">*</span>}
      </span>
      {enhancedChildren}
      {(hint || charCount) && (
        <span className="field-meta-row">
          {hint ? <small id={hintId} className="field-hint">{hint}</small> : <span />}
          {charCount && (
            <small className={`field-char-count ${underMin ? 'is-under-min' : 'is-ready'}`}>
              {currentLen}
              {typeof maxLen === 'number' ? `/${maxLen}` : ''}
              {typeof minLen === 'number' ? ` (tối thiểu ${minLen} ký tự)` : ''}
            </small>
          )}
        </span>
      )}
      {error && (
        <small id={errorId} role="alert" className="field-error">
          {error}
        </small>
      )}
    </label>
  );
}
