from __future__ import annotations

import json
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

CELL_W = 192
CELL_H = 208
SMALL_W = 48
SMALL_H = 52
COLS = 8
ROWS = 9
SCALE = 4

ROOT = Path(__file__).resolve().parents[1]
OUT_ROOT = ROOT / "output" / "codex-pets" / "beru-shadowling"
QA_ROOT = OUT_ROOT / "qa"

PET_ID = "beru-shadowling"
DISPLAY_NAME = "Beru Shadowling"
DESCRIPTION = (
    "A tiny shadow-monarch scout with blade wings, bright eyes, and a cute but intimidating hover."
)

PALETTE = {
    "outline": (10, 6, 19, 255),
    "body": (27, 16, 50, 255),
    "body2": (42, 23, 74, 255),
    "shadow": (66, 33, 104, 255),
    "wing_edge": (110, 79, 174, 255),
    "wing_core": (231, 245, 255, 255),
    "wing_mid": (153, 196, 255, 255),
    "eye": (245, 252, 255, 255),
    "glow": (144, 191, 255, 255),
    "accent": (95, 140, 255, 255),
    "sleep": (122, 97, 180, 255),
    "error": (159, 116, 218, 255),
}

STATE_ORDER = [
    "idle",
    "running-right",
    "running-left",
    "waving",
    "jumping",
    "failed",
    "waiting",
    "running",
    "review",
]

USED_FRAMES = {
    "idle": 6,
    "running-right": 8,
    "running-left": 8,
    "waving": 4,
    "jumping": 5,
    "failed": 8,
    "waiting": 6,
    "running": 6,
    "review": 6,
}


def ease(value: float) -> float:
    return 0.5 - 0.5 * math.cos(value * math.pi)


def clamp(value: float, minimum: float, maximum: float) -> float:
    return max(minimum, min(maximum, value))


def make_small_canvas() -> Image.Image:
    return Image.new("RGBA", (SMALL_W, SMALL_H), (0, 0, 0, 0))


def polygon(draw: ImageDraw.ImageDraw, points, fill):
    draw.polygon([(round(x), round(y)) for x, y in points], fill=fill)


def line(draw: ImageDraw.ImageDraw, points, fill, width):
    draw.line([(round(x), round(y)) for x, y in points], fill=fill, width=width)


def mirror_points(points, pivot_x=SMALL_W / 2):
    return [(2 * pivot_x - x, y) for x, y in points]


def point(origin, length, angle_deg):
    radians = math.radians(angle_deg)
    return (
        origin[0] + math.cos(radians) * length,
        origin[1] + math.sin(radians) * length,
    )


def wing_polygons(center_x, body_y, spread, lift, lower_sweep, mirror=False):
    top_base = [
        (center_x - 5, body_y - 16),
        (center_x - 14 - spread * 2.0, body_y - 18 - lift),
        (center_x - 32 - spread * 5.0, body_y - 15 - lift * 0.5),
        (center_x - 22 - spread * 2.4, body_y - 12),
        (center_x - 10, body_y - 12),
    ]
    lower_base = [
        (center_x - 4, body_y - 10),
        (center_x - 12 - spread * 1.8, body_y - 6 + lower_sweep * 0.4),
        (center_x - 28 - spread * 4.0, body_y + 8 + lower_sweep),
        (center_x - 17 - spread * 1.8, body_y + 3 + lower_sweep * 0.25),
        (center_x - 6, body_y - 4),
    ]
    if mirror:
        return mirror_points(top_base), mirror_points(lower_base)
    return top_base, lower_base


def draw_wing(draw, center_x, body_y, spread, lift, lower_sweep, side):
    top_poly, lower_poly = wing_polygons(
        center_x,
        body_y,
        spread=spread,
        lift=lift,
        lower_sweep=lower_sweep,
        mirror=side == "right",
    )
    polygon(draw, top_poly, PALETTE["wing_edge"])
    polygon(draw, lower_poly, PALETTE["wing_edge"])
    polygon(
        draw,
        [
            (
                x + (1 if side == "left" else -1),
                y,
            )
            for x, y in top_poly[1:-1]
        ],
        PALETTE["wing_mid"],
    )
    polygon(
        draw,
        [
            (
                x + (1 if side == "left" else -1),
                y,
            )
            for x, y in lower_poly[1:-1]
        ],
        PALETTE["wing_core"],
    )


