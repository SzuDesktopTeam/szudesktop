"""Upgrade evidence must reject damaged inputs and lost old fields; no native launch."""
import copy
import hashlib
import importlib.util
from pathlib import Path
import sys
import tempfile
from unittest.mock import patch

for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8", errors="replace")
ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("dmg_upgrade_checks", ROOT / "desktop/electron/mac_upgrade.py")
upgrade = importlib.util.module_from_spec(spec); spec.loader.exec_module(upgrade)


def refuses(fn):
    try:
        fn()
    except AssertionError:
        return
    raise AssertionError("Damaged upgrade evidence was accepted")


assert upgrade.BASELINE_VERSION == "beta0.9.15"
assert upgrade.BASELINE_DIGESTS == {
    "arm64": "2bab7257c55777a6a7c736054d35641f5e0915c368489dc71e2a0f5b1d19e416",
    "x64": "a257e3e9d93503570e303eb0ed3a11d8f126d49bfc98f94559b968bf9ea8bbaa",
}
assert upgrade.baseline_name("x64") == "szuDesktop-0.9.15-mac-x64.dmg"
key = upgrade.cache_key()
with patch.dict(upgrade.BASELINE_DIGESTS, {"x64": "0" * 64}):
    assert upgrade.cache_key() != key, "A changed baseline digest must invalidate the cache"
with tempfile.TemporaryDirectory(prefix="szu-dmg-upgrade-check-") as tmp:
    directory = Path(tmp); file = directory / upgrade.baseline_name("arm64")
    content = b"synthetic pinned baseline"; digest = hashlib.sha256(content).hexdigest()
    sentinel = directory / "unrelated.txt"; sentinel.write_text("keep")
    def downloaded(*args, **kwargs):
        file.write_bytes(content); Path(str(file) + ".sha256").write_bytes((digest + "  " + file.name + "\n").encode("ascii"))
    with patch.dict(upgrade.BASELINE_DIGESTS, {"arm64": digest}), patch.object(upgrade.subprocess, "run", side_effect=downloaded) as download:
        upgrade.prepare(directory, "arm64"); assert download.call_count == 1
        upgrade.prepare(directory, "arm64"); assert download.call_count == 1
        file.write_bytes(b"damaged"); refuses(lambda: upgrade.verify_baseline(file, "arm64"))
        upgrade.prepare(directory, "arm64"); assert download.call_count == 2
        assert sentinel.read_text() == "keep"
        Path(str(file) + ".sha256").write_bytes((digest + "  wrong-name.dmg\n").encode("ascii"))
        refuses(lambda: upgrade.verify_baseline(file, "arm64"))
print("PASS pinned baseline rejects damaged bytes/checksum names; cache avoids download and preserves unrelated files")
with tempfile.TemporaryDirectory(prefix="szu-shell-upgrade-check-") as tmp:
    cfg = Path(tmp)
    upgrade.seed_shell_settings(cfg)
    import json
    profile = cfg / "electron-profile"
    assert json.loads((profile / "pet-settings.json").read_text())["scale"] == 1.7
    assert json.loads((profile / "desktop-settings.json").read_text())["autoConnectCampus"] is False
    original = (profile / "pet-settings.json").read_bytes()
    try:
        upgrade.seed_shell_settings(cfg)
    except FileExistsError:
        pass
    else:
        raise AssertionError("Shell fixture must never overwrite existing data")
    assert (profile / "pet-settings.json").read_bytes() == original

expected = {"workspace": {"profile": {"name": "old"}, "courses": [{"code": "old-course"}], "semester": "old-term", "reminders": [],
                          "preferences": {"theme": "night"}, "todos": [{"id": "old-task"}],
                          "game": {"coins": 137, "seeds": {}, "stock": {}, "plots": [], "stats": {},
                                   "pets": [{"species": "libao", "name": "old-name", "xp": 125}]}},
            "notebook": {"courses": [], "notes": [{"id": "old-note", "body": "old body"}], "preferences": {}},
            "credential": {"username": "synthetic", "password": "synthetic-only"}}
state = copy.deepcopy(expected)
seeded = {}
def fresh_call(_engine, endpoint, method="GET", data=None):
    if endpoint == "/api/workspace":
        if method == "GET":
            return {"version": 1, "revision": 0, "data": None}
        assert data["revision"] == 0
        seeded["workspace"] = copy.deepcopy(data["data"])
        return copy.deepcopy(data)
    if endpoint == "/api/notebook":
        return copy.deepcopy(data or {"version": 1, "revision": 0, "data": None})
    if endpoint == "/api/credential":
        seeded["credential"] = copy.deepcopy(data)
        return {"ok": True}
    assert endpoint == "/api/credential?reveal=1"
    return {"saved": True, "username": seeded["credential"]["username"]}
with patch.object(upgrade, "call", side_effect=fresh_call):
    factory = lambda: copy.deepcopy(expected["workspace"])
    result = upgrade.seed(None, factory)
    assert seeded["workspace"]["game"]["coins"] == 137
    assert result["notebook"]["notes"][0]["id"] == "mac-note"
    assert result["credential"] == seeded["credential"]
