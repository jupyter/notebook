import os

import pytest
from jupyter_server.serverapp import ServerApp
from jupyter_server.serverapp import flags as serverapp_flags
from tornado.httpclient import HTTPClientError

from notebook.app import JupyterNotebookApp, NotebookHandler, TreeHandler


@pytest.fixture
def notebooks(jp_create_notebook, notebookapp):
    nbpaths = (
        "notebook1.ipynb",
        "jlab_test_notebooks/notebook2.ipynb",
        "jlab_test_notebooks/level2/notebook3.ipynb",
    )
    for nb in nbpaths:
        jp_create_notebook(nb)
    return nbpaths


def test_notebook_app_flags_are_isolated():
    notebook_flags = {"custom-css", "expose-app-in-browser"}

    assert JupyterNotebookApp.flags is not serverapp_flags
    assert notebook_flags <= JupyterNotebookApp.flags.keys()
    assert notebook_flags.isdisjoint(serverapp_flags)


def test_notebook_app_flags_reach_serverapp():
    ServerApp.clear_instance()
    try:
        serverapp = JupyterNotebookApp.make_serverapp()
        serverapp.parse_command_line(["--expose-app-in-browser", "--custom-css"])
        assert serverapp.config.JupyterNotebookApp.expose_app_in_browser is True
        assert serverapp.config.JupyterNotebookApp.custom_css is True
    finally:
        ServerApp.clear_instance()


async def test_notebook_handler(notebooks, jp_fetch):
    for nbpath in notebooks:
        r = await jp_fetch("/", nbpath)
        assert r.code == 200
        # Check that the lab template is loaded
        html = r.body.decode()
        assert "Jupyter Notebook" in html

        r = await jp_fetch("/notebooks", nbpath)
        assert r.code == 200
        # Check that the lab template is loaded
        html = r.body.decode()
        assert "Jupyter Notebook" in html

    redirected_url = None

    def redirect(self, url):
        nonlocal redirected_url
        redirected_url = url

    NotebookHandler.redirect = redirect
    await jp_fetch("notebooks", "jlab_test_notebooks")
    assert redirected_url == "/a%40b/tree/jlab_test_notebooks"


async def test_tree_handler(notebooks, notebookapp, jp_fetch):
    app: JupyterNotebookApp = notebookapp
    r = await jp_fetch("tree", "jlab_test_notebooks")
    assert r.code == 200

    # Check that the tree template is loaded
    html = r.body.decode()
    assert "<title>Home</title>" in html

    redirected_url = None

    def redirect(self, url):
        nonlocal redirected_url
        redirected_url = url

    TreeHandler.redirect = redirect
    await jp_fetch("tree", "notebook1.ipynb")
    assert redirected_url == "/a%40b/notebooks/notebook1.ipynb"

    with open(os.path.join(app.serverapp.root_dir, "foo.txt"), "w") as fid:
        fid.write("hello")

    await jp_fetch("tree", "foo.txt")
    assert redirected_url == "/a%40b/files/foo.txt"

    await jp_fetch("tree", "notebook1.ipynb", params={"open-with": "json"})
    assert redirected_url == "/a%40b/edit/notebook1.ipynb?open-with=json"

    await jp_fetch("tree", "foo.txt", params={"open-with": "Markdown Preview"})
    assert redirected_url == "/a%40b/edit/foo.txt?open-with=Markdown+Preview"

    with pytest.raises(HTTPClientError):
        await jp_fetch("tree", "does_not_exist.ipynb")


async def test_console_handler(notebookapp, jp_fetch):
    r = await jp_fetch("consoles", "foo")
    assert r.code == 200
    html = r.body.decode()
    assert "- Console</title>" in html


async def test_terminals_handler(notebookapp, jp_fetch):
    r = await jp_fetch("terminals", "foo")
    assert r.code == 200
    html = r.body.decode()
    assert "- Terminal</title>" in html


async def test_edit_handler(notebooks, jp_fetch):
    r = await jp_fetch("edit", "notebook1.ipynb")
    assert r.code == 200
    html = r.body.decode()
    assert "- Edit</title>" in html


async def test_app(notebookapp):
    app: JupyterNotebookApp = notebookapp
    assert app.static_dir
    assert app.templates_dir
    assert app.app_settings_dir
    assert app.schemas_dir
    assert app.user_settings_dir
    assert app.workspaces_dir


async def test_custom_css_handler(notebookapp, jp_fetch, monkeypatch, tmp_path):
    config_dir = tmp_path / "config"
    static_dir = tmp_path / "app" / "static"
    monkeypatch.setattr("notebook.app.jupyter_config_dir", lambda: str(config_dir))
    monkeypatch.setattr(notebookapp, "static_dir", str(static_dir))

    # Falls back to the built-in package custom.css when no override exists.
    r = await jp_fetch("custom", "custom.css")
    assert r.code == 200
    assert r.headers["Content-Type"].startswith("text/css")
    assert "Placeholder for custom user CSS" in r.body.decode("utf-8")

    # Serves UTF-8 custom.css from jupyterConfigDir when present.
    user_css_dir = config_dir / "custom"
    user_css_dir.mkdir(parents=True)
    expected_css = "/* UTF-8 — custom */\nbody { color: red; }\n"
    (user_css_dir / "custom.css").write_text(expected_css, encoding="utf-8")

    r = await jp_fetch("custom", "custom.css")
    assert r.code == 200
    assert r.body.decode("utf-8") == expected_css

    # Returns 404 instead of crashing if no custom.css candidate exists.
    (user_css_dir / "custom.css").unlink()
    monkeypatch.setattr("notebook.app.HERE", tmp_path / "missing_here")
    with pytest.raises(HTTPClientError) as exc_info:
        await jp_fetch("custom", "custom.css")
    assert exc_info.value.code == 404
