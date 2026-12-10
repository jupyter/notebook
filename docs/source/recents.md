# Recent Documents

The `Running` tab on the main page has a `Recently Opened` section that lists
the documents that were recently opened, with the time they were last opened,
so they can quickly be opened again without navigating the file browser.

```{image} ./_static/images/recents.png

```

## The Recently Opened section

- Click on the `Running` tab of the main page, then on a document in the
  `Recently Opened` section to open it in a new browser tab.
- Hover over a document and click `Forget` to remove it from the list, or use
  `Forget All` to clear the list.
- The list is updated live: documents opened on other pages appear when
  returning to the tab, and the refresh button re-reads the list on demand.
- Documents that no longer exist on disk are automatically removed from the
  list.

## The File menu

On all pages, including the main page, the `File > Open Recent` submenu lists
the same documents, along with a `Clear Recent Documents` entry.

## Where the list is stored

The list of recent documents is stored in the browser local storage, so it is
shared across the Jupyter Notebook pages and persists across sessions for the
same server. It is not stored on the server: clearing the browser data clears
the list, and other browsers or machines have their own list.

## Configuration

The maximum number of recent documents to keep can be configured with the
`maxNumberRecents` setting of the document manager, for example in the
settings overrides:

```json
{
  "@jupyterlab/docmanager-extension:plugin": {
    "maxNumberRecents": 20
  }
}
```

## Disabling the feature

The recent documents are provided by separate plugins, which can be disabled
like any other plugin. For example, to remove the `Recently Opened` section
from the `Running` tab, open a terminal and run the following command:

```shell
jupyter labextension disable @jupyter-notebook/tree-extension:recents
```

Disabling `@jupyterlab/mainmenu-extension:recents` removes the
`File > Open Recent` submenu instead, and disabling
`@jupyter-notebook/docmanager-extension:recents` stops recording the recent
documents altogether.
