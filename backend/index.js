import 'dotenv/config';
import { reconcileMedia } from './src/services/mediaStorage.js';
import http from 'http';
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import app from './src/app.js';
import { clientCorsOptions } from './src/config/cors.js';
import { closePool, query } from './src/db/client.js';
import { findUserById } from './src/repositories/userRepo.js';
import {
  createMessage,
  getAuthorizedConversation,
  getConversationRecipients,
} from './src/repositories/messageRepo.js';
import { seedDatabase } from './src/seeds/seedSql.js';

const PORT = process.env.PORT || 5001;
const server = http.createServer(app);

// Socket.IO setup
const io = new Server(server, {
  cors: {
    methods: ['GET', 'POST'],
    ...clientCorsOptions,
  },
});

app.set('io', io);

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string' || !token) {
      return next(new Error('Authentication required'));
    }
    const secret = process.env.JWT_SECRET || 'orvexa_jwt_dev_secret_key_8932478';
    const decoded = jwt.verify(token, secret);
    const user = await findUserById(decoded.id);
    if (!user || ['banned', 'suspended'].includes(user.accountStatus)) {
      return next(new Error('User session is invalid'));
    }
    socket.data.user = user;
    next();
  } catch (error) {
    next(new Error('Invalid or expired session'));
  }
});

io.on('connection', (socket) => {
  socket.join(`user:${socket.data.user.id.toString()}`);
  socket.data.joinedConversations = new Set();

  socket.on('join_conversation', async (conversationId) => {
    try {
      if (typeof conversationId !== 'string') return;
      const access = await getAuthorizedConversation(conversationId, socket.data.user.id);
      if (access.error) return socket.emit('operation_error', { error: access.error });
      socket.data.joinedConversations.add(access.conversation.id.toString());
    } catch (error) {
      console.error('Failed to authorize conversation room:', error);
      socket.emit('operation_error', { error: 'Unable to join conversation' });
    }
  });

  socket.on('leave_conversation', async (conversationId) => {
    if (typeof conversationId === 'string') socket.data.joinedConversations.delete(conversationId);
  });

  socket.on('send_message', async (data) => {
    try {
      if (!data || typeof data.conversationId !== 'string') return;
      const access = await getAuthorizedConversation(data.conversationId, socket.data.user.id, { forSend: true });
      if (access.error) return socket.emit('operation_error', { error: access.error });
      const roomId = access.conversation.id.toString();
      if (!socket.data.joinedConversations.has(roomId)) {
        return socket.emit('operation_error', { error: 'Join the conversation before sending messages' });
      }
      const message = await createMessage({
        conversation: access.conversation,
        user: socket.data.user,
        body: data.body,
      });
      const recipients = await getConversationRecipients(access.conversation);
      if (recipients.length > 0) io.to(recipients).emit('new_message', message);
    } catch (error) {
      if (error.status) return socket.emit('operation_error', { error: error.message });
      console.error('Failed to persist socket message:', error);
      socket.emit('operation_error', { error: 'Unable to send message' });
    }
  });
});

const startServer = async () => {
  await query('SELECT 1');
  if (process.env.SEED_DEMO_DATA === 'true') await seedDatabase();

  const refreshInventory = () => reconcileMedia().catch(err => {
    console.error('[media] inventory unavailable', err.media ? err.message : err.name);
  });
  // Database coordination keeps the scan daily across restarts and replicas.
  void refreshInventory();
  setInterval(refreshInventory, 15 * 60 * 1000).unref();

  server.listen(PORT, () => {
    console.log(`[Orvexa Server] Running on http://localhost:${PORT}`);
    console.log(`[Orvexa API] Base URL http://localhost:${PORT}/api`);
  });
};

startServer().catch(async (error) => {
  console.error('[Startup] Failed to initialize PostgreSQL or seed data:', error);
  try {
    await closePool();
  } catch (closeError) {
    console.error('[Startup] Failed to close PostgreSQL pool:', closeError);
  }
  process.exitCode = 1;
});
