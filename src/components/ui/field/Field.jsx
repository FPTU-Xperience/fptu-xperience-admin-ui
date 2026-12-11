import { Children, cloneElement, isValidElement, useId } from 'react';
import './Field.css';

const FORM_CONTROL_TAGS = new Set(['input', 'select', 'textarea']);

function attachFieldIdentity(node, fallbackId, state) {
  return Children.map(node, (child, index) => {
    if (!isValidElement(child)) return child;

    if (typeof child.type === 'string' && FORM_CONTROL_TAGS.has(child.type)) {
      const assignedId = child.props.id || (state.count === 0 ? fallbackId : `${fallbackId}-${index + 1}`);
      const assignedName = child.props.name || child.props.id || assignedId;
      state.count += 1;
      if (!state.firstId) state.firstId = assignedId;
      if (child.props.id && child.props.name) return child;
      return cloneElement(child, {
        id: child.props.id || assignedId,
        name: assignedName,
      });
    }

    if (child.props?.children) {
      const nextChildren = attachFieldIdentity(child.props.children, fallbackId, state);
      return nextChildren !== child.props.children
        ? cloneElement(child, undefined, nextChildren)
        : child;
    }

    return child;
  });
}

export function Field({ label, hint, children, className = '', required }) {
  const fallbackId = useId();
  const state = { count: 0, firstId: null };
  const enhancedChildren = attachFieldIdentity(children, fallbackId, state);
  return (
    <label className={`field-root ${className}`} htmlFor={state.firstId || undefined}>
      <span className="field-label">
        {label}
        {required && <span className="field-required" aria-hidden="true">*</span>}
      </span>
      {enhancedChildren}
      {hint && <small className="field-hint">{hint}</small>}
    </label>
  );
}
