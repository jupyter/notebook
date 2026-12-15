// Copyright (c) Jupyter Development Team.
// Distributed under the terms of the Modified BSD License.

import path from 'path';

import { expect, galata } from '@jupyterlab/galata';

import { test } from './fixtures';

import { waitForKernelReady } from './utils';

test.use({ autoGoto: false });

test.describe('Top bar', () => {
  test('Kernel logo should be displayed with the kernel name', async ({
    page,
    tmpPath,
  }) => {
    const notebook = 'empty.ipynb';
    await page.contents.uploadFile(
      path.resolve(__dirname, `./notebooks/${notebook}`),
      `${tmpPath}/${notebook}`
    );
    await page.goto(`notebooks/${tmpPath}/${notebook}`);

    await waitForKernelReady(page);

    const logo = page.locator('.jp-NotebookKernelLogo img');
    await expect(logo).toBeVisible();
    await expect(logo).toHaveAttribute('src', /kernelspecs/);
    await expect(logo).toHaveAttribute('title', 'Python 3 (ipykernel)');
  });

  test('The notebook title can be used to rename the notebook with the keyboard', async ({
    page,
    tmpPath,
  }) => {
    const notebook = 'empty.ipynb';
    await page.contents.uploadFile(
      path.resolve(__dirname, `./notebooks/${notebook}`),
      `${tmpPath}/${notebook}`
    );
    await page.goto(`notebooks/${tmpPath}/${notebook}`);
    await waitForKernelReady(page);

    const title = page.getByRole('heading', { name: 'empty', exact: true });
    await expect(title).toBeVisible();
    await page.locator('#jp-NotebookLogo').focus();
    await page.keyboard.press('Tab');
    await expect(title.locator(':focus')).toHaveText('empty');
    await page.keyboard.press('Enter');

    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Rename File');
    await dialog.getByRole('textbox').fill('renamed.ipynb');
    await page.keyboard.press('Enter');

    await expect(page.getByRole('heading', { name: 'renamed' })).toBeVisible();
    await expect(page).toHaveURL(/renamed\.ipynb$/);
  });

  test('Checkpoint indicator should be updated after saving the notebook', async ({
    page,
    tmpPath,
  }) => {
    const notebook = 'empty.ipynb';
    await page.contents.uploadFile(
      path.resolve(__dirname, `./notebooks/${notebook}`),
      `${tmpPath}/${notebook}`
    );
    await page.goto(`notebooks/${tmpPath}/${notebook}`);

    await waitForKernelReady(page);

    // a freshly uploaded notebook does not have a checkpoint yet,
    // so the indicator should be empty
    const checkpoint = page.locator('.jp-NotebookCheckpoint');
    await expect(checkpoint).toHaveText('');

    await page.click('.jp-Cell-inputArea');
    await page
      .locator(
        '.jp-Cell-inputArea >> .cm-editor >> .cm-content[contenteditable="true"]'
      )
      .type('1 + 1');

    // save the notebook, which also creates a checkpoint
    await page.keyboard.press('Escape');
    await page.keyboard.press('ControlOrMeta+S');

    // the indicator is refreshed shortly after the save
    await expect(checkpoint).toContainText('Last Checkpoint:', {
      timeout: 10000,
    });
  });

  test('A notebook with code cells should not be trusted by default', async ({
    page,
    tmpPath,
  }) => {
    // empty.ipynb contains a code cell
    const notebook = 'empty.ipynb';
    await page.contents.uploadFile(
      path.resolve(__dirname, `./notebooks/${notebook}`),
      `${tmpPath}/${notebook}`
    );
    await page.goto(`notebooks/${tmpPath}/${notebook}`);

    await waitForKernelReady(page);

    const trustedButton = page.locator('button.jp-NotebookTrustedStatus');
    await expect(trustedButton).toHaveText('Not Trusted');

    await trustedButton.click();
    const dialog = page.locator('.jp-Dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Trust this notebook?');

    await dialog.locator('.jp-Dialog-button.jp-mod-accept').click();
    await expect(trustedButton).toHaveText('Trusted');
  });

  test('A read-only notebook can be trusted', async ({ page, tmpPath }) => {
    // empty.ipynb contains a code cell
    const notebook = 'empty.ipynb';
    await page.contents.uploadFile(
      path.resolve(__dirname, `./notebooks/${notebook}`),
      `${tmpPath}/${notebook}`
    );
    await galata.Mock.makeNotebookReadonly(page);
    await page.goto(`notebooks/${tmpPath}/${notebook}`);

    await expect(
      page.locator('[data-jp-item-name="read-only-indicator"]')
    ).toBeVisible();

    const trustedButton = page.locator('button.jp-NotebookTrustedStatus');
    await expect(trustedButton).toHaveText('Not Trusted');

    await trustedButton.click();
    const dialog = page.locator('.jp-Dialog');
    await expect(dialog).toContainText('Trust this notebook?');

    await dialog.locator('.jp-Dialog-button.jp-mod-accept').click();
    await expect(trustedButton).toHaveText('Trusted');
  });

  test.describe('View-only mode', () => {
    test.use({
      mockSettings: {
        ...galata.DEFAULT_SETTINGS,
        '@jupyterlab/notebook-extension:tracker': {
          openReadOnlyInViewOnlyMode: true,
        },
      },
    });

    test('A view-only notebook cannot be trusted', async ({
      page,
      tmpPath,
    }) => {
      // empty.ipynb contains a code cell
      const notebook = 'empty.ipynb';
      await page.contents.uploadFile(
        path.resolve(__dirname, `./notebooks/${notebook}`),
        `${tmpPath}/${notebook}`
      );
      await galata.Mock.makeNotebookReadonly(page);
      await page.goto(`notebooks/${tmpPath}/${notebook}`);

      await expect(
        page.locator('[data-jp-item-name="read-only-indicator"]')
      ).toBeVisible();

      const trustedButton = page.locator('button.jp-NotebookTrustedStatus');
      await expect(trustedButton).toHaveText('Not Trusted');

      await trustedButton.click();
      await expect(page.locator('.jp-Dialog')).toHaveCount(0);
      await expect(trustedButton).toHaveText('Not Trusted');
    });
  });

  test('A notebook without code cells should be trusted', async ({
    page,
    tmpPath,
  }) => {
    // simple.ipynb only contains a markdown cell
    const notebook = 'simple.ipynb';
    await page.contents.uploadFile(
      path.resolve(__dirname, `./notebooks/${notebook}`),
      `${tmpPath}/${notebook}`
    );
    await page.goto(`notebooks/${tmpPath}/${notebook}`);

    await waitForKernelReady(page);

    const trustedButton = page.locator('button.jp-NotebookTrustedStatus');
    await expect(trustedButton).toHaveText('Trusted');
  });
});
