import { lazy, Suspense } from 'react';
import { FullPageMessage } from './components/Page';
import { useI18n } from './i18n/i18n';
import { navigate, safeNext, useLocation } from './router';
import { RegisterScreen, SignInScreen, WelcomeScreen } from './screens/AuthScreens';
import { HomeScreen, JoinByIdScreen, NotFoundScreen } from './screens/HomeScreens';
import { useSession } from './session/session';

const JOIN_PATH = /^\/j\/([^/]+)\/?$/;

// The meeting pages carry the LiveKit SDK: loaded only when someone opens a meeting.
const JoinFlow = lazy(() =>
  import('./meeting/JoinFlow').then((module) => ({ default: module.JoinFlow })),
);

export function App() {
  const { t } = useI18n();
  const { state } = useSession();
  const { path, search } = useLocation();

  const loading = (
    <FullPageMessage title={t('loading')}>
      <span className="spinner spinner--large" />
    </FullPageMessage>
  );
  if (state.status === 'loading') return loading;

  const join = JOIN_PATH.exec(path);
  if (join?.[1]) {
    return (
      <Suspense fallback={loading}>
        <JoinFlow key={join[1]} code={decodeURIComponent(join[1])} />
      </Suspense>
    );
  }

  switch (path) {
    case '/':
      return state.status === 'user' ? <HomeScreen user={state.user} /> : <WelcomeScreen />;
    case '/signin':
    case '/register':
      if (state.status === 'user') {
        // Already signed in: go where the sign-in would have led.
        queueMicrotask(() => navigate(safeNext(search.get('next')), { replace: true }));
        return null;
      }
      return path === '/signin' ? <SignInScreen /> : <RegisterScreen />;
    case '/join':
      return <JoinByIdScreen />;
    default:
      return <NotFoundScreen />;
  }
}
