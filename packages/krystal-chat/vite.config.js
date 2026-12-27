import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Library build: one ES module per source file (preserveModules), so a consumer's bundler
// tree-shakes per component and the side-effectful modules named in package.json stay the
// only ones it must keep. React, React DOM, Lucide and @thekrystalship/krystal (with its subpaths) are
// the consumer's own copies. The Agent Client Protocol's library is a dependency, reached only from the two
// entries that speak it, so a site without them carries none of it.
//
// The voice detector is the one part that is not a module. Its worker (`src/lib/vad/vadWorker.js`, bundled by esbuild
// with onnxruntime-web into one file), the Silero model, onnxruntime-web's wasm and the notices of what they carry
// are written to `dist/assets/vad/`, untouched by the library build, and `lib/voiceActivity.js` names them with
// `new URL(..., import.meta.url)`, which a site's own build resolves again and emits beside its files.
const LICENCES = ["onnxruntime-web-LICENSE", "onnxruntime-web-ThirdPartyNotices.txt", "silero-vad-LICENSE"];
const HERE = (path) => new URL(path, import.meta.url);

const voiceAssets = () => ({
  name: "krystal-chat-voice-assets",
  async closeBundle() {
    const out = HERE("./dist/assets/vad/");
    mkdirSync(out, { recursive: true });
    await build({
      entryPoints: [fileURLToPath(HERE("./src/lib/vad/vadWorker.js"))],
      outfile: fileURLToPath(new URL("vadWorker.js", out)),
      bundle: true, format: "esm", platform: "browser", target: "es2022", minify: true, logLevel: "warning",
    });
    copyFileSync(HERE("./src/lib/vad/silero_vad.onnx"), new URL("silero_vad.onnx", out));
    copyFileSync(HERE("../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm"), new URL("ort-wasm-simd-threaded.wasm", out));
    // One file of notices beside the wasm, which a site's build emits with it (`NOTICES_URL` in `lib/voiceActivity.js`).
    const notice = (file) => readFileSync(HERE("./licenses/" + file), "utf8").trimEnd();
    writeFileSync(new URL("NOTICES.txt", out), LICENCES.map((file) => "=== " + file + " ===\n\n" + notice(file)).join("\n\n") + "\n");
  },
});

export default defineConfig({
  plugins: [react(), voiceAssets()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    minify: false,
    sourcemap: true,
    lib: {
      entry: { index: "src/index.js", "lib/acpAssistantClient": "src/lib/acpAssistantClient.js", "lib/acpClient": "src/lib/acpClient.js", "lib/acpStandIn": "src/lib/acpStandIn.js" },
      formats: ["es"],
    },
    rollupOptions: {
      external: (id) => /^(react|react-dom|lucide-react|@thekrystalship\/krystal|@agentclientprotocol\/sdk)(\/|$)/.test(id),
      output: {
        preserveModules: true,
        preserveModulesRoot: "src",
        entryFileNames: "[name].js",
      },
    },
  },
});
