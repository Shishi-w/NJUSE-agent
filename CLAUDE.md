# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Language
和我在终端交互的时候用中文。

## Project Overview

Building a **Coding Agent Harness** — an agent framework kernel implemented from scratch. The core thesis: Agent = LLM + Harness. The LLM only decides "what to do next"; the harness provides the engineering around it (loop, tools, guardrails, feedback, memory, config).

This is an NJU AI4SE final project. Development follows the Superpowers methodology (brainstorming → spec → plan → TDD → subagent-driven implementation → code review → finish).

## Key Constraints

- **No agent framework dependency**: The harness kernel (main loop, tool dispatch, guardrails, feedback loop) must be our own code. Cannot build on LangChain AgentExecutor, AutoGen, CrewAI, etc. Low-level primitives (LLM API calls, HTTP libraries, vector DBs) are fine.
- **Mechanisms must be code, not prompts**: Guardrails, feedback signals, memory retrieval must be deterministic code — not instructions embedded in system prompts. The test: if you swap in a mock LLM, does the mechanism still work?
- **TDD is mandatory**: Red-green-refactor via `test-driven-development` skill. Every core mechanism needs deterministic unit tests driven by mock/stub LLMs (no network, no real LLM).
- **Credentials never in source**: API keys use OS keychain or encrypted storage, never hardcoded, never in git.

## Architecture (Harness Components)

Six dimensions to implement, one chosen as the "deep" contribution:

1. **Agent Main Loop** — organize context → call LLM → parse action → dispatch → feed result back → decide if done
2. **Tools/Actions** — file read/write, shell execution, build/test runners; tool dispatch with result injection
3. **Memory/Context** — cross-session memory, project conventions, retrieval for LLM context windows
4. **Governance/Guardrails** — intercept dangerous actions (destructive shell commands, external publishes), HITL approval, sandbox boundaries
5. **Feedback Loop** — deterministic validators/sensors (test results, lint output, type checks) that feed objective signals back to the agent
6. **Configuration** — declarative rules constraining agent behavior

### LLM Abstraction Layer

Must be injectable: a real provider adapter (Anthropic/OpenAI/etc.) and a mock/stub for deterministic offline testing. The mock is essential — every core mechanism must be verifiable without a live LLM.

## Development Workflow (Superpowers)

1. `superpowers:brainstorming` → produces `SPEC.md`
2. `superpowers:writing-plans` → produces `PLAN.md` with granular tasks
3. Cold-start validation: use a **different** agent type, fresh session, only SPEC+PLAN, implement 1-2 tasks → revise → record in `SPEC_PROCESS.md`
4. `superpowers:using-git-worktrees` → isolated worktree per feature/PR
5. `superpowers:subagent-driven-development` or `superpowers:executing-plans` → one subagent per task
6. `superpowers:test-driven-development` — red first, then green, then refactor
7. `superpowers:requesting-code-review` → spec compliance check, then code quality
8. `superpowers:finishing-a-development-branch` → merge/PR/cleanup decision

## Required Deliverables

| File | Purpose |
|------|---------|
| `SPEC.md` | Design doc: problem, user stories, architecture, data model, security, tech choices |
| `PLAN.md` | Task breakdown with dependencies, file paths, verification steps |
| `SPEC_PROCESS.md` | Brainstorming log + cold-start validation results |
| `AGENT_LOG.md` | Timestamped dev log: skills used, subagent outputs, human interventions |
| `REFLECTION.md` | 1500-2500 word retrospective |
| `README.md` | Install, run, distribution, key config, security boundaries |
| `.gitlab-ci.yml` | CI with `unit-test` job (last run must pass) |

## Technology Stack

To be decided in SPEC. Constraints: language-agnostic, must support OS credential storage, must produce a distributable artifact (Docker image / binary / package), must have a WebUI.
