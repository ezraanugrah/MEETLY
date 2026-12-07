import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { en, type MessageKey, type Messages } from './en';
import { id } from './id';

export type Language = 'en' | 'id';

export const MESSAGES: Record<Language, Messages> = { en, id };

const STORAGE_KEY = 'meetly.language';

/** The saved choice, else Indonesian when the browser prefers it, else English. */
export function initialLanguage(
  storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage,
  preferred: readonly string[] = globalThis.navigator?.languages ?? [],
): Language {
  const saved = safely(() => storage?.getItem(STORAGE_KEY));
  if (saved === 'en' || saved === 'id') return saved;
  const first = preferred[0]?.toLowerCase() ?? '';
  return first === 'id' || first.startsWith('id-') || first === 'in' ? 'id' : 'en';
}

/** `{name}` placeholders replaced by `values.name`; unknown placeholders stay as they are. */
export function format(template: string, values: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

export type Translate = (key: MessageKey, values?: Record<string, string | number>) => string;

interface I18n {
  language: Language;
  setLanguage: (language: Language) => void;
  t: Translate;
}

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({
  children,
  language: fixed,
}: {
  children: ReactNode;
  /** Tests pass a language; the app reads the saved or preferred one. */
  language?: Language;
}) {
  const [language, setLanguageState] = useState<Language>(() => fixed ?? initialLanguage());

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback((next: Language) => {
    setLanguageState(next);
    safely(() => localStorage.setItem(STORAGE_KEY, next));
  }, []);

  const value = useMemo<I18n>(
    () => ({
      language,
      setLanguage,
      t: (key, values) => format(MESSAGES[language][key], values),
    }),
    [language, setLanguage],
  );
  return <I18nContext value={value}>{children}</I18nContext>;
}

export function useI18n(): I18n {
  const context = useContext(I18nContext);
  if (!context) throw new Error('useI18n outside I18nProvider');
  return context;
}

/** Storage can throw (private mode, blocked cookies): the app works without it. */
function safely<T>(action: () => T): T | undefined {
  try {
    return action();
  } catch {
    return undefined;
  }
}