def call(_engine, endpoint, method="GET", data=None):
    key = {"/api/workspace": "workspace", "/api/notebook": "notebook", "/api/credential?reveal=1": "credential"}[endpoint]
    if data is not None:
        state[key] = copy.deepcopy(data["data"])
    return copy.deepcopy({"saved": True, "username": state[key]["username"]} if key == "credential" else {"version": 1, "revision": 2, "data": state[key]})
read_credential = lambda: copy.deepcopy(state["credential"])
with patch.object(upgrade, "call", side_effect=call):
    upgrade.verify_data(None, expected, read_credential)
    upgrade.verify_data(None, expected, read_credential, write=True)
    assert state["workspace"]["profile"]["name"].endswith("新版写入")
    assert state["notebook"]["notes"][0]["body"].endswith("Candidate write persisted")
    state["workspace"]["preferences"].update(noticeSource="auto", studentLevel="undergrad", homeSkin="pixel",
                                               coursePlan=[], noticeKeywords="")
    upgrade.verify_data(None, expected, read_credential)
    good = copy.deepcopy(state)
    mutations = [lambda: state["workspace"]["profile"].update(name="lost"),
                 lambda: state["workspace"]["preferences"].update(noticeKeywords="unexpected"),
                 lambda: state["workspace"]["preferences"].pop("coursePlan"),
                 lambda: state["workspace"]["todos"].clear(),
                 lambda: state["workspace"]["game"]["pets"][0].update(xp=0),
                 lambda: state["workspace"]["game"]["pets"].clear(),
                 lambda: state["notebook"]["notes"][0].update(body="lost"),
                 lambda: state["credential"].update(password="wrong")]
    for mutate in mutations:
        state = copy.deepcopy(good); mutate(); refuses(lambda: upgrade.verify_data(None, expected, read_credential))
with tempfile.TemporaryDirectory(prefix="szu-keychain-probe-check-") as tmp:
    root = Path(tmp); cfg = root / "isolated"; cfg.mkdir()
    with patch.object(upgrade.subprocess, "run") as run:
        refuses(lambda: upgrade.read_synthetic_credential(root, cfg))
        assert run.call_count == 0, "Unsafe path must never invoke security"
        run.return_value.returncode = 0
        run.return_value.stdout = b'{"username":"synthetic","password":"synthetic-only"}'
        assert upgrade.read_synthetic_credential(cfg, root) == good["credential"]
        args = run.call_args.args[0]
        assert args[0] == "/usr/bin/security" and args[args.index("-s") + 1].startswith("szunet-test-")
        assert "synthetic-only" not in args, "Password must never enter argv"
        run.return_value.stdout = b"malformed synthetic entry"
        refuses(lambda: upgrade.read_synthetic_credential(cfg, root))
print("PASS upgrade verifies old personal records, notebook and synthetic credentials; detects losses and persists new writes")
with tempfile.TemporaryDirectory(prefix="szu-schema-upgrade-check-") as tmp:
    cfg = Path(tmp); workspace = cfg / "workspace-v1.json"
    original = b'{"revision":8,"data":{"schema":4}}'; workspace.write_bytes(original)
    good_report = {"schemaChanged": True, "baselineSchema": 3, "candidateSchema": 4,
                   "baselineFrontendRefused": True, "writes": 0,
                   "fixtureUnchanged": True, "workspaceUnchanged": True}
    with patch.object(upgrade, "download_rules", return_value=cfg / "candidate-js"), patch.object(upgrade.subprocess, "run") as probe:
        probe.return_value.returncode = 0
        probe.return_value.stdout = json.dumps(good_report).encode()
        probe.return_value.stderr = b""
        assert upgrade.verify_schema_downgrade(None, cfg, cfg / "baseline-js", cfg / "candidate-js") == good_report
        args = probe.call_args.args[0]
        assert args[0] == "node" and Path(args[1]).name == "probe-schema-upgrade.mjs"
        assert args[2:] == [str(cfg / "baseline-js"), str(cfg / "candidate-js"), str(workspace)]
        for key, value in [("baselineFrontendRefused", False), ("writes", 1), ("fixtureUnchanged", False), ("workspaceUnchanged", False)]:
            broken = {**good_report, key: value}; probe.return_value.stdout = json.dumps(broken).encode()
            refuses(lambda: upgrade.verify_schema_downgrade(None, cfg, cfg / "baseline-js", cfg / "candidate-js"))
        probe.return_value.stdout = json.dumps(good_report).encode()
        def changed_file(*_args, **_kwargs):
            workspace.write_bytes(b"changed")
            return probe.return_value
        probe.side_effect = changed_file
        refuses(lambda: upgrade.verify_schema_downgrade(None, cfg, cfg / "baseline-js", cfg / "candidate-js"))
print("PASS published frontend schema probe must report rejection, zero writes and unchanged original bytes")
print("3 DMG upgrade logic checks passed")
