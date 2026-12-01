// Copyright (c) Jupyter Development Team.
// Distributed under the terms of the Modified BSD License.

/*
 * A module federation container written by hand, so that the extension needs
 * no build step.
 */
(() => {
  let shared;

  /**
   * Load a module that the application shares.
   */
  const load = async (name) => {
    const [version] = Object.values(shared[name]);
    const factory = await version.get();
    return factory();
  };

  /**
   * Create the plugin that adds the drive and its file browser, the same way
   * the extensions for JupyterLab do.
   */
  const createPlugin = async () => {
    const { IDefaultFileBrowser, IFileBrowserFactory } = await load(
      '@jupyterlab/filebrowser'
    );
    const { Drive } = await load('@jupyterlab/services');

    return {
      id: 'test-drive:plugin',
      autoStart: true,
      // The file browser of the drive must be the last one added.
      requires: [IFileBrowserFactory, IDefaultFileBrowser],
      activate: (app, factory) => {
        // The drive changes the tree page, so the tests opt in.
        if (!window.localStorage.getItem('test-drive')) {
          return;
        }
        // A second drive for the contents of the server.
        const drive = new Drive({ name: 'TestDrive' });
        app.serviceManager.contents.addDrive(drive);

        const browser = factory.createFileBrowser('test-drive-browser', {
          driveName: drive.name,
          restore: false,
        });
        browser.title.caption = 'Test Drive';
        app.shell.add(browser, 'left');
      },
    };
  };

  window._JUPYTERLAB = window._JUPYTERLAB || {};
  window._JUPYTERLAB['test-drive'] = {
    init: (scope) => {
      shared = scope;
    },
    get: async () => {
      const plugin = await createPlugin();
      return () => plugin;
    },
  };
})();
