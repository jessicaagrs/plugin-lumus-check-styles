import * as esbuild from "esbuild";
import { readFileSync, writeFileSync, mkdirSync, watch as fsWatch } from "fs";

const watchMode = process.argv.includes("--watch");

async function buildAll() {
  mkdirSync("build", { recursive: true });

  await esbuild.build({
    entryPoints: ["src/code.ts"],
    bundle: true,
    outfile: "build/code.js",
    target: "es2017",
    format: "iife",
    logLevel: "silent",
  });

  const uiResult = await esbuild.build({
    entryPoints: ["ui/ui.ts"],
    bundle: true,
    write: false,
    target: "es2017",
    format: "iife",
    logLevel: "silent",
  });

  const css = readFileSync("ui/styles.css", "utf8");
  const js = uiResult.outputFiles[0].text;
  // A UI do Figma exige um único arquivo HTML: CSS e JS são inlinados aqui.
  const html = readFileSync("ui/ui.html", "utf8")
    .replace("/*__CSS__*/", () => css)
    .replace("/*__JS__*/", () => js);
  writeFileSync("build/ui.html", html);

  console.log(`[build] ok ${new Date().toLocaleTimeString()}`);
}

await buildAll();

if (watchMode) {
  console.log("[watch] observando src/ e ui/ ...");
  let pending = null;
  const trigger = () => {
    clearTimeout(pending);
    pending = setTimeout(() => buildAll().catch((e) => console.error(e.message)), 100);
  };
  fsWatch("src", { recursive: true }, trigger);
  fsWatch("ui", { recursive: true }, trigger);
}
