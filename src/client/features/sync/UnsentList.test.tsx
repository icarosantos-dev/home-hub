import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { db } from '../../lib/db/database';
import { resetLocalDatabase } from '../../test/reset-local-db';
import { UnsentList } from './UnsentList';

describe('UnsentList', () => {
  afterEach(() => resetLocalDatabase());

  it('FIN-08: tells a refused adjustment apart by the balance that was reported, not by its 0 amount', async () => {
    await db.unsent.put({
      id: 'm1',
      table: 'transactions',
      op: 'upsert',
      recordId: 'r1',
      code: 'REFERENCE_NOT_FOUND',
      record: { id: 'r1', kind: 'adjustment', amount_cents: 0, reported_balance_cents: 8_750 },
    } as unknown as Parameters<typeof db.unsent.put>[0]);
    render(<UnsentList />);

    const row = (await screen.findByRole('listitem')).textContent?.replaceAll(/\s/gu, ' ');

    expect(row).toContain('R$ 87,50');
    expect(row).not.toContain('R$ 0,00');
  });

  it('AF-01: tells a refused chore apart by its title', async () => {
    await db.unsent.put({
      id: 'm2',
      table: 'chores',
      op: 'upsert',
      recordId: 'r2',
      code: 'WRITE_FAILED',
      record: { id: 'r2', title: 'Regar as plantas' },
    } as unknown as Parameters<typeof db.unsent.put>[0]);
    render(<UnsentList />);

    expect((await screen.findByRole('listitem')).textContent).toContain('“Regar as plantas”');
  });
});
