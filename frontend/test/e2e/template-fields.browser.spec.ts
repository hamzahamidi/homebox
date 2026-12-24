import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { EntityOut, EntityTemplateOut, EntityTypeSummary } from "../../lib/api/types/data-contracts";

test("saves appliance and tool template fields through the create dialog", async ({ page, request }) => {
  const suffix = randomUUID();
  const email = `template-fields-${suffix}@example.test`;
  const password = randomUUID();

  const registration = await request.post("/api/v1/users/register", {
    data: { email, name: "Template fields test", password },
  });
  expect(registration.ok(), `Registration returned HTTP ${registration.status()}`).toBe(true);

  const login = await request.post("/api/v1/users/login", {
    data: { username: email, password, stayLoggedIn: false },
  });
  expect(login.ok()).toBe(true);
  const { token, attachmentToken } = (await login.json()) as { token: string; attachmentToken: string };
  const headers = {
    Authorization: token.startsWith("Bearer ") ? token : `Bearer ${token}`,
  };
  const statuses = await request.get("/api/v1/entity-types", { headers });
  expect(statuses.ok()).toBe(true);
  const types = (await statuses.json()) as EntityTypeSummary[];
  const locationResponse = await request.post("/api/v1/entities", {
    headers,
    data: {
      name: "Workshop",
      description: "",
      quantity: 1,
      entityTypeId: types.find(type => type.isLocation)!.id,
    },
  });
  expect(locationResponse.ok()).toBe(true);
  const location = (await locationResponse.json()) as EntityOut;

  const cases = [
    {
      template: "Appliance",
      item: "Kitchen air purifier",
      fields: [
        { name: "Serial / model", initial: "", entered: "AP-0042" },
        { name: "Filter size", initial: "20 × 25 cm", entered: "24 × 30 cm" },
      ],
    },
    {
      template: "Tool",
      item: "Cordless drill",
      fields: [
        { name: "Battery type", initial: "18 V", entered: "20 V" },
        { name: "Optional adapter", initial: "Included", entered: "" },
      ],
    },
  ];

  const url = new URL(login.url()).origin;
  await page.context().addCookies([
    { name: "hb.auth.token", value: token.replace(/^Bearer /, ""), url, httpOnly: true },
    { name: "hb.auth.remember", value: "false", url, httpOnly: true },
    { name: "hb.auth.session", value: "true", url },
    { name: "hb.auth.attachment_token", value: attachmentToken, url },
  ]);
  const templates: EntityTemplateOut[] = [];
  for (const fixture of cases) {
    const response = await request.post("/api/v1/templates", {
      headers,
      data: {
        name: fixture.template,
        defaultName: fixture.item,
        defaultQuantity: 1,
        defaultLocationId: location.id,
        fields: fixture.fields.map(field => ({
          type: "text",
          name: field.name,
          textValue: field.initial,
        })),
      },
    });
    expect(response.ok()).toBe(true);
    templates.push((await response.json()) as EntityTemplateOut);
  }

  for (const [index, fixture] of cases.entries()) {
    if (index === 1) await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/home");
    await expect(page.locator(`a[href="/location/${location.id}"]`).first()).toBeVisible();
    await page.keyboard.press("Shift+Digit1");
    const dialog = page.getByRole("dialog");
    const template = templates[index]!;
    await dialog.getByRole("combobox", { name: "Entity Type" }).click();
    await page.getByRole("option", { name: "Item", exact: true }).click();
    await dialog.getByRole("combobox", { name: "Apply a template" }).click();
    await page.getByRole("option", { name: fixture.template, exact: true }).click();

    for (const field of fixture.fields) {
      const input = dialog.getByRole("textbox", {
        name: field.name,
        exact: true,
      });
      await expect(input).toHaveValue(field.initial);
      await input.fill(field.entered);
    }

    const createdResponse = page.waitForResponse(
      response =>
        response.request().method() === "POST" && response.url().endsWith(`/templates/${template.id}/create-item`)
    );
    await dialog.getByRole("button", { name: "Create", exact: true }).click();
    const created = await createdResponse;
    expect(created.status()).toBe(201);
    const item = (await created.json()) as EntityOut;
    await expect(page).toHaveURL(new RegExp(`/item/${item.id}/?$`));
    await page.reload();

    const savedResponse = await request.get(`/api/v1/entities/${item.id}`, { headers });
    expect(savedResponse.ok()).toBe(true);
    const saved = (await savedResponse.json()) as EntityOut;
    expect(saved.name).toBe(fixture.item);
    expect(saved.fields.map(({ name, textValue }) => ({ name, textValue }))).toEqual(
      fixture.fields.map(({ name, entered }) => ({ name, textValue: entered }))
    );
    for (const field of fixture.fields.filter(field => field.entered)) {
      await expect(page.getByText(field.entered, { exact: true })).toBeVisible();
    }
  }
});