def draw_cracks(draw, center_x, top_y, bright=True):
    crack = PALETTE["glow"] if bright else PALETTE["sleep"]
    line(draw, [(center_x, top_y + 8), (center_x, top_y + 14)], crack, 1)
    line(draw, [(center_x - 2, top_y + 17), (center_x - 4, top_y + 21)], crack, 1)
    line(draw, [(center_x + 2, top_y + 17), (center_x + 4, top_y + 21)], crack, 1)
    line(draw, [(center_x - 1, top_y + 24), (center_x - 4, top_y + 28)], crack, 1)
    line(draw, [(center_x + 1, top_y + 24), (center_x + 4, top_y + 28)], crack, 1)
    line(draw, [(center_x - 1, top_y + 31), (center_x - 3, top_y + 35)], crack, 1)
    line(draw, [(center_x + 1, top_y + 31), (center_x + 3, top_y + 35)], crack, 1)


def draw_body(draw, center_x, top_y, lean, squat, eye_mode):
    head = [
        (center_x - 4 + lean, top_y + 4),
        (center_x - 6 + lean, top_y + 8),
        (center_x - 4 + lean, top_y + 12),
        (center_x + 4 + lean, top_y + 12),
        (center_x + 6 + lean, top_y + 8),
        (center_x + 4 + lean, top_y + 4),
        (center_x, top_y),
    ]
    shoulder = [
        (center_x - 7 + lean, top_y + 12),
        (center_x - 12 + lean, top_y + 15),
        (center_x - 8 + lean, top_y + 19),
        (center_x + 8 + lean, top_y + 19),
        (center_x + 12 + lean, top_y + 15),
        (center_x + 7 + lean, top_y + 12),
    ]
    torso = [
        (center_x - 6 + lean, top_y + 18),
        (center_x - 4 + lean, top_y + 32 + squat),
        (center_x, top_y + 40 + squat),
        (center_x + 4 + lean, top_y + 32 + squat),
        (center_x + 6 + lean, top_y + 18),
    ]
    polygon(draw, head, PALETTE["outline"])
    polygon(draw, shoulder, PALETTE["outline"])
    polygon(draw, torso, PALETTE["outline"])

    polygon(
        draw,
        [
            (center_x - 3 + lean, top_y + 4),
            (center_x - 4 + lean, top_y + 9),
            (center_x - 2 + lean, top_y + 11),
            (center_x + 2 + lean, top_y + 11),
            (center_x + 4 + lean, top_y + 9),
            (center_x + 3 + lean, top_y + 4),
            (center_x, top_y + 1),
        ],
        PALETTE["body2"],
    )
    polygon(
        draw,
        [
            (center_x - 5 + lean, top_y + 18),
            (center_x - 3 + lean, top_y + 31 + squat),
            (center_x, top_y + 38 + squat),
            (center_x + 3 + lean, top_y + 31 + squat),
            (center_x + 5 + lean, top_y + 18),
        ],
        PALETTE["body"],
    )

    eye_color = PALETTE["eye"] if eye_mode != "sleep" else PALETTE["sleep"]
    if eye_mode == "sleep":
        line(draw, [(center_x - 3 + lean, top_y + 6), (center_x - 1 + lean, top_y + 7)], eye_color, 1)
        line(draw, [(center_x + 1 + lean, top_y + 7), (center_x + 3 + lean, top_y + 6)], eye_color, 1)
    elif eye_mode == "dim":
        line(draw, [(center_x - 3 + lean, top_y + 6), (center_x - 1 + lean, top_y + 8)], eye_color, 1)
        line(draw, [(center_x + 1 + lean, top_y + 8), (center_x + 3 + lean, top_y + 6)], eye_color, 1)
    else:
        polygon(
            draw,
            [
                (center_x - 4 + lean, top_y + 7),
                (center_x - 1 + lean, top_y + 5),
                (center_x, top_y + 8),
                (center_x - 2 + lean, top_y + 9),
            ],
            eye_color,
        )
        polygon(
            draw,
            [
                (center_x + 4 + lean, top_y + 7),
                (center_x + 1 + lean, top_y + 5),
                (center_x, top_y + 8),
                (center_x + 2 + lean, top_y + 9),
            ],
            eye_color,
        )

    line(draw, [(center_x - 2 + lean, top_y + 3), (center_x - 5 + lean, top_y - 1)], PALETTE["accent"], 1)
    line(draw, [(center_x + 2 + lean, top_y + 3), (center_x + 5 + lean, top_y - 1)], PALETTE["accent"], 1)
    line(draw, [(center_x - 2 + lean, top_y + 3), (center_x - 1 + lean, top_y - 2)], PALETTE["accent"], 1)
    line(draw, [(center_x + 2 + lean, top_y + 3), (center_x + 1 + lean, top_y - 2)], PALETTE["accent"], 1)

    draw_cracks(draw, center_x + lean, top_y + 8, bright=eye_mode not in {"sleep", "dim"})


