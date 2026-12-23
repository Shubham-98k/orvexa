import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getAdminOverview,
  getAdminReports,
  getAdminUsers,
  updateReport,
  updateUserStatus,
} from '../src/controllers/adminController.js';
import { resolveCircleReport } from '../src/controllers/circleCommunityController.js';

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

const run = async () => {
  // 1. Members cannot open any admin data or update reports/users
  const memberUser = { id: '11111111-1111-4111-8111-111111111111', platformRole: 'user', role: 'user' };
  for (const handler of [getAdminOverview, getAdminUsers, getAdminReports, updateReport, updateUserStatus]) {
    const res = mockRes();
    await handler(
      { user: memberUser, query: {}, params: { reportId: '22222222-2222-4222-8222-222222222222', userId: '33333333-3333-4333-8333-333333333333' }, body: { status: 'dismissed' } },
      res,
      (err) => { throw err; }
    );
    assert.equal(res.statusCode, 403, `Expected 403 for member on ${handler.name}`);
  }

  // 2. Moderators cannot suspend/update user status (Admin-only)
  const modUser = { id: '11111111-1111-4111-8111-111111111112', platformRole: 'moderator', role: 'moderator' };
  {
    const res = mockRes();
    await updateUserStatus(
      { user: modUser, params: { userId: '33333333-3333-4333-8333-333333333333' }, body: { status: 'suspended' } },
      res,
      (err) => { throw err; }
    );
    assert.equal(res.statusCode, 403, 'Expected 403 for moderator on updateUserStatus');
  }

  // 3. Verify 409 final-decision guard is present in both adminController.js and circleCommunityController.js
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const adminSrc = fs.readFileSync(path.resolve(__dirname, '../src/controllers/adminController.js'), 'utf8');
  const circleSrc = fs.readFileSync(path.resolve(__dirname, '../src/controllers/circleCommunityController.js'), 'utf8');
  assert.ok(adminSrc.includes("['actioned', 'dismissed'].includes(report.status)"), 'adminController must guard final decisions');
  assert.ok(adminSrc.includes('statusCode: 409'), 'adminController must return 409 on finalized report');
  assert.ok(circleSrc.includes("['actioned', 'dismissed'].includes(report.status)"), 'circleCommunityController must guard final decisions');
  assert.ok(circleSrc.includes('status: 409'), 'circleCommunityController must return 409 on finalized Circle report');
  assert.equal(typeof resolveCircleReport, 'function');

  console.log('adminReportsAndPermissions.test.js passed');
};

run();
