import React from 'react';
import { expect, test, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { QuickNotesDock } from './QuickNotesDock';
import { useQuickNotesStore } from '@/stores/quick-notes';
import * as api from './quick-notes-api';

vi.mock('./quick-notes-api', () => ({
  fetchOpenQuickNotes: vi.fn(),
  listNotes: vi.fn(),
  cleanupQuickNotes: vi.fn(),
  reopenQuickNote: vi.fn(),
  treatQuickNote: vi.fn(),
}));
const session = vi.hoisted(() => ({
  accessToken: 'token',
  user: { id: 'me' },
}));
vi.mock('@/features/auth/auth-provider', () => ({ useAuth: () => session }));
vi.mock('@/components/toast/ToastProvider', () => ({
  useToast: () => ({ error: vi.fn(), success: vi.fn() }),
}));
vi.mock('@/features/users/useAiSettings', () => ({
  useAiSettings: () => ({}),
}));

test('undo last note, recover from error and hide without deleting', async () => {
  const note = { id: 'a', text: 'Question', type: 'NOTE' };
  let open = true;
  api.cleanupQuickNotes.mockResolvedValue({ deleted: 0 });
  api.fetchOpenQuickNotes.mockImplementation(async () => ({
    items: open ? [note] : [],
    count: open ? 1 : 0,
    retentionDays: 45,
  }));
  api.treatQuickNote
    .mockRejectedValueOnce(new Error('offline'))
    .mockImplementation(async () => {
      open = false;
    });
  api.reopenQuickNote.mockImplementation(async () => {
    open = true;
  });
  useQuickNotesStore.getState().showDock();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <QuickNotesDock />
    </QueryClientProvider>,
  );
  await screen.findByText('Question');
  expect(screen.getByText(/45 jours/)).toBeTruthy();
  fireEvent.click(screen.getByLabelText('Marquer traitée'));
  await waitFor(() => expect(api.treatQuickNote).toHaveBeenCalledTimes(1));
  await screen.findByText('Question');
  fireEvent.click(screen.getByLabelText('Marquer traitée'));
  fireEvent.click(await screen.findByText('Annuler le dernier traitement'));
  await screen.findByText('Question');
  fireEvent.click(screen.getByLabelText('Masquer le panneau'));
  expect(api.cleanupQuickNotes).toHaveBeenCalledTimes(1);
  expect(api.reopenQuickNote).toHaveBeenCalledTimes(1);
});

test('a second session never receives cached notes from the first user', async () => {
  const client = new QueryClient();
  const mount = () => (
    <QueryClientProvider client={client}>
      <QuickNotesDock />
    </QueryClientProvider>
  );
  api.cleanupQuickNotes.mockResolvedValue({ deleted: 0 });
  api.fetchOpenQuickNotes
    .mockResolvedValueOnce({
      items: [{ id: 'one', type: 'NOTE', text: 'Note privée' }],
      count: 1,
    })
    .mockResolvedValue({
      items: [{ id: 'two', type: 'NOTE', text: 'Autre note' }],
      count: 1,
    });
  useQuickNotesStore.getState().showDock();
  const panel = render(mount());
  await screen.findByText('Note privée');
  session.user = { id: 'other' };
  try {
    panel.rerender(mount());
    expect(screen.queryByText('Note privée')).toBeNull();
    await screen.findByText('Autre note');
  } finally {
    session.user = { id: 'me' };
  }
});
