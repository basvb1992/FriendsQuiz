import { expect, test } from '@playwright/test';

const unique = () => Math.random().toString(36).slice(2, 8);

const text = {
  nl: { open: 'Ik wil een avond organiseren', before: 'Zo gaat het na je aanvraag', sent: 'Je aanvraag is verstuurd: dit gebeurt er nu',
    steps: ['1. Bevestig je e-mailadres', '2. We beoordelen je aanvraag', '3. Kies je wachtwoord via een link in de mail', '4. Je krijgt toegang'], turn: 'Nu jij', todo: 'Wat jij nu moet doen',
    link: 'de vier stappen', display: 'Weergavenaam', username: 'Gewenste gebruikersnaam', password: 'Kies een wachtwoord',
    reason: 'Waarom wil je quizzen organiseren? (optioneel)', email: 'E-mailadres', send: 'Aanvraag versturen' },
  en: { open: 'I want to host a quiz night', before: 'What happens after you request access', sent: 'Your request is sent: what happens now',
    steps: ['1. Confirm your email address', '2. We review your request', '3. Choose your password with a link in the email', '4. You get access'], turn: 'Your turn', todo: 'What you do now',
    link: 'the four steps', display: 'Display name', username: 'Preferred username', password: 'Choose a password',
    reason: 'Why do you want to host quizzes? (optional)', email: 'Email address', send: 'Send request' },
  es: { open: 'Quiero organizar una noche de concursos', before: 'Qué pasa después de tu solicitud', sent: 'Tu solicitud está enviada: esto es lo que pasa ahora',
    steps: ['1. Confirma tu correo', '2. Revisamos tu solicitud', '3. Elige tu contraseña con un enlace del correo', '4. Obtienes acceso'], turn: 'Tu turno', todo: 'Lo que debes hacer ahora',
    link: 'los cuatro pasos', display: 'Nombre para mostrar', username: 'Nombre de usuario deseado', password: 'Elige una contraseña',
    reason: '¿Por qué quieres organizar concursos? (opcional)', email: 'Correo electrónico', send: 'Enviar solicitud' },
} as const;

for (const language of ['nl', 'en', 'es'] as const) {
  test(`the request screen shows the status steps before and after sending (${language})`, async ({ page }) => {
    const labels = text[language];
    const name = `flow-${unique()}`;
    await page.addInitScript(value => localStorage.setItem('friendsquiz:language', value), language);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/?host=dashboard&request=1');
    const steps = page.locator('#rq-steps');
    await expect(steps.getByRole('heading', { name: labels.before })).toBeVisible();
    expect(await steps.locator('li').count()).toBe(labels.steps.length);
    for (const step of labels.steps) await expect(steps).toContainText(step);
    await expect(page.getByRole('link', { name: labels.link })).toHaveAttribute('href', '#rq-steps');

    // The password is chosen after approval, so the request form no longer asks for one.
    const form = page.locator('form').filter({ has: page.getByRole('button', { name: labels.send, exact: true }) });
    await expect(form.locator('input[type="password"]')).toHaveCount(0);
    await expect(form.getByLabel(labels.password, { exact: true })).toHaveCount(0);
    await expect(form.getByLabel(labels.reason, { exact: true })).not.toHaveAttribute('required', '');
    await expect(form.getByLabel(labels.reason, { exact: true })).toHaveAttribute('maxlength', '300');

    await page.getByLabel(labels.display, { exact: true }).fill('Flow Test');
    await page.getByLabel(labels.username, { exact: true }).fill(name);
    await page.getByLabel(labels.email, { exact: true }).fill(`${name}@example.test`);
    await page.route('**/api/host/account/request', route => route.fulfill({ json: { confirmation: 'queued', devToken: null } }));
    await page.getByRole('button', { name: labels.send }).click();

    await expect(steps.getByRole('heading', { name: labels.sent })).toBeVisible();
    await expect(page.getByRole('button', { name: labels.send })).toHaveCount(0);
    await expect(steps).toContainText(labels.todo);
    await expect(steps.locator('li[aria-current="step"]')).toContainText(labels.steps[0]);
    await expect(steps.locator('li[aria-current="step"]')).toContainText(labels.turn);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