def draw_arm(draw, shoulder, angle1, angle2, side, color):
    elbow = point(shoulder, 8, angle1)
    hand = point(elbow, 8, angle2)
    line(draw, [shoulder, elbow], PALETTE["outline"], 3)
    line(draw, [shoulder, elbow], color, 1)
    line(draw, [elbow, hand], PALETTE["outline"], 3)
    line(draw, [elbow, hand], color, 1)
    claw_left = point(hand, 4, angle2 + (22 if side == "left" else -22))
    claw_right = point(hand, 4, angle2 + (48 if side == "left" else -48))
    line(draw, [hand, claw_left], color, 1)
    line(draw, [hand, claw_right], color, 1)


def draw_leg(draw, hip, knee_offset, foot_spread, lean):
    knee = (hip[0] + knee_offset, hip[1] + 8)
    foot = (hip[0] + knee_offset + foot_spread + lean, hip[1] + 16)
    line(draw, [hip, knee], PALETTE["outline"], 3)
    line(draw, [hip, knee], PALETTE["body2"], 1)
    line(draw, [knee, foot], PALETTE["outline"], 3)
    line(draw, [knee, foot], PALETTE["body2"], 1)
    line(draw, [foot, (foot[0] - 2, foot[1] + 3)], PALETTE["accent"], 1)
    line(draw, [foot, (foot[0], foot[1] + 3)], PALETTE["accent"], 1)
    line(draw, [foot, (foot[0] + 2, foot[1] + 3)], PALETTE["accent"], 1)


