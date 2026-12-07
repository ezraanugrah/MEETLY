import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { LanguageToggle } from '../components/LanguageToggle';
import { en } from './en';
import { format, I18nProvider, initialLanguage, useI18n } from './i18n';
import { id } from './id';

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('texts', () => {
  it('have the same keys in English and Indonesian', () => {
    expect(Object.keys(id).sort()).toEqual(Object.keys(en).sort());
  });

  it('use the same placeholders in both languages, and none is empty', () => {
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(placeholders(id[key]), key).toEqual(placeholders(en[key]));
      expect(en[key].trim(), key).not.toBe('');
      expect(id[key].trim(), key).not.toBe('');
    }
  });
});

describe('format', () => {
  it('fills placeholders and leaves unknown ones', () => {
    expect(format('Hi {name}, {count} left {x}', { name: 'Ana', count: 2 })).toBe(
      'Hi Ana, 2 left {x}',
    );
  });
});

describe('initialLanguage', () => {
  const storage = (value: string | null) => ({ getItem: () => value });

  it('uses the saved choice first', () => {
    expect(initialLanguage(storage('id'), ['en-US'])).toBe('id');
    expect(initialLanguage(storage('en'), ['id-ID'])).toBe('en');
  });

  it('else follows the browser: Indonesian for id, English otherwise', () => {
    expect(initialLanguage(storage(null), ['id-ID', 'en'])).toBe('id');
    expect(initialLanguage(storage(null), ['id'])).toBe('id');
    expect(initialLanguage(storage(null), ['en-GB'])).toBe('en');
    expect(initialLanguage(storage('fr'), [])).toBe('en');
  });

  it('works when storage throws (blocked cookies)', () => {
    const blocked = {
      getItem: () => {
        throw new Error('SecurityError');
      },
    };
    expect(initialLanguage(blocked, ['id-ID'])).toBe('id');
  });
});

function Greeting() {
  const { t } = useI18n();
  return <p>{t('welcomeTitle')}</p>;
}

describe('LanguageToggle', () => {
  it('switches the texts and remembers the choice', async () => {
    render(
      <I18nProvider language="en">
        <LanguageToggle />
        <Greeting />
      </I18nProvider>,
    );
    expect(screen.getByText('Welcome to Meetly')).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: en.languageToggleToId }));
    expect(screen.getByText('Selamat datang di Meetly')).toBeDefined();
    expect(localStorage.getItem('meetly.language')).toBe('id');
    expect(document.documentElement.lang).toBe('id');
    expect(screen.getByRole('button', { name: id.languageToggleToEn })).toBeDefined();
  });
});
