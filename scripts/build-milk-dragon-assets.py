from pathlib import Path
from shutil import copyfile

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "素材交付_v1" / "sources" / "player_milk_dragon_motion.png"
DRAFTS = ROOT / "素材交付_v1" / "drafts" / "public" / "assets" / "characters" / "player"
OUTPUT = ROOT / "public" / "assets" / "characters" / "player"

FRAME = 32
COLUMNS = 4
ROWS = 4


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for name in ("idle", "run", "stand"):
        copyfile(DRAFTS / f"player_milk_dragon_{name}.png", OUTPUT / f"player_milk_dragon_{name}.png")

    source = Image.open(SOURCE).convert("RGBA")
    cell_width = source.width // COLUMNS
    cell_height = source.height // ROWS
    sheet = Image.new("RGBA", (FRAME * 4, FRAME * 4), (0, 0, 0, 0))

    directions = (
        ("down", 1, False),
        ("up", 2, False),
        ("right", 3, True),
        ("left", 3, False),
    )
    for row_index, (_, source_row, mirror) in enumerate(directions):
        for column in range(4):
            left = column * cell_width
            top = source_row * cell_height
            right = left + cell_width
            bottom = top + cell_height
            frame = source.crop((left, top, right, bottom))
            frame = frame.resize((FRAME, FRAME), Image.Resampling.NEAREST)
            if mirror:
                frame = ImageOps.mirror(frame)
            sheet.paste(frame, (column * FRAME, row_index * FRAME))

    sheet.save(OUTPUT / "player_milk_dragon_attack.png")
    print("built player_milk_dragon idle/run/stand/attack")


if __name__ == "__main__":
    main()