def draw_sprite(state: str, frame: int) -> Image.Image:
    img = make_small_canvas()
    draw = ImageDraw.Draw(img)

    count = USED_FRAMES[state]
    phase = frame / max(1, count - 1)
    pulse = math.sin(phase * math.tau)

    params = {
        "bob": 0.0,
        "wing_open": 0.6,
        "wing_lift": 0.0,
        "lower_sweep": 0.0,
        "lean": 0.0,
        "arm_l1": 125,
        "arm_l2": 98,
        "arm_r1": 55,
        "arm_r2": 82,
        "leg_shift": 0.0,
        "leg_spread": 0.0,
        "eye_mode": "bright",
        "squat": 0.0,
        "x_shift": 0.0,
    }

    if state == "idle":
        params["bob"] = -1.0 * math.sin(phase * math.tau)
        params["wing_open"] = 0.52 + 0.1 * math.sin(phase * math.tau)
        params["wing_lift"] = 1.2 * math.sin(phase * math.tau)
        params["arm_l1"] += 5 * math.sin(phase * math.tau)
        params["arm_r1"] -= 5 * math.sin(phase * math.tau)
    elif state == "running-right":
        stride = math.sin(phase * math.tau)
        params["lean"] = 2.5
        params["x_shift"] = 1.5 * stride
        params["bob"] = 1.5 * abs(stride) - 1.0
        params["wing_open"] = 0.72 + 0.22 * math.cos(phase * math.tau)
        params["wing_lift"] = 2.4 * math.sin(phase * math.tau)
        params["arm_l1"] = 140 - 28 * stride
        params["arm_l2"] = 90 - 20 * stride
        params["arm_r1"] = 40 + 28 * stride
        params["arm_r2"] = 88 + 22 * stride
        params["leg_shift"] = 2.5 * stride
        params["leg_spread"] = 3.0 * stride
    elif state == "running-left":
        return ImageOps.mirror(draw_sprite("running-right", frame))
    elif state == "waving":
        params["bob"] = -0.6 * math.sin(phase * math.pi)
        params["wing_open"] = 0.56 + 0.08 * math.sin(phase * math.pi)
        params["arm_l1"] = 120
        params["arm_l2"] = 96
        params["arm_r1"] = 10 + 25 * phase
        params["arm_r2"] = 5 + 40 * phase
        params["lean"] = 1.0
    elif state == "jumping":
        jump_curve = [0.0, 3.0, 6.0, 3.5, 0.0][frame]
        params["bob"] = -jump_curve
        params["wing_open"] = 0.66 + 0.16 * ease(phase)
        params["wing_lift"] = 4.0 * ease(phase)
        params["arm_l1"] = 132
        params["arm_r1"] = 48
        params["squat"] = 2.0 if frame in {0, 4} else -1.0
    elif state == "failed":
        slouch = min(frame / 5, 1)
        params["bob"] = 0.8 * slouch
        params["wing_open"] = 0.42 - 0.18 * slouch
        params["wing_lift"] = -2.0 * slouch
        params["lower_sweep"] = 3.0 * slouch
        params["arm_l1"] = 150 + 8 * slouch
        params["arm_l2"] = 110
        params["arm_r1"] = 30 - 8 * slouch
        params["arm_r2"] = 70
        params["eye_mode"] = "dim" if frame < 4 else "sleep"
        params["squat"] = 2.0 * slouch
    elif state == "waiting":
        params["bob"] = -0.7 * math.sin(phase * math.tau)
        params["wing_open"] = 0.5 + 0.08 * math.sin(phase * math.tau)
        params["arm_l1"] = 138
        params["arm_l2"] = 100
        params["arm_r1"] = 25 + 12 * math.sin(phase * math.tau)
        params["arm_r2"] = 32 + 16 * math.sin(phase * math.tau)
        params["lean"] = 1.5
    elif state == "running":
        focus = math.sin(phase * math.tau)
        params["bob"] = -1.0 + 0.5 * abs(focus)
        params["wing_open"] = 0.78 + 0.18 * focus
        params["wing_lift"] = 1.8 * focus
        params["arm_l1"] = 128 - 10 * focus
        params["arm_l2"] = 78
        params["arm_r1"] = 52 + 10 * focus
        params["arm_r2"] = 102
        params["leg_shift"] = 0.4 * focus
        params["leg_spread"] = 0.4 * focus
    elif state == "review":
        params["bob"] = -0.4 * math.sin(phase * math.tau)
        params["wing_open"] = 0.48 + 0.05 * math.cos(phase * math.tau)
        params["arm_l1"] = 118
        params["arm_l2"] = 84
        params["arm_r1"] = 42
        params["arm_r2"] = 44
        params["lean"] = -1.0 if frame % 2 == 0 else 1.0

    center_x = SMALL_W / 2 + params["x_shift"]
    top_y = 8 + params["bob"]
    body_y = top_y + 14

    # Back aura spikes to keep the shadow-monarch silhouette readable at pet size.
    polygon(
        draw,
        [
            (center_x - 8, top_y + 14),
            (center_x - 16, top_y + 18),
            (center_x - 11, top_y + 20),
            (center_x - 6, top_y + 18),
        ],
        PALETTE["shadow"],
    )
    polygon(
        draw,
        [
            (center_x + 8, top_y + 14),
            (center_x + 16, top_y + 18),
            (center_x + 11, top_y + 20),
            (center_x + 6, top_y + 18),
        ],
        PALETTE["shadow"],
    )

    draw_wing(draw, center_x, body_y, params["wing_open"], params["wing_lift"], params["lower_sweep"], "left")
    draw_wing(draw, center_x, body_y, params["wing_open"], params["wing_lift"], params["lower_sweep"], "right")
    draw_body(draw, center_x, top_y, params["lean"], params["squat"], params["eye_mode"])

    left_shoulder = (center_x - 7 + params["lean"], top_y + 18)
    right_shoulder = (center_x + 7 + params["lean"], top_y + 18)
    draw_arm(draw, left_shoulder, params["arm_l1"], params["arm_l2"], "left", PALETTE["accent"])
    draw_arm(draw, right_shoulder, params["arm_r1"], params["arm_r2"], "right", PALETTE["accent"])

    hip = (center_x + params["lean"], top_y + 34 + params["squat"])
    draw_leg(draw, (hip[0] - 1, hip[1]), -1.2 - params["leg_shift"], -1.2 - params["leg_spread"], params["lean"])
    draw_leg(draw, (hip[0] + 1, hip[1]), 1.2 + params["leg_shift"], 1.2 + params["leg_spread"], params["lean"])

    if state == "running":
        # Attached shadow core to suggest focused work without adding detached props.
        polygon(
            draw,
            [
                (center_x - 2, top_y + 24),
                (center_x, top_y + 22),
                (center_x + 2, top_y + 24),
                (center_x, top_y + 26),
            ],
            PALETTE["error"],
        )

    if state == "waiting":
        polygon(
            draw,
            [
                (center_x + 4, top_y + 18),
                (center_x + 6, top_y + 17),
                (center_x + 5, top_y + 20),
            ],
            PALETTE["eye"],
        )

    return img.resize((CELL_W, CELL_H), resample=Image.Resampling.NEAREST)


