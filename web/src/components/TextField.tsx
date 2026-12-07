import { type InputHTMLAttributes, useId, useState } from 'react';
import { useI18n } from '../i18n/i18n';
import { Icon } from './Icon';

export function TextField({
  label,
  helper,
  error,
  type = 'text',
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> & {
  label: string;
  helper?: string | undefined;
  error?: string | undefined;
}) {
  const { t } = useI18n();
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const isPassword = type === 'password';
  const described = error ? `${id}-error` : helper ? `${id}-helper` : undefined;
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <div className="field__control">
        <input
          id={id}
          className="field__input"
          type={isPassword && revealed ? 'text' : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={described}
          {...rest}
        />
        {isPassword && (
          <button
            type="button"
            className="field__reveal"
            aria-label={revealed ? t('hidePassword') : t('showPassword')}
            aria-pressed={revealed}
            onClick={() => setRevealed((value) => !value)}
          >
            <Icon name="visibility" size={20} />
          </button>
        )}
      </div>
      {error ? (
        <span className="field__error" id={`${id}-error`}>
          {error}
        </span>
      ) : (
        helper && (
          <span className="small" id={`${id}-helper`}>
            {helper}
          </span>
        )
      )}
    </div>
  );
}
