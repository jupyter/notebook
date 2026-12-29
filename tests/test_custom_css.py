from pathlib import Path

from notebook.app import custom_css_path


def test_custom_css_path_ignores_earlier_static_component(tmp_path):
    static_dir = tmp_path / "static-assets" / "notebook" / "static"
    config_dir = tmp_path / "jupyter"

    assert custom_css_path(str(static_dir), str(config_dir)) == (
        tmp_path / "static-assets" / "notebook" / "custom" / "custom.css"
    )


def test_custom_css_path_prefers_user_css(tmp_path):
    config_dir = tmp_path / "jupyter"
    css = config_dir / "custom" / "custom.css"
    css.parent.mkdir(parents=True)
    css.write_text("body {}", encoding="utf-8")

    assert custom_css_path(str(tmp_path / "notebook" / "static"), str(config_dir)) == Path(css)
