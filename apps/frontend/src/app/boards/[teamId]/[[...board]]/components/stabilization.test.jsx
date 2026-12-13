import React from 'react';
import { expect, test, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithProviders } from '@test/test-utils';
import { ColumnPanel } from './ColumnPanel';

test('archives open the selected card once in consultation mode', () => {
  const view = vi.fn(), edit = vi.fn();
  renderWithProviders(<ColumnPanel column={{id:'c',name:'Backlog',behaviorKey:'BACKLOG'}}
    cards={[]} displayOptions={{}} viewMode="archived" archivedNodes={[{id:'a',title:'Dossier clos'}]}
    onOpenCardView={view} onOpenCardEdit={edit} />);
  fireEvent.click(screen.getByText('Dossier clos'));
  expect(view.mock.calls).toEqual([['a']]);
  expect(edit).not.toHaveBeenCalled();
});
