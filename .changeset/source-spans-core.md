---
'@braceml/core': minor
---

The parser records where each expression is written. Attributes, text, special tags and blocks get optional spans: `expressionLoc`, `expressionLocs` (one per `{…}` of a text or quoted value), `testLoc`, `subjectLoc`, `testsLoc`, `headerLoc`, `thenValueLoc`, `catchErrorLoc`, `signatureLoc`, `triggerLoc` and `paramsLoc`. They are absent for nodes that were not parsed from source. The formatter ignores them.
