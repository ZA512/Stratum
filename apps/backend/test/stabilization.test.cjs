// Run only against an isolated, synthetic database. No application .env or SMTP.
require('reflect-metadata');
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const host = process.env.STRATUM_TEST_SOCKET;
assert.ok(host?.startsWith('/tmp/'), 'Private PostgreSQL test socket required');
const db = new PrismaClient({
  adapter: new PrismaPg({
    host,
    database: 'stratumtest',
    port: 54875,
    user: process.env.USER,
  }),
});
after(() => db.$disconnect());
function service(name, ...deps) {
  const type =
    name
      .split('-')
      .map((x) => x[0].toUpperCase() + x.slice(1))
      .join('') + 'Service';
  const module = name === 'event-log' ? 'activity' : name;
  return new (require('../src/modules/' + module + '/' + name + '.service.ts')[
    type
  ])(db, ...deps);
}
const log = service('event-log');
const activity = service('activity', { get: (_, fallback) => fallback }, log);
const boards = service('boards'),
  dashboards = service('dashboards'),
  notes = service('quick-notes');
const read = (id) => db.node.findUniqueOrThrow({ where: { id } });
const patch = (id, data) => db.node.update({ where: { id }, data });
const board = async (nodeId) =>
  (await db.board.findUniqueOrThrow({ where: { nodeId } })).id;
