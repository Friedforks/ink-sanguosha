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
MOBILE_WEIGHTS = "server/inverse/mobile-weights.json"


def default_ai(root):
    root = root.resolve()
    # Only this release directory is promoted. Never guess from the latest
    # run, a neighboring experiment, a date, or checkpoint modification times.
    release = root.parent.parent / "RL" / "rl-v34" / "onnx" / "release"
    if root.parent.name.casefold() == "game" and release.is_dir():
        try:
            if release.resolve() != release:
                raise ValueError("Unexpected release directory redirect")
            if inference_files(release) != AI_FILES + COMMAND_FILES:
                raise ValueError("Missing dedicated 3v3 vocabulary")
            for suffix in ("", "_kingdoms", "_competitive"):
                check_vocab(release / f"checkpoints/vocab{suffix}.json",
                            release / f"checkpoints/vocab_maps{suffix}.json", suffix or "identity")
        except (OSError, ValueError) as error:
            raise ValueError(f"Incomplete ONNX release at {release}: {error}. Supply --ai explicitly.") from error
        return release
    if (root / MOBILE_WEIGHTS).exists():
        raise ValueError("Mobile V16 weights require RL/rl-v34/onnx/release or an explicit --ai directory")
    # Original layouts and standalone copies predate the mobile release.
    base = root.parent / "ink-sanguosha-ai"
    trained = base / "runs" / "team59-onnx"
    legacy = trained if trained.is_dir() else base
    inference_files(legacy)
    return legacy


def checked_source(root, name):
    source = root / name
    if source.is_symlink() or not source.resolve().is_relative_to(root):
        raise ValueError(f"Source escapes the project: {name}")
    return source


def check_vocab(vocab, maps, label):
    data = json.loads(maps.read_bytes())
    spec = json.loads(vocab.read_bytes())
    if not isinstance(data, dict) or not isinstance(spec, dict) or not spec or data.get("vocab") != spec:
        raise ValueError(f"{label} vocabulary and symbol table disagree")


def inference_files(ai):
    ai = ai.resolve()
    # Preflight all listed inputs before reading metadata or creating the
    # destination. A partially copied model must not produce a staged build.
    for name in AI_FILES:
        path = checked_source(ai, name)
        if not path.is_file() or not path.stat().st_size:
            raise ValueError(f"Missing or empty inference asset: {name}")
    # Original seven-route deployments share the competitive vocabulary. The
    # newer 3v3 head has its own symbols and must never load that shared table.
    vocab, maps = (checked_source(ai, name) for name in COMMAND_FILES)
    runtime = (ai / "serve/server.py").read_text(encoding="utf-8")
    dedicated = all(Path(name).name in runtime for name in COMMAND_FILES)
    if not dedicated and not vocab.exists() and not maps.exists():
        return AI_FILES
    if not dedicated or not vocab.is_file() or not maps.is_file():
        raise ValueError("3v3 runtime and both dedicated vocabulary files must be staged together")
    check_vocab(vocab, maps, "3v3")
    return AI_FILES + COMMAND_FILES


def stage_file(root, name, destination):
    source = checked_source(root, name)
    target = destination / name
    target.parent.mkdir(parents=True, exist_ok=True)
    copy2(source, target)


def main(argv=None):
    root = Path(__file__).resolve().parents[1]
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--ai", type=Path)
    options = parser.parse_args(argv)
    destination = options.destination.resolve()
    if destination.exists():
        raise ValueError("Choose a new staging directory")
    ai = (options.ai if options.ai is not None else default_ai(root)).resolve()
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
