import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useI18n } from '../i18n/i18n';
import { Icon } from './Icon';
import type { IconName } from './icons';

type Variant = 'primary' | 'secondary' | 'text' | 'danger';

export function Button({
  variant = 'primary',
  icon,
  loading = false,
  block = false,
  small = false,
  children,
  disabled,
  type = 'button',
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  icon?: IconName;
  loading?: boolean;
  block?: boolean;
  small?: boolean;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const classes = [
    'button',
    `button--${variant}`,
    block && 'button--block',
    small && 'button--small',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? (
        <span className="spinner" role="status" aria-label={t('loading')} />
      ) : (
        icon && <Icon name={icon} size={20} />
      )}
      {children}
    </button>
  );
}
