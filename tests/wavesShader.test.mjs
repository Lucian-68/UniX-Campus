import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const shaderPath = new URL("../src/components/waves.frag.glsl", import.meta.url);

test("Waves shader keeps the OKLab conversion coefficient from the supplied shader", async () => {
  const shader = await readFile(shaderPath, "utf8");
  assert.match(shader, /0\.0259040371 \* l \+ 0\.7827717662 \* m - 0\.8086757660 \* s/);
});
