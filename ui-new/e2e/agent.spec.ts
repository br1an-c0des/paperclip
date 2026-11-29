import { expect, test } from "./fixtures/test";
import { CHAT_ID, comment } from "./fixtures/world";

// M5: an agent's page opens on its chat; a message goes out (stubbed).

test("the agent page shows its chat and sends a message", async ({ page, api }) => {
  await page.goto("/MSE/agents/m7-test-builder");
  await expect(page.getByRole("heading", { name: "M7 test Builder", level: 1 })).toBeVisible();
  await expect(page.getByText("M7 test Hi, I'm ready when you are.")).toBeVisible();

  const composer = page.getByRole("combobox", { name: "Message M7 test Builder" });
  await composer.fill("M7 test Please start on MSE-1.");
  await page.getByRole("button", { name: "Send", exact: true }).click();

  const sent = await api.waitForWrite("POST", `/issues/${CHAT_ID}/comments`);
  expect(sent.body).toMatchObject({ body: "M7 test Please start on MSE-1." });
  expect((sent.body as { clientRequestId?: unknown }).clientRequestId).toEqual(expect.any(String));
  await expect(page.getByText("M7 test Please start on MSE-1.")).toBeVisible();
  await expect(composer).toHaveValue("");
});

// BRA-50: the page doesn't scroll as a whole. The header stays put, the thread scrolls in its own
// pane above the composer, and the Activity column's frame runs the page's height.
test("the agent chat's header stays put while the thread scrolls on its own", async ({ page, db, phone }) => {
  for (let index = 0; index < 40; index += 1) {
    db.comments.push(comment({ id: `comment-m7-chat-scroll-${index}`, issueId: CHAT_ID, body: `M7 test Long thread, message ${index + 1}.` }));
  }
  await page.goto("/MSE/agents/m7-test-builder");
  const heading = page.getByRole("heading", { name: "M7 test Builder", level: 1 });
  const composer = page.getByRole("combobox", { name: "Message M7 test Builder" });
  const thread = page.locator(".ch-scroll");
  await expect(page.getByText("M7 test Long thread, message 40.")).toBeInViewport();

  // The thread opens at its newest message, inside its own scroller; the window has nothing to scroll.
  const metrics = () =>
    thread.evaluate((element) => ({
      top: element.scrollTop,
      height: element.clientHeight,
      full: element.scrollHeight,
      page: document.documentElement.scrollHeight - window.innerHeight,
    }));
  await expect
    .poll(async () => {
      const now = await metrics();
      return now.full - now.height - now.top;
    })
    .toBeLessThanOrEqual(1);
  const opened = await metrics();
  expect(opened.full).toBeGreaterThan(opened.height);
  expect(opened.page).toBeLessThanOrEqual(0);
  const headerTop = (await heading.boundingBox())!.y;

  // Scrolling the thread to its start leaves the header and the composer where they were.
  await thread.evaluate((element) => element.scrollTo({ top: 0 }));
  await expect.poll(async () => (await metrics()).top).toBe(0);
  await expect(page.getByText("M7 test Long thread, message 1.")).toBeInViewport();
  await expect(heading).toBeInViewport();
  expect((await heading.boundingBox())!.y).toBe(headerTop);
  await expect(composer).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  if (phone) {
    // On a phone the Activity column is a sheet; it still opens over the chat.
    await page.getByRole("button", { name: "Activity", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Activity" })).toBeInViewport();
    return;
  }
  // The Activity column runs the page's height, down to main's bottom gap, beside the thread.
  const side = (await page.locator(".ch-side").boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(side.y + side.height).toBeGreaterThan(viewport.height - 30);
  expect(side.y + side.height).toBeLessThanOrEqual(viewport.height);
  await expect(page.getByRole("heading", { name: "Activity", level: 2 })).toBeInViewport();
});
