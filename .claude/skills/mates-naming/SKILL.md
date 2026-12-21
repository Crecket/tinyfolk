---
name: mates-naming
description: Give subagents short names that claude-mates shows. Use whenever you start a subagent with the Agent tool.
---

# Naming subagents

When you start a subagent, begin its `description` with a short name in square brackets:

```
[Pip] review auth module
[Wren] search for flaky tests
```

- One or two words, at most 24 characters, easy to tell apart from the other subagents running now.
- Keep the same name if you message or restart the same subagent later.
- Optional: pick names that fit the user's claude-mates theme (knights and rangers for Fantasy).

claude-mates reads the name from the description and shows the subagent under it. Without a tag it picks a name itself, so this is never required.
