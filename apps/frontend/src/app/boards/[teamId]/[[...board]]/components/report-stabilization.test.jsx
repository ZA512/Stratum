import React from 'react';
import { expect, test, vi } from 'vitest';
import { renderWithProviders } from '@test/test-utils';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import {
  BoardReportView,
  reportBounds,
  getPresetRange,
  createDefaultReportFilters,
} from './BoardReportView';
import { fetchBoardActivityReport } from '@/features/activity/activity-api';

vi.mock('@/features/auth/auth-provider', () => ({
  useAuth: () => ({ accessToken: 'token' }),
}));
vi.mock('@/features/activity/activity-api', () => ({
  fetchBoardActivityReport: vi.fn(),
}));

test('rolling 24 hours and local calendar boundaries in Europe/Paris', () => {
  const now = new Date('2026-03-30T00:15:00');
  const settings = createDefaultReportFilters();
  const day = reportBounds({ ...settings, preset: '24h' }, now);
  expect(Date.parse(day.to) - Date.parse(day.from)).toBe(86400000);
  expect(getPresetRange('previous-week', now)).toEqual({
    from: '2026-03-23',
    to: '2026-03-29',
  });
  const limits = reportBounds({
    ...settings,
    preset: 'custom',
    from: '2026-03-29',
    to: '2026-03-29',
  });
  expect(new Date(limits.from).getHours()).toBe(0);
  expect(new Date(limits.to).getHours()).toBe(23);
  const duration =
    86400000 +
    (new Date(limits.to).getTimezoneOffset() -
      new Date(limits.from).getTimezoneOffset()) *
      60000;
  expect(Date.parse(limits.to) - Date.parse(limits.from) + 1).toBe(duration);
  expect(() =>
    reportBounds({ ...settings, preset: 'custom', from: '2026-02-31' }),
  ).toThrow();
  expect(getPresetRange('previous-month', new Date(2026, 0, 1))).toEqual({
    from: '2025-12-01',
    to: '2025-12-31',
  });
});
test('pagination, filtered total and direct link for a child card', async () => {
  const open = vi.fn();
  const page = {
    from: '2026-02-01',
    to: '2026-02-02',
    summary: { totalEvents: 2 },
    items: [
      {
        id: 'one',
        nodeId: 'child',
        boardId: 'sub',
        boardName: 'Sub',
        nodeTitle: 'Draft',
        createdAt: '2026-02-01T10:00:00Z',
        eventType: 'NODE_CREATED',
        sourceAvailable: true,
      },
    ],
  };
  fetchBoardActivityReport
    .mockResolvedValueOnce({ ...page, nextCursor: 'one' })
    .mockResolvedValue({ ...page, nextCursor: null });
  renderWithProviders(
    <BoardReportView
      boardId="root"
      boardName="Racine"
      filters={createDefaultReportFilters()}
      onOpenTask={open}
      onOpenBoard={vi.fn()}
    />,
  );
  await screen.findByText(/1 affichés sur 2/);
  fireEvent.click(
    screen.getAllByRole('button', { name: /Open card|Ouvrir la carte/ })[0],
  );
  expect(open).toHaveBeenCalledWith('child');
  fireEvent.click(screen.getByText('Suivante'));
  await waitFor(() =>
    expect(fetchBoardActivityReport.mock.calls[1][2].cursor).toBe('one'),
  );
  expect(await screen.findByText(/page 2/)).toBeTruthy();
  fireEvent.click(screen.getByText('Précédente'));
  expect(await screen.findByText(/page 1/)).toBeTruthy();
});
