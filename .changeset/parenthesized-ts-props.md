---
'react-docgen': patch
---

Read props from parenthesized TypeScript types, so the members of `(A)` and
`(B & C)` in an intersection like `Props & (A) & (B & C)` are no longer dropped.
