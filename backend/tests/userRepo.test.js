import assert from 'node:assert/strict';
import test from 'node:test';
import { mapUserRow } from '../src/repositories/userRepo.js';

test('user rows omit credentials and reset tokens unless explicitly requested', () => {
  const row = {
    id: '2b6f82a0-75b2-4c33-93bc-2a9948a5c9d5',
    username: 'learner',
    passwordHash: 'hashed-password',
    emailVerificationToken: 'verify-secret',
    resetPasswordToken: 'reset-secret',
    resetPasswordExpires: new Date(),
  };

  const safeUser = mapUserRow(row);
  assert.equal(safeUser.username, 'learner');
  assert.equal(safeUser.id, row.id);
  assert.equal('_id' in safeUser, false);
  assert.equal('passwordHash' in safeUser, false);
  assert.equal('emailVerificationToken' in safeUser, false);
  assert.equal('resetPasswordToken' in safeUser, false);
  assert.equal('resetPasswordExpires' in safeUser, false);

  const loginUser = mapUserRow(row, { includeCredentials: true });
  assert.equal(loginUser.passwordHash, 'hashed-password');
});
