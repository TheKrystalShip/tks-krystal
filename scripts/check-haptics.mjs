// check-haptics.mjs — the phone's motor is run by one module. `lib/haptics.js` holds the only call to
// `navigator.vibrate` (and the hand-over to the TKS shell's `vibrate`) in either package; every other
// source asks for a buzz through `buzz` and the `HAPTIC` strengths, so the person's switch, the
// shell's native path and the strengths stay one implementation.
//
//   npm run check:haptics
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("../packages/", import.meta.url).pathname;
const owner = join(root, "krystal", "src", "lib", "haptics.js");
const problems = [];

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]);
}

for (const pkg of ["krystal", "krystal-chat"]) {
  for (const file of walk(join(root, pkg, "src")).filter((f) => /\.(js|jsx)$/.test(f) && f !== owner)) {
    readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      if (/\bvibrate\s*\(|\.vibrate\b|TksShell/.test(line)) problems.push(`${file.slice(root.length)}:${i + 1}: runs the motor itself; use buzz from lib/haptics.js`);
    });
  }
}

if (problems.length) {
  for (const p of problems) console.error(p);
  process.exit(1);
}
console.log("the motor is run by lib/haptics.js alone");
