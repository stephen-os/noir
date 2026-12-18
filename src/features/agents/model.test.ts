import { describe, expect, it } from "vitest";
import { AGENT_NAMES, cardStatus, dropText, nextAgentName, type Card } from "./model";

describe("dropText", () => {
  it("pastes the dropped paths, quoting those with spaces", () => {
    expect(dropText(["C:\\shots\\a.png"])).toBe("C:\\shots\\a.png");
    expect(dropText(["C:\\My Files\\b.txt", "C:\\c.md"])).toBe('"C:\\My Files\\b.txt" C:\\c.md');
  });
});

const card = (name: string, extra: Partial<Card> = {}): Card => ({
  key: name,
  id: name,
  name,
  ...extra,
});

describe("nextAgentName", () => {
  it("takes the first name no card uses", () => {
    expect(nextAgentName([])).toBe("Jak");
    expect(nextAgentName([card("Jak"), card("Keira")])).toBe("Daxter");
  });

  it("uses your own names when you set them", () => {
    expect(nextAgentName([card("Ratchet")], ["Ratchet", "Clank"])).toBe("Clank");
  });

  it("repeats once every name is taken", () => {
    const all = AGENT_NAMES.map((n) => card(n));
    expect(AGENT_NAMES).toContain(nextAgentName(all));
  });
});

describe("cardStatus", () => {
  it("shows needs-you and your-turn only with highlighting on", () => {
    expect(cardStatus("needs-you", true)).toBe("needs-you");
    expect(cardStatus("your-turn", true)).toBe("your-turn");
    expect(cardStatus("needs-you", false)).toBe("active");
    expect(cardStatus(undefined, true)).toBe("active");
  });
});
