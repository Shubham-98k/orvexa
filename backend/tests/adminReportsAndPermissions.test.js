import assert from 'node:assert/strict';
import pg from 'pg';

process.env.DATABASE_URL ||= 'postgres://test:test@localhost:5432/orvexa_test';

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const MOD_ID = '11111111-1111-4111-8111-111111111112';
const MEMBER_ID = '11111111-1111-4111-8111-111111111113';
const CIRCLE_ID = '22222222-2222-4222-8222-222222222221';

// In-memory state backing pg.Pool for deterministic behavioral controller tests
const state = {
  users: [
    {
      id: ADMIN_ID,
      username: 'admin_user',
      displayName: 'Admin User',
      email: 'admin@orvexa.dev',
      platformRole: 'admin',
      accountStatus: 'active',
      followersCount: 10,
      followingCount: 5,
      createdAt: '2026-12-01T10:00:00Z',
    },
    {
      id: MOD_ID,
      username: 'mod_user',
      displayName: 'Mod User',
      email: 'mod@orvexa.dev',
      platformRole: 'moderator',
      accountStatus: 'active',
      followersCount: 4,
      followingCount: 2,
      createdAt: '2026-12-02T10:00:00Z',
    },
    {
      id: MEMBER_ID,
      username: 'member_user',
      displayName: 'Member User',
      email: 'member@orvexa.dev',
      platformRole: 'user',
      accountStatus: 'active',
      followersCount: 1,
      followingCount: 1,
      createdAt: '2026-12-03T10:00:00Z',
    },
  ],
  reports: Array.from({ length: 12 }, (_, idx) => ({
    id: `33333333-3333-4333-8333-${String(idx + 1).padStart(12, '0')}`,
    reporterId: MEMBER_ID,
    reporterName: 'Member User',
    targetType: 'post',
    targetId: `44444444-4444-4444-8444-${String(idx + 1).padStart(12, '0')}`,
    circleId: null,
    reason: `Test report #${idx + 1}`,
    details: '',
    status: idx === 11 ? 'dismissed' : 'pending',
    actionTaken: '',
    moderatorId: null,
    createdAt: new Date(Date.UTC(2026, 11, 12 - idx)).toISOString(),
    updatedAt: new Date(Date.UTC(2026, 11, 12 - idx)).toISOString(),
  })),
  circleReports: [
    {
      id: '55555555-5555-4555-8555-555555555551',
      reporterId: MEMBER_ID,
      targetType: 'post',
      targetId: '66666666-6666-4666-8666-666666666661',
      circleId: CIRCLE_ID,
      reason: 'Circle spam',
      details: '',
      status: 'pending',
      actionTaken: '',
      moderatorId: null,
      createdAt: '2026-12-10T10:00:00Z',
      updatedAt: '2026-12-10T10:00:00Z',
    },
  ],
  auditLogs: [],
  circleActions: [],
};
const moderationHistoryReports = [
  {
    recordId: '77777777-7777-4777-8777-777777777771',
    targetType: 'post',
    targetId: '88888888-8888-4888-8888-888888888881',
    reporterId: ADMIN_ID,
    reporterName: 'Admin User',
    reason: 'Reported content',
    outcome: 'actioned',
    timestamp: '2026-12-20T10:00:00Z',
    contentAuthorId: MEMBER_ID,
  },
  {
  recordId: '77777777-7777-4777-8777-777777777772',
  targetType: 'post',
  targetId: '88888888-8888-4888-8888-888888888882',
  reporterId: MEMBER_ID,
  reporterName: 'Member User',
  reason: 'Reported another account',
  outcome: 'pending',
  timestamp: '2026-12-21T10:00:00Z',
  contentAuthorId: MOD_ID,
},
];
const moderationHistoryAuditLogs = [
  {
    recordId: '99999999-9999-4999-8999-999999999991',
    eventType: 'post_removed',
    targetType: 'post',
    targetId: '88888888-8888-4888-8888-888888888881',
    staffActorId: MOD_ID,
    staffActorName: 'Mod User',
    reason: 'Policy violation',
    timestamp: '2026-12-20T11:00:00Z',
    contentAuthorId: MEMBER_ID,
  },
  {
    recordId: '99999999-9999-4999-8999-999999999992',
    eventType: 'appeal_accepted',
    targetType: 'content_appeal',
    targetId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    staffActorId: ADMIN_ID,
    staffActorName: 'Admin User',
    reason: 'Appeal accepted',
    timestamp: '2026-12-20T12:00:00Z',
    contentAuthorId: MEMBER_ID,
    appealOutcome: 'accepted',
  },
];

