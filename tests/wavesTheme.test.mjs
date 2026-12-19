import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const stylesheetPath = new URL("../src/components/waves-background.css", import.meta.url);

test("Waves theme tokens are global so app UI inherits the color refresh", async () => {
  const stylesheet = await readFile(stylesheetPath, "utf8");
  const rootTheme = stylesheet.match(/:root\s*\{([^}]*)\}/)?.[1] ?? "";
  for (const token of ["--waves-ink", "--waves-muted", "--waves-surface", "--ink", "--surface"]) {
    assert.match(rootTheme, new RegExp(`${token}\\s*:`), `${token} should be declared on :root`);
  }
});

test("Touch backgrounds avoid an extra compositor animation layer", async () => {
  const stylesheet = await readFile(stylesheetPath, "utf8");
  assert.doesNotMatch(stylesheet, /waves-compositor-drift/);
  assert.match(stylesheet, /\.waves-background__canvas\s*\{/);
});
