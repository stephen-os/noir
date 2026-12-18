import { beforeEach, describe, expect, it, vi } from "vitest";
import { getLeaves } from "react-mosaic-component";

const memory = vi.hoisted(() => {
  const memory = new Map<string, string>();
  // Saved by an older version: two cards and "" for the layout.
  memory.set(
    "noir:agents",
    JSON.stringify([
      { key: "k1", id: "a1", name: "Matthew", cwd: "C:\\dev\\noir" },
      { key: "k2", id: "a2", name: "John", initCommand: "claude --resume s2", sessionId: "s2" },
      { key: "k3", id: "a3", name: "Terminal", kind: "terminal" },
    ]),
  );
  memory.set("noir:mosaic", "");
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => void memory.set(k, v),
  });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  return memory;
});

import {
  closeCard,
  closeCardSession,
  endCardSession,
  focusAgent,
  openAgent,
  resumeEarlier,
  setCardActivity,
  setCardSession,
  useAgents,
  zoomCard,
} from "./agents.store";

const state = () => useAgents.getState();
const leaves = () => (state().layout == null ? [] : getLeaves(state().layout!));

it("loads cards saved by an older version and tiles them", () => {
  expect(state().cards.map((c) => c.name)).toEqual(["Matthew", "John", "Terminal"]);
  expect(leaves()).toEqual(["k1", "k2", "k3"]);
});

it("gives an older agent card without a session one, and saves it at once (#31)", () => {
  const [matthew, john, terminal] = state().cards;
  expect(matthew.sessionId).toMatch(/^[0-9a-f-]{36}$/);
  expect(john.sessionId).toBe("s2");
  expect(terminal.sessionId).toBeUndefined();
  expect(JSON.parse(memory.get("noir:agents")!)[0].sessionId).toBe(matthew.sessionId);
});

describe("agents store", () => {
  beforeEach(() => {
    useAgents.setState({ cards: [], layout: null, fullscreenKey: null, activity: {} });
  });

  it("opens an agent in its folder with the first free name, and a terminal as Terminal", () => {
    openAgent({ cwd: "C:\\dev\\a" });
    openAgent({ cwd: "C:\\dev\\a", kind: "terminal" });
    const [agent, terminal] = state().cards;
    expect(agent).toMatchObject({ name: "Jak", cwd: "C:\\dev\\a" });
    expect(terminal).toMatchObject({ name: "Terminal", kind: "terminal" });
    expect(leaves()).toEqual([agent.key, terminal.key]);
  });

  it("picks each new agent card's own session, and none for a terminal (#31)", () => {
    openAgent({});
    openAgent({});
    openAgent({ kind: "terminal" });
    const [first, second, terminal] = state().cards;
    expect(first.sessionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(second.sessionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(second.sessionId).not.toBe(first.sessionId);
    expect(terminal.sessionId).toBeUndefined();
  });

  it("follows a card to its new session after a /clear", () => {
    openAgent({ cwd: "C:\\dev\\a" });
    const card = state().cards[0];
    setCardSession(card.id, "s9");
    expect(state().cards[0].sessionId).toBe("s9");
  });

  it("closing a card takes it out of the layout, fullscreen and the activity map", () => {
    openAgent({});
    openAgent({});
    const [first, second] = state().cards;
    setCardActivity(first.id, "needs-you");
    focusAgent({ agentId: first.id });
    closeCard(first.key);
    expect(state().cards).toEqual([second]);
    expect(leaves()).toEqual([second.key]);
    expect(state().fullscreenKey).toBeNull();
    expect(state().activity).toEqual({});
  });

  it("focuses a card by session id, and says when none has it", () => {
    openAgent({});
    const card = state().cards[0];
    setCardSession(card.id, "s1");
    expect(focusAgent({ sessionId: "s1" })).toBe(true);
    expect(state().fullscreenKey).toBe(card.key);
    expect(focusAgent({ sessionId: "nope" })).toBe(false);
  });

  it("turns a terminal running claude into an agent, and back when claude exits", () => {
    openAgent({ cwd: "C:\\dev\\a", kind: "terminal" });
    const card = state().cards[0];
    setCardActivity(card.id, "your-turn");

    setCardSession(card.id, "s4");
    expect(state().cards[0]).toMatchObject({ name: "Jak", kind: undefined, sessionId: "s4" });

    endCardSession(card.id);
    expect(state().cards[0]).toMatchObject({ name: "Jak", kind: "terminal" });
    expect(state().cards[0].sessionId).toBeUndefined();
    expect(state().activity).toEqual({});
  });

  it("keeps a card's session when its claude was closed from outside, to resume it (#28)", () => {
    openAgent({ cwd: "C:\\dev\\a" });
    const card = state().cards[0];
    setCardSession(card.id, "s5");
    setCardActivity(card.id, "your-turn");

    closeCardSession(card.id);
    expect(state().cards[0].sessionId).toBe("s5");
    expect(state().activity).toEqual({});
  });

  it("knows the session of a card opened to resume it, before any hook reports it", () => {
    openAgent({ sessionId: "s3" });
    expect(focusAgent({ sessionId: "s3" })).toBe(true);
  });

  it("remembers a card's earlier sessions and restarts it in one (#31)", () => {
    openAgent({ sessionId: "s1" });
    const card = state().cards[0];
    setCardSession(card.id, "s2"); // a /clear
    expect(state().cards[0]).toMatchObject({ sessionId: "s2", earlierSessions: ["s1"] });

    resumeEarlier(card.key, "s1");
    expect(state().cards[0]).toMatchObject({ sessionId: "s1", earlierSessions: ["s2"] });
    expect(state().relaunches[card.key]).toBe(1);

    endCardSession(card.id); // /exit
    expect(state().cards[0]).toMatchObject({ kind: "terminal", earlierSessions: ["s1", "s2"] });
  });

  it("zooms one card's text, keeps it, and puts it back (#30)", () => {
    openAgent({});
    openAgent({});
    const [first, second] = state().cards;
    zoomCard(first.key, 16);
    expect(state().cards[0].fontSize).toBe(16);
    expect(state().cards[1].fontSize).toBeUndefined();
    expect(JSON.parse(memory.get("noir:agents")!)[0].fontSize).toBe(16);

    zoomCard(first.key, undefined);
    expect(state().cards[0].fontSize).toBeUndefined();
    expect(state().cards[1]).toEqual(second);
  });

  it("saves the cards", () => {
    openAgent({ cwd: "C:\\x" });
    expect(JSON.parse(memory.get("noir:agents")!)).toMatchObject([{ cwd: "C:\\x" }]);
  });
});
