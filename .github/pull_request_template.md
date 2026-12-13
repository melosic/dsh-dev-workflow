<!--
Do not rename, demote, delete or leave blank any heading ("None" is a
complete answer); `Where to look first` alone may be deleted. Tick every
Checklist box, or delete the line and say why in Non-goals. Issue
references (`Closes #123`) must be real text, not inside a comment.
-->

## What

## Why

## How to verify

## Type of change

<!-- Delete the lines that do not apply. -->

- Bug fix (behaviour that was wrong now is not)
- Feature (behaviour that did not exist now does)
- Breaking change (an existing caller must act)
- Documentation, tests, or CI only

## Non-goals

## Risk and rollback

## Where to look first

## Checklist

- [ ] The change is one concern; anything unrelated is a separate pull request.
- [ ] Tests cover the behaviour, and they fail without the change. If this is
      documentation, configuration, or a pure refactor, delete this line and
      say so under Non-goals.
- [ ] Documentation that describes this behaviour is updated in the same pull
      request.
- [ ] If this diff is over 500 lines, the description says why it cannot be
      smaller — which parts there are, and where to start reading. Under 500,
      delete this line.
- [ ] The `[Unreleased]` changelog entry is written.
- [ ] I have read the diff myself, not only the test output.
- [ ] No secret, token, or credential is added — not in code, not in a test
      fixture, not in this description.
