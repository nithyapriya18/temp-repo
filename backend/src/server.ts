import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { loadUser } from './lib/auth.js';
import { auth } from './routes/auth.js';
import { owner } from './routes/owner.js';
import { staff } from './routes/staff.js';

export const app = express();
app.set('trust proxy', 1);
app.use(helmet());
// Only a new expense claim (bill photo) or a staff paper (photo or PDF) is big; every other request stays small.
app.post(['/api/me/claims', '/api/me/documents', '/api/owner/staff/:id/documents'], express.json({ limit: '2200kb' }));
app.use(express.json({ limit: '50kb' }));
app.use(cookieParser());
app.use(loadUser);

const api = express.Router();
api.get('/health', (_req, res) => res.json({ ok: true }));
api.use('/auth', auth);
api.use('/owner', owner);
api.use('/me', staff);
app.use('/api', api);

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side. Try again in a minute.' });
});

if (process.env.VITEST !== 'true' && !process.env.VERCEL) {
  const port = Number(process.env.PORT ?? 4010);
  app.listen(port, () => console.log(`Roll Call API on http://localhost:${port}`));
}
