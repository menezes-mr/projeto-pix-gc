import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import vm from "node:vm";

const source = fs.readFileSync("src/lib/clipboard.ts", "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

function loadCopyToClipboard(globals) {
  const context = { exports: {}, ...globals };
  vm.runInNewContext(js, context);
  return context.exports.copyToClipboard;
}

test("usa navigator.clipboard.writeText quando disponível", async () => {
  let copiedText = "";
  const copyToClipboard = loadCopyToClipboard({
    navigator: {
      clipboard: {
        writeText: async (value) => {
          copiedText = value;
        },
      },
    },
  });

  const ok = await copyToClipboard("chave@pix.com");
  assert.equal(ok, true);
  assert.equal(copiedText, "chave@pix.com");
});

test("usa fallback via textarea e execCommand quando acessado via HTTP sem navigator.clipboard", async () => {
  let appended = null;
  let removed = null;
  let selected = false;
  const copyToClipboard = loadCopyToClipboard({
    navigator: {},
    document: {
      body: {
        appendChild: (el) => {
          appended = el;
        },
        removeChild: (el) => {
          removed = el;
        },
      },
      createElement: () => ({
        value: "",
        style: {},
        setAttribute: () => {},
        focus: () => {},
        select: () => {
          selected = true;
        },
        setSelectionRange: () => {},
      }),
      execCommand: (cmd) => cmd === "copy",
    },
  });

  const ok = await copyToClipboard("00020126330014br.gov.bcb.pix");
  assert.equal(ok, true);
  assert.equal(selected, true);
  assert.equal(appended?.value, "00020126330014br.gov.bcb.pix");
  assert.equal(removed, appended);
});
