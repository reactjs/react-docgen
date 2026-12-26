---
'react-docgen': patch
'@react-docgen/typescript': patch
---

Read the type wrapped by a TypeScript `readonly` operator, so
`readonly string[]` and `readonly [string, number]` are no longer `unknown`.
