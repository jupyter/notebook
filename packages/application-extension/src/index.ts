// Copyright (c) Jupyter Development Team.
// Distributed under the terms of the Modified BSD License.
/**
 * @packageDocumentation
 * @module application-extension
 */

import {
  ILabStatus,
  IRouter,
  ITreePathUpdater,
  JupyterFrontEnd,
  JupyterFrontEndPlugin,
  JupyterLab,
} from '@jupyterlab/application';

import {
  DOMUtils,
  ICommandPalette,
  ISanitizer,
  ISplashScreen,
  IToolbarWidgetRegistry,
  showErrorMessage,
} from '@jupyterlab/apputils';

import { ConsolePanel } from '@jupyterlab/console';

import { PageConfig, PathExt, URLExt } from '@jupyterlab/coreutils';

import { IDocumentManager, renameDialog } from '@jupyterlab/docmanager';

import { DocumentRegistry, DocumentWidget } from '@jupyterlab/docregistry';

import { IFileBrowserFactory } from '@jupyterlab/filebrowser';

import { IMainMenu } from '@jupyterlab/mainmenu';

import {
  ILatexTypesetter,
  IMarkdownParser,
  IRenderMime,
  IRenderMimeRegistry,
  RenderMimeRegistry,
  standardRendererFactories,
} from '@jupyterlab/rendermime';

import {
  ISettingConnector,
  ISettingRegistry,
} from '@jupyterlab/settingregistry';

import { ITranslator, nullTranslator } from '@jupyterlab/translation';

import {
  NotebookApp,
  NotebookShell,
  INotebookShell,
  SidePanel,
  SidePanelHandler,
  SidePanelPalette,
  INotebookPathOpener,
  defaultNotebookPathOpener,
} from '@jupyter-notebook/application';

import { INotebookTree } from '@jupyter-notebook/tree';

import { jupyterIcon } from '@jupyter-notebook/ui-components';

import { SettingConnector } from './settingconnector';

import { PromiseDelegate } from '@lumino/coreutils';

import {
  DisposableDelegate,
  DisposableSet,
  IDisposable,
} from '@lumino/disposable';

import { Menu, Widget } from '@lumino/widgets';

/**
 * A regular expression to match the notebook and editor routes
 */
const DOCUMENT_PATTERN = new RegExp('^/(notebooks|edit)/(.*)$');

/**
 * A regular expression to suppress the file extension from display for .ipynb files.
 */
const STRIP_IPYNB = /\.ipynb$/;

/**
 * The JupyterLab document manager plugin id.
 */
const JUPYTERLAB_DOCMANAGER_PLUGIN_ID =
  '@jupyterlab/docmanager-extension:plugin';

/**
 * The command IDs used by the application plugin.
 */
namespace CommandIDs {
  /**
   * Duplicate the current document and open the new document
   */
  export const duplicate = 'application:duplicate';

  /**
   * Handle local links
   */
  export const handleLink = 'application:handle-local-link';

  /**
   * Toggle Top Bar visibility
   */
  export const toggleTop = 'application:toggle-top';

  /**
   * Toggle side panel visibility
   */
  export const togglePanel = 'application:toggle-panel';

  /**
   * Toggle the Zen mode
   */
  export const toggleZen = 'application:toggle-zen';

  /**
   * Open JupyterLab
   */
  export const openLab = 'application:open-lab';

  /**
   * Open the tree page.
   */
  export const openTree = 'application:open-tree';

  /**
   * Open the Settings Editor.
   */
  export const openSettings = 'settingeditor:open';

  /**
   * Rename the current document
   */
  export const rename = 'application:rename';

  /**
   * Resolve tree path
   */
  export const resolveTree = 'application:resolve-tree';
}

/**
 * Check if the application is dirty before closing the browser tab.
 */
const dirty: JupyterFrontEndPlugin<void> = {
  id: '@jupyter-notebook/application-extension:dirty',
  description:
    'Check if the application is dirty before closing the browser tab.',
  autoStart: true,
  requires: [ILabStatus, ITranslator],
  activate: (
    app: JupyterFrontEnd,
    status: ILabStatus,
    translator: ITranslator
  ): void => {
    if (!(app instanceof NotebookApp)) {
      throw new Error(`${dirty.id} must be activated in Jupyter Notebook.`);
    }
    const trans = translator.load('notebook');
    const message = trans.__(
      'Are you sure you want to exit Jupyter Notebook?\n\nAny unsaved changes will be lost.'
    );

    window.addEventListener('beforeunload', (event) => {
      if (app.status.isDirty) {
        return ((event as any).returnValue = message);
      }
    });
  },
};

/**
 * A plugin to show the file browsers of the custom drives on the tree page
 * only, as tabs of the tree view.
 */
const drives: JupyterFrontEndPlugin<void> = {
  id: '@jupyter-notebook/application-extension:drives',
  description:
    'A plugin to show the file browsers of the custom drives on the tree page only, as tabs of the tree view.',
  requires: [INotebookShell, IFileBrowserFactory],
  optional: [INotebookTree],
  autoStart: true,
  activate: (
    app: JupyterFrontEnd,
    notebookShell: INotebookShell,
    factory: IFileBrowserFactory,
    notebookTree: INotebookTree | null
  ) => {
    const { tracker } = factory;

    /**
     * Move a side panel widget out of its panel if it holds the file browser
     * of a custom drive. Extensions add this file browser to a side panel,
     * sometimes inside another widget.
     */
    const move = (widget: Widget) => {
      const browser = tracker.find(
        (browser) => !!browser.model.driveName && widget.contains(browser)
      );
      if (!browser) {
        return;
      }
      if (!notebookTree) {
        // The other pages show a document, not the files.
        widget.parent = null;
        return;
      }
      // Side panel widgets usually have a caption and no label.
      widget.title.label ||= widget.title.caption || browser.model.driveName;
      notebookTree.addWidget(widget);
    };

    const { leftHandler, rightHandler } = notebookShell;
    for (const handler of [leftHandler, rightHandler]) {
      handler.widgets.forEach(move);
      handler.widgetAdded.connect((sender, widget) => move(widget));
    }
  },
};

