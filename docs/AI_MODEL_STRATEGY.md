# Coding model strategy

These are development tools only; none ship in the product.

| Role | Tool |
|---|---|
| Planning, architecture, review | Claude Code |
| Implementation | OpenCode through a local OmniRoute gateway |
| Engineering workflows | ECC commands and skills |
| Primary coding model | Qwen3-Coder-Next, with hosted fallbacks |

No real model request has been made with this setup yet; check tool calling before relying on it. Prices and model
listings change, so re-check them when setting up.

## Rules for safety-related code (measurement, alarms, power)
- Tests are written from the requirement before the code.
- A person reads every line. An agent review does not replace that.
- Code is not merged on a generator's own report that it works.
