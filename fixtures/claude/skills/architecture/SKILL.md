---
name: architecture
description: House conventions for structuring systems — boundaries, layering, dependency direction, cohesion/coupling, interfaces, state & data flow, and evolution. Use when designing a new subsystem, planning a larger refactor, or making a structural decision.
disable-model-invocation: true
---

# Architecture Style Guide

House conventions for how systems are structured. These are defaults for
non-trivial design decisions; a well-justified local pattern wins over a generic
rule. Bias toward the **simplest structure that meets the actual requirement** —
never speculative flexibility.

## Guiding Principles

- **Solve the problem in front of you.** No abstraction for a single use, no
  configurability nobody asked for. Structure earns its keep or it goes.
- **Make the change easy, then make the easy change.** Prefer designs that
  localize the *next* likely change over ones that look elegant on a diagram.
- **Explicit over implicit.** Dependencies, boundaries, and data flow should be
  visible in the code, not discovered at runtime.

## Boundaries & Layering

- Split by **capability/feature first**, then by technical layer — not one giant
  bucket of "controllers" or "utils".
- Each module owns its data and exposes a **narrow, intentional interface**;
  callers depend on the interface, not the internals.
- Keep **I/O and frameworks at the edges**; keep domain logic in the center,
  free of transport, persistence, and UI concerns (ports-and-adapters shape).

## Dependencies

- **Dependencies point inward / one direction.** Domain never imports
  infrastructure. Break cycles the moment they appear — a cycle is a design smell.
- **Invert at volatile boundaries**: depend on an abstraction owned by the
  consumer, implemented by the detail. Don't invert stable, obvious dependencies.
- Inject collaborators (constructor DI); avoid hidden globals and service
  locators. A module's dependencies should be readable from its signature.

## Cohesion & Coupling

- **High cohesion**: things that change together live together. **Low coupling**:
  things that change independently don't reach into each other.
- Prefer **composition over inheritance**; use inheritance only for genuine
  substitutable is-a relationships.
- Duplication is cheaper than the wrong abstraction — wait for the third case
  before extracting.

## Interfaces & Contracts

- Design the **contract first**: inputs, outputs, errors, invariants,
  idempotency. Keep interfaces minimal — easy to implement, hard to misuse.
- Make illegal states unrepresentable in the type system where you can.
- Version and evolve public contracts deliberately; additive changes over breaking.

## State & Data Flow

- Prefer **unidirectional, explicit data flow**; make ownership of each piece of
  state clear and single. Immutability by default.
- Isolate side effects; keep the core computation pure and testable.
- Define the **source of truth** for every entity; derive, don't duplicate.

## Cross-Cutting Concerns

- Handle auth, logging, tracing, retries, and transactions at consistent seams
  (middleware/decorators/aspects), not scattered through business logic.
- Design for **observability**: every important decision and failure is logged
  or traced with enough context to diagnose it.
- Fail explicitly and locally; define error/retry/timeout semantics at each
  boundary rather than hoping defaults suffice.

## Evolution

- **Right-size for today's load**, with a known, documented path to scale — not a
  distributed system for a thousand users.
- Prefer reversible decisions; when a decision is hard to reverse, slow down and
  write it down (a short ADR: context, decision, consequences).
- Leave the boundary better than you found it; refactor toward these conventions
  opportunistically, not in a big-bang.

## Documentation

- **One short ADR per significant, hard-to-reverse decision** — why, alternatives,
  trade-offs — kept next to the code.
- A minimal module-level note on its responsibility and boundary; a diagram only
  when it genuinely clarifies. Keep docs close to code so they stay true.
