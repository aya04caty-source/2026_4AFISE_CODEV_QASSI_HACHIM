import { expect, test } from '@playwright/test'

test('progresse de J1 à J2 avec transmission d’état et sauvegarde locale', async ({
  page,
}) => {
  await page.goto('/')

  await expect(page.getByTestId('game-shell')).toHaveAttribute('data-status', 'briefing')
  await expect(page.getByTestId('campaign-briefing')).toContainText('Campagne 1/5')
  await expect(page.getByTestId('campaign-briefing')).toContainText('0 journée(s)')

  await page.getByTestId('start-day').click()
  await expect(page.getByTestId('game-shell')).toHaveAttribute('data-status', 'running')
  await page.getByTestId('end-day').click()
  await expect(page.getByTestId('game-shell')).toHaveAttribute('data-status', 'ended')
  await expect(page.getByTestId('campaign-history')).toContainText('J1')

  await page.getByTestId('next-day').click()
  await expect(page.getByTestId('game-shell')).toHaveAttribute('data-status', 'briefing')
  await expect(page.getByTestId('campaign-briefing')).toContainText('Campagne 2/5')
  await expect(page.getByTestId('campaign-briefing')).toContainText('1 journée(s)')
  await expect(page.getByTestId('campaign-briefing')).toContainText('trésorerie')

  // La campagne est restaurée depuis localStorage après rechargement.
  await page.reload()
  await expect(page.getByTestId('game-shell')).toHaveAttribute('data-status', 'briefing')
  await expect(page.getByTestId('campaign-briefing')).toContainText('Campagne 2/5')
  await expect(page.getByTestId('campaign-briefing')).toContainText('1 journée(s)')
})

test('rejoue une journée déjà réussie sans modifier la campagne', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('start-day').click()
  await page.getByTestId('end-day').click()
  await expect(page.getByTestId('campaign-history')).toContainText('J1')
  const firstHistory = await page.getByTestId('campaign-history').textContent()

  await page.getByTestId('replay-day').click()
  await expect(page.getByTestId('game-shell')).toHaveAttribute('data-status', 'briefing')
  await expect(page.getByTestId('campaign-replay-notice')).toBeVisible()

  await page.getByTestId('start-day').click()
  await page.getByTestId('end-day').click()
  await expect(page.getByTestId('day-result')).toContainText('Rejeu libre')
  await expect(page.getByTestId('campaign-history')).toHaveText(firstHistory ?? '')

  await page.getByTestId('next-day').click()
  await expect(page.getByTestId('game-shell')).toHaveAttribute('data-status', 'briefing')
  await expect(page.getByTestId('campaign-briefing')).toContainText('Campagne 2/5')
  await expect(page.getByTestId('campaign-briefing')).toContainText('1 journée(s)')
})

test('affiche les badges obtenus et manquants au bilan de campagne', async ({ page }) => {
  await page.goto('/')

  // Cinq journées terminées sans patient : le titre Chef d'orchestre est obtenu
  // chaque jour (coordination maximale), les quatre autres titres nominaux manquent.
  for (let day = 1; day <= 5; day += 1) {
    await page.getByTestId('start-day').click()
    await expect(page.getByTestId('game-shell')).toHaveAttribute('data-status', 'running')
    await page.getByTestId('end-day').click()
    await expect(page.getByTestId('game-shell')).toHaveAttribute('data-status', 'ended')
    if (day < 5) {
      await page.getByTestId('next-day').click()
      await expect(page.getByTestId('game-shell')).toHaveAttribute('data-status', 'briefing')
    }
  }

  await expect(page.getByTestId('day-result')).toContainText('Bilan de campagne')
  await expect(page.getByTestId('campaign-summary')).toBeVisible()

  const earned = page.getByTestId('campaign-earned-titles')
  await expect(earned).toBeVisible()
  await expect(earned.getByTestId('badge-earned-chef_orchestre')).toHaveText(
    "Chef d'orchestre",
  )
  await expect(earned.getByTestId('badge-earned-chef_orchestre')).toBeVisible()

  const missing = page.getByTestId('campaign-missing-titles')
  await expect(missing).toBeVisible()
  for (const [id, label] of [
    ['as_imprevu', "As de l'imprévu"],
    ['champion_patients', 'Champion des patients'],
    ['gardien_equipe', "Gardien de l'équipe"],
    ['gestionnaire_prudent', 'Gestionnaire prudent'],
  ] as const) {
    await expect(missing.getByTestId(`badge-missing-${id}`)).toHaveText(label)
  }
  await expect(missing).not.toContainText("Chef d'orchestre")
  await expect(page.getByTestId('campaign-titles')).not.toContainText('Journée noire')
})
