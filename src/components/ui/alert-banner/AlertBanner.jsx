import './AlertBanner.css';
import { AlertCircle, CheckCircle2, Info, TriangleAlert } from 'lucide-react';
import { Button } from '../button/Button.jsx';

const ICONS = {
  error: AlertCircle,
  warning: TriangleAlert,
  info: Info,
  success: CheckCircle2,
};

export function AlertBanner({
  variant = 'error',
  title,
  children,
  onRetry,
  retryLabel = 'Thử lại',
  action,
  className = '',
}) {
  const Icon = ICONS[variant] || AlertCircle;
  const role = variant === 'error' || variant === 'warning' ? 'alert' : 'status';

  return (
    <div role={role} className={`alert-banner alert-banner-${variant} ${className}`}>
      <Icon size={18} className="alert-banner-icon" aria-hidden="true" />
      <div className="alert-banner-body">
        {title && <strong className="alert-banner-title">{title}</strong>}
        <div className="alert-banner-message">{children}</div>
      </div>
      {(onRetry || action) && (
        <div className="alert-banner-actions">
          {onRetry && (
            <Button type="button" onClick={onRetry}>
              {retryLabel}
            </Button>
          )}
          {action}
        </div>
      )}
    </div>
  );
}
