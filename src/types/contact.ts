/**
 * TypeScript interfaces for the Contact domain.
 * These map directly to the `Contact` table in PostgreSQL.
 */

/** Mirrors the snake_case `contact` row exactly as it exists in PostgreSQL */
export interface ContactRow {
    id: number;
    phone_number: string | null;
    email: string | null;
    linked_id: number | null;
    link_precedence: 'primary' | 'secondary';
    created_at: Date;
    updated_at: Date;
    deleted_at: Date | null;
}

/** Domain model used throughout the application (camelCase) */
export interface Contact {
    id: number;
    phoneNumber: string | null;
    email: string | null;
    linkedId: number | null;
    linkPrecedence: 'primary' | 'secondary';
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date | null;
}

/** Request body for POST /identify */
export interface IdentifyRequest {
    email?: string;
    phoneNumber?: string;
}

/** Consolidated contact returned in the response */
export interface ConsolidatedContact {
    primaryContactId: number;
    emails: string[];           // primary's email first, then secondary emails (deduped)
    phoneNumbers: string[];     // primary's phone first, then secondary phones (deduped)
    secondaryContactIds: number[];
}

/** Final HTTP response shape */
export interface IdentifyResponse {
    contact: ConsolidatedContact;
}
