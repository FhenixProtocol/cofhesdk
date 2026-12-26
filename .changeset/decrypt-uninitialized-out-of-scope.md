---
'@cofhe/react': minor
---

`useCofheDecrypt` now reports the two cases in which it sends no decrypt and no value will arrive, next to the query result:

- `isUninitialized`: the handle is 0, a value the contract never wrote. There is no ciphertext. For a balance this means 0; for other values the app decides what to show.
- `isOutOfScope`: the decrypt ACP is a SNAPSHOT share that does not list the handle.

Before, both cases looked like a decrypt that never finishes. Nothing changes in when a decrypt is sent.
