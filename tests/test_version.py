from notebook._version import _version_regex


def test_dev_releaselevel_excludes_separator():
    match = _version_regex.match("7.7.0.dev3")
    assert match is not None
    assert match.group("releaselevel") == "dev"
    assert match.group("serial") == "3"
