// @vitest-environment jsdom
import { expect, it } from "vitest";
import { initialResume, parseMarkdown } from "./flow";
import { linkedPaste } from "./clipboardLinks";
import { captureFormat, paintLines } from "./formatBrush";
import { inline } from "./render";
import { project, shortTail } from "./linkedScroll";
import {
  AGENT_CONFIG_KEY,
  loadAgentConfig,
  saveAgentConfig,
} from "./agentConfig";
import { appendLibrary, decodeLibrary, encodeLibrary } from "./libraryBackup";
import { makeEntry } from "./docs";

it("migrates a legacy key and cannot replay it to another endpoint", () => {
  const config = {
    baseUrl: "https://api.example.org",
    model: "m",
    apiKey: "test-secret",
  };
  localStorage.setItem(AGENT_CONFIG_KEY, JSON.stringify(config));
  expect(loadAgentConfig()).toEqual(config);
  expect(localStorage.getItem(AGENT_CONFIG_KEY)).not.toContain("test-secret");
  localStorage.setItem(
    AGENT_CONFIG_KEY,
    JSON.stringify({ baseUrl: "https://other.example.org", model: "m" }),
  );
  expect(loadAgentConfig().apiKey).toBe("");
  saveAgentConfig({ ...config, apiKey: "new-secret" });
  expect(localStorage.getItem(AGENT_CONFIG_KEY)).not.toContain("new-secret");
  expect(loadAgentConfig().apiKey).toBe("new-secret");
  saveAgentConfig({ ...config, apiKey: "" });
  expect(loadAgentConfig().apiKey).toBe("");
});
it("round trips the active item, assigns fresh IDs and rejects partial libraries", () => {
  const items = [makeEntry(initialResume()), makeEntry(initialResume("blank"))];
  const input = JSON.parse(encodeLibrary({ items, activeId: items[1].id }));
  const next = appendLibrary(items, decodeLibrary(input)!);
  expect(next.items).toHaveLength(4);
  expect(next.activeId).toBe(next.items[1].id);
  expect(next.items.slice(2)).toEqual(items);
  expect(new Set(next.items.map((i) => i.id)).size).toBe(4);
  expect(next.items[0].name).not.toBe(items[0].name);
  expect(decodeLibrary(items[0].doc)).toBeUndefined();
  input.documents[1].pictures = [{ src: "invalid" }];
  expect(() => decodeLibrary(input)).toThrow("第 2 份");
  input.active = -1;
  expect(() => decodeLibrary(input)).toThrow();
});
it("keeps only matching links without styles or external images", () => {
  const transfer = (html: string, text = "说明\n项目") =>
    linkedPaste({
      getData: (type: string) => (type === "text/html" ? html : text),
    } as DataTransfer);
  expect(
    transfer(
      '<div>说明</div><a href="https://example.org/(a)"><b>项目</b></a><img src="https://example.org/image">',
    ),
  ).toBe("说明\n[项目](https://example.org/%28a%29)");
  expect(transfer('<a href="javascript:void(0)">项目</a>')).toBeUndefined();
  expect(transfer('<a href="https://example.org">不同</a>')).toBeUndefined();
  expect(transfer('<a href="mailto:a@example.org">邮箱</a>', "")).toBe(
    "[邮箱](mailto:a@example.org)",
  );
});
it("paints heading and emphasis without rewriting link targets or adjacent rows", () => {
  const lines = parseMarkdown(
    '## <span style="color:#885522">**示例**</span>\n[项目](https://example.org) | `API`\n其他',
  );
  const doc = { ...initialResume(), lines };
  const next = paintLines(
    doc,
    [lines[1].id],
    captureFormat({ ...lines[0], align: "right" }),
  );
  expect(next.lines[1]).toMatchObject({
    kind: "section",
    align: "right",
    id: lines[1].id,
  });
  const html = inline(next.lines[1].text);
  for (const part of [
    "<strong",
    'href="https://example.org"',
    "#885522",
    "<code",
  ])
    expect(html).toContain(part);
  expect(next.lines[2]).toBe(lines[2]);
  expect(doc.lines[1].kind).toBe("text");
});
it("maps scroll positions in both directions and detects a short second page only", () => {
  const anchors: [number, number][] = [
    [0, 0],
    [100, 200],
    [400, 350],
  ];
  expect(project(anchors, 250, 0)).toBe(275);
  expect(project(anchors, 275, 1)).toBe(250);
  const piece = {
    line: parseMarkdown("末行")[0],
    start: 0,
    end: 2,
    continued: true,
    height: 100,
  };
  expect(shortTail([[piece], [piece]], 600)).toBe(piece.line.id);
  expect(shortTail([[piece], [piece]], 300)).toBeUndefined();
  expect(shortTail([[piece], [piece], [piece]], 600)).toBeUndefined();
});
