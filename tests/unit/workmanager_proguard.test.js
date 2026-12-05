import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import withWorkManagerProguard from "../../plugins/with-workmanager-proguard.js";

test("ignora reglas comentadas y mantiene una sola regla activa tras repetir el plugin", async () => {
  const directorio = await mkdtemp(join(tmpdir(), "altokke-proguard-"));
  try {
    const ruta = join(directorio, "app", "proguard-rules.pro");
    await mkdir(join(directorio, "app"));
    await writeFile(ruta, "# -keep class androidx.work.impl.WorkDatabase { *; }\n");
    const config = withWorkManagerProguard({});
    const aplicar = config.mods.android.dangerous;
    const mod = { modRequest: { platformProjectRoot: directorio } };
    await aplicar(mod);
    const primero = await readFile(ruta, "utf8");
    await aplicar(mod);
    assert.equal(await readFile(ruta, "utf8"), primero);
    const reglas = primero.split("\n").filter((linea) => linea.startsWith("-keep"));
    assert.deepEqual(reglas, [
      "-keep class androidx.work.impl.WorkDatabase { *; }",
      "-keep class androidx.work.impl.WorkDatabase_Impl { *; }",
    ]);
  } finally {
    await rm(directorio, { recursive: true, force: true });
  }
});
