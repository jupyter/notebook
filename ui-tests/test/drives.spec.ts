// Copyright (c) Jupyter Development Team.
// Distributed under the terms of the Modified BSD License.

import path from 'path';

import { expect, IJupyterLabPageFixture } from '@jupyterlab/galata';

import type { Locator } from '@playwright/test';

import { test } from './fixtures';

const NOTEBOOK = 'simple.ipynb';

const SUBFOLDER = 'subfolder';

test.use({ autoGoto: false });

/**
 * Open a folder in the file browser of the drive, from the root of the drive.
 */
async function openFolder(browser: Locator, folder: string): Promise<void> {
  for (const name of folder.split('/')) {
    await browser
      .locator('.jp-DirListing-item')
      .getByText(name, { exact: true })
      .dblclick();
  }
  await expect(browser.locator('.jp-BreadCrumbs')).toContainText(
    path.basename(folder)
  );
}

/**
 * Create a notebook from the main menu and return the path of the page that
 * opens it.
 */
async function newNotebook(page: IJupyterLabPageFixture): Promise<string> {
  const [notebook] = await Promise.all([
    page.waitForEvent('popup'),
    page.menu.clickMenuItem('File>New>Notebook'),
  ]);
  await notebook.waitForSelector('.jp-NotebookPanel');
  const pathname = decodeURIComponent(new URL(notebook.url()).pathname);
  await notebook.close();
  return pathname;
}

test.describe('Custom drive', () => {
  let drive: Locator;
  let driveTab: Locator;

  test.beforeEach(async ({ context, page, tmpPath }) => {
    // The `test-drive` extension only adds its drive when the tests opt in.
    await context.addInitScript(() => {
      window.localStorage.setItem('test-drive', 'true');
    });
    await page.contents.uploadFile(
      path.resolve(__dirname, `./notebooks/${NOTEBOOK}`),
      `${tmpPath}/${SUBFOLDER}/${NOTEBOOK}`
    );
    await page.goto(`tree/${tmpPath}`);

    drive = page.locator('#main-panel #test-drive-browser');
    driveTab = page.locator('.jp-TreePanel .lm-TabBar-tab', {
      hasText: 'Test Drive',
    });
  });

  test('should show the file browser of the drive in a tab', async ({
    page,
  }) => {
    await expect(page.locator('#main-panel #filebrowser')).toBeVisible();
    await expect(drive).toBeHidden();

    await driveTab.click();

    await expect(drive).toBeVisible();
    await expect(page.locator('#main-panel #filebrowser')).toBeHidden();
  });

  test('should create a notebook in the file browser of the current tab', async ({
    page,
    tmpPath,
  }) => {
    // The drive is added last, it must not replace the default file browser.
    expect(await newNotebook(page)).toEqual(
      `/notebooks/${tmpPath}/Untitled.ipynb`
    );

    await driveTab.click();
    await openFolder(drive, `${tmpPath}/${SUBFOLDER}`);
    expect(await newNotebook(page)).toEqual(
      `/notebooks/TestDrive:${tmpPath}/${SUBFOLDER}/Untitled.ipynb`
    );

    await page.locator('.jp-TreePanel >> text="Files"').click();
    expect(await newNotebook(page)).toEqual(
      `/notebooks/${tmpPath}/Untitled1.ipynb`
    );
  });

  test('should open a notebook of the drive', async ({ page, tmpPath }) => {
    await driveTab.click();
    await openFolder(drive, `${tmpPath}/${SUBFOLDER}`);

    const [notebook] = await Promise.all([
      page.waitForEvent('popup'),
      drive.getByText(NOTEBOOK, { exact: true }).dblclick(),
    ]);

    await expect(notebook.locator('.jp-Notebook')).toContainText(
      'Test Notebook'
    );
    expect(decodeURIComponent(new URL(notebook.url()).pathname)).toEqual(
      `/notebooks/TestDrive:${tmpPath}/${SUBFOLDER}/${NOTEBOOK}`
    );
  });

  test('should not show the file browser of the drive on the notebook page', async ({
    page,
    tmpPath,
  }) => {
    await page.goto(`notebooks/TestDrive:${tmpPath}/${SUBFOLDER}/${NOTEBOOK}`);

    // The page uses the drive, but has no file browser for it.
    await expect(page.locator('.jp-Notebook')).toContainText('Test Notebook');
    await expect(page.locator('#test-drive-browser')).toHaveCount(0);
  });
});
