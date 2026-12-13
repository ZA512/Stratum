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
  if (board.ownerUserId) return board.ownerUserId;
  const node = await db.node.findUnique({
    where: { id: board.nodeId },
    select: { workspaceId: true, teamId: true, path: true },
  });
  return node && workspaceOwner(db, node);
}
