---
'@cofhe/sdk': patch
---

Corrects `describeShareMetadata` and `describeShareLabels` to name the output that holds a stored value's return word. Previously they took `returnWord` as an output index, so for `returns (uint256[2] pair, bytes32 first, bytes32 second)` the ctHash at word 2 was described as `second`.
