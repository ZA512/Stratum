import React from 'react';
import { expect, test, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithProviders } from '@test/test-utils';
import { ColumnPanel } from './ColumnPanel';

test('archives open the selected card once in consultation mode', () => {
  const view = vi.fn(),
    edit = vi.fn();
  renderWithProviders(
    <ColumnPanel
      column={{ id: 'c', name: 'Backlog', behaviorKey: 'BACKLOG' }}
      cards={[]}
      displayOptions={{}}
      viewMode="archived"
      archivedNodes={[
        {
          id: 'a',
          title: 'Dossier clos',
          lastKnownColumnId: 'removed',
          lastKnownBehavior: 'BACKLOG',
        },
      ]}
      onOpenCardView={view}
      onOpenCardEdit={edit}
    />,
  );
  expect(screen.getByText(/Colonne d’origine introuvable/)).toBeTruthy();
  expect(screen.getByText('Archivée sans clôture')).toBeTruthy();
  fireEvent.click(screen.getByText('Dossier clos'));
  expect(view.mock.calls).toEqual([['a']]);
  expect(edit).not.toHaveBeenCalled();
});

import { BoardListView, DEFAULT_LIST_FILTERS } from './BoardListView';
import {
  DEFAULT_SHARED_FILTERS,
  normalizeSharedBoardFilters,
} from '../types/board-filters';
import { countDue, dueSelection, matchesDates } from './due-selection';
import {
  fetchRootBoard,
  fetchNodeBreadcrumb,
} from '@/features/boards/boards-api';

vi.mock('@/features/auth/auth-provider', () => ({
  useAuth: () => ({ accessToken: 'test', user: { id: 'me' } }),
}));
vi.mock('../context/BoardFilterContext', () => ({
  useBoardFilters: () => ({
    filters: { ...DEFAULT_SHARED_FILTERS, productivityPresets: ['OVERDUE'] },
    resetFilters: vi.fn(),
  }),
}));
vi.mock('@/features/boards/boards-api', async (load) => ({
  ...(await load()),
  fetchNodeBreadcrumb: vi.fn(async () => []),
  fetchRootBoard: vi.fn(),
}));

const treeNodes = [-2, -1, 0, null].map((offset, i) => ({
  id: String(i),
  title: 'Title' + i,
  boardId: 'b',
  parentId: 'root',
  boardName: 'Tableau',
  columnId: 'c',
  depth: 0,
  dueAt:
    offset === null
      ? null
      : new Date(
          new Date().setDate(new Date().getDate() + offset),
        ).toISOString(),
  columnBehaviorKey: 'BACKLOG',
  assigneeIds: [],
  assigneeNames: [],
  activities: [],
  commentBodies: [],
}));
const props = {
  rootBoard: {
    id: 'b',
    nodeId: 'root',
    name: 'Tableau',
    treeNodes,
    columns: [],
  },
  displayOptions: {},
  onFiltersChange: vi.fn(),
};
test('badge and list select the same IDs despite saved filters', async () => {
  const now = new Date();
  expect(
    countDue(
      treeNodes,
      Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()),
    ),
  ).toBe(3);
  renderWithProviders(
    <BoardListView
      {...props}
      dueMode
      filters={{
        ...DEFAULT_LIST_FILTERS,
        contextMode: false,
        chips: { ...DEFAULT_LIST_FILTERS.chips, ...dueSelection },
      }}
    />,
  );
  for (const i of [0, 1, 2])
    expect(await screen.findByText('Title' + i)).toBeTruthy();
  expect(screen.queryByText('Title3')).toBeNull();
});
test('failed root remains explicit and retryable', async () => {
  fetchRootBoard.mockRejectedValueOnce(new Error('offline'));
  renderWithProviders(
    <BoardListView
      {...props}
      filters={{ ...DEFAULT_LIST_FILTERS, scope: 'ROOT' }}
    />,
  );
  expect((await screen.findByRole('alert')).textContent).toContain('Réessayer');
  expect(screen.queryByText('Title0')).toBeNull();
});
test('date union, DST, open undated cards and explicit DONE', () => {
  const day = Date.UTC(2026, 2, 30);
  expect(
    matchesDates(
      '2026-03-29T12:00:00',
      'BACKLOG',
      { ...dueSelection, week: true },
      day,
    ),
  ).toBe(true);
  expect(matchesDates(null, 'BACKLOG', DEFAULT_LIST_FILTERS.chips, day)).toBe(
    true,
  );
  expect(matchesDates('2026-03-29T12:00:00', 'DONE', dueSelection, day)).toBe(
    false,
  );
  expect(
    normalizeSharedBoardFilters({ hideDone: true, statusValues: ['DONE'] })
      .hideDone,
  ).toBe(false);
});

test('personal placements never ask for the private parent breadcrumb', async () => {
  fetchNodeBreadcrumb.mockClear();
  renderWithProviders(
    <BoardListView
      {...props}
      rootBoard={{ ...props.rootBoard, placementsOnly: true }}
      dueMode
      filters={{
        ...DEFAULT_LIST_FILTERS,
        contextMode: false,
        chips: { ...DEFAULT_LIST_FILTERS.chips, ...dueSelection },
      }}
    />,
  );
  expect(await screen.findByText('Title0')).toBeTruthy();
  expect(fetchNodeBreadcrumb).not.toHaveBeenCalled();
});
