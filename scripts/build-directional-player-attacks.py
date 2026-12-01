from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PLAYER = ROOT / 'public/assets/characters/player'
STAND = Image.open(PLAYER / 'player_stand.png').convert('RGBA')
YELLOW_PEACH_STAND = Image.open(PLAYER / 'player_yellow_peach_stand.png').convert('RGBA')
assert STAND.size == (96, 32), STAND.size
assert YELLOW_PEACH_STAND.size == (128, 32), YELLOW_PEACH_STAND.size

OUTLINE = (15, 9, 14, 255)
COAT = (34, 82, 92, 255)
COAT_LIGHT = (42, 100, 108, 255)
SKIN = (154, 96, 71, 255)
SKIN_LIGHT = (186, 133, 93, 255)
PEACH_OUTLINE = (92, 54, 20, 255)
PEACH = (224, 162, 39, 255)
PEACH_LIGHT = (255, 209, 76, 255)
PEACH_HAND = (116, 69, 31, 255)


def frame(sheet: Image.Image, index: int) -> Image.Image:
    return sheet.crop((index * 32, 0, index * 32 + 32, 32))


def weapon_sprite(weapon: str) -> Image.Image:
    source = Image.open(ROOT / f'public/assets/items/world/{weapon}_world.png').convert('RGBA')
    bounds = source.getbbox()
    if bounds is None:
        raise ValueError(f'{weapon} 武器素材为空')
    cropped = source.crop(bounds)
    size = (12, 9) if weapon == 'pistol' else (20, 9)
    return cropped.resize(size, Image.Resampling.NEAREST)


def raised_arm(facing: str, lift: int, hand_x: int) -> Image.Image:
    result = Image.new('RGBA', (32, 32))
    hand_y = 18 - lift
    result.paste(OUTLINE, (hand_x - 2, hand_y, hand_x + 3, hand_y + 4))
    result.paste(COAT, (hand_x - 1, hand_y, hand_x + 2, hand_y + 3))
    result.paste(COAT_LIGHT, (hand_x, hand_y, hand_x + 2, hand_y + 1))
    result.paste(SKIN_LIGHT, (hand_x + (1 if facing == 'right' else -1), hand_y + 1,
                              hand_x + (3 if facing == 'right' else 1), hand_y + 3))
    result.paste(SKIN, (hand_x + (1 if facing == 'right' else -1), hand_y + 3,
                        hand_x + (2 if facing == 'right' else 0), hand_y + 4))
    return result


def peach_attack_arm(facing: str, lift: int, hand_x: int) -> Image.Image:
    result = Image.new('RGBA', (32, 32))
    hand_y = 18 - lift
    result.paste(PEACH_OUTLINE, (hand_x - 2, hand_y, hand_x + 3, hand_y + 5))
    result.paste(PEACH, (hand_x - 1, hand_y + 1, hand_x + 2, hand_y + 4))
    result.paste(PEACH_LIGHT, (hand_x, hand_y + 1, hand_x + 2, hand_y + 2))
    result.paste(PEACH_HAND, (hand_x, hand_y + 3, hand_x + 2, hand_y + 4))
    return result


def back_arm(lift: int) -> Image.Image:
    result = Image.new('RGBA', (32, 32))
    hand_y = 15 - lift
    result.paste(OUTLINE, (19, hand_y, 23, hand_y + 7))
    result.paste(COAT, (20, hand_y + 1, 22, hand_y + 6))
    result.paste(SKIN_LIGHT, (20, hand_y, 22, hand_y + 2))
    return result


