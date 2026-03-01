import dotenv from 'dotenv';
dotenv.config(); // load .env before anything else

import app from './app';
import pool from './db/pool';

const PORT = parseInt(process.env.PORT || '3000', 10);

/** Verify DB connectivity before accepting traffic */
async function startServer(): Promise<void> {
    try {
        const client = await pool.connect();
        await client.query('SELECT 1'); // lightweight ping
        client.release();
        console.log('[DB] PostgreSQL connected successfully.');
    } catch (err) {
        console.error('[DB] Failed to connect to PostgreSQL:', (err as Error).message);
        process.exit(1);
    }

    app.listen(PORT, () => {
        console.log(`[SERVER] Running on http://localhost:${PORT}`);
        console.log(`[SERVER] POST http://localhost:${PORT}/identify`);
        console.log(`[SERVER] GET  http://localhost:${PORT}/health`);
    });
}

startServer();
