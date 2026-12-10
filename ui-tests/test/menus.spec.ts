// Copyright (c) Jupyter Development Team.
// Distributed under the terms of the Modified BSD License.

import path from 'path';

import { test } from './fixtures';

import { expect } from '@jupyterlab/galata';
import { waitForKernelReady } from './utils';

const NOTEBOOK = 'empty.ipynb';

const MENU_PATHS = [
  'File',
  'File>New',
  'File>Save and Export Notebook As',
  'Edit',
  'View',
  'Run',
  'Kernel',
  'Settings',
  'Settings>Theme',
  'Help',
];

test.use({ autoGoto: false });

test.describe('Notebook Menus', () => {
  test.beforeEach(async ({ page, tmpPath }) => {
    await page.contents.uploadFile(
      path.resolve(__dirname, `./notebooks/${NOTEBOOK}`),
      `${tmpPath}/${NOTEBOOK}`
    );
  });

  MENU_PATHS.forEach((menuPath) => {
    test(`Open menu item ${menuPath}`, async ({ page, tmpPath }) => {
      await page.goto(`notebooks/${tmpPath}/${NOTEBOOK}`);
      await waitForKernelReady(page);

      await page.menu.open(menuPath);
      expect(await page.menu.isOpen(menuPath)).toBeTruthy();

      const imageName = `opened-menu-${menuPath.replace(/>/g, '-')}.png`;
      const menu = await page.menu.getOpenMenu();
      expect(menu).toBeDefined();
      expect(await menu?.screenshot()).toMatchSnapshot(imageName.toLowerCase());
    });
  });

  test('Settings Editor opens without leaving the notebook', async ({
    page,
    tmpPath,
  }) => {
    await page.goto(`notebooks/${tmpPath}/${NOTEBOOK}`);
    await expect(page.locator('.jp-Notebook')).toBeVisible();
    const notebookURL = page.url();

    const [settings] = await Promise.all([
      page.context().waitForEvent('page'),
      page.menu.clickMenuItem('Settings>Settings Editor'),
    ]);

    await expect(settings.locator('#setting-editor')).toBeVisible();
    await expect(page).toHaveURL(notebookURL);
    await expect(page.locator('.jp-Notebook')).toBeVisible();
  });

  test('View menu should not have the Text Editor Syntax Highlighting entry', async ({
    page,
    tmpPath,
  }) => {
    await page.goto(`notebooks/${tmpPath}/${NOTEBOOK}`);
    await waitForKernelReady(page);

    await page.menu.open('View');
    expect(
      await page.menu.isOpen('View>Text Editor Syntax Highlighting')
    ).toBeFalsy();
  });
});
