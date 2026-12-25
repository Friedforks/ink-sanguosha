"""Isolated deployment source-selection tests. No application data or Docker."""

from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
import json

from deploy import stage


def write(path, data="fixture"):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(data, encoding="utf-8")


def model_tree(root, dedicated=True):
    for name in stage.AI_FILES:
        write(root / name)
    if dedicated:
        write(root / "serve/server.py", " ".join(Path(p).name for p in stage.COMMAND_FILES))
    for suffix in ["", "_kingdoms", "_competitive"] + (["_team3v3"] if dedicated else []):
        spec = {"mode": suffix or "identity"}
        write(root / f"checkpoints/vocab{suffix}.json", json.dumps(spec))
        write(root / f"checkpoints/vocab_maps{suffix}.json", json.dumps({"vocab": spec}))
    return root


class DeploymentSources(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.workspace = Path(tmp.name).resolve()
        self.game = self.workspace / "Game/ink-sanguosha"
        self.release = self.workspace / "RL/rl-v34/onnx/release"
        self.legacy = self.game.parent / "ink-sanguosha-ai"
        self.game.mkdir(parents=True)

    def test_promoted_release_beats_team59_and_accepts_updated_weights(self):
        model_tree(self.legacy / "runs/team59-onnx")
        model_tree(self.release)
        self.assertEqual(stage.default_ai(self.game), self.release)
        write(self.game / stage.MOBILE_WEIGHTS, "{}")
        write(self.release / "checkpoints/ink_policy_military8.onnx", "updated")
        self.assertEqual(stage.default_ai(self.game), self.release)
        files = stage.inference_files(self.release)
        self.assertEqual(files, stage.AI_FILES + stage.COMMAND_FILES)
        self.assertEqual(len([p for p in files if p.endswith(".onnx")]), 7)

    def test_mobile_release_does_not_fall_back_to_legacy_or_scan_unpromoted_runs(self):
        write(self.game / stage.MOBILE_WEIGHTS, "{}")
        model_tree(self.legacy / "runs/team59-onnx")
        model_tree(self.release.parent / "candidate")
        model_tree(self.workspace / "RL/rl-v35/onnx/release")
        with self.assertRaisesRegex(ValueError, "--ai"):
            stage.default_ai(self.game)

    def test_partial_or_inconsistent_release_is_rejected_before_copy(self):
        write(self.game / stage.MOBILE_WEIGHTS, "{}")
        model_tree(self.legacy / "runs/team59-onnx")
        for name, bad in [
            ("checkpoints/ink_policy_military8.onnx", ""),
            ("checkpoints/ink_policy_standard.onnx", None),
            ("serve/online_learner.py", None),
            ("checkpoints/vocab_maps_team3v3.json", None),
            ("checkpoints/vocab_maps_kingdoms.json", '{"vocab":{"other":1}}'),
            ("checkpoints/vocab_maps_team3v3.json", "{}"),
            ("serve/server.py", "no dedicated tables"),
        ]:
            with self.subTest(name=name):
                path = model_tree(self.release) / name
                if bad is None:
                    path.unlink()
                else:
                    write(path, bad)
                with self.assertRaisesRegex(ValueError, "--ai"):
                    stage.default_ai(self.game)

    def test_standalone_legacy_layout_keeps_both_shared_and_dedicated_tables(self):
        copy = self.workspace / "standalone/ink-sanguosha"
        base = model_tree(copy.parent / "ink-sanguosha-ai", dedicated=False)
        model_tree(self.release)
        self.assertEqual(stage.default_ai(copy), base)
        self.assertEqual(stage.inference_files(base), stage.AI_FILES)
        trained = model_tree(base / "runs/team59-onnx")
        self.assertEqual(stage.default_ai(copy), trained)
        self.assertEqual(stage.inference_files(trained), stage.AI_FILES + stage.COMMAND_FILES)
        (trained / "checkpoints/ink_policy_duel1v1.onnx").unlink()
        with self.assertRaisesRegex(ValueError, "inference asset"):
            stage.default_ai(copy)
        write(copy / stage.MOBILE_WEIGHTS, "{}")
        with self.assertRaisesRegex(ValueError, "--ai"):
            stage.default_ai(copy)

    def test_explicit_override_skips_default_resolution_and_stages_only_manifest(self):
        override = model_tree(self.workspace / "provided", dedicated=False)
        write(override / "checkpoints/extra.onnx")
        files = (*stage.BUILD_FILES, stage.MOBILE_WEIGHTS, "server/node_modules/ignore.js")
        for name in files:
            write(self.game / name)
        output = self.workspace / "staged"
        with patch.object(stage, "__file__", str(self.game / "deploy/stage.py")), \
                patch.object(stage.subprocess, "check_output", return_value="\0".join(files).encode()), \
                patch("builtins.print"):
            with self.assertRaisesRegex(ValueError, "--ai"):
                stage.main([str(output)])
            self.assertFalse(output.exists())
            stage.main([str(output), "--ai", str(override)])
            with self.assertRaisesRegex(ValueError, "new staging directory"):
                stage.main([str(output), "--ai", str(override)])
        self.assertTrue((output / stage.MOBILE_WEIGHTS).is_file())
        self.assertFalse((output / "server/node_modules/ignore.js").exists())
        ai = output / "deploy/onnx"
        staged = {p.relative_to(ai).as_posix() for p in ai.rglob("*") if p.is_file()}
        self.assertEqual(staged, set(stage.AI_FILES) | {"Dockerfile", ".dockerignore"})
        with self.assertRaisesRegex(ValueError, "escapes"):
            stage.stage_file(self.game, "../outside", output)