def build_atlas() -> Image.Image:
    atlas = Image.new("RGBA", (CELL_W * COLS, CELL_H * ROWS), (0, 0, 0, 0))

    for row_index, state in enumerate(STATE_ORDER):
        for frame in range(USED_FRAMES[state]):
            sprite = draw_sprite(state, frame)
            atlas.paste(sprite, (frame * CELL_W, row_index * CELL_H), sprite)

    return atlas


def build_contact_sheet(atlas: Image.Image) -> Image.Image:
    preview = atlas.resize((atlas.width // 3, atlas.height // 3), resample=Image.Resampling.NEAREST)
    framed = Image.new("RGBA", (preview.width + 24, preview.height + 24), (11, 8, 22, 255))
    framed.paste(preview, (12, 12), preview)
    return framed


def main():
    OUT_ROOT.mkdir(parents=True, exist_ok=True)
    QA_ROOT.mkdir(parents=True, exist_ok=True)

    atlas = build_atlas()
    atlas_png = OUT_ROOT / "spritesheet.png"
    atlas_webp = OUT_ROOT / "spritesheet.webp"
    atlas.save(atlas_png, format="PNG")
    atlas.save(atlas_webp, format="WEBP", lossless=True, quality=100, method=6)

    contact_sheet = build_contact_sheet(atlas)
    contact_sheet.save(QA_ROOT / "contact-sheet.png", format="PNG")

    manifest = {
        "id": PET_ID,
        "displayName": DISPLAY_NAME,
        "description": DESCRIPTION,
        "spritesheetPath": "spritesheet.webp",
    }
    (OUT_ROOT / "pet.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    (OUT_ROOT / "README.txt").write_text(
        "\n".join(
            [
                "Beru Shadowling Codex pet package",
                "",
                "Files:",
                "- pet.json",
                "- spritesheet.webp",
                "",
                "To install manually, copy this whole folder to:",
                r"%USERPROFILE%\.codex\pets\beru-shadowling",
                "",
                "Then reopen Codex Settings > Appearance > Pets.",
                "",
                "This pet keeps Beru's long body, antennae, blade wings, and shadow-monarch vibe,",
                "translated into a cute but intimidating pixel-art Codex pet.",
            ]
        ),
        encoding="utf-8",
    )

    print(f"created={OUT_ROOT}")
    print(f"spritesheet={atlas_webp}")
    print(f"manifest={OUT_ROOT / 'pet.json'}")


if __name__ == "__main__":
    main()
