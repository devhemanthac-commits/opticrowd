import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  Info,
  Loader2,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';

/* ── Button (52dp primary CTA, 48dp secondary) ────────────────────── */
interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'inverse';
  size?: 'lg' | 'md' | 'sm';
  fullWidth?: boolean;
  loading?: boolean;
  icon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'lg',
  fullWidth = false,
  loading = false,
  icon,
  children,
  className = '',
  disabled,
  ...props
}) => {
  const sizeCls =
    size === 'lg'
      ? 'min-h-[52px] px-5 text-[15px] font-semibold'
      : size === 'md'
        ? 'min-h-[48px] px-4 text-[14px] font-semibold'
        : 'min-h-[44px] px-3.5 text-[13px] font-semibold';

  const variantStyle: Record<string, React.CSSProperties> = {
    primary: {
      background: 'var(--cta-bg)',
      color: 'var(--cta-text)',
      border: '1px solid transparent',
      boxShadow: 'var(--shadow-card)',
    },
    secondary: {
      background: 'var(--primary-soft)',
      color: 'var(--primary-ink)',
      border: '1px solid transparent',
    },
    outline: {
      background: 'var(--surface)',
      color: 'var(--text)',
      border: '1px solid var(--border-strong)',
    },
    ghost: {
      background: 'transparent',
      color: 'var(--text-secondary)',
      border: '1px solid transparent',
    },
    danger: {
      background: 'var(--error)',
      color: '#FFFFFF',
      border: '1px solid transparent',
    },
    inverse: {
      background: '#FFFFFF',
      color: '#0B0E14',
      border: '1px solid rgba(255,255,255,0.35)',
      boxShadow: '0 8px 24px rgba(0,0,0,0.28)',
    },
  };

  return (
    <button
      {...props}
      disabled={disabled || loading}
      style={variantStyle[variant]}
      className={`inline-flex items-center justify-center gap-2 rounded-full transition-all duration-150 active:scale-[0.98] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${sizeCls} ${
        fullWidth ? 'w-full' : ''
      } ${className}`}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : icon}
      <span>{children}</span>
    </button>
  );
};

/* ── StatusBadge ──────────────────────────────────────────────────── */
export type BadgeTone = 'neutral' | 'primary' | 'success' | 'caution' | 'error' | 'info';

