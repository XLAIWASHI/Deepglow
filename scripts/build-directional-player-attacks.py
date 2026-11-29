from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PLAYER = ROOT / 'public/assets/characters/player'
STAND = Image.open(PLAYER / 'player_stand.png').convert('RGBA')
assert STAND.size == (96, 32), STAND.size


def frame(sheet: Image.Image, index: int) -> Image.Image:
    return sheet.crop((index * 32, 0, index * 32 + 32, 32))


def composite(direction: Image.Image, attack: Image.Image, base: Image.Image, mirror: bool) -> Image.Image:
    result = direction.copy()
    dst = result.load()
    src = attack.load()
    base_data = base.load()
    for y in range(32):
        for x in range(32):
            if src[x, y] == base_data[x, y]:
                continue
            dst[31 - x if mirror else x, y] = src[x, y]
    return result


def build(weapon: str, source: str, count: int) -> None:
    attack = Image.open(PLAYER / source).convert('RGBA')
    assert attack.size == (count * 32, 32), attack.size
    base = frame(attack, 0)
    directions = [
        ('up', frame(STAND, 0), False),
        ('left', frame(STAND, 1), True),
        ('right', frame(STAND, 2), False),
    ]
    sheet = Image.new('RGBA', (count * 32 * 3, 32))
    for row, (_, stand, mirror) in enumerate(directions):
        for index in range(count):
            image = composite(stand, frame(attack, index), base, mirror)
            sheet.alpha_composite(image, ((row * count + index) * 32, 0))
    sheet.save(PLAYER / f'player_{weapon}_attack_directional.png')


build('pistol', 'player_pistol_attack.png', 5)
build('knife', 'player_knife_attack.png', 6)
