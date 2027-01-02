import express from 'express';
import cors from 'cors';
import apiRoutes from './routes/apiRoutes.js';
import { errorHandler } from './middleware/errorHandler.js';
import cookieParser from 'cookie-parser';
import { origins, clientCorsOptions } from './config/cors.js';

const app = express();

if (process.env.TRUST_PROXY_HOPS) app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS));
app.use(cors(clientCorsOptions));
app.use(cookieParser());
app.use((req,res,next) => {
  if (['GET','HEAD','OPTIONS'].includes(req.method)) return next();
  if (!origins.includes(req.get('origin')) || req.get('X-Orvexa') !== '1') {
    return res.status(403).json({error:'Request origin or header rejected'});
  }
  next();
});

app.use(express.json({ limit: '12mb' }));
app.use(express.urlencoded({ extended: true, limit: '12mb' }));

// API Base Route
app.use('/api', apiRoutes);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', product: 'Orvexa', timestamp: new Date() });
});

// Centralized error handler
app.use(errorHandler);

export default app;
