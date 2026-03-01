# Bitespeed Backend Task — Identity Reconciliation

A production-ready REST API that consolidates customer identities across multiple purchases using a linked-contact graph stored in PostgreSQL.

## Live Endpoint

POST https://bitespeed-identity-reconciliation-17m8.onrender.com/identify 

This implementation includes:

- Transaction-safe primary merging
- Exact-match protection
- Duplicate secondary prevention
- Idempotent request handling
- Strict TypeScript
- Clean service-layer architecture
- Parameterized SQL (no ORM)

---

# 🚀 Tech Stack

| Layer | Technology |
|------|------------|
| Runtime | Node.js v24 |
| Language | TypeScript 5 |
| Framework | Express 5 |
| Database | PostgreSQL |
| Driver | `pg` |
| Dev Server | `ts-node-dev` |

---

# 📁 Project Structure

```
src/
├── db/
│ └── pool.ts # Shared pg connection pool
├── types/
│ └── contact.ts # Domain + DB row interfaces
├── services/
│ └── identityService.ts # Reconciliation engine (core logic)
├── controllers/
│ └── identifyController.ts # Thin HTTP handler
├── routes/
│ └── identifyRoutes.ts # Route definitions
├── app.ts # Express app + middleware
└── server.ts # Entrypoint — DB ping then listen
```

---

# 🗄 Database Schema

```sql
CREATE TABLE IF NOT EXISTS contact (
  id               SERIAL PRIMARY KEY,
  phone_number     VARCHAR(20),
  email            VARCHAR(255),
  linked_id        INTEGER REFERENCES contact(id),
  link_precedence  VARCHAR(10) NOT NULL CHECK (link_precedence IN ('primary', 'secondary')),
  created_at       TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMP NOT NULL DEFAULT NOW(),
  deleted_at       TIMESTAMP
);

CREATE INDEX idx_contact_email
ON contact(email);

CREATE INDEX idx_contact_phone_number
ON contact(phone_number);

CREATE INDEX idx_contact_linked_id
ON contact(linked_id);
```

# ⚙️ Setup Instructions

### 1️⃣ Create Database
```sql
CREATE DATABASE bitespeed;
```
Then run the schema above.

### 2️⃣ Environment Configuration

Copy `.env.example` to `.env`

```bash
copy .env.example .env
```

Example `.env`:
```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=bitespeed
DB_USER=postgres
DB_PASSWORD=your_password_here
PORT=3000
NODE_ENV=development
```

### 3️⃣ Install Dependencies
```bash
npm install
```

### 4️⃣ Start Development Server
```bash
npm run dev
```

Expected output:
```
[DB] PostgreSQL connected successfully.
[SERVER] Running on http://localhost:3000
```

---

# 📡 API Endpoints

### `POST /identify`

At least one field is required.

**Request Body**
```json
{
  "email": "lorraine@hillvalley.edu",
  "phoneNumber": "123456"
}
```

**Response**
```json
{
  "contact": {
    "primaryContactId": 1,
    "emails": [
      "lorraine@hillvalley.edu",
      "mcfly@hillvalley.edu"
    ],
    "phoneNumbers": [
      "123456"
    ],
    "secondaryContactIds": [23]
  }
}
```

### `GET /health`

Returns:
```json
{
  "status": "ok"
}
```

---

# 🧠 Reconciliation Logic

Each contact row is either:
- **Primary**: `linked_id = NULL`
- **Secondary**: `linked_id = primary.id`

The oldest primary (by `created_at`) is always elected as the true root of the cluster.

### 🔄 Algorithm (Executed Inside Transaction)

1. Find contacts matching incoming `email` OR `phone_number`.
2. If no matches → Create new primary contact.
3. If matches found:
   - **a. Expand to full cluster**: Traverse `linked_id` relationships and load all related contacts.
   - **b. Elect true primary**: Sort primaries by `created_at ASC`. Oldest wins.
   - **c. Demote stale primaries**: Set `link_precedence = 'secondary'`, `linked_id = truePrimary.id`, `updated_at = CURRENT_TIMESTAMP`.
   - **d. Re-parent secondaries** if needed.
   - **e. Exact-match guard**: If identical email + phone already exists → skip insert.
   - **f. Duplicate prevention**:
     - If email already exists in cluster → do not insert.
     - If phone_number already exists in cluster → do not insert.
     - Only insert secondary if new information introduced.
4. Build consolidated response.

---

# 🔐 Idempotency Guarantees

The service is idempotent. Calling the same request multiple times:
- Does **NOT** create duplicate rows
- Does **NOT** create duplicate secondary records
- Does **NOT** change cluster structure
- Returns identical response

---

# 🛡 Security & Engineering Considerations

- All queries use parameterized SQL (`$1`, `$2`, etc.).
- No string interpolation in queries.
- No ORM used (explicit DB control).
- Strict TypeScript mode enabled.
- Transaction-based cluster merges.
- Indexed lookup columns for performance.
- Clear separation of DB schema and API contract.

---

# 🔁 Schema vs API Mapping

| Database (snake_case) | API (camelCase) |
|---|---|
| `phone_number` | `phoneNumber` |
| `linked_id` | `primaryContactId` (logic) |
| `link_precedence` | - |
| `created_at` | - |
| `updated_at` | - |

A mapping layer isolates the database representation from the API contract.

---

# 📦 npm Scripts

| Script | Description |
|---|---|
| `npm run dev` | Start dev server with hot reload |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled JavaScript |

---

# ✅ Submission Checklist

✔ Working `/identify` endpoint  
✔ Transaction-safe reconciliation  
✔ Idempotent implementation  
✔ Exact-match protection  
✔ Duplicate prevention  
✔ Clean commit history  
✔ Documentation  

---

# 👨‍💻 Author

**Charan K**  