/**
 * The application info.
 */
const info: JupyterFrontEndPlugin<JupyterLab.IInfo> = {
  id: '@jupyter-notebook/application-extension:info',
  description: 'Provides application information for the current notebook app.',
  autoStart: true,
  provides: JupyterLab.IInfo,
  activate: (app: JupyterFrontEnd): JupyterLab.IInfo => {
    if (!(app instanceof NotebookApp)) {
      throw new Error(`${info.id} must be activated in Jupyter Notebook.`);
    }
    return app.info;
  },
};

/**
 * The logo plugin.
 */
const logo: JupyterFrontEndPlugin<void> = {
  id: '@jupyter-notebook/application-extension:logo',
  description: 'The logo plugin.',
  autoStart: true,
  activate: (app: JupyterFrontEnd) => {
    const baseUrl = app.serviceManager.serverSettings.baseUrl;
    const node = document.createElement('a');
    node.href = `${baseUrl}tree`;
    node.target = '_blank';
    node.rel = 'noopener noreferrer';
    const logo = new Widget({ node });

    jupyterIcon.element({
      container: node,
      elementPosition: 'center',
      padding: '2px 2px 2px 8px',
      height: '28px',
      width: 'auto',
      cursor: 'pointer',
      margin: 'auto',
    });
    logo.id = 'jp-NotebookLogo';
    app.shell.add(logo, 'top', { rank: 0 });
  },
};

/**
 * A plugin to open documents in the main area.
 */
const opener: JupyterFrontEndPlugin<void> = {
  id: '@jupyter-notebook/application-extension:opener',
  description: 'A plugin to open documents in the main area.',
  autoStart: true,
  requires: [IRouter, IDocumentManager],
  optional: [ISettingRegistry],
  activate: (
    app: JupyterFrontEnd,
    router: IRouter,
    docManager: IDocumentManager,
    settingRegistry: ISettingRegistry | null
  ): void => {
    const { commands, docRegistry } = app;

    const command = 'router:tree';
    commands.addCommand(command, {
      execute: (args: any) => {
        const parsed = args as IRouter.ILocation;
        const matches = parsed.path.match(DOCUMENT_PATTERN) ?? [];
        const [, route, path] = matches;
        if (!path) {
          return;
        }

        app.started.then(async () => {
          const file = decodeURIComponent(path);
          const urlParams = new URLSearchParams(parsed.search);
          let defaultFactory = docRegistry.defaultWidgetFactory(path).name;

          // Explicitly get the default viewers from the settings because
          // JupyterLab might not have had the time to load the settings yet (race condition)
          // Relevant code: https://github.com/jupyterlab/jupyterlab/blob/d56ff811f39b3c10c6d8b6eb27a94624b753eb53/packages/docmanager-extension/src/index.tsx#L265-L293
          if (settingRegistry) {
            const settings = await settingRegistry.load(
              JUPYTERLAB_DOCMANAGER_PLUGIN_ID
            );
            const defaultViewers = settings.get('defaultViewers').composite as {
              [ft: string]: string;
            };
            // get the file types for the path
            const types = docRegistry.getFileTypesForPath(path);
            // for each file type, check if there is a default viewer and if it
            // is available in the docRegistry. If it is the case, use it as the
            // default factory
            types.forEach((ft) => {
              if (
                defaultViewers[ft.name] !== undefined &&
                docRegistry.getWidgetFactory(defaultViewers[ft.name])
              ) {
                defaultFactory = defaultViewers[ft.name];
              }
            });
          }

          const factory = Private.resolveFactory(
            docRegistry,
            urlParams,
            defaultFactory
          );
          // Same rule as the document opener: the notebook page and the edit
          // page load different plugins.
          const factoryRoute = factory.includes('Notebook')
            ? 'notebooks'
            : 'edit';
          const isRequested =
            urlParams.has('factory') || urlParams.has('open-with');
          if (isRequested && factoryRoute !== route) {
            urlParams.delete('factory');
            if (factory === defaultFactory) {
              urlParams.delete('open-with');
            } else {
              urlParams.set('open-with', factory);
            }
            const url = new URL(
              URLExt.join(
                app.serviceManager.serverSettings.baseUrl,
                factoryRoute,
                path
              )
            );
            url.search = urlParams.toString();
            url.hash = parsed.hash;
            window.location.replace(url.toString());
            return;
          }
          const kernelPreference =
            urlParams.get('kernel') === 'none'
              ? { shouldStart: false, shouldReuse: false }
              : undefined;
          const widget = docManager.openOrReveal(
            file,
            factory,
            undefined,
            {
              ref: '_noref',
            },
            kernelPreference
          );

          if (kernelPreference && widget) {
            const { sessionContext } = widget.context;
            /**
             * `kernel=none` only describes how to open the notebook. Drop it
             * as soon as a kernel runs, so a reload reconnects to that session.
             */
            const clearNoKernelQuery = () => {
              if (!sessionContext.session?.kernel) {
                return;
              }

              const url = new URL(window.location.href);
              url.searchParams.delete('kernel');
              window.history.replaceState(
                window.history.state,
                '',
                url.toString()
              );
              sessionContext.kernelChanged.disconnect(clearNoKernelQuery);
            };

            sessionContext.kernelChanged.connect(clearNoKernelQuery);
            clearNoKernelQuery();
          }
        });
      },
      describedBy: {
        args: {
          type: 'object',
          properties: {
            path: {
              type: 'string',
              description: 'The routed URL path to handle.',
            },
            search: {
              type: 'string',
              description: 'The routed URL query string.',
            },
          },
          required: ['path'],
        },
      },
    });

    router.register({ command, pattern: DOCUMENT_PATTERN });
  },
};

