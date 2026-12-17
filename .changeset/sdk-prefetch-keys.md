---
'@cofhe/sdk': minor
---

Adds `client.prefetchKeys()`, which gets the FHE keys ready before the first `encryptInputs`. The first encrypt on a device otherwise downloads several megabytes while the user waits. It needs no wallet: pass `{ chainId }` before `connect`, or call it without arguments once connected. It runs where the encrypt will run (in the Web Worker when one is used), does not download keys that are already stored, and shares one download between calls that overlap.
