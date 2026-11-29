---
'@cofhe/react': minor
---

Narrows `@cofhe/react` to the supported API: the provider, the client, and the hooks for connecting, encrypting, decrypting, reading and writing contracts, keeping reads fresh after a write, and managing ACPs. The other exports (tokens, transactions, prices, sharing, statuses) move to `@cofhe/react/internal`, which is not a supported API. To keep using one of them, import it from `@cofhe/react/internal`.