const handleSql = async (sql, params = []) => {
  const s = sql.replace(/\s+/g, ' ').trim();
  if (s === 'BEGIN' || s === 'COMMIT' || s === 'ROLLBACK') return { rows: [] };
    // Account moderation history test queries
  if (s === 'SELECT id FROM users WHERE id = $1') {
    const user = state.users.find((u) => u.id === params[0]);
    return { rows: user ? [{ id: user.id }] : [] };
  }
if (s.includes('AS "contentAuthorId"') && s.includes('FROM reports r')) {
  return {
    rows: moderationHistoryReports.filter(
      (report) =>
        report.targetType === 'user'
          ? report.targetId === params[0]
          : report.contentAuthorId === params[0]
    ),
  };
}

if (s.includes('FROM audit_logs a')) {
  return { rows: moderationHistoryAuditLogs };
}
  // getAdminOverview counts
  if (s.includes('AS users') && s.includes('AS "pendingReports"')) {
    return {
      rows: [
        {
          users: state.users.length,
          posts: 5,
          discussions: 3,
          knowledge: 2,
          circles: 1,
          pendingReports: state.reports.filter((r) => r.status === 'pending').length,
        },
      ],
    };
  }
  // getAdminOverview analytics daily
  if (s.includes('WITH days AS')) {
    return {
      rows: [
        { date: '2026-12-23', users: 1, posts: 2, discussions: 1, knowledge: 0, total: 3 },
      ],
    };
  }
  // getAdminOverview recentAudit
  if (s.startsWith('SELECT id::text AS "id", actor_id::text AS "actorId"')) {
    return { rows: state.auditLogs.slice(0, 10) };
  }

  // getAdminReports count & list
  if (s.startsWith('SELECT COUNT(*)::int AS total FROM reports r WHERE r.circle_id IS NULL')) {
    const status = params[0];
    const filtered = status ? state.reports.filter((r) => r.status === status) : state.reports;
    return { rows: [{ total: filtered.length }] };
  }
  if (s.includes('FROM reports r JOIN users u ON u.id = r.reporter_id WHERE r.circle_id IS NULL')) {
    if (s.includes('LIMIT 10')) {
      return { rows: state.reports.slice(0, 10) };
    }
    const [status, limit, offset] = params;
    const filtered = status ? state.reports.filter((r) => r.status === status) : state.reports;
    return { rows: filtered.slice(offset, offset + limit) };
  }

  // getAdminUsers count & list
  if (s.startsWith('SELECT COUNT(*)::int AS total FROM users WHERE')) {
    const [q, role, status] = params;
    const filtered = state.users.filter((u) => {
      if (q && !`${u.username} ${u.displayName} ${u.email}`.toLowerCase().includes(q.toLowerCase())) {
        return false;
      }
      if (role && u.platformRole !== role) return false;
      if (status && u.accountStatus !== status) return false;
      return true;
    });
    return { rows: [{ total: filtered.length }] };
  }
  if (s.includes('FROM users WHERE') && s.includes('ORDER BY created_at DESC LIMIT')) {
    const [q, role, status, limit, offset] = params;
    const filtered = state.users.filter((u) => {
      if (q && !`${u.username} ${u.displayName} ${u.email}`.toLowerCase().includes(q.toLowerCase())) {
        return false;
      }
      if (role && u.platformRole !== role) return false;
      if (status && u.accountStatus !== status) return false;
      return true;
    });
    return { rows: filtered.slice(offset, offset + limit) };
  }

  // updateUserRole transaction queries
  if (s.startsWith('SELECT id::text AS id, username, platform_role AS "previousRole" FROM users WHERE id = $1 FOR UPDATE')) {
    const u = state.users.find((item) => item.id === params[0]);
    return { rows: u ? [{ id: u.id, username: u.username, previousRole: u.platformRole }] : [] };
  }
  if (s.startsWith('UPDATE users SET platform_role = $2')) {
    const u = state.users.find((item) => item.id === params[0]);
    if (!u) return { rows: [] };
    u.platformRole = params[1];
    return { rows: [{ id: u.id, username: u.username, platformRole: u.platformRole }] };
  }
  if (s.startsWith('UPDATE users SET account_status = $2')) {
    const u = state.users.find((item) => item.id === params[0]);
    if (!u) return { rows: [] };
    u.accountStatus = params[1];
    return { rows: [{ id: u.id, username: u.username, accountStatus: u.accountStatus }] };
  }

  // audit_logs insert
  if (s.startsWith('INSERT INTO audit_logs')) {
    const isRoleUpdateSql = s.includes(", 'admin', $3, 'user', $4");
    state.auditLogs.unshift({
      id: `audit-${state.auditLogs.length + 1}`,
      actorId: params[0],
      actorName: params[1],
      actorRole: isRoleUpdateSql ? 'admin' : params[2],
      action: isRoleUpdateSql ? params[2] : params[3],
      targetType: isRoleUpdateSql ? 'user' : params[4],
      targetId: isRoleUpdateSql ? params[3] : params[5],
      reason: isRoleUpdateSql ? params[4] : params[6],
      createdAt: new Date().toISOString(),
    });
    return { rows: [] };
  }

  // updateReport SELECT FOR UPDATE / UPDATE
  if (s.includes('FROM reports WHERE id = $1 FOR UPDATE')) {
    const r = state.reports.find((item) => item.id === params[0]);
    return { rows: r ? [r] : [] };
  }
  if (s.includes('FROM reports WHERE id = $1 AND circle_id = $2 FOR UPDATE')) {
    const r = state.circleReports.find((item) => item.id === params[0] && item.circleId === params[1]);
    return { rows: r ? [r] : [] };
  }
  if (s.startsWith('UPDATE reports SET status = $2')) {
    const all = [...state.reports, ...state.circleReports];
    const r = all.find((item) => item.id === params[0]);
    if (!r) return { rows: [] };
    r.status = params[1];
    r.actionTaken = params[2];
    r.moderatorId = params[3];
    r.updatedAt = new Date().toISOString();
    return { rows: [r] };
  }

  // Circle helpers for resolveCircleReport
  if (s.includes('FROM circles c')) {
    return {
      rows: [{ id: CIRCLE_ID, name: 'Test Circle', slug: 'test-circle', ownerId: ADMIN_ID, visibility: 'public', status: 'active' }],
    };
  }
  if (s.startsWith('INSERT INTO circle_moderation_actions')) {
    const entry = { id: `ca-${state.circleActions.length + 1}`, circleId: params[0], action: params[5], reason: params[6] };
    state.circleActions.unshift(entry);
    return { rows: [entry] };
  }

  return { rows: [] };
};

