# System Architecture

## Domain Model
```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Seated : QR Scan
    Seated --> Ordering
    Ordering --> Paying : Request Bill
    Paying --> Closed : remainingAmount==0
    Closed --> Idle : Table cleaned
```

| Entity   | Persistence | Lifetime | Key Fields |
|----------|-------------|----------|------------|
| **Table**   | Permanent | ∞ | id, name |
| **Session** | Temporary | Until table cleared / timeout | id, tableId, status, expiresAt |
| **Order**   | Temporary | Session‑bound | id, sessionId, items[], status |
| **Payment** | Temporary | Immutable after success | id, sessionId, providerRef, amount |

## Security & Rules
* **Session token** required on every mutating call.
* `status === CLOSED` → no mutations allowed.  
* `paymentEnabled === false` → payment 403.  
* Idempotent payments via `Idempotency‑Key` header.  
* Signed QR payload prevents remote hijacking.

See source code for implementation details.
