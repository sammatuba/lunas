import argparse
import sys
from pathlib import Path

from data_foundation import DataFoundationError
from data_foundation.manifest import verify_manifest
from data_foundation.pipeline import build_config, load_config
from data_foundation.receipts import capture


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        prog="data-foundation",
        description=(
            "Capture receipted sources, build artifacts, and verify manifests."
        ),
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    capture_parser = subparsers.add_parser(
        "capture", help="Copy source files into the raw area and write a receipt"
    )
    capture_parser.add_argument("--source-id", required=True)
    capture_parser.add_argument("--source-url", required=True)
    capture_parser.add_argument("--license", default="")
    capture_parser.add_argument("--notes", default="")
    capture_parser.add_argument("--raw-dir", default=".local/raw")
    capture_parser.add_argument("files", nargs="+")

    build_parser = subparsers.add_parser(
        "build", help="Build deterministic artifacts from receipted sources"
    )
    build_parser.add_argument("--config", required=True)

    verify_parser = subparsers.add_parser(
        "verify", help="Verify artifact hashes against a manifest"
    )
    verify_parser.add_argument("manifest", nargs="?")
    verify_parser.add_argument("--config")
    verify_parser.add_argument("--allow-missing-artifacts", action="store_true")

    args = parser.parse_args(argv)
    try:
        return _dispatch(args)
    except DataFoundationError as exc:
        print(f"error [{exc.kind}]: {exc}", file=sys.stderr)
        return 1


def _dispatch(args) -> int:
    if args.command == "capture":
        receipt_path = capture(
            source_id=args.source_id,
            source_url=args.source_url,
            files=[Path(path) for path in args.files],
            license=args.license,
            notes=args.notes,
            raw_dir=args.raw_dir,
        )
        print(f"receipt written: {receipt_path}")
        return 0
    if args.command == "build":
        result = build_config(args.config)
        names = ", ".join(result["artifacts"])
        print(f"built artifacts in {result['outputDir']}: {names}")
        print(f"rowCounts: {result['rowCounts']}")
        return 0
    if args.command == "verify":
        if args.manifest is None and args.config is None:
            raise DataFoundationError("verify requires a MANIFEST path or --config")
        manifest_path = args.manifest
        if manifest_path is None:
            config = load_config(args.config)
            manifest_path = Path(config["outputDir"]) / config["artifacts"]["manifest"]
        summary = verify_manifest(
            Path(manifest_path), allow_missing_artifacts=args.allow_missing_artifacts
        )
        if summary.get("skipped"):
            print(f"verify skipped, artifacts absent: {summary['manifest']}")
        else:
            count = summary["artifacts"]
            print(f"verified {count} artifacts against {summary['manifest']}")
        return 0
    raise DataFoundationError(f"unknown command: {args.command}")


if __name__ == "__main__":
    sys.exit(main())
