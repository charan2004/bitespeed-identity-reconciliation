import pool from '../db/pool';
import { Contact, ContactRow, ConsolidatedContact } from '../types/contact';
import { PoolClient } from 'pg';

/** Slightly more robust mapping for the domain logic to handle the Date/string conversion if needed */
function toDomain(row: ContactRow): Contact {
    return {
        id: row.id,
        phoneNumber: row.phone_number,
        email: row.email,
        linkedId: row.linked_id,
        linkPrecedence: row.link_precedence,
        createdAt: new Date(row.created_at),
        updatedAt: new Date(row.updated_at),
        deletedAt: row.deleted_at ? new Date(row.deleted_at) : null,
    };
}

// ---------------------------------------------------------------------------
// SQL helpers — all use $1/$2 parameterised placeholders, never string interp
// ---------------------------------------------------------------------------

/** Find contacts whose email OR phoneNumber matches the given values */
async function findMatchingContacts(
    client: PoolClient,
    email: string | undefined,
    phoneNumber: string | undefined,
): Promise<Contact[]> {
    // Build a dynamic WHERE clause depending on which fields are provided
    if (email && phoneNumber) {
        const { rows } = await client.query<ContactRow>(
            `SELECT * FROM contact
       WHERE deleted_at IS NULL
         AND (email = $1 OR phone_number = $2)`,
            [email, phoneNumber],
        );
        return rows.map(toDomain);
    } else if (email) {
        const { rows } = await client.query<ContactRow>(
            `SELECT * FROM contact
       WHERE deleted_at IS NULL AND email = $1`,
            [email],
        );
        return rows.map(toDomain);
    } else {
        const { rows } = await client.query<ContactRow>(
            `SELECT * FROM contact
       WHERE deleted_at IS NULL AND phone_number = $1`,
            [phoneNumber],
        );
        return rows.map(toDomain);
    }
}

/**
 * Given a set of seed contacts, expand the cluster to include:
 *  - Every contact that shares the same linkedId (i.e. siblings)
 *  - The primary contacts those secondaries point to
 * This ensures we always work with the complete linked group.
 */
async function fetchEntireCluster(
    client: PoolClient,
    seedContacts: Contact[],
): Promise<Contact[]> {
    // Collect all relevant primary IDs we need to load
    const primaryIds = new Set<number>();

    for (const c of seedContacts) {
        if (c.linkPrecedence === 'primary') {
            primaryIds.add(c.id);
        } else if (c.linkedId !== null) {
            primaryIds.add(c.linkedId);
        }
    }

    if (primaryIds.size === 0) return seedContacts;

    // Load every contact whose linkedId is one of those primaries,
    // plus the primaries themselves
    const ids = Array.from(primaryIds);

    // Build $1, $2, … placeholders for the IN clause
    const placeholders = ids.map((_, i) => `$${i + 1}`).join(', ');

    const { rows } = await client.query<ContactRow>(
        `SELECT * FROM contact
     WHERE deleted_at IS NULL
       AND (id IN (${placeholders}) OR linked_id IN (${placeholders}))`,
        ids,
    );
    return rows.map(toDomain);
}

/** Insert a brand-new contact row and return it */
async function createContact(
    client: PoolClient,
    email: string | undefined,
    phoneNumber: string | undefined,
    linkPrecedence: 'primary' | 'secondary',
    linkedId: number | null,
): Promise<Contact> {
    const { rows } = await client.query<ContactRow>(
        `INSERT INTO contact (email, phone_number, linked_id, link_precedence, created_at, updated_at)
     VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
     RETURNING *`,
        [email ?? null, phoneNumber ?? null, linkedId, linkPrecedence],
    );
    return toDomain(rows[0]);
}

/**
 * Exact-match guard: returns true if a non-deleted contact already exists
 * with BOTH the same email AND phone_number.
 *
 * This is the primary idempotency check — if the exact combination is already
 * stored, we must never create another row for it.
 */
async function exactMatchExists(
    client: PoolClient,
    email: string | undefined,
    phoneNumber: string | undefined,
): Promise<boolean> {
    // Guard can only fire when both values are present
    if (!email || !phoneNumber) return false;

    const { rows } = await client.query<{ id: number }>(
        `SELECT id FROM contact
         WHERE email        = $1
           AND phone_number = $2
           AND deleted_at   IS NULL
         LIMIT 1`,
        [email, phoneNumber],
    );
    return rows.length > 0;
}

/** Demote a primary contact to secondary, pointing it at the true primary */
async function demoteToPrimary(
    client: PoolClient,
    contactId: number,
    newLinkedId: number,
): Promise<void> {
    await client.query(
        `UPDATE contact
         SET link_precedence = 'secondary',
             linked_id       = $1,
             updated_at      = CURRENT_TIMESTAMP
         WHERE id = $2`,
        [newLinkedId, contactId],
    );
}

/**
 * Re-parent all secondaries that currently point at an old primary
 * so they point at the new (true) primary instead.
 */
