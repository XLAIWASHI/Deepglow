from pathlib import Path
from shutil import copyfile

ROOT = Path(__file__).resolve().parents[1]
DRAFTS = ROOT / "素材交付_v1" / "drafts" / "public" / "assets" / "characters" / "player"
OUTPUT = ROOT / "public" / "assets" / "characters" / "player"


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for name in ("idle", "run", "stand"):
        copyfile(DRAFTS / f"player_milk_dragon_{name}.png", OUTPUT / f"player_milk_dragon_{name}.png")
    print("built player_milk_dragon idle/run/stand")


if __name__ == "__main__":
    main()
