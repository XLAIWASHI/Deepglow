from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "素材交付_v1" / "sources" / "player_yellow_peach.png"
OUTPUT = ROOT / "public" / "assets" / "characters" / "player"
FRAME_SIZE = 32
COLUMNS = 3
ROWS = 2


def normalized_frame(cell: Image.Image) -> Image.Image:
    alpha = cell.getchannel("A").point(lambda value: 255 if value > 8 else 0)
    bounds = alpha.getbbox()
    if bounds is None:
        raise ValueError("黄桃源图包含空帧")
    character = cell.crop(bounds)
    character.thumbnail((FRAME_SIZE - 4, FRAME_SIZE), Image.Resampling.LANCZOS)
    character = character.quantize(colors=32).convert("RGBA")
    character.putalpha(character.getchannel("A").point(lambda value: 255 if value >= 128 else 0))
    frame = Image.new("RGBA", (FRAME_SIZE, FRAME_SIZE))
    frame.alpha_composite(character, ((FRAME_SIZE - character.width) // 2, FRAME_SIZE - character.height))
    return frame


def mirrored(frame: Image.Image) -> Image.Image:
    return frame.transpose(Image.Transpose.FLIP_LEFT_RIGHT)


def write_sheet(name: str, frames: list[Image.Image]) -> None:
    sheet = Image.new("RGBA", (FRAME_SIZE * len(frames), FRAME_SIZE))
    for index, frame in enumerate(frames):
        sheet.alpha_composite(frame, (index * FRAME_SIZE, 0))
    sheet.save(OUTPUT / f"player_yellow_peach_{name}.png")


def main() -> None:
    source = Image.open(SOURCE).convert("RGBA")
    if source.width % COLUMNS or source.height % ROWS:
        raise ValueError("黄桃源图必须能均分为 3×2 帧")
    cell_width = source.width // COLUMNS
    cell_height = source.height // ROWS
    frames = [
        normalized_frame(source.crop((
            column * cell_width,
            row * cell_height,
            (column + 1) * cell_width,
            (row + 1) * cell_height,
        )))
        for row in range(ROWS)
        for column in range(COLUMNS)
    ]

    OUTPUT.mkdir(parents=True, exist_ok=True)
    write_sheet("idle", frames)
    write_sheet("run", frames + frames + frames + [mirrored(frame) for frame in frames])
    write_sheet("stand", [frames[0], frames[0], frames[0], mirrored(frames[0])])
    print("built player_yellow_peach idle/run/stand")


if __name__ == "__main__":
    main()