/**
 * A plugin to customize menus
 */
const menus: JupyterFrontEndPlugin<void> = {
  id: '@jupyter-notebook/application-extension:menus',
  description: 'A plugin to customize menus.',
  requires: [IMainMenu],
  autoStart: true,
  activate: (app: JupyterFrontEnd, menu: IMainMenu) => {
    // always disable the Tabs menu
    menu.tabsMenu.dispose();

    const page = PageConfig.getOption('notebookPage');
    switch (page) {
      case 'consoles':
      case 'terminals':
      case 'tree':
        menu.editMenu.dispose();
        menu.kernelMenu.dispose();
        menu.runMenu.dispose();
        break;
      case 'edit':
        menu.kernelMenu.dispose();
        menu.runMenu.dispose();
        break;
      default:
        break;
    }
  },
};

/**
 * A plugin to provide a spacer at rank 900 in the menu area
 */
const menuSpacer: JupyterFrontEndPlugin<void> = {
  id: '@jupyter-notebook/application-extension:menu-spacer',
  description: 'A plugin to provide a spacer at rank 900 in the menu area.',
  autoStart: true,
  activate: (app: JupyterFrontEnd) => {
    const menu = new Widget();
    menu.id = DOMUtils.createDomID();
    menu.addClass('jp-NotebookSpacer');
    app.shell.add(menu, 'menu', { rank: 900 });
  },
};

/**
 * Add commands to open other Notebook pages.
 */
const pages: JupyterFrontEndPlugin<void> = {
  id: '@jupyter-notebook/application-extension:pages',
  description: 'Add commands to open other Notebook pages.',
  autoStart: true,
  requires: [ITranslator],
  optional: [ICommandPalette],
  activate: (
    app: JupyterFrontEnd,
    translator: ITranslator,
    palette: ICommandPalette | null
  ): void => {
    const trans = translator.load('notebook');
    const baseUrl = app.serviceManager.serverSettings.baseUrl;

    app.commands.addCommand(CommandIDs.openLab, {
      label: trans.__('Open JupyterLab'),
      execute: () => {
        window.open(URLExt.join(baseUrl, 'lab'));
      },
      describedBy: {
        args: {
          type: 'object',
          properties: {},
        },
      },
    });
    const page = PageConfig.getOption('notebookPage');

    app.commands.addCommand(CommandIDs.openTree, {
      label: trans.__('File Browser'),
      execute: () => {
        if (page === 'tree') {
          app.commands.execute('filebrowser:open-directory');
        } else {
          window.open(URLExt.join(baseUrl, 'tree'));
        }
      },
      describedBy: {
        args: {
          type: 'object',
          properties: {},
        },
      },
    });

    if (
      page === 'notebooks' &&
      !PageConfig.Extension.isDisabled(
        '@jupyterlab/settingeditor-extension:form-ui'
      )
    ) {
      const trans = translator.load('jupyterlab');
      app.commands.addCommand(CommandIDs.openSettings, {
        label: trans.__('Settings Editor'),
        execute: () => {
          window.open(
            URLExt.join(baseUrl, 'tree?settings'),
            '_blank',
            'noopener'
          );
        },
        describedBy: {
          args: {
            type: 'object',
            properties: {},
          },
        },
      });
    } else if (
      page === 'tree' &&
      new URLSearchParams(window.location.search).has('settings')
    ) {
      void app.started.then(() => {
        if (app.commands.hasCommand(CommandIDs.openSettings)) {
          return app.commands.execute(CommandIDs.openSettings);
        }
      });
    }

    if (palette) {
      palette.addItem({
        command: CommandIDs.openLab,
        category: trans.__('View'),
      });
      palette.addItem({
        command: CommandIDs.openTree,
        category: trans.__('View'),
      });
    }
  },
};

/**
 * A plugin to open paths in new browser tabs.
 */
const pathOpener: JupyterFrontEndPlugin<INotebookPathOpener> = {
  id: '@jupyter-notebook/application-extension:path-opener',
  description: 'A plugin to open paths in new browser tabs.',
  autoStart: true,
  provides: INotebookPathOpener,
  activate: (app: JupyterFrontEnd): INotebookPathOpener => {
    return defaultNotebookPathOpener;
  },
};

/**
 * The default paths for a Jupyter Notebook app.
 */
const paths: JupyterFrontEndPlugin<JupyterFrontEnd.IPaths> = {
  id: '@jupyter-notebook/application-extension:paths',
  description: 'The default paths for a Jupyter Notebook app.',
  autoStart: true,
  provides: JupyterFrontEnd.IPaths,
  activate: (app: JupyterFrontEnd): JupyterFrontEnd.IPaths => {
    if (!(app instanceof NotebookApp)) {
      throw new Error(`${paths.id} must be activated in Jupyter Notebook.`);
    }
    return app.paths;
  },
};

/**
 * A plugin providing a rendermime registry.
 */
