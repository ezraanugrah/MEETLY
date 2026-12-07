import { useI18n } from '../i18n/i18n';
import { Icon } from './Icon';

/** Switches between English and Indonesian; the choice is remembered (docs/DESIGN_SYSTEM.md). */
export function LanguageToggle({ onDark = false }: { onDark?: boolean }) {
  const { language, setLanguage, t } = useI18n();
  const next = language === 'en' ? 'id' : 'en';
  return (
    <button
      type="button"
      className={onDark ? 'pill pill--dark' : 'pill'}
      aria-label={language === 'en' ? t('languageToggleToId') : t('languageToggleToEn')}
      onClick={() => setLanguage(next)}
    >
      <Icon name="translate" size={18} />
      <span aria-hidden="true">{language.toUpperCase()}</span>
    </button>
  );
}
