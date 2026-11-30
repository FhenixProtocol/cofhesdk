---
'@cofhe/react': minor
---

Narrows `@cofhe/react` to the supported API: `CofheProvider`, `createCofheConfig`, and the hooks for the client and connection, encrypting, decrypting, reading and writing contracts, and managing and sharing ACPs. Every other export (tokens, transactions, prices, statuses, and lower-level helpers) moves to `@cofhe/react/internal`, which is not a supported API. To keep using one of them, import it from `@cofhe/react/internal`.
