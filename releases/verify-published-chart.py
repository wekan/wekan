#!/usr/bin/env python3
"""Check that the chart and its digest are available from the public Helm repo."""

import argparse
import hashlib
import re
import sys
import time
from urllib.request import urlopen

import yaml


CHARTS_URL = "https://wekan.github.io/charts"


def read(url):
    with urlopen(url, timeout=15) as response:
        return response.read()


def verify(version, fetch=read):
    chart_version = f"{version}.0"
    package_url = f"{CHARTS_URL}/wekan-{chart_version}.tgz"
    index = yaml.safe_load(fetch(f"{CHARTS_URL}/index.yaml"))
    entries = [entry for entry in index["entries"]["wekan"]
               if entry.get("version") == chart_version]
    if len(entries) != 1:
        raise ValueError(f"expected one public index entry for chart {chart_version}, found {len(entries)}")
    entry = entries[0]
    if str(entry.get("appVersion")) != version or entry.get("urls") != [package_url]:
        raise ValueError(f"the public index entry for {chart_version} has the wrong app version or package URL")
    if hashlib.sha256(fetch(package_url)).hexdigest() != entry.get("digest"):
        raise ValueError(f"the public chart {chart_version} does not match the index SHA-256")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("version", help="WeKan version, without v")
    parser.add_argument("--wait", type=int, default=0, metavar="SECONDS",
                        help="retry while Pages deploys, up to this many seconds")
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9]+\.[0-9]+", args.version) or args.wait < 0:
        parser.error("supply a WeKan version such as 13.56 and a nonnegative wait")
    deadline = time.monotonic() + args.wait
    while True:
        try:
            verify(args.version)
        except (OSError, ValueError, TypeError, KeyError, AttributeError, yaml.YAMLError) as error:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                print(f"Could not verify the public Helm chart for WeKan {args.version}: {error}", file=sys.stderr)
                return 1
            print(f"Waiting for the public Helm chart for WeKan {args.version}: {error}", flush=True)
            time.sleep(min(20, remaining))
        else:
            print(f"Public Helm chart for WeKan {args.version} matches its index SHA-256.")
            return 0


if __name__ == "__main__":
    sys.exit(main())