async function reparentSecondaries(
    client: PoolClient,
    oldPrimaryId: number,
    newPrimaryId: number,
): Promise<void> {
    await client.query(
        `UPDATE contact
         SET linked_id  = $1,
             updated_at = CURRENT_TIMESTAMP
         WHERE linked_id = $2 AND id != $1`,
        [newPrimaryId, oldPrimaryId],
    );
}

// ---------------------------------------------------------------------------
// Core business logic
// ---------------------------------------------------------------------------

/**
 * Build the consolidated response object from a cluster of contacts.
 * Rules:
 *  - primaryContactId   = the one primary in the cluster
 *  - emails             = primary's email first, then unique secondary emails
 *  - phoneNumbers       = primary's phone first, then unique secondary phones
 *  - secondaryContactIds = ids of all secondary contacts
 */
function buildConsolidatedResponse(
    cluster: Contact[],
    primaryId: number,
): ConsolidatedContact {
    const primary = cluster.find((c) => c.id === primaryId)!;
    const secondaries = cluster.filter((c) => c.id !== primaryId);

    const emails: string[] = [];
    const phones: string[] = [];
    const secondaryIds: number[] = [];

    // Primary data comes first
    if (primary.email) emails.push(primary.email);
    if (primary.phoneNumber) phones.push(primary.phoneNumber);

    // Append unique secondary data
    for (const c of secondaries) {
        secondaryIds.push(c.id);
        if (c.email && !emails.includes(c.email)) emails.push(c.email);
        if (c.phoneNumber && !phones.includes(c.phoneNumber)) phones.push(c.phoneNumber);
    }

    return {
        primaryContactId: primaryId,
        emails,
        phoneNumbers: phones,
        secondaryContactIds: secondaryIds,
    };
}

// ---------------------------------------------------------------------------
// Public service function
// ---------------------------------------------------------------------------

/**
 * Main identity reconciliation service.
 *
 * Flow:
 *  1. Find all contacts matching the incoming email / phoneNumber.
 *  2. Expand to the full cluster (fetch all siblings + primaries).
 *  3. If no match → create a new primary.
 *  4. If matches found:
 *       a. Determine the true primary (oldest createdAt).
 *       b. Demote any other primaries in the cluster to secondary.
 *       c. Re-parent their secondaries to point at the true primary.
 *       d. If the exact email+phone combo is new → create a secondary.
 *  5. Return consolidated contact.
 */
export async function identifyContact(
    email: string | undefined,
    phoneNumber: string | undefined,
): Promise<ConsolidatedContact> {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        // ── Step 1: Find initial matching contacts ────────────────────────────
        const initialMatches = await findMatchingContacts(client, email, phoneNumber);

        // ── Step 2: No matches → brand-new primary ────────────────────────────
        if (initialMatches.length === 0) {
            const newContact = await createContact(client, email, phoneNumber, 'primary', null);
            await client.query('COMMIT');
            return buildConsolidatedResponse([newContact], newContact.id);
        }

        // ── Step 3: Expand to the full linked cluster ─────────────────────────
        const cluster = await fetchEntireCluster(client, initialMatches);

        // ── Step 4: Find the true primary (oldest createdAt) ──────────────────
        const primaries = cluster
            .filter((c) => c.linkPrecedence === 'primary')
            .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

        const truePrimary = primaries[0]; // oldest = winner

        // ── Step 5: Demote newer primaries and re-parent their secondaries ─────
        if (primaries.length > 1) {
            for (let i = 1; i < primaries.length; i++) {
                const stalePrimary = primaries[i];
                // Demote this primary → secondary pointing to truePrimary
                await demoteToPrimary(client, stalePrimary.id, truePrimary.id);
                // Move all of stalePrimary's secondaries under truePrimary
                await reparentSecondaries(client, stalePrimary.id, truePrimary.id);
            }
        }

        // ── Step 6: Check if incoming data is already fully covered ───────────
        // Re-read the cluster after merges so we have the freshest state.
        const updatedCluster = await fetchEntireCluster(client, [truePrimary]);

        /**
         * Guard 1 — Exact-match: if a row already holds BOTH email and
         * phone_number together, there is nothing new to store. This is
         * the primary idempotency check.
         *
         * Guard 2 — Per-field: even when only one field is present in the
         * request, skip the insert if every supplied value is already
         * covered somewhere in the cluster (prevents partial duplicates).
         */
        const alreadyExact = await exactMatchExists(client, email, phoneNumber);

        if (!alreadyExact) {
            const emailCovered =
                !email || updatedCluster.some((c) => c.email === email);
            const phoneCovered =
                !phoneNumber || updatedCluster.some((c) => c.phoneNumber === phoneNumber);

            if (!emailCovered || !phoneCovered) {
                // At least one piece of info is genuinely new → create secondary
                await createContact(client, email, phoneNumber, 'secondary', truePrimary.id);
            }
        }

        // ── Step 7: Final cluster read for response ───────────────────────────
        const finalCluster = await fetchEntireCluster(client, [truePrimary]);

        await client.query('COMMIT');
        return buildConsolidatedResponse(finalCluster, truePrimary.id);
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}