const rendermime: JupyterFrontEndPlugin<IRenderMimeRegistry> = {
  id: '@jupyter-notebook/application-extension:rendermime',
  description: 'A plugin providing a rendermime registry.',
  autoStart: true,
  provides: IRenderMimeRegistry,
  optional: [
    IDocumentManager,
    ILatexTypesetter,
    ISanitizer,
    IMarkdownParser,
    ITranslator,
    INotebookPathOpener,
  ],
  activate: (
    app: JupyterFrontEnd,
    docManager: IDocumentManager | null,
    latexTypesetter: ILatexTypesetter | null,
    sanitizer: IRenderMime.ISanitizer | null,
    markdownParser: IMarkdownParser | null,
    translator: ITranslator | null,
    notebookPathOpener: INotebookPathOpener | null
  ) => {
    const trans = (translator ?? nullTranslator).load('jupyterlab');
    const opener = notebookPathOpener ?? defaultNotebookPathOpener;
    if (docManager) {
      app.commands.addCommand(CommandIDs.handleLink, {
        label: trans.__('Handle Local Link'),
        execute: (args) => {
          const path = args['path'] as string | undefined | null;
          if (path === undefined || path === null) {
            return;
          }
          return docManager.services.contents
            .get(path, { content: false })
            .then((model) => {
              const baseUrl = app.serviceManager.serverSettings.baseUrl;
              opener.open({
                prefix: URLExt.join(baseUrl, 'tree'),
                path: model.path,
                target: '_blank',
              });
            })
            .catch((error) => {
              if (error?.response?.status === 404) {
                error.message = trans.__('Could not find path: %1', path);
              }
              void showErrorMessage(trans.__('Cannot open'), error);
            });
        },
        describedBy: {
          args: {
            type: 'object',
            properties: {
              path: {
                type: 'string',
                description: 'The local path to open.',
              },
            },
            required: ['path'],
          },
        },
      });
    }
    return new RenderMimeRegistry({
      initialFactories: standardRendererFactories,
      trustHandler: {
        markTrusted: (node: HTMLElement) => {
          app.commandLinker.markTrusted(node);
        },
        unmarkTrusted: (node: HTMLElement) => {
          app.commandLinker.unmarkTrusted(node);
        },
      },
      linkHandler: !docManager
        ? undefined
        : {
            handleLink: (node: HTMLElement, path: string, id?: string) => {
              // If node has the download attribute explicitly set, use the
              // default browser downloading behavior.
              if (node.tagName === 'A' && node.hasAttribute('download')) {
                return;
              }
              node.addEventListener('click', (event: MouseEvent) => {
                event.preventDefault();
                void app.commands.execute(CommandIDs.handleLink, {
                  path,
                  id,
                });
              });
            },
          },
      latexTypesetter: latexTypesetter ?? undefined,
      markdownParser: markdownParser ?? undefined,
      translator: translator ?? undefined,
      sanitizer: sanitizer ?? undefined,
    });
  },
};

/**
 * The default Jupyter Notebook application shell.
 */
const shell: JupyterFrontEndPlugin<INotebookShell> = {
  id: '@jupyter-notebook/application-extension:shell',
  description: 'The default Jupyter Notebook application shell.',
  autoStart: true,
  provides: INotebookShell,
  optional: [ISettingRegistry],
  activate: (
    app: JupyterFrontEnd,
    settingRegistry: ISettingRegistry | null
  ) => {
    if (!(app.shell instanceof NotebookShell)) {
      throw new Error(`${shell.id} did not find a NotebookShell instance.`);
    }
    const notebookShell = app.shell;

    if (settingRegistry) {
      settingRegistry
        .load(shell.id)
        .then((settings) => {
          // Add a layer of customization to support app shell mode
          const customLayout = settings.composite['layout'] as any;

          // Restore the layout.
          void notebookShell.restoreLayout(customLayout);
        })
        .catch((reason) => {
          console.error('Fail to load settings for the layout restorer.');
          console.error(reason);
        });
    }

    return notebookShell;
  },
};

/**
 * The default splash screen provider.
 */
const splash: JupyterFrontEndPlugin<ISplashScreen> = {
  id: '@jupyter-notebook/application-extension:splash',
  description: 'Provides an empty splash screen.',
  autoStart: true,
  provides: ISplashScreen,
  activate: (app: JupyterFrontEnd) => {
    const { restored } = app;
    const splash = document.createElement('div');
    splash.style.position = 'absolute';
    splash.style.width = '100%';
    splash.style.height = '100%';
    splash.style.zIndex = '10';

    return {
      show: (light = true) => {
        splash.style.backgroundColor = light ? 'white' : '#111111';
        document.body.appendChild(splash);
        return new DisposableDelegate(async () => {
          await restored;
          document.body.removeChild(splash);
        });
      },
    };
  },
};

/**
 * The default JupyterLab application status provider.
 */
const status: JupyterFrontEndPlugin<ILabStatus> = {
  id: '@jupyter-notebook/application-extension:status',
  description: 'The default JupyterLab application status provider.',
  autoStart: true,
  provides: ILabStatus,
  activate: (app: JupyterFrontEnd) => {
    if (!(app instanceof NotebookApp)) {
      throw new Error(`${status.id} must be activated in Jupyter Notebook.`);
    }
    return app.status;
  },
};

/**
 * A plugin to display the document title in the browser tab title
 */