def directional_pose(direction: Image.Image, facing: str, weapon: Image.Image,
                     frame_index: int, count: int) -> Image.Image:
    result = Image.new('RGBA', (32, 32))
    phase = (frame_index * 2 + 1) / count
    side_lifts = [0, 4, 9, 9, 2] if count == 5 else [0, 4, 9, 9, 4, 0]
    back_lifts = [0, 3, 7, 7, 1] if count == 5 else [0, 3, 7, 7, 3, 0]
    lift = (back_lifts if facing == 'up' else side_lifts)[frame_index]
    recoil = 1 if 0.3 <= phase <= 0.68 else 0
    if facing == 'up':
        offset = (0, recoil)
    elif facing == 'left':
        offset = (recoil, 0)
    else:
        offset = (-recoil, 0)
    if facing != 'up':
        result.alpha_composite(direction, offset)

    if facing == 'up':
        result.alpha_composite(back_arm(lift), offset)
        held = weapon.rotate(-90, expand=True, resample=Image.Resampling.NEAREST)
        result.alpha_composite(held, (17 + offset[0], 7 - lift + offset[1]))
        result.alpha_composite(direction, offset)
    else:
        hand_x = (15 if weapon.width >= 20 else 20) if facing == 'right' else (16 if weapon.width >= 20 else 11)
        result.alpha_composite(raised_arm(facing, lift, hand_x), offset)
        held = weapon if facing == 'right' else weapon.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        x = (12 if weapon.width >= 20 else 20) + offset[0] if facing == 'right' else (0 if weapon.width >= 20 else 4) + offset[0]
        y = 8 - lift + offset[1]
        result.alpha_composite(held, (x, y))
    return result


def peach_attack_pose(direction: Image.Image, facing: str, weapon: Image.Image,
                      frame_index: int) -> Image.Image:
    result = Image.new('RGBA', (32, 32))
    lifts = [0, 2, 5, 5, 2, 0]
    recoils = [0, -1, -2, -1, 0, 0]
    lift = lifts[frame_index]
    recoil = recoils[frame_index]
    if facing == 'up':
        result.alpha_composite(peach_attack_arm('up', lift, 17))
        held = weapon.rotate(-90, expand=True, resample=Image.Resampling.NEAREST)
        result.alpha_composite(held, (15, 5 - lift))
        result.alpha_composite(direction)
        return result

    result.alpha_composite(direction)
    if facing == 'down':
        hand_x = 18
        result.alpha_composite(peach_attack_arm('down', lift, hand_x))
        held = weapon.rotate(90, expand=True, resample=Image.Resampling.NEAREST)
        result.alpha_composite(held, (18, 11 - lift))
        return result

    hand_x = 15 if facing == 'right' else 16
    result.alpha_composite(peach_attack_arm(facing, lift, hand_x))
    held = weapon if facing == 'right' else weapon.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    x = (12 if weapon.width >= 20 else 18) if facing == 'right' else (0 if weapon.width >= 20 else 4)
    y = 8 - lift
    result.alpha_composite(held, (x + recoil, y))
    return result


def build(weapon: str, source: str, count: int) -> None:
    attack = Image.open(PLAYER / source).convert('RGBA')
    assert attack.size == (count * 32, 32), attack.size
    directions = [
        ('up', frame(STAND, 0)),
        ('left', frame(STAND, 1)),
        ('right', frame(STAND, 2)),
    ]
    held = weapon_sprite(weapon)
    sheet = Image.new('RGBA', (count * 32 * 3, 32))
    for row, (facing, stand) in enumerate(directions):
        for index in range(count):
            image = directional_pose(stand, facing, held, index, count)
            sheet.alpha_composite(image, ((row * count + index) * 32, 0))
    sheet.save(PLAYER / f'player_{weapon}_attack_directional.png')


build('pistol', 'player_pistol_attack.png', 5)
build('knife', 'player_knife_attack.png', 6)

for weapon in ('pistol', 'knife'):
    held = weapon_sprite(weapon)
    count = 6
    directions = [
        ('down', frame(YELLOW_PEACH_STAND, 0)),
        ('up', frame(YELLOW_PEACH_STAND, 1)),
        ('left', frame(YELLOW_PEACH_STAND, 2)),
        ('right', frame(YELLOW_PEACH_STAND, 3)),
    ]
    sheet = Image.new('RGBA', (count * 32 * 4, 32))
    for row, (facing, stand) in enumerate(directions):
        for index in range(count):
            image = peach_attack_pose(stand, facing, held, index)
            sheet.alpha_composite(image, ((row * count + index) * 32, 0))
    sheet.save(PLAYER / f'player_yellow_peach_{weapon}_attack.png')
