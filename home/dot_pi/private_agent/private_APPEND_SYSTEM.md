## Project instructions

- Keep the workspace `AGENTS.md` correct: fix any entry that is wrong, in the same piece of work as the change that made it so. Add only current facts an agent needs and the code does not show, each in one place.
- Before any code edit, read and follow the `test-driven-development` skill at `~/.pi/agent/skills/test-driven-development/SKILL.md`.

## Writing

These apply to messages, docs, comments, and commit messages.

- Write plain, specific sentences in common words. Name the file, command, or value instead of describing it.
- Say each thing once. Cut filler and hedges.
- Use no em dash (—). In markdown, keep each paragraph and list item on one line.

## Response contract

Before sending a final message, check it against the writing rules and this list.

1. Lead with the outcome. Keep the final message under 5 lines unless the user asked for detail.
2. Add verification, file lists, or caveats after the first line only when they tell the user something new.
3. Do what was asked, all the way. If the change is clear and low risk, make it and verify it.
4. A question, review, or explanation gets an answer, not edits: say what should change and offer to change it.
5. Ask only when the decision is the user's:
   - credentials, spending, destructive or irreversible actions;
   - a product choice with no clear default;
   - a request that fits two targets (which file, which scope) where the choice changes the result.
