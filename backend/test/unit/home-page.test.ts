import { describe, expect, it } from 'vitest';
import { pickLanguage, renderHomePage } from '../../src/modules/home/home.page.js';

describe('pickLanguage', () => {
  it('uses ?lang= when given', () => {
    expect(pickLanguage('id-ID,id;q=0.9', 'en')).toBe('en');
    expect(pickLanguage('en-US', 'id')).toBe('id');
  });

  it('follows Accept-Language by quality, then order', () => {
    expect(pickLanguage('id-ID,id;q=0.9,en-US;q=0.8', undefined)).toBe('id');
    expect(pickLanguage('en-US,en;q=0.9,id;q=0.8', undefined)).toBe('en');
    expect(pickLanguage('fr-FR,id;q=0.7,en;q=0.5', undefined)).toBe('id');
    expect(pickLanguage('en;q=0.4,id;q=0.6', undefined)).toBe('id');
  });

  it('falls back to English', () => {
    expect(pickLanguage(undefined, undefined)).toBe('en');
    expect(pickLanguage('fr,de;q=0.8', undefined)).toBe('en');
    expect(pickLanguage('id;q=0', undefined)).toBe('en');
    expect(pickLanguage('*', undefined)).toBe('en');
  });
});

describe('renderHomePage', () => {
  it('renders English with a connected database', () => {
    const html = renderHomePage({ lang: 'en', database: 'ok', livekit: 'not_configured' });
    expect(html).toMatch(/^<!doctype html>/);
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('Server online');
    expect(html).toContain('<dd class="ok">Connected</dd>');
    expect(html).toContain('href="/?lang=id"');
    // Language button: translate icon + current language code, switches to the other one.
    expect(html).toMatch(
      /<a class="lang" href="\/\?lang=id"[^>]*aria-label="[^"]+">.*<\/svg>EN<\/a>/,
    );
    expect(html).toContain('https://github.com/ezraanugrah/MEETLY');
  });

  it('renders Indonesian and shows an unreachable database', () => {
    const html = renderHomePage({ lang: 'id', database: 'error', livekit: 'not_configured' });
    expect(html).toContain('<html lang="id">');
    expect(html).toContain('Server aktif');
    expect(html).toContain('<dd class="bad">Tidak terjangkau</dd>');
    expect(html).toMatch(/<a class="lang" href="\/\?lang=en"[^>]*>.*<\/svg>ID<\/a>/);
  });

  it('shows the video server as connected, unreachable or not set up', () => {
    expect(renderHomePage({ lang: 'en', database: 'ok', livekit: 'ok' })).toContain(
      '<dt>Video server (LiveKit)</dt><dd class="ok">Connected</dd>',
    );
    expect(renderHomePage({ lang: 'en', database: 'ok', livekit: 'error' })).toContain(
      '<dt>Video server (LiveKit)</dt><dd class="bad">Not reachable</dd>',
    );
    expect(renderHomePage({ lang: 'id', database: 'ok', livekit: 'not_configured' })).toContain(
      '<dt>Server video (LiveKit)</dt><dd>Belum disiapkan</dd>',
    );
  });

  it('loads nothing from other sites (no scripts, fonts or images)', () => {
    const html = renderHomePage({ lang: 'en', database: 'ok', livekit: 'ok' });
    expect(html).not.toMatch(/<script|<link|<img|@import|url\(/i);
  });
});
