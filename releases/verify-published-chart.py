#!/usr/bin/env python3
"""Check that the chart and its digest are available from the public Helm repo."""

import argparse
import hashlib
import re
import sys
import time
from urllib.error import HTTPError
from urllib.request import urlopen

try:
    import yaml
except ModuleNotFoundError as error:
    if error.name != "yaml":
        raise
    sys.exit("Helm chart verification needs PyYAML in the environment used by python3.")


CHARTS_URL = "https://wekan.github.io/charts"
BRANCH_URL = "https://raw.githubusercontent.com/wekan/charts/gh-pages"


class MissingChart(ValueError):
    """The index does not contain this chart version."""


def read(url):
    with urlopen(url, timeout=15) as response:
        return response.read()


def verify(version, fetch=read, *, branch=False):
    chart_version = f"{version}.0"
    filename = f"wekan-{chart_version}.tgz"
    package_url = f"{CHARTS_URL}/{filename}"
    source = BRANCH_URL if branch else CHARTS_URL
    index = yaml.safe_load(fetch(f"{source}/index.yaml"))
    entries = [entry for entry in index["entries"]["wekan"]
               if entry.get("version") == chart_version]
    if not entries:
        try:
            fetch(f"{source}/{filename}")
        except HTTPError as error:
            if error.code != 404:
                raise
        else:
            location = "the gh-pages branch" if branch else "the public Helm repository"
            raise ValueError(f"{location} already has {filename} without an index entry")
        raise MissingChart(f"the index has no entry for chart {chart_version}")
    if len(entries) != 1:
        raise ValueError(f"expected one index entry for chart {chart_version}, found {len(entries)}")
    entry = entries[0]
    if str(entry.get("appVersion")) != version or entry.get("urls") != [package_url]:
        raise ValueError(f"the public index entry for {chart_version} has the wrong app version or package URL")
    if hashlib.sha256(fetch(f"{source}/{filename}")).hexdigest() != entry.get("digest"):
        raise ValueError(f"the public chart {chart_version} does not match the index SHA-256")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("version", help="WeKan version, without v")
    parser.add_argument("--wait", type=int, default=0, metavar="SECONDS",
                        help="retry while Pages deploys, up to this many seconds")
    parser.add_argument("--branch", action="store_true", help="check the gh-pages source instead of Pages")
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9]+\.[0-9]+", args.version) or args.wait < 0:
        parser.error("supply a WeKan version such as 13.56 and a nonnegative wait")
    target = "gh-pages chart" if args.branch else "public Helm chart"
    deadline = time.monotonic() + args.wait
    while True:
        try:
            verify(args.version, branch=args.branch)
        except (OSError, ValueError, TypeError, KeyError, AttributeError, yaml.YAMLError) as error:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                print(f"Could not verify the {target} for WeKan {args.version}: {error}", file=sys.stderr)
                return 3 if isinstance(error, MissingChart) else 1
            print(f"Waiting for the {target} for WeKan {args.version}: {error}", flush=True)
            time.sleep(min(20, remaining))
        else:
            print(f"The {target} for WeKan {args.version} matches its index SHA-256.")
            return 0


if __name__ == "__main__":
    sys.exit(main())
