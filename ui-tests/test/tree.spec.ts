// Copyright (c) Jupyter Development Team.
// Distributed under the terms of the Modified BSD License.

import { test } from './fixtures';

import { expect } from '@jupyterlab/galata';
import type { Page } from '@playwright/test';

const SUBFOLDER = 'subfolder';

/**
 * The routes of the pages opening a document, a console or a terminal.
 */
const ROUTES = ['notebooks', 'edit', 'consoles', 'terminals'];

test('Tree', async ({ page }) => {
  await page.goto('tree');
  const button = await page.$('text="New Notebook"');
  expect(button).toBeDefined();
});

test('should skip to the main content using the keyboard', async ({ page }) => {
  await page.goto('tree');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to Main' })).toBeFocused();

  await page.keyboard.press('Enter');
  const main = page.getByRole('main');
  await expect(main).toBeFocused();

  await page.keyboard.press('Tab');
  await expect(main.locator(':focus')).toHaveCount(1);
});

test('should go to subfolder', async ({ page, tmpPath }) => {
  const dir = `${tmpPath}/${SUBFOLDER}`;
  await page.contents.createDirectory(dir);
  await page.goto(`tree/${dir}`);

  expect(
    await page.waitForSelector(`.jp-FileBrowser-crumbs >> text=/${SUBFOLDER}/`)
  ).toBeTruthy();
});

test('should update url when navigating in filebrowser', async ({
  page,
  tmpPath,
}) => {
  await page.contents.createDirectory(`${tmpPath}/${SUBFOLDER}`);

  await page.dblclick(`.jp-FileBrowser-listing >> text=${SUBFOLDER}`);

  await page.waitForSelector(`.jp-FileBrowser-crumbs >> text=/${SUBFOLDER}/`);

  const url = new URL(page.url());
  expect(url.pathname).toEqual(`/tree/${tmpPath}/${SUBFOLDER}`);
});

test('should create a terminal in the current directory', async ({
  page,
  tmpPath,
}) => {
  const dir = `${tmpPath}/${SUBFOLDER}`;
  const marker = 'terminal-cwd.txt';
  await page.contents.createDirectory(dir);
  await page.filebrowser.refresh();
  await page.dblclick(`.jp-FileBrowser-listing >> text=${SUBFOLDER}`);
  await page.waitForSelector(`.jp-FileBrowser-crumbs >> text=/${SUBFOLDER}/`);

  const [terminal] = await Promise.all([
    page.waitForEvent('popup'),
    page.menu.clickMenuItem('New>Terminal'),
  ]);

  const terminalPanel = terminal.locator('.jp-Terminal');
  await terminalPanel.waitFor();
  await terminalPanel.locator('.xterm-screen').click();
  const input = terminalPanel.locator('[aria-label="Terminal input"]');
  await input.waitFor({ state: 'attached' });
  await expect(input).toBeFocused();
  await terminal.keyboard.type(`pwd > ${marker}`);
  await terminal.keyboard.press('Enter');

  const markerItem = page.locator(`.jp-FileBrowser-listing >> text=${marker}`);
  await expect
    .poll(
      async () => {
        await page.filebrowser.refresh();
        return markerItem.count();
      },
      { timeout: 10_000 }
    )
    .toBeGreaterThan(0);
  await terminal.close();

  const [editor] = await Promise.all([
    page.waitForEvent('popup'),
    markerItem.dblclick(),
  ]);
  await expect(editor.locator('.cm-editor .cm-content')).toContainText(
    `/${dir}`
  );
  await editor.close();
});

test('Should redirect from notebooks route to tree route for directories', async ({
  page,
  tmpPath,
}) => {
  const dir = `${tmpPath}/${SUBFOLDER}`;
  await page.contents.createDirectory(dir);

  // Navigate to the directory via the /notebooks/ route
  await page.goto(`notebooks/${dir}`);

  // Should redirect to /tree/ since the path is a directory
  await page.waitForURL(`**/tree/${dir}`);
  const url = new URL(page.url());
  expect(url.pathname).toEqual(`/tree/${dir}`);
});

ROUTES.forEach((route) => {
  test(`should not route a tree path containing /${route}/`, async ({
    page,
    tmpPath,
  }) => {
    const dir = `${tmpPath}/test/${route}/test`;
    await page.contents.createDirectory(dir);

    const popups: Page[] = [];
    page.on('popup', (popup) => popups.push(popup));

    await page.goto(`tree/${dir}`, { waitUntil: 'networkidle' });

    expect(new URL(page.url()).pathname).toEqual(`/tree/${dir}`);
    await expect(page.locator('.jp-Dialog')).toHaveCount(0);
    expect(popups).toHaveLength(0);
  });
});

test('Should activate file browser tab', async ({ page, tmpPath }) => {
  await page.goto(`tree/${tmpPath}`);
  await page.locator('.jp-TreePanel >> text="Running"').click();

  await expect(
    page.locator('#main-panel #jp-running-sessions-tree')
  ).toBeVisible();

  await page.menu.clickMenuItem('View>File Browser');
  await expect(page.locator('#main-panel #filebrowser')).toBeVisible();
});

test.describe('Toolbar New dropdown', () => {
  test('New > New Folder should create a new folder', async ({
    page,
    tmpPath,
  }) => {
    await page.click('.jp-DropdownMenu >> text="New"');
    await page.click(
      '.lm-Menu [data-command="filebrowser:create-new-directory"]'
    );

    // the new folder is created in inline-rename mode, commit the default name
    await page.waitForSelector('.jp-DirListing-editor');
    await page.keyboard.press('Enter');

    await expect(
      page.locator('.jp-DirListing-item >> text="Untitled Folder"')
    ).toBeVisible();
    expect(
      await page.contents.directoryExists(`${tmpPath}/Untitled Folder`)
    ).toBe(true);
  });

  test('New > New File should create a new file', async ({ page, tmpPath }) => {
    await page.click('.jp-DropdownMenu >> text="New"');
    await page.click('.lm-Menu [data-command="filebrowser:create-new-file"]');

    // the new file is created in inline-rename mode, commit the default name
    await page.waitForSelector('.jp-DirListing-editor');
    await page.keyboard.press('Enter');

    await expect(
      page.locator('.jp-DirListing-item >> text="untitled.txt"')
    ).toBeVisible();
    expect(await page.contents.fileExists(`${tmpPath}/untitled.txt`)).toBe(
      true
    );
  });

  test('New > Console should open a new console', async ({ page }) => {
    await page.click('.jp-DropdownMenu >> text="New"');
    await page.click('.lm-Menu [data-command="console:create"]');

    // choose the default kernel in the kernel selection dialog
    const [consolePage] = await Promise.all([
      page.waitForEvent('popup'),
      page.click('.jp-Dialog >> text="Select"'),
    ]);
    await consolePage.waitForLoadState();

    expect(new URL(consolePage.url()).pathname).toContain('/consoles/');
    await consolePage.waitForSelector('.jp-CodeConsole');
    await consolePage.close();
  });
});

test('File menu should not have the Save and Export Notebook As entry', async ({
  page,
}) => {
  await page.goto('tree');

  await page.menu.open('File');
  const menu = await page.menu.getOpenMenu();
  expect(menu).toBeDefined();
  await expect(menu!.getByText('Save and Export Notebook As')).toHaveCount(0);
});
