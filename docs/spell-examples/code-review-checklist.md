---
name: code-review-checklist
type: incantation
description: Standard code review output — findings ordered by severity with file references
persona: gilfoyle
tags: [review, quality]
args:
  - name: pr
    description: PR number or branch under review
    required: true
  - name: focus
    description: Area to weight most, e.g. security or performance
    default: correctness
---

Review {{pr}} with {{focus}} as the priority lens.

## Findings
- Order by severity: blockers first, then suggestions, then nits.
- Every finding cites `file:line` and says why it matters.

## Verdict
- Approve, request changes, or comment — one line, no hedging.
