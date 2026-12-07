import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { joinWaiting, pollPending, problem, user, userSession } from '../../test/fixtures';
import { fakeApi, renderWith } from '../../test/render';
import { App } from '../App';
import { JoinFlow } from '../meeting/JoinFlow';
import { navigate } from '../router';

describe('sign in', () => {
  it('checks the fields before sending', async () => {
    const { api, calls } = fakeApi({});
    navigate('/signin');
    renderWith(<App />, { api });
    await userEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(screen.getAllByText('Required')).toHaveLength(2);
    await userEvent.type(screen.getByLabelText('Email'), 'not-an-email');
    await userEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(screen.getByText('Enter a valid email address')).toBeDefined();
    expect(calls).toHaveLength(0);
  });

  it('shows the API error, then signs in and goes to the next page', async () => {
    const { api, calls } = fakeApi({
      'POST /auth/login': [
        () => ({ status: 401, body: problem(401, 'INVALID_CREDENTIALS') }),
        () => ({ status: 200, body: userSession() }),
      ],
    });
    navigate('/signin?next=%2Fjoin');
    renderWith(<App />, { api });
    await userEvent.type(screen.getByLabelText('Email'), 'ana@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong password');
    await userEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The email or password is incorrect.',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByRole('heading', { name: 'Join a meeting' })).toBeDefined();
    expect(window.location.pathname).toBe('/join');
    expect(calls[0]?.headers['X-Meetly-Client']).toBe('web');
    expect(calls[0]?.body).toMatchObject({ email: 'ana@example.com', deviceLabel: 'Web browser' });
  });

  it('greets a signed-in user and starts an instant meeting', async () => {
    const { api, calls } = fakeApi({
      'POST /meetings': () => ({ status: 201, body: { code: '1234567890' } }),
    });
    renderWith(<App />, { api, state: { status: 'user', user }, language: 'id' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Ana Putri');
    await userEvent.click(screen.getByRole('button', { name: /Rapat Baru/ }));
    await waitFor(() => expect(window.location.pathname).toBe('/j/1234567890'));
    expect(calls[0]?.body).toEqual({ kind: 'instant' });
  });
});

describe('join by ID', () => {
  it('accepts an invite link and refuses a short ID', async () => {
    navigate('/join');
    renderWith(<App />, { api: fakeApi({}).api });
    const field = screen.getByLabelText('Meeting ID or invite link');
    await userEvent.type(field, '12345');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Enter the 10-digit meeting ID or an invite link')).toBeDefined();
    await userEvent.clear(field);
    await userEvent.type(field, 'https://meetly.example/j/123 456 7890');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(window.location.pathname).toBe('/j/1234567890');
  });
});

describe('joining a meeting', () => {
  it('starts a guest session with the name, then waits for the host', async () => {
    const { api, calls } = fakeApi({
      'POST /auth/guest': () => ({
        status: 201,
        body: {
          guest: { id: 'g1', displayName: 'Budi', expiresAt: '2026-12-08T00:00:00.000Z' },
          tokens: userSession().tokens,
        },
      }),
      'POST /meetings/join': () => ({ status: 202, body: joinWaiting }),
      [`GET /join-requests/${joinWaiting.status === 'waiting' ? joinWaiting.joinRequest.id : ''}`]:
        () => ({
          status: 200,
          body: pollPending,
        }),
    });
    renderWith(<JoinFlow code="1234567890" />, { api });
    expect(screen.getByText('Meeting ID 123 456 7890')).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: 'Join now' }));
    expect(screen.getByText('Required')).toBeDefined();

    await userEvent.type(screen.getByLabelText('Your name'), '  Budi ');
    await userEvent.click(screen.getByRole('button', { name: 'Join now' }));
    expect(await screen.findByRole('heading', { name: 'Waiting for the host' })).toBeDefined();
    expect(calls.map((call) => call.route)).toEqual(['POST /auth/guest', 'POST /meetings/join']);
    expect(calls[0]?.body).toEqual({ displayName: 'Budi' });
    expect(calls[1]?.body).toEqual({ code: '1234567890' });
  });

  it('asks for the meeting password when the meeting has one', async () => {
    const { api, calls } = fakeApi({
      'POST /meetings/join': [
        () => ({ status: 401, body: problem(401, 'PASSWORD_REQUIRED') }),
        () => ({ status: 401, body: problem(401, 'PASSWORD_INVALID') }),
        () => ({ status: 202, body: joinWaiting }),
      ],
      [`GET /join-requests/${joinWaiting.status === 'waiting' ? joinWaiting.joinRequest.id : ''}`]:
        () => ({
          status: 200,
          body: pollPending,
        }),
    });
    renderWith(<JoinFlow code="1234567890" />, { api, state: { status: 'user', user } });
    expect(screen.getByText('Joining as Ana Putri')).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: 'Join now' }));
    const password = await screen.findByLabelText('Meeting password');
    await userEvent.type(password, 'nope');
    await userEvent.click(screen.getByRole('button', { name: 'Join now' }));
    expect(await screen.findByText('The meeting password is incorrect.')).toBeDefined();
    await userEvent.clear(password);
    await userEvent.type(password, 'rahasia');
    await userEvent.click(screen.getByRole('button', { name: 'Join now' }));
    await screen.findByRole('heading', { name: 'Waiting for the host' });
    expect(calls.map((call) => call.body)).toEqual([
      { code: '1234567890' },
      { code: '1234567890', password: 'nope' },
      { code: '1234567890', password: 'rahasia' },
    ]);
  });
});
