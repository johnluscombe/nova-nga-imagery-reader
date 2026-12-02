"""Start opt-in coverage in Python subprocesses launched by Node or Python tests."""

import os

if os.environ.get("COVERAGE_PROCESS_START"):
    import coverage

    coverage.process_startup()