export const StatusBadge: React.FC<{
  label: string;
  tone?: BadgeTone;
  dot?: boolean;
  className?: string;
}> = ({ label, tone = 'neutral', dot = false, className = '' }) => {
  const styles: Record<BadgeTone, React.CSSProperties> = {
    neutral: {
      background: 'var(--surface-muted)',
      color: 'var(--text-secondary)',
      border: '1px solid var(--border)',
    },
    primary: {
      background: 'var(--primary-soft)',
      color: 'var(--primary-ink)',
      border: '1px solid transparent',
    },
    success: {
      background: 'var(--success-soft)',
      color: 'var(--success-ink)',
      border: '1px solid transparent',
    },
    caution: {
      background: 'var(--caution-soft)',
      color: 'var(--caution-ink)',
      border: '1px solid transparent',
    },
    error: {
      background: 'var(--error-soft)',
      color: 'var(--error-ink)',
      border: '1px solid transparent',
    },
    info: {
      background: 'var(--info-soft)',
      color: 'var(--info-ink)',
      border: '1px solid transparent',
    },
  };

  return (
    <span
      style={styles[tone]}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-semibold leading-none whitespace-nowrap ${className}`}
    >
      {dot && (
        <span
          className="w-1.5 h-1.5 rounded-full shrink-0"
          style={{ backgroundColor: 'currentColor' }}
        />
      )}
      {label}
    </span>
  );
};

/* ── Banner ───────────────────────────────────────────────────────── */
export const Banner: React.FC<{
  tone?: 'info' | 'caution' | 'error' | 'success';
  title?: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
}> = ({ tone = 'info', title, message, actionLabel, onAction, compact = false }) => {
  const toneMap = {
    info: { bg: 'var(--info-soft)', ink: 'var(--info-ink)', Icon: Info },
    caution: { bg: 'var(--caution-soft)', ink: 'var(--caution-ink)', Icon: AlertTriangle },
    error: { bg: 'var(--error-soft)', ink: 'var(--error-ink)', Icon: ShieldAlert },
    success: { bg: 'var(--success-soft)', ink: 'var(--success-ink)', Icon: CheckCircle2 },
  }[tone];

  const Icon = toneMap.Icon;

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      style={{
        borderInlineStart: `3px solid ${toneMap.ink}`,
        color: toneMap.ink,
      }}
      className={`flex items-start gap-2.5 ps-3.5 ${compact ? 'py-1.5' : 'py-2.5'}`}
    >
      <Icon className="w-4 h-4 mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        {title && <p className="text-[13px] font-bold leading-snug mb-0.5">{title}</p>}
        <p className="text-[13px] leading-snug font-medium">{message}</p>
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="mt-1.5 text-[13px] font-bold underline underline-offset-2 cursor-pointer"
          >
            {actionLabel}
          </button>
        )}
      </div>
    </div>
  );
};

/* ── SearchBar ────────────────────────────────────────────────────── */
export const SearchBar: React.FC<{
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  ariaLabel?: string;
}> = ({ value, onChange, placeholder, ariaLabel }) => (
  <div
    className="flex items-center gap-2.5 min-h-[48px] px-0.5"
    style={{
      borderBottom: '1.5px solid var(--border-strong)',
    }}
  >
    <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={ariaLabel ?? placeholder}
      className="w-full bg-transparent outline-none text-[15px] placeholder:opacity-70"
      style={{ color: 'var(--text)' }}
    />
    {value && (
      <button
        type="button"
        onClick={() => onChange('')}
        aria-label="Clear search"
        className="w-8 h-8 flex items-center justify-center rounded-full cursor-pointer"
        style={{ color: 'var(--text-secondary)' }}
      >
        <X className="w-4 h-4" />
      </button>
    )}
  </div>
);

/* ── FilterChips ──────────────────────────────────────────────────── */
export function FilterChips<T extends string>({
  options,
  selected,
  onSelect,
  ariaLabel = 'Filter options',
}: {
  options: { id: T; label: string; count?: number }[];
  selected: T;
  onSelect: (id: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5"
    >
      {options.map((opt) => {
        const active = opt.id === selected;
        return (
          <button
            key={opt.id}
            role="tab"
            aria-selected={active}
            type="button"
            onClick={() => onSelect(opt.id)}
            style={
              active
                ? {
                    color: 'var(--primary-ink)',
                    borderBottom: '2px solid var(--primary)',
                    background: 'transparent',
                  }
                : {
                    color: 'var(--text-muted)',
                    borderBottom: '2px solid transparent',
                    background: 'transparent',
                  }
            }
            className="min-h-[38px] px-1 text-[13px] font-bold whitespace-nowrap transition-colors cursor-pointer shrink-0 flex items-center gap-1.5"
          >
            <span>{opt.label}</span>
            {typeof opt.count === 'number' && (
              <span
                className="text-[11px] font-bold px-1.5 py-0.5 rounded-full"
                style={{
                  background: active ? 'rgba(255,255,255,0.2)' : 'var(--surface-muted)',
                }}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ── SegmentedControl ─────────────────────────────────────────────── */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel = 'Sections',
}: {
  options: { id: T; label: string; badge?: number }[];
  value: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex items-center gap-6 overflow-x-auto no-scrollbar"
      style={{
        borderBottom: '1px solid var(--border)',
      }}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            role="tab"
            aria-selected={active}
            type="button"
            onClick={() => onChange(opt.id)}
            style={{
              color: active ? 'var(--text)' : 'var(--text-muted)',
              borderBottom: active ? '2.5px solid var(--primary)' : '2.5px solid transparent',
            }}
            className="min-h-[46px] pb-2 -mb-px font-display text-[15px] font-bold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>{opt.label}</span>
            {typeof opt.badge === 'number' && opt.badge > 0 && (
              <span
                className="text-[11px] font-bold tabular-nums"
                style={{
                  color: active ? 'var(--primary-ink)' : 'var(--text-muted)',
                }}
              >
                ({opt.badge})
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ── LoadingSkeleton ──────────────────────────────────────────────── */
export const LoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 3 }) => (
  <div className="divide-y" style={{ borderColor: 'var(--border)' }} aria-busy="true" aria-label="Loading content">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="py-4 space-y-2.5">
        <div className="oc-skeleton h-4 w-2/3" />
        <div className="oc-skeleton h-3 w-full" />
        <div className="oc-skeleton h-3 w-1/2" />
      </div>
    ))}
  </div>
);

/* ── EmptyState ───────────────────────────────────────────────────── */
export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ icon, title, description, actionLabel, onAction }) => (
  <div
    className="flex flex-col items-start py-8"
    style={{ borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}
  >
    <div className="mb-3" style={{ color: 'var(--primary-ink)' }}>
      {icon}
    </div>
    <h3 className="font-display text-[20px] font-bold mb-1" style={{ color: 'var(--text)' }}>
      {title}
    </h3>
    <p className="text-[14px] leading-relaxed mb-4 max-w-[360px]" style={{ color: 'var(--text-secondary)' }}>
      {description}
    </p>
    {actionLabel && onAction && (
      <Button variant="secondary" size="md" onClick={onAction}>
        {actionLabel}
      </Button>
    )}
  </div>
);

/* ── ErrorState ───────────────────────────────────────────────────── */
export const ErrorState: React.FC<{
  title: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}> = ({ title, message, onRetry, retryLabel = 'Retry' }) => (
  <div
    role="alert"
    className="py-5 ps-4 flex flex-col items-start"
    style={{ borderInlineStart: '3px solid var(--error)', color: 'var(--error-ink)' }}
  >
    <ShieldAlert className="w-6 h-6 mb-2" />
    <h3 className="font-display text-[18px] font-bold mb-1">{title}</h3>
    <p className="text-[13px] mb-4 max-w-[320px]">{message}</p>
    {onRetry && (
      <Button variant="danger" size="md" onClick={onRetry}>
        {retryLabel}
      </Button>
    )}
  </div>
);

/* ── SettingsToggle ───────────────────────────────────────────────── */
export const SettingsToggle: React.FC<{
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  icon?: React.ReactNode;
}> = ({ label, description, checked, onChange, icon }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="w-full flex items-center justify-between gap-3 py-3 min-h-[52px] text-start cursor-pointer"
  >
    <div className="flex items-start gap-3 min-w-0">
      {icon && (
        <span className="mt-0.5 shrink-0" style={{ color: 'var(--text-secondary)' }}>
          {icon}
        </span>
      )}
      <div className="min-w-0">
        <p className="text-[15px] font-semibold leading-snug" style={{ color: 'var(--text)' }}>
          {label}
        </p>
        {description && (
          <p className="text-[13px] leading-snug mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            {description}
          </p>
        )}
      </div>
    </div>
    <span
      className="relative inline-flex h-7 w-12 shrink-0 rounded-full transition-colors duration-150"
      style={{
        background: checked ? 'var(--primary)' : 'var(--border-strong)',
      }}
    >
      <span
        className="absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform duration-150"
        style={{
          transform: checked ? 'translateX(24px)' : 'translateX(4px)',
          left: 0,
        }}
      />
    </span>
  </button>
);

/* ── BackButton (persistent top-left) ─────────────────────────────── */
export const BackButton: React.FC<{ onClick: () => void; label?: string }> = ({
  onClick,
  label = 'Back',
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    className="min-w-[44px] min-h-[44px] -ms-2 px-2 rounded-full flex items-center gap-1 cursor-pointer transition-colors"
    style={{ color: 'var(--text)' }}
  >
    <ChevronLeft className="w-5 h-5 rtl:rotate-180" />
    <span className="text-[14px] font-semibold sr-only sm:not-sr-only">{label}</span>
  </button>
);

/* ── ConfirmationSheet / PermissionSheet ──────────────────────────── */
export const ModalSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, icon, children }) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-6"
      style={{ background: 'var(--backdrop)' }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="oc-sheet-in w-full md:max-w-[520px] max-h-[88dvh] overflow-y-auto oc-scroll rounded-t-[24px] md:rounded-[24px] p-5 pb-7 md:pb-5"
        style={{
          background: 'var(--surface-elevated)',
          border: '1px solid var(--border)',
          color: 'var(--text)',
          boxShadow: 'var(--shadow-elevated)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full mx-auto mb-4" style={{ background: 'var(--border-strong)' }} />
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-start gap-3">
            {icon && (
              <div
                className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
                style={{ background: 'var(--primary-soft)', color: 'var(--primary-ink)' }}
              >
                {icon}
              </div>
            )}
            <div>
              <h2 className="text-[19px] font-bold leading-tight">{title}</h2>
              {subtitle && (
                <p className="text-[13px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer shrink-0"
            style={{ background: 'var(--surface-muted)', color: 'var(--text-secondary)' }}
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

/* ── PermissionSheet wrapper ──────────────────────────────────────── */
export const PermissionSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  explanation: string;
  icon: React.ReactNode;
  allowLabel: string;
  fallbackLabel: string;
  onAllow: () => void;
  onFallback: () => void;
}> = ({
  open,
  onClose,
  title,
  explanation,
  icon,
  allowLabel,
  fallbackLabel,
  onAllow,
  onFallback,
}) => (
  <ModalSheet open={open} onClose={onClose} title={title} icon={icon}>
    <p className="text-[14px] leading-relaxed mb-4" style={{ color: 'var(--text-secondary)' }}>
      {explanation}
    </p>
    <div
      className="rounded-[14px] p-3 mb-5 text-[12px] leading-snug"
      style={{ background: 'var(--surface-muted)', color: 'var(--text-secondary)' }}
    >
      Privacy note: camera & motion sensors are used locally only during setup and paused during
      active playback. You can always use manual fallback.
    </div>
    <div className="space-y-2.5">
      <Button fullWidth onClick={onAllow}>
        {allowLabel}
      </Button>
      <Button fullWidth variant="outline" onClick={onFallback}>
        {fallbackLabel}
      </Button>
    </div>
  </ModalSheet>
);

/* ── AccessibleExitButton (Active Show Mode) ──────────────────────── */
export const AccessibleExitButton: React.FC<{
  onClick: () => void;
  label?: string;
}> = ({ onClick, label = 'Exit Show' }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    className="min-h-[48px] px-4 rounded-full flex items-center gap-2 text-[14px] font-bold cursor-pointer transition-transform active:scale-95"
    style={{
      background: 'rgba(9, 19, 43, 0.78)',
      color: '#FFFFFF',
      border: '1.5px solid rgba(255,255,255,0.45)',
      backdropFilter: 'blur(8px)',
    }}
  >
    <X className="w-4 h-4" />
    <span>{label}</span>
  </button>
);

/* ── Snackbar ─────────────────────────────────────────────────────── */
export const Snackbar: React.FC<{
  message: string;
  tone?: 'default' | 'success' | 'caution' | 'error';
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
  hasBottomNav?: boolean;
}> = ({ message, tone = 'default', actionLabel, onAction, onDismiss, hasBottomNav = true }) => {
  const accent =
    tone === 'success'
      ? '#3CDCA8'
      : tone === 'caution'
        ? '#FBBF49'
        : tone === 'error'
          ? '#FF6A7D'
          : '#FF8A6B';

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        bottom: hasBottomNav ? 'calc(var(--nav-height) + 12px + var(--safe-bottom))' : '20px',
        insetInline: 0,
        marginInline: 'auto',
        width: 'min(calc(100% - 32px), 480px)',
        background: '#1B131D',
        color: '#FCF6F2',
        border: '1px solid rgba(255,236,224,0.18)',
        boxShadow: 'var(--shadow-elevated)',
      }}
      className="oc-sheet-in fixed z-40 rounded-[14px] px-3.5 py-3 flex items-center gap-2.5"
    >
      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: accent }} />
      <p className="min-w-0 text-[13px] font-medium flex-1 leading-snug [overflow-wrap:anywhere]">{message}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={() => {
            onAction();
            onDismiss();
          }}
          className="text-[13px] font-bold px-2 py-1 rounded-lg cursor-pointer shrink-0"
          style={{ color: accent }}
        >
          {actionLabel}
        </button>
      )}
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="w-8 h-8 flex items-center justify-center rounded-full opacity-75 hover:opacity-100 cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
