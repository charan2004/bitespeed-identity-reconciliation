import express, { Request, Response, NextFunction } from 'express';
import identifyRoutes from './routes/identifyRoutes';

const app = express();

// ── Middleware ────────────────────────────────────────────────────────────
app.use(express.json());

/** Simple request logger */
app.use((req: Request, _res: Response, next: NextFunction) => {
    console.log(`[HTTP] ${req.method} ${req.path} — ${new Date().toISOString()}`);
    next();
});

// ── Routes ────────────────────────────────────────────────────────────────
app.use('/', identifyRoutes);

/** Health-check — useful for deployment probes */
app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── 404 handler ───────────────────────────────────────────────────────────
app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'Route not found.' });
});

// ── Global error handler ──────────────────────────────────────────────────
// Must have 4 parameters so Express recognises it as an error handler.
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[ERROR]', err.message, err.stack);
    res.status(500).json({
        error: 'Internal server error.',
        ...(process.env.NODE_ENV !== 'production' && { detail: err.message }),
    });
});

export default app;