const tabTitle: JupyterFrontEndPlugin<void> = {
  id: '@jupyter-notebook/application-extension:tab-title',
  description:
    'A plugin to display the document title in the browser tab title.',
  autoStart: true,
  requires: [INotebookShell],
  activate: (app: JupyterFrontEnd, shell: INotebookShell) => {
    const setTabTitle = () => {
      const current = shell.currentWidget;
      if (current instanceof ConsolePanel) {
        const update = () => {
          const title =
            current.sessionContext.path || current.sessionContext.name;
          const basename = PathExt.basename(title);
          // Strip the ".ipynb" suffix from filenames for display in tab titles.
          document.title = basename.replace(STRIP_IPYNB, '');
        };
        current.sessionContext.sessionChanged.connect(update);
        update();
        return;
      } else if (current instanceof DocumentWidget) {
        const update = () => {
          const basename = PathExt.basename(current.context.path);
          document.title = basename.replace(STRIP_IPYNB, '');
        };
        current.context.pathChanged.connect(update);
        update();
      }
    };

    shell.currentChanged.connect(setTabTitle);
    setTabTitle();
  },
};

/**
 * A plugin to display and rename the title of a file
 */
const title: JupyterFrontEndPlugin<void> = {
  id: '@jupyter-notebook/application-extension:title',
  description: 'A plugin to display and rename the title of a file.',
  autoStart: true,
  requires: [INotebookShell, ITranslator],
  optional: [IDocumentManager, IRouter, IToolbarWidgetRegistry],
  activate: (
    app: JupyterFrontEnd,
    shell: INotebookShell,
    translator: ITranslator,
    docManager: IDocumentManager | null,
    router: IRouter | null,
    toolbarRegistry: IToolbarWidgetRegistry | null
  ) => {
    const { commands } = app;
    const trans = translator.load('notebook');

    const node = document.createElement('div');
    if (toolbarRegistry) {
      toolbarRegistry.addFactory('TopBar', 'widgetTitle', (toolbar) => {
        const widget = new Widget({ node });
        widget.id = 'jp-title';
        return widget;
      });
    }

    const addTitle = async (): Promise<void> => {
      const current = shell.currentWidget;
      if (!current || !(current instanceof DocumentWidget)) {
        return;
      }
      if (node.children.length > 0) {
        return;
      }

      const h = document.createElement('h1');
      h.textContent = current.title.label.replace(STRIP_IPYNB, '');
      node.appendChild(h);
      node.style.marginLeft = '10px';
      if (!docManager) {
        return;
      }

      const isEnabled = () => {
        const { currentWidget } = shell;
        return !!(currentWidget && docManager.contextForWidget(currentWidget));
      };

      commands.addCommand(CommandIDs.duplicate, {
        label: () => trans.__('Duplicate'),
        isEnabled,
        execute: async () => {
          if (!isEnabled()) {
            return;
          }

          // Duplicate the file, and open the new file.
          const result = await docManager.duplicate(current.context.path);
          await commands.execute('docmanager:open', { path: result.path });
        },
        describedBy: {
          args: {
            type: 'object',
            properties: {},
          },
        },
      });

      commands.addCommand(CommandIDs.rename, {
        label: () => trans.__('Rename…'),
        isEnabled,
        execute: async () => {
          if (!isEnabled()) {
            return;
          }

          try {
            const result = await renameDialog(docManager, current.context);

            // activate the current widget to bring the focus
            if (current) {
              current.activate();
            }

            if (result === null) {
              return;
            }
          } catch (error) {
            showErrorMessage(
              trans.__('Rename Error'),
              (error as Error).message ||
                trans.__('An error occurred while renaming the file.')
            );
            return;
          }

          const newPath = current.context.path;
          const basename = PathExt.basename(newPath);

          h.textContent = basename.replace(STRIP_IPYNB, '');
          if (!router) {
            return;
          }
          const matches = router.current.path.match(DOCUMENT_PATTERN) ?? [];
          const [, route, path] = matches;
          if (!route || !path) {
            return;
          }
          const encoded = encodeURIComponent(newPath);
          router.navigate(`/${route}/${encoded}`, {
            skipRouting: true,
          });
        },
        describedBy: {
          args: {
            type: 'object',
            properties: {},
          },
        },
      });

      node.onclick = async () => {
        void commands.execute(CommandIDs.rename);
      };
    };

    shell.currentChanged.connect(addTitle);
    void addTitle();
  },
};

/**
 * Plugin to toggle the top header visibility.
 */
const topVisibility: JupyterFrontEndPlugin<void> = {
  id: '@jupyter-notebook/application-extension:top',
  description: 'Plugin to toggle the top header visibility.',
  requires: [INotebookShell, ITranslator],
  optional: [ISettingRegistry, ICommandPalette],
  activate: (
    app: JupyterFrontEnd<JupyterFrontEnd.IShell>,
    notebookShell: INotebookShell,
    translator: ITranslator,
    settingRegistry: ISettingRegistry | null,
    palette: ICommandPalette | null
  ) => {
    const trans = translator.load('notebook');
    const top = notebookShell.top;
    const pluginId = topVisibility.id;

    app.commands.addCommand(CommandIDs.toggleTop, {
      label: trans.__('Show Header'),
      execute: () => {
        top.setHidden(top.isVisible);
        if (settingRegistry) {
          void settingRegistry.set(
            pluginId,
            'visible',
            top.isVisible ? 'yes' : 'no'
          );
        }
      },
      isToggled: () => top.isVisible,
      describedBy: {
        args: {
          type: 'object',
          properties: {},
        },
      },
    });

    let adjustToScreen = false;

    if (settingRegistry) {
      const loadSettings = settingRegistry.load(pluginId);
      const updateSettings = (settings: ISettingRegistry.ISettings): void => {
        // 'visible' property from user preferences or default settings
        let visible = settings.get('visible').composite;
        if (settings.user.visible !== undefined) {
          visible = settings.user.visible;
        }
        top.setHidden(visible === 'no');
        // adjust to screen from user preferences or default settings
        adjustToScreen = visible === 'automatic';
      };

      Promise.all([loadSettings, app.restored])
        .then(([settings]) => {
          updateSettings(settings);
          settings.changed.connect((settings) => {
            updateSettings(settings);
          });
        })
        .catch((reason: Error) => {
          console.error(reason.message);
        });
    }

    if (palette) {
      palette.addItem({
        command: CommandIDs.toggleTop,
        category: trans.__('View'),
      });
    }

    const onChanged = (): void => {
      if (!adjustToScreen) {
        return;
      }
      if (app.format === 'desktop') {
        notebookShell.expandTop();
      } else {
        notebookShell.collapseTop();
      }
    };

    // listen on format change (mobile and desktop) to make the view more compact
    app.formatChanged.connect(onChanged);
  },
  autoStart: true,
};

