import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const css = await readFile(new URL("../src/components/waves-background.css", import.meta.url), "utf8");

test("workbench header uses dark ink on the waves background", () => {
  assert.match(css, /\.workbench-screen\s*\{[^}]*color:\s*var\(--waves-ink\)/s);
  assert.match(css, /\.workbench-screen \.eyebrow\s*\{[^}]*color:\s*var\(--waves-ink\)/s);
});

test("non-featured workbench cards override inherited light text", () => {
  assert.match(css, /\.workbench-card:not\(\.featured\)\s*\{[^}]*color:\s*var\(--waves-ink\)/s);
  assert.match(css, /\.workbench-card:not\(\.featured\)\s+small\s*\{[^}]*color:\s*var\(--waves-muted\)/s);
  assert.match(css, /\.workbench-card:not\(\.featured\)\s+strong\s*\{[^}]*color:\s*#2f2633\s*!important/s);
  assert.match(css, /\.workbench-card:not\(\.featured\)\s*>\s*svg\s*\{[^}]*color:\s*#2f2633\s*!important/s);
});
