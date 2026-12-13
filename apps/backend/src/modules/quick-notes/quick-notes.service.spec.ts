import { Test } from '@nestjs/testing';
import { PrismaService } from '../../prisma/prisma.service';
import { QuickNotesService } from './quick-notes.service';

describe('quick notes retention, no real deletions', () => {
  const original = process.env.QUICK_NOTES_RETENTION_DAYS;
  afterEach(() => {
    jest.restoreAllMocks();
    if (original === undefined) delete process.env.QUICK_NOTES_RETENTION_DAYS;
    else process.env.QUICK_NOTES_RETENTION_DAYS = original;
  });
  it.each([
    ['', 30],
    ['-1', 30],
    ['invalid', 30],
    ['45', 45],
  ])('strictly older for %s', async (config, days) => {
    const remove = jest.fn().mockResolvedValue({ count: 0 });
    const mod = await Test.createTestingModule({
      providers: [
        QuickNotesService,
        {
          provide: PrismaService,
          useValue: { quickNote: { deleteMany: remove } },
        },
      ],
    }).compile();
    process.env.QUICK_NOTES_RETENTION_DAYS = config;
    jest.spyOn(Date, 'now').mockReturnValue(86400000 * 100);
    await mod.get(QuickNotesService).cleanup('me');
    expect(remove).toHaveBeenCalledWith({
      where: {
        userId: 'me',
        treatedAt: { not: null, lt: new Date((100 - days) * 86400000) },
      },
    });
  });
});
