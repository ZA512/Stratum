import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

// Never infer ownership from membership, a path prefix alone or the creator.
export async function workspaceOwner(
  db: Prisma.TransactionClient,
  node: { workspaceId: string; teamId: string; path: string },
) {
  if (!node.workspaceId) return null;
  const root = await db.board.findUnique({
    where: { id: node.workspaceId },
    select: {
      ownerUserId: true,
      isPersonal: true,
      node: {
        select: { parentId: true, path: true, teamId: true, workspaceId: true },
      },
    },
  });
  if (
    !root?.isPersonal ||
    !root.ownerUserId ||
    root.node.parentId !== null ||
    root.node.teamId !== node.teamId ||
    root.node.workspaceId !== node.workspaceId ||
    !(
      node.path === root.node.path || node.path.startsWith(root.node.path + '/')
    )
  )
    return null;
  return root.ownerUserId;
}

export async function boardOwner(
  db: Prisma.TransactionClient,
  board: {
    nodeId: string;
    ownerUserId: string | null;
  },
) {
  const node = await db.node.findUnique({
    where: { id: board.nodeId },
    select: { workspaceId: true, teamId: true, path: true },
  });
  if (!node) throw new NotFoundException('Tableau introuvable');
  const inherited = await workspaceOwner(db, node);
  if (inherited && board.ownerUserId && inherited !== board.ownerUserId)
    throw new ForbiddenException('Rattachement de tableau incohérent');
  return board.ownerUserId ?? inherited;
}

// A team invitation on a personal workspace is not a grant on the entire tree.
export async function nodeReadAccess(
  db: Prisma.TransactionClient,
  nodeId: string,
  userId: string,
) {
  if (!userId) throw new ForbiddenException();
  const node = await db.node.findUnique({
    where: { id: nodeId },
    select: {
      id: true,
      workspaceId: true,
      path: true,
      teamId: true,
      archivedAt: true,
      team: { select: { isPersonal: true } },
      board: { select: { ownerUserId: true } },
    },
  });
  if (!node) throw new NotFoundException('Carte introuvable');
  const owner = await workspaceOwner(db, node);
  const localOwner = node.board?.ownerUserId;
  if (
    (owner || localOwner) &&
    (!owner || owner === userId) &&
    (!localOwner || localOwner === userId)
  )
    return null;
  if (!owner && !localOwner && !node.team.isPersonal) {
    const membership = await db.membership.findFirst({
      where: { teamId: node.teamId, userId, status: 'ACTIVE' },
    });
    if (membership) return null;
  }
  if (!node.archivedAt) {
    const ids = node.path.split('/').filter(Boolean);
    const placements = await db.sharedNodePlacement.findMany({
      where: {
        userId,
        nodeId: { in: ids },
        node: {
          workspaceId: node.workspaceId,
          teamId: node.teamId,
          archivedAt: null,
        },
      },
      select: {
        nodeId: true,
        columnId: true,
        archivedAt: true,
        column: { select: { boardId: true } },
      },
    });
    const direct = placements.find((p) => p.nodeId === nodeId);
    if (direct) return direct;
    const inherited = placements.find((p) => !p.archivedAt);
    if (inherited) return inherited;
  }
  throw new ForbiddenException('Carte non accessible');
}

export async function boardReadScope(
  db: Prisma.TransactionClient,
  board: {
    id: string;
    nodeId: string;
    ownerUserId: string | null;
    node: { teamId: string };
  },
  userId?: string,
) {
  if (!userId) throw new ForbiddenException();
  const owner = await boardOwner(db, board);
  if (owner === userId) return 'full';
  if (
    !owner &&
    (await db.membership.findFirst({
      where: {
        userId,
        teamId: board.node.teamId,
        status: 'ACTIVE',
        team: { isPersonal: false },
      },
    }))
  )
    return 'full';
  const placed = await db.sharedNodePlacement.findFirst({
    where: {
      userId,
      column: { boardId: board.id },
      node: { archivedAt: null },
    },
  });
  if (placed) return 'placements';
  throw new ForbiddenException('Tableau non accessible');
}