/**
 * Plugin to toggle the left or right side panel's visibility.
 */
const sidePanelVisibility: JupyterFrontEndPlugin<void> = {
  id: '@jupyter-notebook/application-extension:sidepanel',
  description: 'Plugin to toggle the visibility of left or right side panel.',
  requires: [INotebookShell, ITranslator],
  optional: [IMainMenu, ICommandPalette],
  autoStart: true,
  activate: (
    app: JupyterFrontEnd<JupyterFrontEnd.IShell>,
    notebookShell: INotebookShell,
    translator: ITranslator,
    menu: IMainMenu | null,
    palette: ICommandPalette | null
  ) => {
    const trans = translator.load('notebook');

    /* Arguments for togglePanel command:
     * side, left or right area
     * title, widget title to show in the menu
     * id, widget ID to activate in the side panel
     */
    app.commands.addCommand(CommandIDs.togglePanel, {
      label: (args) => trans.__('Show %1', args['title'] as string),
      caption: (args) => {
        // We do not substitute the parameter into the string because the parameter is not
        // localized (e.g., it is always 'left') even though the string is localized.
        if (args['side'] === 'left') {
          return trans.__(
            'Show %1 in the left sidebar',
            args['title'] as string
          );
        } else if (args['side'] === 'right') {
          return trans.__(
            'Show %1 in the right sidebar',
            args['title'] as string
          );
        }
        return trans.__('Show %1 in the sidebar', args['title'] as string);
      },
      execute: (args) => {
        switch (args['side'] as string) {
          case 'left':
            if (notebookShell.leftCollapsed) {
              notebookShell.expandLeft(args.id as string);
            } else if (
              notebookShell.leftHandler.currentWidget?.id !== args.id
            ) {
              notebookShell.expandLeft(args.id as string);
            } else {
              notebookShell.collapseLeft();
              if (notebookShell.currentWidget) {
                notebookShell.activateById(notebookShell.currentWidget.id);
              }
            }
            break;
          case 'right':
            if (notebookShell.rightCollapsed) {
              notebookShell.expandRight(args.id as string);
            } else if (
              notebookShell.rightHandler.currentWidget?.id !== args.id
            ) {
              notebookShell.expandRight(args.id as string);
            } else {
              notebookShell.collapseRight();
              if (notebookShell.currentWidget) {
                notebookShell.activateById(notebookShell.currentWidget.id);
              }
            }
            break;
        }
      },
      isToggled: (args) => {
        switch (args['side'] as string) {
          case 'left': {
            if (notebookShell.leftCollapsed) {
              return false;
            }
            const currentWidget = notebookShell.leftHandler.currentWidget;
            if (!currentWidget) {
              return false;
            }

            return currentWidget.id === (args['id'] as string);
          }
          case 'right': {
            if (notebookShell.rightCollapsed) {
              return false;
            }
            const currentWidget = notebookShell.rightHandler.currentWidget;
            if (!currentWidget) {
              return false;
            }

            return currentWidget.id === (args['id'] as string);
          }
        }
        return false;
      },
      describedBy: {
        args: {
          type: 'object',
          properties: {
            side: {
              type: 'string',
              enum: ['left', 'right'],
              description: 'The side panel area to toggle.',
            },
            title: {
              type: 'string',
              description: 'The title of the side panel widget.',
            },
            id: {
              type: 'string',
              description: 'The widget id to show or hide in the side panel.',
            },
          },
          required: ['side', 'title', 'id'],
        },
      },
    });

    const sidePanelMenu: { [area in SidePanel.Area]: IDisposable | null } = {
      left: null,
      right: null,
    };

    /**
     * The function which adds entries to the View menu for each widget of a side panel.
     *
     * @param area - 'left' or 'right', the area of the side panel.
     * @param entryLabel - the name of the main entry in the View menu for that side panel.
     */
    const updateMenu = (area: SidePanel.Area, entryLabel: string) => {
      if (menu === null) {
        return;
      }

      // Remove the previous menu entry for this side panel.
      sidePanelMenu[area]?.dispose();
      sidePanelMenu[area] = null;

      // Nothing to add to the View menu if the side panel has no widget.
      const widgets = Array.from(notebookShell.widgets(area));
      if (widgets.length === 0) {
        return;
      }

      // Creates a new menu entry and populates it with side panel widgets.
      const newMenu = new Menu({ commands: app.commands });
      newMenu.title.label = entryLabel;

      for (const widget of widgets) {
        newMenu.addItem({
          command: CommandIDs.togglePanel,
          args: {
            side: area,
            title: widget.title.caption,
            id: widget.id,
          },
        });
      }

      // Add the menu to the main menu entry.
      sidePanelMenu[area] = menu.viewMenu.addItem({
        type: 'submenu',
        submenu: newMenu,
      });
    };

    app.restored.then(() => {
      // Create menu entries for the left and right panel.
      if (menu) {
        const getSidePanelLabel = (area: SidePanel.Area): string => {
          if (area === 'left') {
            return trans.__('Left Sidebar');
          } else {
            return trans.__('Right Sidebar');
          }
        };
        const leftArea = notebookShell.leftHandler.area;
        const leftLabel = getSidePanelLabel(leftArea);
        updateMenu(leftArea, leftLabel);

        const rightArea = notebookShell.rightHandler.area;
        const rightLabel = getSidePanelLabel(rightArea);
        updateMenu(rightArea, rightLabel);

        const handleSidePanelChange = (
          sidePanel: SidePanelHandler,
          widget: Widget
        ) => {
          const label = getSidePanelLabel(sidePanel.area);
          updateMenu(sidePanel.area, label);
        };

        notebookShell.leftHandler.widgetAdded.connect(handleSidePanelChange);
        notebookShell.leftHandler.widgetRemoved.connect(handleSidePanelChange);
        notebookShell.rightHandler.widgetAdded.connect(handleSidePanelChange);
        notebookShell.rightHandler.widgetRemoved.connect(handleSidePanelChange);
      }

      // Add palette entries for side panels.
      if (palette) {
        const sidePanelPalette = new SidePanelPalette({
          commandPalette: palette as ICommandPalette,
          command: CommandIDs.togglePanel,
          translator,
        });

        notebookShell.leftHandler.widgets.forEach((widget) => {
          sidePanelPalette.addItem(widget, notebookShell.leftHandler.area);
        });

        notebookShell.rightHandler.widgets.forEach((widget) => {
          sidePanelPalette.addItem(widget, notebookShell.rightHandler.area);
        });

        // Update menu and palette when widgets are added or removed from side panels.
        const addItem = (sidePanel: SidePanelHandler, widget: Widget) => {
          // A plugin can move the widget out of the panel during the signal.
          if (sidePanel.has(widget.id)) {
            sidePanelPalette.addItem(widget, sidePanel.area);
          }
        };
        notebookShell.leftHandler.widgetAdded.connect(addItem);
        notebookShell.leftHandler.widgetRemoved.connect((sidePanel, widget) => {
          sidePanelPalette.removeItem(widget, sidePanel.area);
        });
        notebookShell.rightHandler.widgetAdded.connect(addItem);
        notebookShell.rightHandler.widgetRemoved.connect(
          (sidePanel, widget) => {
            sidePanelPalette.removeItem(widget, sidePanel.area);
          }
        );
      }
    });
  },
};

