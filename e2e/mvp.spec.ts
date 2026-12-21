import { expect, test } from '@playwright/test'

test('une journée est jouable de bout en bout et affiche le bilan', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByTestId('briefing')).toBeVisible()
  await expect(page.getByTestId('game-shell')).toHaveAttribute('data-status', 'briefing')

  await page.getByTestId('start-day').click()
  await expect(page.getByTestId('game-shell')).toHaveAttribute('data-status', 'running')

  // L'événement « médecin en retard » neutralise Dr Martin pendant 90 minutes.
  await expect(page.getByText('Médecin en retard')).toBeVisible()
  await expect(page.getByTestId('staff-dr-1')).toHaveAttribute('data-available', 'false')

  // Accélère jusqu'à la première arrivée en file.
  await page.getByTestId('speed-4').click()
  const firstQueueItem = page.locator('[data-testid^="queue-"]').first()
  await expect(firstQueueItem).toBeVisible({ timeout: 30_000 })

  // Met en pause pour affecter le patient sans pression du temps.
  await page.getByTestId('pause').click()
  await expect(page.getByTestId('game-shell')).toHaveAttribute('data-status', 'paused')

  await firstQueueItem.click()
  const assignButton = page.locator('[data-testid^="assign-"]:not([disabled])').first()
  await expect(assignButton).toBeVisible()
  await assignButton.click()

  // Le patient est pris en charge, puis la consultation se termine en accéléré.
  await page.getByTestId('speed-4').click()
  await expect(page.getByTestId('kpi-seen')).toHaveText(/[1-9]/, { timeout: 30_000 })

  const liveIpc = page.getByTestId('live-ipc')
  await expect(liveIpc).toBeVisible()
  const ipcText = (await liveIpc.textContent()) ?? ''
  const ipcValue = Number(ipcText)
  expect(ipcValue).toBeGreaterThanOrEqual(0)
  expect(ipcValue).toBeLessThanOrEqual(100)

  // Ferme la journée et vérifie le bilan.
  await page.getByTestId('end-day').click()
  await expect(page.getByTestId('game-shell')).toHaveAttribute('data-status', 'ended')
  await expect(page.getByTestId('day-result')).toBeVisible()
  await expect(page.getByTestId('final-ipc')).toHaveText(/^\d{1,3}$/)
  await expect(page.getByTestId('kpi-seen')).toHaveText(/[1-9]/)

  // Rejoue la même graine : retour au briefing, même événement au démarrage.
  await page.getByTestId('replay-day').click()
  await expect(page.getByTestId('game-shell')).toHaveAttribute('data-status', 'briefing')
  await page.getByTestId('start-day').click()
  await expect(page.getByText('Médecin en retard')).toBeVisible()
})

test('la panne ECG du jour 3 se déclenche et la réparation est payante', async ({ page }) => {
  await page.goto('/')

  // Choisit la journée 3 depuis le briefing : panne ECG + contrôle surprise.
  await page.getByTestId('day-3').click()
  await expect(page.getByTestId('briefing')).toContainText('Journée 3')
  await expect(page.getByTestId('equipment-ecg-1')).toHaveAttribute(
    'data-operational',
    'true',
  )

  await page.getByTestId('start-day').click()
  await page.getByTestId('speed-4').click()

  const event = page.getByTestId('event-panne_equipement')
  await expect(event).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('equipment-ecg-1')).toHaveAttribute(
    'data-operational',
    'false',
  )

  await page.getByTestId('pause').click()
  await expect(page.getByTestId('game-shell')).toHaveAttribute('data-status', 'paused')

  const cash = page.getByTestId('kpi-cash')
  const cashBefore = (await cash.textContent()) ?? ''
  await page.getByTestId('repair-ecg-1').click()
  await expect(cash).not.toHaveText(cashBefore)

  // Une réparation est déjà planifiée au plus tôt : le domaine refuse un double paiement.
  await page.getByTestId('repair-ecg-1').click()
  await expect(page.getByTestId('action-error')).toBeVisible()
})
