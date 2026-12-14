import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { chromium } from "playwright";

const root = process.cwd();
let server;
let browser;
let baseUrl;

test.before(async () => {
  server = createServer(async (request, response) => {
    try {
      const pathname = new URL(request.url, "http://localhost").pathname;
      if (pathname === "/") {
        response.setHeader("Content-Type", "text/html");
        response.end("<!doctype html><body></body>");
        return;
      }
      const file = path.join(root, pathname.slice(1));
      response.setHeader("Content-Type", "text/javascript");
      response.end(await readFile(file));
    } catch {
      response.statusCode = 404;
      response.end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
  browser = await chromium.launch({
    executablePath: existsSync(edgePath) ? edgePath : undefined,
    headless: true,
  });
});

test.after(async () => {
  await browser?.close();
  await new Promise((resolve) => server?.close(resolve));
});

async function statusFixture() {
  const page = await browser.newPage();
  await page.goto(baseUrl);
  await page.evaluate(async (url) => {
    const { createTransferStatusElement } = await import(url);
    const view = createTransferStatusElement();
    document.body.append(view.element);
    globalThis.statusView = view;
  }, `${baseUrl}/src/volviewer/ortho_view.js`);
  return page;
}

test("status quadrant shows no-volume, loading, and ready states", async () => {
  const page = await statusFixture();

  await page.evaluate(() => statusView.showNoVolume());
  assert.equal(await page.locator("[role=status]").textContent(), "No volume selected");

  await page.evaluate(() => statusView.showLoading());
  assert.equal(await page.locator("[role=status]").textContent(), "Loading volume");
  assert.equal(await page.locator("progress").getAttribute("value"), null);

  await page.evaluate(() => statusView.showReady());
  assert.equal(await page.locator("[role=status]").textContent(), "");
  await page.close();
});

test("loading progress updates without replacing or flickering the indicator", async () => {
  const page = await statusFixture();

  const result = await page.evaluate(() => {
    statusView.showLoading(25, 100);
    const indicator = document.querySelector("progress");
    statusView.showLoading(75, 100);
    return {
      sameIndicator: indicator === document.querySelector("progress"),
      label: document.querySelector("[role=status]").textContent,
      value: indicator.value,
      max: indicator.max,
      width: getComputedStyle(indicator).width,
    };
  });

  assert.deepEqual(result, {
    sameIndicator: true,
    label: "Loading volume",
    value: 75,
    max: 100,
    width: "160px",
  });
  await page.close();
});

test("errors persist until a new load starts", async () => {
  const page = await statusFixture();

  await page.evaluate(() => {
    statusView.showError("Renderer error: unavailable");
    statusView.showReady();
  });
  assert.equal(
    await page.locator("[role=status]").textContent(),
    "Renderer error: unavailable",
  );

  await page.evaluate(() => statusView.showLoading());
  assert.equal(await page.locator("[role=status]").textContent(), "Loading volume");
  await page.close();
});