/**
 * A plugin for defining keyboard shortcuts specific to the notebook application.
 */
const shortcuts: JupyterFrontEndPlugin<void> = {
  id: '@jupyter-notebook/application-extension:shortcuts',
  description:
    'A plugin for defining keyboard shortcuts specific to the notebook application.',
  autoStart: true,
  activate: (app: JupyterFrontEnd) => {
    // for now this plugin is mostly useful for defining keyboard shortcuts
    // specific to the notebook application
  },
};

/**
 * The default tree route resolver plugin.
 */
const tree: JupyterFrontEndPlugin<JupyterFrontEnd.ITreeResolver> = {
  id: '@jupyter-notebook/application-extension:tree-resolver',
  description: 'The default tree route resolver plugin.',
  autoStart: true,
  requires: [IRouter],
  provides: JupyterFrontEnd.ITreeResolver,
  activate: (
    app: JupyterFrontEnd,
    router: IRouter
  ): JupyterFrontEnd.ITreeResolver => {
    const { commands } = app;
    const set = new DisposableSet();
    const delegate = new PromiseDelegate<JupyterFrontEnd.ITreeResolver.Paths>();

    const treePattern = new RegExp('/(/tree/.*)?');

    set.add(
      commands.addCommand(CommandIDs.resolveTree, {
        execute: (async (args: IRouter.ILocation) => {
          if (set.isDisposed) {
            return;
          }

          const query = URLExt.queryStringToObject(args.search ?? '');
          const browser = query['file-browser-path'] || '';

          // Remove the file browser path from the query string.
          delete query['file-browser-path'];

          // Clean up artifacts immediately upon routing.
          set.dispose();

          delegate.resolve({ browser, file: PageConfig.getOption('treePath') });
        }) as (args: any) => Promise<void>,
        describedBy: {
          args: {
            type: 'object',
            properties: {
              search: {
                type: 'string',
                description: 'The routed URL query string.',
              },
            },
          },
        },
      })
    );
    set.add(
      router.register({ command: CommandIDs.resolveTree, pattern: treePattern })
    );

    // If a route is handled by the router without the tree command being
    // invoked, resolve to `null` and clean up artifacts.
    const listener = () => {
      if (set.isDisposed) {
        return;
      }
      set.dispose();
      delegate.resolve(null);
    };
    router.routed.connect(listener);
    set.add(
      new DisposableDelegate(() => {
        router.routed.disconnect(listener);
      })
    );

    return { paths: delegate.promise };
  },
};

/**
 * Plugin to update tree path.
 */
