from pathlib import Path
from typing import Any

from jupyterlab.galata import configure_jupyter_server

c: Any
c.JupyterNotebookApp.expose_app_in_browser = True

configure_jupyter_server(c)

# Add the extensions for the tests to the test helpers of Galata.
c.LabServerApp.extra_labextensions_path = [
    c.LabServerApp.extra_labextensions_path,
    str(Path(__file__).parent / "labextensions"),
]
