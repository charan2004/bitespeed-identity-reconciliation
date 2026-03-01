import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

/**
 * A single shared PostgreSQL connection pool.
 * Reusing this pool across the application avoids the overhead
 * of establishing a new connection per request.
 */
const pool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    database: process.env.DB_NAME || 'bitespeed',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
    max: parseInt(process.env.DB_POOL_MAX || '10', 10),    // max connections in pool
    idleTimeoutMillis: 30_000,   // close idle clients after 30 s
    connectionTimeoutMillis: 5_000, // fail fast if no connection in 5 s
});

pool.on('error', (err) => {
    console.error('[DB] Unexpected error on idle client:', err.message);
});

export default pool;
