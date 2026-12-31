import { expect, type Page } from '@playwright/test';

// The app's own confirm dialog (client/src/confirm.ts): Cancel comes first, the action second.
export async function answerConfirm(page: Page, accept: boolean) {
  const dialog = page.locator('dialog.confirm-dialog');
  await expect(dialog).toBeVisible();
  const message = await dialog.locator('p').textContent() ?? '';
  await dialog.locator('.confirm-actions button').nth(accept ? 1 : 0).click();
  await expect(dialog).toHaveCount(0);
  return message;
}
