"""Write the Finder icon view for WeKan's drag-install image."""
from pathlib import Path
import sys

from ds_store import DSStore

with DSStore.open(str(Path(sys.argv[1]) / ".DS_Store"), "w+") as layout:
    layout["."]["vSrn"] = ("long", 1)
    layout["."]["icvl"] = ("type", "icnv")
    layout["."]["bwsp"] = {
        "WindowBounds": "{{140, 150}, {520, 285}}",
        "ShowSidebar": False,
        "ShowStatusBar": False,
        "ShowToolbar": False,
    }
    layout["."]["icvp"] = {
        "viewOptionsVersion": 1,
        "arrangeBy": "none",
        "iconSize": 100.0,
        "textSize": 13.0,
        "labelOnBottom": True,
    }
    layout["WeKan.app"]["Iloc"] = (145, 135)
    layout["Applications"]["Iloc"] = (375, 135)
