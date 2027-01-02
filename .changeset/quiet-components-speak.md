---
'react-docgen': patch
---

Detect functions typed as `React.FC`, `React.FunctionComponent`, `React.VFC` or
`React.VoidFunctionComponent` as components, even when they return `null` or a
prop
