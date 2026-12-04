import { expect, it } from "vitest";
import { exportFilename } from "./exportName";

it("avoids Windows device filenames, including names with extensions", () => {
  expect(exportFilename("CON", "pdf")).toBe("_CON.pdf");
  expect(exportFilename("LPT¹.archive", "svg")).toBe("_LPT¹.archive.svg");
  expect(exportFilename("COM10", "pdf")).toBe("COM10.pdf");
});

it("replaces control characters and bounds the filename without splitting emoji", () => {
  expect(exportFilename("A\u0000B", "svg")).toBe("A-B.svg");
  expect(exportFilename("🧑".repeat(80), "svg", 0)).toBe(
    "🧑".repeat(60) + "-第1页.svg",
  );
});

it("falls back to a usable name if the truncated prefix is all dots", () => {
  expect(exportFilename(".".repeat(61) + "tail", "pdf")).toBe("简历.pdf");
});
