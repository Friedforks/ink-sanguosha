"""Stage the authored game and inference assets for a Docker deployment."""

from argparse import ArgumentParser
from pathlib import Path
from shutil import copy2
import json
import subprocess

BUILD_FILES = (
    "Dockerfile", ".dockerignore", "compose.yaml", "compose.https.yaml", ".npmrc",
    "package.json", "package-lock.json", "tsconfig.json", "postcss.config.mjs",
    "deploy/onnx/Dockerfile", "deploy/onnx/.dockerignore",
)
GAME_FILES = (
    *BUILD_FILES,
    "app", "backend", "components", "drizzle", "engine", "game", "hooks", "lib", "public",
    "server", "vendor",
)
AI_FILES = (
    "serve/server.py", "serve/online_learner.py", "py/model.py",
    "checkpoints/ink_policy.onnx", "checkpoints/ink_policy_standard.onnx",
    "checkpoints/ink_policy_military8.onnx", "checkpoints/ink_policy_kingdoms.onnx",
    "checkpoints/ink_policy_duel1v1.onnx", "checkpoints/ink_policy_team2v2.onnx",
    "checkpoints/ink_policy_team3v3.onnx", "checkpoints/vocab.json",
    "checkpoints/vocab_maps.json", "checkpoints/vocab_kingdoms.json",
    "checkpoints/vocab_maps_kingdoms.json", "checkpoints/vocab_competitive.json",
    "checkpoints/vocab_maps_competitive.json",
)
COMMAND_FILES = ("checkpoints/vocab_team3v3.json", "checkpoints/vocab_maps_team3v3.json")


def default_ai(root):
    base = root.parent / "ink-sanguosha-ai"
    trained = base / "runs" / "team59-onnx"
    return trained if trained.exists() else base


def inference_files(ai):
    # Original seven-route deployments share the competitive vocabulary. The
    # newer 3v3 head has its own symbols and must never load that shared table.
    vocab, maps = (ai / name for name in COMMAND_FILES)
    runtime = (ai / "serve/server.py").read_text(encoding="utf-8")
    dedicated = all(Path(name).name in runtime for name in COMMAND_FILES)
    if not dedicated and not vocab.exists() and not maps.exists():
        return AI_FILES
    if not dedicated or not vocab.is_file() or not maps.is_file():
        raise ValueError("3v3 runtime and both dedicated vocabulary files must be staged together")
    data = json.loads(maps.read_bytes())
    if data.get("vocab") != json.loads(vocab.read_bytes()):
        raise ValueError("3v3 vocabulary and symbol table disagree")
    return AI_FILES + COMMAND_FILES


def stage_file(root, name, destination):
    source = root / name
    if source.is_symlink() or not source.resolve().is_relative_to(root):
        raise ValueError(f"Source escapes the project: {name}")
    target = destination / name
    target.parent.mkdir(parents=True, exist_ok=True)
    copy2(source, target)


def main():
    root = Path(__file__).resolve().parents[1]
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--ai", type=Path, default=default_ai(root))
    options = parser.parse_args()
    destination = options.destination.resolve()
    if destination.exists():
        raise ValueError("Choose a new staging directory")
    ai = options.ai.resolve()
    assets = inference_files(ai)
    listed = subprocess.check_output(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", *GAME_FILES],
        cwd=root,
    ).decode("utf-8").rstrip("\0").split("\0")
    if not set(BUILD_FILES).issubset(listed):
        raise ValueError("Docker build configuration is incomplete")
    destination.mkdir(parents=True)
    for name in sorted(set(listed)):
        path = Path(name)
        if any(part.startswith((".env", ".dev.vars")) or part in (
            ".ink-server", "room-key", "account-key", "node_modules", "__pycache__",
        ) for part in path.parts):
            continue
        if path.suffix in {".key", ".pem", ".sqlite", ".sqlite3", ".db", ".pfx"}:
            continue
        if (root / path).is_file():
            stage_file(root, name, destination)
    for name in assets:
        stage_file(ai, name, destination / "deploy" / "onnx")
    print(destination)


if __name__ == "__main__":
    main()