const treePathUpdater: JupyterFrontEndPlugin<ITreePathUpdater> = {
  id: '@jupyter-notebook/application-extension:tree-updater',
  description: 'Plugin to update tree path.',
  requires: [IRouter],
  provides: ITreePathUpdater,
  activate: (app: JupyterFrontEnd, router: IRouter) => {
    function updateTreePath(treePath: string) {
      if (treePath !== PageConfig.getOption('treePath')) {
        const path = URLExt.join(
          PageConfig.getOption('baseUrl') || '/',
          'tree',
          URLExt.encodeParts(treePath)
        );
        router.navigate(path, { skipRouting: true });
        // Persist the new tree path to PageConfig as it is used elsewhere at runtime.
        PageConfig.setOption('treePath', treePath);
      }
    }
    return updateTreePath;
  },
  autoStart: true,
};

/**
 * Translator plugin
 */
const translator: JupyterFrontEndPlugin<void> = {
  id: '@jupyter-notebook/application-extension:translator',
  description: 'Translator plugin',
  requires: [INotebookShell, ITranslator],
  autoStart: true,
  activate: (
    app: JupyterFrontEnd,
    notebookShell: INotebookShell,
    translator: ITranslator
  ) => {
    notebookShell.translator = translator;
  },
};

/**
 * Zen mode plugin
 */
const zen: JupyterFrontEndPlugin<void> = {
  id: '@jupyter-notebook/application-extension:zen',
  description: 'Zen mode plugin.',
  autoStart: true,
  requires: [ITranslator],
  optional: [ICommandPalette, INotebookShell],
  activate: (
    app: JupyterFrontEnd,
    translator: ITranslator,
    palette: ICommandPalette | null,
    notebookShell: INotebookShell | null
  ): void => {
    const { commands } = app;
    const elem = document.documentElement;
    const trans = translator.load('notebook');

    const toggleOn = () => {
      notebookShell?.collapseTop();
      notebookShell?.menu.setHidden(true);
      zenModeEnabled = true;
    };

    const toggleOff = () => {
      notebookShell?.expandTop();
      notebookShell?.menu.setHidden(false);
      zenModeEnabled = false;
    };

    let zenModeEnabled = false;
    commands.addCommand(CommandIDs.toggleZen, {
      label: trans.__('Toggle Zen Mode'),
      execute: () => {
        if (!zenModeEnabled) {
          elem.requestFullscreen();
          toggleOn();
        } else {
          document.exitFullscreen();
          toggleOff();
        }
      },
      describedBy: {
        args: {
          type: 'object',
          properties: {},
        },
      },
    });

    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement) {
        toggleOff();
      }
    });

    if (palette) {
      palette.addItem({
        command: CommandIDs.toggleZen,
        category: trans.__('Mode'),
      });
    }
  },
};

/**
 * A plugin providing a custom setting connector to override the default
 * values of some of the JupyterLab plugin settings, for example to open
 * the help (pager payloads) in the down area by default, like in the
 * Classic Notebook.
 */
const settingsConnector: JupyterFrontEndPlugin<ISettingConnector> = {
  id: '@jupyter-notebook/application-extension:settings-connector',
  description:
    'Provides a custom setting connector overriding some default setting values.',
  autoStart: true,
  provides: ISettingConnector,
  activate: (app: JupyterFrontEnd): ISettingConnector => {
    return new SettingConnector(app.serviceManager.settings);
  },
};

/**
 * A namespace for private module data.
 */
namespace Private {
  /**
   * Resolve the `factory` and `open-with` query parameters to a widget factory name.
   *
   * `factory` is kept for existing links: it takes an exact widget factory name
   * and has priority. Both fall back to the default widget factory.
   */
  export function resolveFactory(
    docRegistry: DocumentRegistry,
    urlParams: URLSearchParams,
    defaultFactory: string
  ): string {
    const factory = urlParams.get('factory');
    if (factory === null) {
      const openWith = urlParams.get('open-with');
      return (
        (openWith && resolveOpenWith(docRegistry, openWith)) || defaultFactory
      );
    }
    // Older versions of the document opener wrote `default` in links.
    if (factory === 'default') {
      return defaultFactory;
    }
    const widgetFactory = docRegistry.getWidgetFactory(factory);
    if (!widgetFactory) {
      console.warn(
        `No widget factory named "${factory}", using the default viewer.`
      );
      return defaultFactory;
    }
    return widgetFactory.name;
  }

  /**
   * Resolve an `open-with` value to a widget factory name.
   *
   * The value is a widget factory name, a file type name or a file extension,
   * as for the `open-with` query parameter of JupyterLab.
   */
  export function resolveOpenWith(
    docRegistry: DocumentRegistry,
    openWith: string
  ): string | undefined {
    const factory = docRegistry.getWidgetFactory(openWith);
    if (factory) {
      return factory.name;
    }

    const extension = (
      openWith.startsWith('.') ? openWith : `.${openWith}`
    ).toLowerCase();
    const fileType =
      docRegistry.getFileType(openWith) ??
      Array.from(docRegistry.fileTypes()).find((fileType) =>
        fileType.extensions.some((value) => value.toLowerCase() === extension)
      );
    const name = fileType
      ? docRegistry.preferredWidgetFactories(fileType)[0]?.name
      : undefined;
    if (!name) {
      console.warn(
        `No viewer matches open-with value "${openWith}", using the default viewer.`
      );
    }
    return name;
  }
}

/**
 * Export the plugins as default.
 */
const plugins: JupyterFrontEndPlugin<any>[] = [
  dirty,
  drives,
  info,
  logo,
  menus,
  menuSpacer,
  opener,
  pages,
  pathOpener,
  paths,
  rendermime,
  settingsConnector,
  shell,
  sidePanelVisibility,
  shortcuts,
  splash,
  status,
  tabTitle,
  title,
  topVisibility,
  tree,
  treePathUpdater,
  translator,
  zen,
];

export default plugins;
