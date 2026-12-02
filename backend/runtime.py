"""Start Nova's generic scientific worker with this plugin's providers."""

import sys
from pathlib import Path


def main():
    """Bind the injected shared toolkit and run one requested operation."""
    toolkit = Path(sys.argv[1]).resolve()
    sys.path.insert(0, str(toolkit))
    if len(sys.argv) >= 4 and sys.argv[3] == "--identify":
        import json
        from readers.registry import set_provider_directory

        set_provider_directory(str(Path(__file__).resolve().parent.parent))
        from provider import family

        print(json.dumps(family(sys.argv[2])))
        return 0
    from reader import main as worker

    sys.argv = [
        sys.argv[0],
        *sys.argv[2:],
        "--provider-directory",
        str(Path(__file__).resolve().parent.parent),
    ]
    return worker()


if __name__ == "__main__":
    raise SystemExit(main())
