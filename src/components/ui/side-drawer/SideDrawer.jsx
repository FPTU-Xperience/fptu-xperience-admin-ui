import './SideDrawer.css';
import { useEffect, useId, useRef } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext.jsx';
import { IconButton } from '../button/Button.jsx';

export function SideDrawer({
  title,
  subtitle,
  badges,
  size = 'lg',
  onClose,
  prevAction,
  nextAction,
  positionLabel,
  headerExtra,
  footer,
  onSubmit,
  className = '',
  children,
}) {
  const { toast, dismissToast } = useWorkspace() || {};
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return undefined;
    if (!dialog.open) dialog.showModal();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      if (dialog.open) dialog.close();
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const bodyAndFooter = (
    <>
      {toast?.type === 'error' && (
        <div role="alert" className="side-drawer-error-toast">
          <p>{toast.message}</p>
          <IconButton icon={X} label="Đóng thông báo lỗi" onClick={dismissToast} />
        </div>
      )}
      <div className="side-drawer-body">{children}</div>
      {footer && <footer className="side-drawer-footer">{footer}</footer>}
    </>
  );

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={`side-drawer-root side-drawer-${size} ${className}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose?.();
      }}
      onClick={(event) => {
        if (event.target === ref.current) {
          const rect = ref.current.getBoundingClientRect();
          if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          ) {
            onClose?.();
          }
        }
      }}
    >
      <div className="side-drawer-shell">
        <header className="side-drawer-header">
          <div className="side-drawer-title-block">
            <div className="side-drawer-title-row">
              <h2 id={titleId} className="side-drawer-title">
                {title}
              </h2>
              {badges}
            </div>
            {subtitle && <p className="side-drawer-subtitle">{subtitle}</p>}
            {headerExtra}
          </div>
          <div className="side-drawer-header-actions">
            {(prevAction || nextAction || positionLabel) && (
              <div className="side-drawer-nav" role="group" aria-label="Điều hướng hồ sơ">
                {prevAction && (
                  <IconButton
                    icon={ChevronLeft}
                    label={prevAction.label || 'Hồ sơ trước'}
                    disabled={prevAction.disabled}
                    onClick={prevAction.onClick}
                  />
                )}
                {positionLabel && <span className="side-drawer-position">{positionLabel}</span>}
                {nextAction && (
                  <IconButton
                    icon={ChevronRight}
                    label={nextAction.label || 'Hồ sơ tiếp theo'}
                    disabled={nextAction.disabled}
                    onClick={nextAction.onClick}
                  />
                )}
              </div>
            )}
            <IconButton icon={X} label="Đóng ngăn chi tiết" onClick={onClose} />
          </div>
        </header>
        {onSubmit ? (
          <form onSubmit={onSubmit} className="side-drawer-form">
            {bodyAndFooter}
          </form>
        ) : (
          <div className="side-drawer-form">{bodyAndFooter}</div>
        )}
      </div>
    </dialog>
  );
}
