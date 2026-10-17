import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("../", import.meta.url));
const base = "http://127.0.0.1:4175";
const output = `${root}test-results/`;
mkdirSync(output, { recursive: true });
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "preview",
    "--host",
    "127.0.0.1",
    "--port",
    "4175",
    "--strictPort",
  ],
  { cwd: root, stdio: "pipe" },
);
let serverLog = "";
server.stdout.on("data", (chunk) => {
  serverLog += chunk;
});
server.stderr.on("data", (chunk) => {
  serverLog += chunk;
});
let browser;
let checks = 0;
function passed(message) {
  checks++;
  console.log(`✓ ${message}`);
}
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      const response = await fetch(base);
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {
      /* Wait for the owned preview server. */
    }
    if (server.exitCode !== null) throw new Error(serverLog);
    await delay(100);
  }
  assert.ok(ready, `Preview did not start: ${serverLog}`);
  browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
    args: ["--no-sandbox"],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1080 },
    locale: "ko-KR",
    reducedMotion: "reduce",
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  assert.match(await page.title(), /알고랩/);
  assert.equal(
    await page.locator(".canvas > .block-list > .block-wrap").count(),
    5,
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await page.screenshot({ path: `${output}desktop.png`, fullPage: true });
  passed(
    "Production app renders the Korean learning workspace without overflow",
  );

  const rootCards = page.locator(".canvas > .block-list > .block-wrap");
  const initialText = await rootCards
    .first()
    .locator(".block-text")
    .first()
    .inputValue();
  await page
    .getByRole("button", { name: `${initialText} 아래로 이동`, exact: true })
    .click();
  assert.equal(
    await rootCards.nth(1).locator(".block-text").first().inputValue(),
    initialText,
  );
  await page
    .getByRole("button", { name: `${initialText} 위로 이동`, exact: true })
    .click();
  assert.equal(
    await rootCards.first().locator(".block-text").first().inputValue(),
    initialText,
  );
  passed("Accessible arrows reorder blocks in both directions");

  const handle = rootCards.first().locator(".drag-handle").first();
  const nextDrop = rootCards.nth(1).locator(":scope > .drop-zone");
  await handle.dragTo(nextDrop);
  assert.equal(
    await rootCards.nth(1).locator(".block-text").first().inputValue(),
    initialText,
  );
  passed("Native drag and drop reorders visible blocks");

  await page
    .locator("#sentence")
    .fill(
      "일어나서 세수를 해요. 비가 오면 우산을 챙겨요. 준비물을 3번 확인해요. 학교에 가요.",
    );
  await page.getByRole("button", { name: "작은 단계로 나누기" }).click();
  assert.equal(
    await page.locator(".canvas .algorithm-block.condition").count(),
    1,
  );
  assert.equal(
    await page.locator(".canvas .algorithm-block.repeat").count(),
    1,
  );
  const repeatCount = page.getByRole("spinbutton", { name: "반복 횟수" });
  await repeatCount.fill("2.5");
  assert.equal(await repeatCount.inputValue(), "2");
  assert.equal(
    await page
      .locator(".canvas .repeat > .block-main .block-text")
      .inputValue(),
    "2번 반복하기",
  );
  await page.locator(".canvas .condition-toggle").click();
  assert.equal(
    await page
      .locator(".canvas .condition-toggle")
      .getAttribute("aria-pressed"),
    "false",
  );
  await page.getByRole("button", { name: "한 단계씩", exact: true }).click();
  const total = Number(
    (await page.locator(".execution-detail > span").innerText())
      .split("/")[1]
      .trim(),
  );
  const actions = [];
  for (let i = 0; i < total; i++) {
    actions.push(await page.locator(".execution-detail strong").innerText());
    if (i < total - 1)
      await page
        .getByRole("button", { name: "한 단계씩", exact: true })
        .click();
  }
  assert.equal(actions.filter((text) => /우산/.test(text)).length, 0);
  assert.equal(actions.filter((text) => /준비물/.test(text)).length, 2);
  passed(
    "False condition skips its body and a two-count repeat executes twice",
  );

  await page
    .getByRole("button", { name: "실행 처음으로", exact: true })
    .click();
  await page.getByRole("button", { name: "실행하기", exact: true }).click();
  await page.getByRole("button", { name: "일시 정지", exact: true }).waitFor();
  await page.getByRole("button", { name: "일시 정지", exact: true }).click();
  await page.getByRole("button", { name: "내 알고리즘 점검하기" }).click();
  await page.locator(".feedback-panel").waitFor();
  assert.match(
    await page.locator(".feedback-panel").innerText(),
    /자동 판정하지 않아요/,
  );
  passed("Playback, pause, and honest structural feedback work");

  const blockText = await rootCards
    .first()
    .locator(".block-text")
    .first()
    .inputValue();
  await page
    .getByRole("button", { name: `${blockText} 이동 위치 선택`, exact: true })
    .click();
  await page
    .locator(".move-menu > button")
    .filter({ hasText: "비가 오면" })
    .click();
  assert.equal(
    await page.locator(".canvas .condition .nested-list > .block-wrap").count(),
    2,
  );
  passed(
    "Move menu moves existing actions inside a condition without dragging",
  );

  await page
    .getByRole("button", { name: "학습 기록에 저장", exact: true })
    .click();
  await page.getByRole("button", { name: /내 학습 기록/ }).click();
  await page.locator(".records-list article").waitFor();
  assert.equal(await page.locator(".records-list article").count(), 1);
  await page.getByRole("button", { name: "이어하기" }).click();
  const savedPrompt = await page.locator("#sentence").inputValue();
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.locator("#sentence").inputValue(), savedPrompt);
  assert.equal(
    await page.locator(".canvas .condition .nested-list > .block-wrap").count(),
    2,
  );
  passed("Learning history, restore, and draft persistence survive reload");

  const downloadEvent = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "현재 알고리즘 내려받기", exact: true })
    .click();
  const download = await downloadEvent;
  const savedFile = `${output}algorithm.json`;
  await download.saveAs(savedFile);
  assert.equal(JSON.parse(readFileSync(savedFile, "utf8")).prompt, savedPrompt);
  await page.getByRole("button", { name: /내 학습 기록/ }).click();
  await page.getByLabel("알고리즘 JSON 파일").setInputFiles(savedFile);
  await page.locator(".modal").waitFor({ state: "hidden" });
  assert.equal(await page.locator("#sentence").inputValue(), savedPrompt);
  passed("Algorithm files export as valid JSON and can be imported again");

  await page.getByRole("button", { name: "개념 가이드", exact: true }).click();
  await page.locator(".guide-concepts").waitFor();
  assert.equal(await page.locator(".guide-concept").count(), 3);
  await page.keyboard.press("Shift+Tab");
  assert.equal(
    await page.evaluate(
      () => !!document.activeElement?.closest('[role="dialog"]'),
    ),
    true,
  );
  await page.keyboard.press("Escape");
  await page.locator(".modal").waitFor({ state: "hidden" });
  passed("Concept guide and keyboard focus trap work");

  await page.locator("#sentence").fill("  ");
  await page.getByRole("button", { name: "작은 단계로 나누기" }).click();
  assert.match(await page.getByRole("alert").innerText(), /문장을 먼저/);
  await page.getByRole("button", { name: /비 오는 날 등교 준비/ }).click();
  await page.getByRole("button", { name: "흐름 보기", exact: true }).click();
  assert.equal(
    await page.locator(".large-flow > .flow-list > .flow-item").count(),
    5,
  );
  await page.getByRole("button", { name: "블록 편집", exact: true }).click();
  passed("Empty input validation, templates, and expanded flow view work");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => scrollTo(0, 0));
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await page.screenshot({ path: `${output}mobile.png`, fullPage: true });
  await page.getByRole("button", { name: /비 오는 날 등교 준비/ }).click();
  const mobileText = await rootCards
    .first()
    .locator(".block-text")
    .first()
    .inputValue();
  await page
    .getByRole("button", { name: `${mobileText} 아래로 이동`, exact: true })
    .click();
  assert.equal(
    await rootCards.nth(1).locator(".block-text").first().inputValue(),
    mobileText,
  );
  passed(
    "Mobile layout fits the screen and supports touch-friendly reordering",
  );
  assert.deepEqual(errors, []);
  console.log(`\n${checks} browser checks passed; no uncaught browser errors.`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill("SIGTERM");
}
