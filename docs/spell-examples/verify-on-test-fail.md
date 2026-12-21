---
name: verify-on-test-fail
type: ward
trigger: on-test-fail
calls: failure-diagnosis
description: Re-run the failing test file in isolation before editing anything
tags: [testing, ci]
args:
  - name: file
    description: Test file that failed
    required: true
command: npx tsx --test {{file}}
---

When a test run fails, re-run {{file}} in isolation with the command above
before modifying any application logic. If it passes in isolation, the
failure is order-dependent — investigate shared state, not the test.
