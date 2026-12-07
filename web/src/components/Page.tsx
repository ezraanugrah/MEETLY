import type { ReactNode } from 'react';
import { useI18n } from '../i18n/i18n';
import { Link } from '../router';
import { useSession } from '../session/session';
import { Icon } from './Icon';
import { LanguageToggle } from './LanguageToggle';

export function Logo() {
  const { t } = useI18n();
  return (
    <Link to="/" className="logo">
      <span className="logo__mark">
        <Icon name="videocam" size={22} />
      </span>
      {t('appName')}
    </Link>
  );
}

/** Header (logo, language, sign-out) and a centred column for the page's content. */
export function Page({ children, narrow = false }: { children: ReactNode; narrow?: boolean }) {
  const { t } = useI18n();
  const { state, signOut } = useSession();
  return (
    <div className="page">
      <header className="header">
        <Logo />
        <div className="header__end">
          <LanguageToggle />
          {(state.status === 'user' || state.status === 'guest') && (
            <button type="button" className="pill" onClick={() => void signOut()}>
              <Icon name="logout" size={18} />
              {t('signOut')}
            </button>
          )}
        </div>
      </header>
      <main className={narrow ? 'main main--narrow' : 'main'}>{children}</main>
    </div>
  );
}

export function FullPageMessage({
  title,
  body,
  children,
}: {
  title: string;
  body?: string;
  children?: ReactNode;
}) {
  return (
    <Page narrow>
      <div className="stack center">
        <h1>{title}</h1>
        {body && <p className="subtitle">{body}</p>}
        {children}
      </div>
    </Page>
  );
}
