import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { sendEmail } from '../services/emailService.js';
import {
  consumePasswordReset,
  createRegisteredUser,
  findUserByEmail,
  findUserForLogin,
  savePasswordReset,
  updateLastActive,
  updatePasswordHash,
  UserConflictError,
  verifyEmailToken,
} from '../repositories/userRepo.js';
import { issueSession, revokeSession } from '../middleware/auth.js';

const authUserResponse = (user) => ({
  id: user.id,
  username: user.username,
  displayName: user.displayName,
  email: user.email,
  bio: user.bio,
  headline: user.headline,
  avatar: user.avatar,
  avatarColor: user.avatarColor,
  initials: user.initials,
  role: user.platformRole,
  platformRole: user.platformRole,
  followersCount: user.followersCount,
  followingCount: user.followingCount,
  emailVerified: Boolean(user.emailVerifiedAt),
});

export const register = async (req, res, next) => {
  try {
    const { username, email, password, displayName } = req.body;

    if (!username || !email || !password || !displayName?.trim()) {
      return res.status(400).json({ error: 'All fields (display name, username, email, password) are required.' });
    }

    const cleanUsername = username.trim().toLowerCase();
    const cleanEmail = email.trim().toLowerCase();

    // Validation
    const usernameRegex = /^[a-zA-Z0-9_]{3,30}$/;
    if (!usernameRegex.test(cleanUsername)) {
      return res.status(400).json({ error: 'Username must be 3-30 characters and alphanumeric or underscore only.' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }

    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    // Initial avatar color and initials
    const words = displayName.trim().split(/\s+/);
    const initials = (words[0][0] + (words[1] ? words[1][0] : '')).toUpperCase().slice(0, 2);
    const colors = ['purple', 'blue', 'pink', 'green', 'gold'];
    const avatarColor = colors[Math.floor(Math.random() * colors.length)];

    // Email verification token
    const verificationToken = crypto.randomBytes(24).toString('hex');

    const user = await createRegisteredUser({
      username: cleanUsername,
      email: cleanEmail,
      displayName: displayName.trim(),
      passwordHash,
      initials,
      avatarColor,
      emailVerificationToken: verificationToken,
    });
    const verificationUrl = new URL(
      '/verify-email',
      process.env.CLIENT_URL || 'http://localhost:5173'
    );
    verificationUrl.searchParams.set('token', verificationToken);

    try {
      await sendEmail({
        to: cleanEmail,
        subject: 'Verify your Orvexa email address',
        text: `Hello ${user.displayName},\n\nPlease verify your email address using this link:\n${verificationUrl.toString()}\n\nIf you did not create this account, you can ignore this email.`,
      });
    } catch {
      // Do not expose verification tokens or interrupt registration.
    }
    await issueSession(res, user.id);

    res.status(201).json({
      user: authUserResponse(user),
      message: 'Account registered successfully.',
    });
  } catch (err) {
    if (err instanceof UserConflictError) {
      return res.status(409).json({
        error: err.field === 'username'
          ? 'That username is already taken. Please choose another.'
          : 'An account with that email already exists. Please log in.',
      });
    }
    next(err);
  }
};

export const login = async (req, res, next, expectedId = null) => {
  try {
    const { emailOrUsername, password } = req.body;

    if (!emailOrUsername || !password) {
      return res.status(400).json({ error: 'Please enter your username/email and password.' });
    }

    const identifier = emailOrUsername.trim().toLowerCase();

    const user = await findUserForLogin(identifier);

    if (!user || (expectedId && (user.id !== expectedId || user.accountStatus !== 'active'))) {
      return res.status(401).json({ error: 'Invalid email/username or password.' });
    }

    if (user.accountStatus === 'banned' || user.accountStatus === 'suspended') {
      return res.status(403).json({ error: 'Your account has been suspended or banned. Please contact platform support.' });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email/username or password.' });
    }

    await updateLastActive(user.id);

    await issueSession(res, user.id);

    res.json({
      user: authUserResponse(user),
    });
  } catch (err) {
    next(err);
  }
};

export const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
      return res.status(400).json({ error: 'Current and new passwords are required.' });
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      return res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
    }
    if (currentPassword === newPassword) {
      return res.status(400).json({ error: 'Choose a new password different from your current one.' });
    }

    const account = await findUserForLogin(req.user.email.toLowerCase());
    if (!account || !await bcrypt.compare(currentPassword, account.passwordHash)) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }
    const passwordHash = await bcrypt.hash(newPassword, 10);
    const updated = await updatePasswordHash(req.user.id, passwordHash);
    if (!updated) return res.status(404).json({ error: 'User account not found.' });
    res.json({ success: true, message: 'Password updated successfully.' });
  } catch (err) {
    next(err);
  }
};

export const getMe = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Not authenticated.' });
    }
    const user = req.user;
    res.json({
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        email: user.email,
        bio: user.bio,
        headline: user.headline,
        avatar: user.avatar,
        avatarColor: user.avatarColor,
        initials: user.initials,
        role: user.platformRole,
        platformRole: user.platformRole,
        followersCount: user.followersCount,
        followingCount: user.followingCount,
        emailVerified: !!user.emailVerifiedAt,
      },
    });
  } catch (err) {
    next(err);
  }
};

export const logout = revokeSession;

export const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Please provide your email address.' });

    const cleanEmail = email.trim().toLowerCase();
    const user = await findUserByEmail(cleanEmail);
    if (user) {
      const resetToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
      await savePasswordReset(cleanEmail, tokenHash);
      const resetUrl = new URL(
        '/reset-password',
        process.env.CLIENT_URL || 'http://localhost:5173'
      );
      resetUrl.searchParams.set('token', resetToken);

      try {
        await sendEmail({
          to: cleanEmail,
          subject: 'Reset your Orvexa password',
          text: `A password reset was requested for your account.\n\nUse this link to reset your password:\n${resetUrl.toString()}\n\nIf you did not request this, you can ignore this email.`,
        });
      } catch {
        // Keep the public response generic and do not log reset tokens.
      }
    }

    // Always return safe generic confirmation to prevent user enumeration
    res.json({
      message: 'If an account exists with that email address, a password reset request has been recorded. Email delivery is not enabled yet.',
    });
  } catch (err) {
    next(err);
  }
};

export const resetPassword = async (req, res, next) => {
  try {
    const { token, newPassword } = req.body;
    if (!token || !newPassword) {
      return res.status(400).json({ error: 'Reset token and new password are required.' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }

    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
    const passwordHash = await bcrypt.hash(newPassword, 10);
    const updated = await consumePasswordReset(hashedToken, passwordHash);
    if (!updated) return res.status(400).json({ error: 'Invalid or expired password reset token.' });

    req.app.get('io')?.in('user:' + updated).disconnectSockets(true);
    res.json({ message: 'Password has been reset successfully. Please log in with your new password.' });
  } catch (err) {
    next(err);
  }
};

export const verifyEmail = async (req, res, next) => {
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json({ error: 'Verification token required.' });

    const verified = await verifyEmailToken(token);
    if (!verified) {
      return res.status(400).json({ error: 'Invalid or expired email verification token.' });
    }

    res.json({ message: 'Email address verified successfully.' });
  } catch (err) {
    next(err);
  }
};