const date = (days) => new Date(Date.now() + days * 86400000);
async function fixture() {
  const user = (
    await db.user.create({
      data: { email: randomUUID() + '@example.invalid', displayName: 'Test' },
    })
  ).id;
  const { boardId: root, rootNodeId: parent } =
    await service('teams').bootstrapForUser(user);
  const mail = { sendMail: async () => {} };
  const nodes = service('nodes', mail, activity, log);
  nodes.writeMailLog = async () => {};
  const child = async (parentId = parent, title = randomUUID()) => {
    await nodes.createChildNode(parentId, { title }, user);
    return (await db.node.findFirstOrThrow({ where: { parentId, title } })).id;
  };
  const column = async (p, key) =>
    (
      await db.column.findFirstOrThrow({
        where: { boardId: await board(p), behavior: { key } },
      })
    ).id;
  const move = async (p, id, key) =>
    nodes.moveChildNode(p, id, { targetColumnId: await column(p, key) }, user);
  return { nodes, mail, user, root, parent, child, move, column };
}
test('old open domain and snoozed action survive automation', async () => {
  const { nodes, child, user } = await fixture();
  const domain = await child(),
    leaf = await child(domain);
  for (const id of [domain, leaf]) {
    const { metadata } = await read(id);
    metadata.workflow.backlog.lastInteractionAt = date(-61).toISOString();
    metadata.workflow.backlog.hiddenUntil = date(5).toISOString();
    await patch(id, { metadata, dueAt: date(3) });
    await nodes.createNodeComment(id, { body: 'activité récente' }, user);
  }
  await nodes.runWorkflowAutomation(new Date());
  for (const id of [domain, leaf])
    assert.equal((await read(id)).archivedAt, null);
  await assert.rejects(
    nodes.updateNode(domain, { archivedAt: new Date().toISOString() }, user),
    { status: 409 },
  );
});
test('workspace owner and old nested boards, no foreign access', async () => {
  const { nodes, child, user, root, column } = await fixture();
  const a = await child(),
    b = await child(a),
    c = await child(b);
  const id = await board(b);
  assert.equal(
    (await db.board.findUnique({ where: { id } })).ownerUserId,
    user,
  );
  await db.board.update({
    where: { id },
    data: { ownerUserId: null, isPersonal: false },
  });
  await nodes.updateNode(c, { archivedAt: new Date().toISOString() }, user);
  const col = await column(b, 'BACKLOG');
  assert.deepEqual(
    (await boards.listArchivedNodes(id, col, user)).map((x) => x.id),
    [c],
  );
  const other = await fixture();
  await assert.rejects(boards.listArchivedNodes(id, col, other.user), {
    status: 403,
  });
  assert.equal(
    (
      await dashboards.resolveHierarchy(
        await dashboards.loadBoardContext(root, user),
      )
    ).aggregated.length,
    3,
  );
  assert.equal((await dashboards.loadBoardContext(id, user)).ownerUserId, user);
});
test('archived cards free WIP and both restoration paths check capacity', async () => {
  const { nodes, child, user, parent, column, move } = await fixture();
  const col = await column(parent, 'IN_PROGRESS');
  const first = await nodes.createNode(
    { title: 'standard', columnId: col },
    user,
  );
  const next = await child();
  await db.column.update({ where: { id: col }, data: { wipLimit: 1 } });
  await nodes.updateNode(
    first.id,
    { archivedAt: new Date().toISOString() },
    user,
  );
  await move(parent, next, 'IN_PROGRESS');
  await assert.rejects(nodes.restoreNode(first.id, user), { status: 409 });
  await assert.rejects(nodes.updateNode(first.id, { archivedAt: null }, user), {
    status: 409,
  });
  await move(parent, next, 'BACKLOG');
  await nodes.restoreNode(first.id, user);
  assert.equal((await read(first.id)).archivedAt, null);
});
test('extend DONE using actual board and never shorten, no early archive', async () => {
  const { nodes, child, user, parent, root, move } = await fixture();
  const id = await child();
  await move(parent, id, 'DONE');
  const { metadata } = await read(id);
  const completed = metadata.workflow.done.completedAt;
  metadata.workflow.done.archiveScheduledAt = date(2).toISOString();
  await patch(id, { metadata });
  const other = await child();
  await nodes.ensureBoardOnly(other, user);
  await assert.rejects(
    boards.resetBacklogArchiveCounter(await board(other), id, user),
  );
  await boards.resetBacklogArchiveCounter(root, id, user);
  const done = (await read(id)).metadata.workflow.done;
  assert.equal(done.completedAt, completed);
  assert.ok(new Date(done.archiveScheduledAt) > date(29));
  await nodes.runWorkflowAutomation(date(3));
  assert.equal((await read(id)).archivedAt, null);
  await nodes.runWorkflowAutomation(date(31));
  assert.ok((await read(id)).archivedAt);
});
test('manual withdrawal, historical DONE and restoration under closed parent', async () => {
  const { nodes, user, child, parent, move } = await fixture();
  const project = await child(),
    first = await child(project),
    second = await child(project);
  await move(project, first, 'DONE');
  await nodes.updateNode(first, { archivedAt: new Date().toISOString() }, user);
  assert.equal((await read(project)).progress, 50);
  await nodes.updateNode(
    second,
    { archivedAt: new Date().toISOString() },
    user,
  );
  assert.equal((await read(project)).progress, 100);
  await move(parent, project, 'DONE');
  await assert.rejects(nodes.updateNode(second, { archivedAt: null }, user), {
    status: 409,
  });
});
test('inactive DONE policy protects cards even with a stale deadline', async () => {
  const { nodes, parent, child, move, column } = await fixture();
  const id = await child();
  await move(parent, id, 'DONE');
  await db.column.update({
    where: { id: await column(parent, 'DONE') },
    data: { settings: { done: { archiveAfterDays: 0 } } },
  });
  await nodes.runWorkflowAutomation(date(32));
  assert.equal((await read(id)).archivedAt, null);
});
test('guest can see and restore only a personal placement, not the source archive', async () => {
  const { root, parent, user, child, column, nodes } = await fixture();
  const guest = await fixture();
  const mine = await child(),
    hidden = await child();
  const col = await column(parent, 'BACKLOG');
  await nodes.updateNode(
    hidden,
    { archivedAt: new Date().toISOString() },
    user,
  );
  const placement = await db.sharedNodePlacement.create({
    data: {
      nodeId: mine,
      columnId: col,
      userId: guest.user,
      archivedAt: new Date(),
    },
  });
  assert.deepEqual(
    (await boards.listArchivedNodes(root, col, guest.user)).map((x) => x.id),
    [mine],
  );
  await nodes.updateNode(mine, { archivedAt: null }, guest.user);
  await patch(parent, { title: 'Chemin confidentiel' });
  const guestView = await boards.getBoardWithNodes(root, guest.user);
  assert.equal(
    JSON.stringify(guestView).includes('Chemin confidentiel'),
    false,
  );
  assert.equal(guestView.placementsOnly, true);
  assert.equal((await boards.getBoard(root, guest.user)).name, guestView.name);
  await assert.rejects(nodes.getBreadcrumb(parent, guest.user), {
    status: 403,
  });
  assert.equal((await read(mine)).archivedAt, null);
  assert.deepEqual(
    (await boards.getBoardWithNodes(root, guest.user)).treeNodes.map(
      (n) => n.id,
    ),
    [mine],
  );
  await db.sharedNodePlacement.delete({ where: { id: placement.id } });
  await assert.rejects(boards.listArchivedNodes(root, col, guest.user), {
    status: 403,
  });
  await assert.rejects(boards.getBoardWithNodes(root, guest.user), {
    status: 403,
  });
  await assert.rejects(boards.getBoard(root, guest.user), { status: 403 });
});
test('concurrent ticks, identical save, failure and retry only for rejected recipients', async () => {
  const { nodes, user, mail, parent, move, child } = await fixture();
  const id = await child();
  await move(parent, id, 'BLOCKED');
  await nodes.updateNode(
    id,
    {
      blockedReminderEmails: ['ok@example.invalid', 'fail@example.invalid'],
      blockedReminderIntervalDays: 3,
    },
    user,
  );
  await patch(id, { blockedSince: date(-4) });
  const sent = [];
  mail.sendMail = async ({ to }) => {
    sent.push(to[0].email);
    return to[0].email.startsWith('fail') ? 'skipped' : 'accepted';
  };
  const t = new Date();
  const second = service('nodes', mail, activity, log);
  second.writeMailLog = async () => {};
  await Promise.all([
    nodes.runWorkflowAutomation(t),
    second.runWorkflowAutomation(t),
  ]);
  assert.equal(sent.length, 2);
  assert.equal((await read(id)).blockedReminderLastSentAt, null);
  assert.equal((await read(id)).blockedReminderDelivery.status, 'failed');
  mail.sendMail = async ({ to }) => {
    sent.push(to[0].email);
    return 'accepted';
  };
  await nodes.runWorkflowAutomation(date(1));
  assert.equal(sent.length, 3);
  assert.equal(sent[2], 'fail@example.invalid');
  const success = (await read(id)).blockedReminderLastSentAt;
  assert.ok(success);
  await nodes.updateNode(id, { blockedReminderIntervalDays: 3 }, user);
  assert.deepEqual((await read(id)).blockedReminderLastSentAt, success);
  await nodes.runWorkflowAutomation(date(2));
  assert.equal(sent.length, 3);
  await nodes.updateNode(id, { isBlockResolved: true }, user);
  await nodes.runWorkflowAutomation(date(8));
  assert.equal(sent.length, 3);
});
test('an uncertain outcome is visible and never automatically replayed', async () => {
  const { nodes, user, mail, parent, move, child } = await fixture();
  const id = await child();
  await move(parent, id, 'BLOCKED');
  await nodes.updateNode(
    id,
    {
      blockedReminderEmails: ['lost@example.invalid'],
      blockedReminderIntervalDays: 2,
    },
    user,
  );
  await patch(id, { blockedSince: date(-3) });
  let calls = 0;
  mail.sendMail = async () => {
    calls++;
    throw new Error('test timeout');
  };
  await nodes.runWorkflowAutomation(new Date());
  await nodes.runWorkflowAutomation(date(4));
  assert.equal(
    (await nodes.getNodeDetail(id, user)).blockedReminderStatus,
    'unknown',
  );
  assert.equal((await read(id)).blockedReminderLastSentAt, null);
  assert.equal(calls, 1);
});
test('badge and RACI share the same personal tree', async () => {
  const { child, root, user } = await fixture();
  const p = await child(),
    id = await child(p);
  for (const offset of [-2, -1, 0])
    await patch(await child(p), { dueAt: date(offset) });
  await db.nodeAssignment.create({
    data: { nodeId: id, userId: user, role: 'A' },
  });
  const tree = (await boards.getBoardWithNodes(root, user)).treeNodes;
  assert.deepEqual(tree.find((node) => node.id === id).assigneeIds, []);
  assert.equal((await boards.getDueSummary(root, user)).total, 3);
});
test('treated note can be reopened once by owner even after eight days', async () => {
  const { user } = await fixture(),
    other = await fixture();
  const note = await notes.create(user, { type: 'DONE', text: 'Fait' });
  await notes.treat(user, note.id);
  await db.quickNote.update({
    where: { id: note.id },
    data: { treatedAt: date(-8) },
  });
  assert.equal((await notes.listOpen(user)).count, 0);
  assert.equal((await notes.listOpen(user, true)).items[0].id, note.id);
  assert.equal((await notes.listOpen(other.user, true)).count, 0);
  await assert.rejects(notes.reopen(other.user, note.id), { status: 404 });
  await notes.reopen(user, note.id);
  await assert.rejects(notes.reopen(user, note.id), { status: 404 });
  assert.equal((await notes.listOpen(user)).items[0].text, 'Fait');
});
test('report reads every match across tied timestamps and limits sources to the workspace', async () => {
  const { user, root, child, nodes } = await fixture(),
    guest = await fixture();
  const p = await child(),
    id = await child(p);
  await nodes.createNodeComment(id, { body: 'livrable validé' }, user);
  const boardId = await board(p);
  const base = {
    workspaceId: root,
    boardId,
    nodeId: id,
    actorType: 'USER',
    actorId: user,
    source: 'API',
    eventType: 'COMMENT_ADDED',
    entityType: 'node',
    entityId: id,
  };
  const createdAt = date(-1);
  await db.eventLog.createMany({
    data: Array.from({ length: 2002 }, (_, i) => ({
      ...base,
      createdAt: i === 0 ? date(-2) : createdAt,
      payload: { change: { body: i === 0 ? 'motrare' : 'normal' } },
    })),
  });
  const report = (options = {}) =>
    activity.getBoardReport(root, user, {
      eventTypes: ['COMMENT_ADDED'],
      scope: 'subtree',
      limit: 500,
      ...options,
    });
  assert.equal((await report({ scope: 'board' })).summary.totalEvents, 0);
  const match = await report({ query: 'motrare' });
  assert.equal(match.summary.totalEvents, 1);
  assert.equal(match.items[0].nodeId, id);
  let cursor,
    ids = [];
  do {
    const page = await report({ cursor });
    assert.equal(page.summary.totalEvents, 2003);
    assert.equal(page.summary.commentsAdded, 2003);
    ids.push(...page.items.map((e) => e.id));
    cursor = page.nextCursor;
    assert.ok(ids.length <= 2003);
  } while (cursor);
  assert.equal(new Set(ids).size, 2003);
  assert.equal(
    (
      await report({
        from: createdAt.toISOString(),
        to: createdAt.toISOString(),
      })
    ).summary.totalEvents,
    2001,
  );
  await assert.rejects(report({ from: '2026-03-31', to: '2026-03-02' }), {
    status: 400,
  });
  await assert.rejects(report({ from: '2026-02-31' }), { status: 400 });
  await assert.rejects(report({ cursor: 'invalid' }), { status: 400 });
  await assert.rejects(activity.getBoardReport(root, guest.user, {}), {
    status: 403,
  });
  await db.board.update({
    where: { id: boardId },
    data: { ownerUserId: guest.user },
  });
  assert.equal((await report()).summary.totalEvents, 0);
});
test('child creation and checkbox transitions each have one canonical event', async () => {
  const { nodes, user, root, child } = await fixture();
  const p = await child(),
    id = await child(p);
  await nodes.toggleChildDone(p, id, user);
  await nodes.toggleChildDone(p, id, user);
  await nodes.toggleChildDone(p, id, user);
  const result = await activity.getBoardReport(root, user, {
    scope: 'subtree',
  });
  const events = result.items.filter((e) => e.nodeId === id);
  assert.equal(events.filter((e) => e.eventType === 'NODE_CREATED').length, 1);
  assert.equal(events.filter((e) => e.eventType === 'NODE_MOVED').length, 3);
});
test('direct card reads require personal access, inherited sharing or legacy membership', async () => {
  const { nodes, user, parent, child, column, root } = await fixture(),
    other = await fixture();
  const p = await child(),
    id = await child(p);
  const col = await column(parent, 'BACKLOG');
  await assert.rejects(nodes.getNode(id, other.user), { status: 403 });
  await assert.rejects(nodes.getNodeDetail(id, other.user), { status: 403 });
  await assert.rejects(nodes.getNodeSummary(id, other.user), { status: 403 });
  await assert.rejects(activity.getNodeActivity(id, other.user), {
    status: 403,
  });
  assert.equal((await nodes.getNode(id, user)).id, id);
  const placement = await db.sharedNodePlacement.create({
    data: {
      nodeId: p,
      userId: other.user,
      columnId: col,
      archivedAt: new Date(),
    },
  });
  assert.ok((await nodes.getNodeDetail(p, other.user)).archivedAt);
  assert.equal((await nodes.getNodeDetail(p, user)).archivedAt, null);
  await nodes.updateNode(p, { archivedAt: null }, other.user);
  assert.equal((await nodes.getNodeDetail(id, other.user)).id, id);
  await nodes.updateNode(id, { archivedAt: new Date().toISOString() }, user);
  await assert.rejects(nodes.getNodeDetail(id, other.user), { status: 403 });
  await db.sharedNodePlacement.delete({ where: { id: placement.id } });
  await assert.rejects(nodes.getNodeDetail(p, other.user), { status: 403 });
  await db.board.update({
    where: { id: root },
    data: { isPersonal: false, ownerUserId: null },
  });
  await db.team.update({
    where: { id: (await read(p)).teamId },
    data: { isPersonal: false },
  });
  await db.board.update({
    where: { nodeId: p },
    data: { isPersonal: false, ownerUserId: null },
  });
  assert.equal((await nodes.getNodeDetail(p, user)).id, p);
  await assert.rejects(nodes.getNodeDetail(p, other.user), { status: 403 });
});
test('checkbox enforces WIP and archive transitions are counted once', async () => {
  const { nodes, user, parent, child, column, root } = await fixture();
  const a = await child(),
    b = await child();
  await db.column.update({
    where: { id: await column(parent, 'DONE') },
    data: { wipLimit: 1 },
  });
  await nodes.toggleChildDone(parent, a, user);
  await assert.rejects(nodes.toggleChildDone(parent, b, user), { status: 409 });
  await nodes.updateNode(a, { archivedAt: new Date().toISOString() }, user);
  await nodes.restoreNode(a, user);
  const report = await activity.getBoardReport(root, user, {});
  assert.equal(report.summary.cardsArchived, 1);
  assert.equal(report.summary.cardsRestored, 1);
});
test('Nest card and report HTTP routes enforce the current session', async () => {
  const { Test } = require('@nestjs/testing');
  const { JwtService } = require('@nestjs/jwt');
  const { Strategy, ExtractJwt } = require('passport-jwt');
  const passport = require('passport');
  const request = require('supertest');
  const {
    NodesController,
  } = require('../src/modules/nodes/nodes.controller.ts');
  const {
    ActivityController,
  } = require('../src/modules/activity/activity.controller.ts');
  const { nodes, user, child, root } = await fixture(),
    other = await fixture();
  const id = await child();
  const secret = randomUUID();
  const jwt = new JwtService({ secret });
  passport.use(
    'jwt',
    new Strategy(
      {
        secretOrKey: secret,
        jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      },
      (payload, done) => done(null, { id: payload.sub }),
    ),
  );
  const mod = await Test.createTestingModule({
    controllers: [NodesController, ActivityController],
    providers: [
      { provide: nodes.constructor, useValue: nodes },
      { provide: activity.constructor, useValue: activity },
    ],
  }).compile();
  const app = mod.createNestApplication({ logger: false });
  try {
    await app.init();
    const http = request(app.getHttpServer());
    for (const url of [
      '/nodes/' + id,
      '/nodes/' + id + '/detail',
      '/nodes/' + id + '/summary',
      '/activity/nodes/' + id,
      '/activity/boards/' + root + '/report',
    ]) {
      await http.get(url).expect(401);
      await http
        .get(url)
        .auth(jwt.sign({ sub: other.user }), { type: 'bearer' })
        .expect(403);
      await http
        .get(url)
        .auth(jwt.sign({ sub: user }), { type: 'bearer' })
        .expect(200);
    }
    const targetColumnId = (await read(id)).columnId;
    await patch(id, { archivedAt: new Date(), columnId: null, metadata: {} });
    const restore = () => http.post('/nodes/' + id + '/restore');
    await restore().send({ targetColumnId }).expect(401);
    await restore()
      .auth(jwt.sign({ sub: other.user }), { type: 'bearer' })
      .send({ targetColumnId })
      .expect(403);
    await restore()
      .auth(jwt.sign({ sub: user }), { type: 'bearer' })
      .send({})
      .expect(400);
    await restore()
      .auth(jwt.sign({ sub: user }), { type: 'bearer' })
      .send({ targetColumnId })
      .expect(201);
    assert.equal((await read(id)).columnId, targetColumnId);
  } finally {
    await app.close();
    passport.unuse('jwt');
  }
});
test('legacy detached archive stays discoverable and needs an explicit same-board destination', async () => {
  const { nodes, user, parent, root, child, column } = await fixture();
  const p = await child(),
    id = await child();
  await child(p);
  const col = await column(parent, 'BACKLOG');
  await patch(id, {
    columnId: null,
    archivedAt: new Date(),
    metadata: { workflow: { backlog: { lastKnownColumnId: 'removed' } } },
  });
  const detail = await nodes.getNodeDetail(id, user);
  assert.ok(detail.restoreColumns.some((c) => c.id === col));
  assert.equal(
    (await boards.listArchivedNodes(root, col, user)).filter((n) => n.id === id)
      .length,
    1,
  );
  assert.equal(
    (await boards.getBoardWithNodes(root, user)).columns.find(
      (c) => c.id === col,
    ).badges.archived,
    1,
  );
  assert.equal(
    (await boards.listArchivedNodes(root, await column(parent, 'DONE'), user))
      .length,
    0,
  );
  await assert.rejects(nodes.restoreNode(id, user), { status: 400 });
  await assert.rejects(nodes.restoreNode(id, user, await column(p, 'BACKLOG')));
  assert.ok((await read(id)).archivedAt);
  await db.column.update({ where: { id: col }, data: { wipLimit: 1 } });
  await assert.rejects(nodes.restoreNode(id, user, col), { status: 409 });
  await db.column.update({ where: { id: col }, data: { wipLimit: 2 } });
  await nodes.restoreNode(id, user, col);
  assert.equal((await read(id)).columnId, col);
  assert.equal((await read(id)).archivedAt, null);
});