pg.Pool.prototype.query = function (text, params) {
  return handleSql(text, params);
};
pg.Pool.prototype.connect = async function () {
  return {
    query: (text, params) => handleSql(text, params),
    release: () => {},
  };
};

const {
  getAdminOverview,
  getAdminReports,
  getAdminUsers,
  updateReport,
  updateUserRole,
  updateUserStatus,
} = await import('../src/controllers/adminController.js');
const { resolveCircleReport } = await import('../src/controllers/circleCommunityController.js');
const { getAccountModerationHistory } = await import('../src/controllers/moderationHistoryController.js');
const mockRes = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    this.body = payload;
    return this;
  },
});

const nextErr = (err) => {
  throw err;
};

const run = async () => {
  const adminUser = { id: ADMIN_ID, username: 'admin_user', displayName: 'Admin User', platformRole: 'admin', role: 'admin' };
  const modUser = { id: MOD_ID, username: 'mod_user', displayName: 'Mod User', platformRole: 'moderator', role: 'moderator' };
  const memberUser = { id: MEMBER_ID, username: 'member_user', displayName: 'Member User', platformRole: 'user', role: 'user' };

  // 1. Admin promotes member to moderator
  {
    const res = mockRes();
    await updateUserRole({ user: adminUser, params: { userId: MEMBER_ID }, body: { role: 'moderator' } }, res, nextErr);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.user.platformRole, 'moderator');
    assert.equal(state.auditLogs[0].action, 'appoint_moderator');
  }

  // 2. Admin removes moderator
  {
    const res = mockRes();
    await updateUserRole({ user: adminUser, params: { userId: MEMBER_ID }, body: { role: 'user' } }, res, nextErr);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.user.platformRole, 'user');
    assert.equal(state.auditLogs[0].action, 'remove_moderator');
  }

  // 3. Moderator can access dashboard data
  {
    const ov = mockRes();
    await getAdminOverview({ user: modUser, query: {} }, ov, nextErr);
    assert.equal(ov.statusCode, 200);
    assert.ok(Array.isArray(ov.body.analytics?.daily));

    const rep = mockRes();
    await getAdminReports({ user: modUser, query: { page: '1', limit: '10' } }, rep, nextErr);
    assert.equal(rep.statusCode, 200);

    const usr = mockRes();
    await getAdminUsers({ user: modUser, query: { page: '1', limit: '20' } }, usr, nextErr);
    assert.equal(usr.statusCode, 200);
  }

  // 4. Moderator can resolve a global report
  const targetReportId = state.reports[0].id;
  {
    const res = mockRes();
    await updateReport(
      { user: modUser, params: { reportId: targetReportId }, body: { status: 'dismissed', actionTaken: 'No violation' } },
      res,
      nextErr
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.report.status, 'dismissed');
  }

  // 5. Two moderators cannot resolve the same report twice (409 + no second audit entry)
  {
    const auditCountBefore = state.auditLogs.length;
    const res = mockRes();
    await updateReport(
      { user: adminUser, params: { reportId: targetReportId }, body: { status: 'in_review' } },
      res,
      nextErr
    );
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, 'REPORT_ALREADY_DECIDED');
    assert.equal(state.auditLogs.length, auditCountBefore);
  }

  // 5b. Same 409 final-decision rule for Circle reports
  {
    const cReportId = state.circleReports[0].id;
    const first = mockRes();
    await resolveCircleReport(
      { user: adminUser, params: { circleId: CIRCLE_ID, reportId: cReportId }, body: { status: 'dismissed', actionTaken: 'Reviewed' } },
      first,
      nextErr
    );
    assert.equal(first.statusCode, 200);

    const actionsBefore = state.circleActions.length;
    const second = mockRes();
    await resolveCircleReport(
      { user: adminUser, params: { circleId: CIRCLE_ID, reportId: cReportId }, body: { status: 'in_review' } },
      second,
      nextErr
    );
    assert.equal(second.statusCode, 409);
    assert.equal(second.body.code, 'REPORT_ALREADY_DECIDED');
    assert.equal(state.circleActions.length, actionsBefore);
  }

  // 6. Moderator cannot change another user's role
  {
    const res = mockRes();
    await updateUserRole({ user: modUser, params: { userId: MEMBER_ID }, body: { role: 'admin' } }, res, nextErr);
    assert.equal(res.statusCode, 403);
  }

  // 7. Moderator cannot suspend an account
  {
    const res = mockRes();
    await updateUserStatus({ user: modUser, params: { userId: MEMBER_ID }, body: { status: 'suspended' } }, res, nextErr);
    assert.equal(res.statusCode, 403);
  }

  // 8. Regular members cannot access admin APIs
  for (const handler of [getAdminOverview, getAdminUsers, getAdminReports, updateReport, updateUserRole, updateUserStatus]) {
    const res = mockRes();
    await handler(
      { user: memberUser, query: {}, params: { reportId: state.reports[1].id, userId: MEMBER_ID }, body: { status: 'dismissed', role: 'admin' } },
      res,
      nextErr
    );
    assert.equal(res.statusCode, 403, `Expected 403 for member on ${handler.name}`);
  }

  // 9. Demoted moderators lose moderation access
  {
    const demoteRes = mockRes();
    await updateUserRole({ user: adminUser, params: { userId: MOD_ID }, body: { role: 'user' } }, demoteRes, nextErr);
    assert.equal(demoteRes.statusCode, 200);

    const demotedMod = { ...modUser, platformRole: 'user', role: 'user' };
    const r1 = mockRes();
    await getAdminOverview({ user: demotedMod, query: {} }, r1, nextErr);
    assert.equal(r1.statusCode, 403);

    const r2 = mockRes();
    await getAdminReports({ user: demotedMod, query: {} }, r2, nextErr);
    assert.equal(r2.statusCode, 403);

    const r3 = mockRes();
    await updateReport({ user: demotedMod, params: { reportId: state.reports[1].id }, body: { status: 'dismissed' } }, r3, nextErr);
    assert.equal(r3.statusCode, 403);
  }

  // 10. Report pagination (12 reports = 10 + 2) and status filtering
  {
    const page1 = mockRes();
    await getAdminReports({ user: adminUser, query: { page: '1', limit: '10' } }, page1, nextErr);
    assert.equal(page1.statusCode, 200);
    assert.equal(page1.body.reports.length, 10);
    assert.equal(page1.body.total, 12);
    assert.equal(page1.body.totalPages, 2);

    const page2 = mockRes();
    await getAdminReports({ user: adminUser, query: { page: '2', limit: '10' } }, page2, nextErr);
    assert.equal(page2.statusCode, 200);
    assert.equal(page2.body.reports.length, 2);

    const dismissedOnly = mockRes();
    await getAdminReports({ user: adminUser, query: { status: 'dismissed', page: '1', limit: '10' } }, dismissedOnly, nextErr);
    assert.equal(dismissedOnly.statusCode, 200);
    assert.ok(dismissedOnly.body.reports.every((r) => r.status === 'dismissed'));
    assert.equal(dismissedOnly.body.total, 2);
  }
    // 11. Staff can access account moderation history
  {
    const res = mockRes();

    await getAccountModerationHistory(
      { user: adminUser, params: { userId: MEMBER_ID } },
      res,
      nextErr
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.userId, MEMBER_ID);
    assert.equal(res.body.events.length, 3);
assert.equal(res.body.events[0].eventType, 'report_submitted');
assert.equal(res.body.events[0].reporterId, ADMIN_ID);
assert.equal(res.body.events[0].contentAuthorId, MEMBER_ID);
assert.equal(
  res.body.events.some((event) => event.reporterId === MEMBER_ID),
  false
);
assert.equal(res.body.events[1].eventType, 'post_removed');
assert.equal(res.body.events[1].staffActorId, MOD_ID);
assert.equal(res.body.events[1].contentAuthorId, MEMBER_ID);
assert.equal(res.body.events[2].eventType, 'appeal_accepted');
assert.equal(res.body.events[2].outcome, 'accepted');
assert.equal(res.body.events[2].contentAuthorId, MEMBER_ID);
  }

  // 12. Members cannot access account moderation history
  {
    const res = mockRes();

    await getAccountModerationHistory(
      { user: memberUser, params: { userId: MEMBER_ID } },
      res,
      nextErr
    );

    assert.equal(res.statusCode, 403);
  }

  // 13. Invalid account IDs are rejected
  {
    const res = mockRes();

    await getAccountModerationHistory(
      { user: adminUser, params: { userId: 'invalid-id' } },
      res,
      nextErr
    );

    assert.equal(res.statusCode, 404);
  }

  console.log('All 13 behavioral admin & moderation tests passed.');
};

run();
