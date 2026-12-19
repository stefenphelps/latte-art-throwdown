"""Compare 30 Hz pour traces with the two 960x540 overhead previews in README.md."""

import argparse
from pathlib import Path

import cv2
import numpy as np


# Video frame landmarks paired with simulation steps after the initial mix.
# Each tuple also identifies the final reveal and a tracking reset after occlusion.
POURS = {
    "rosetta": ([154, 191, 211, 229, 245, 262], [25, 46, 64, 80, 93, 109],
                330, 298, (448, 282)),
    "swan": ([45, 77, 97, 126, 146], [17, 40, 56, 78, 92],
             334, 295, (480, 282)),
}
Y, X = np.ogrid[:540, :960]
y, x = np.ogrid[:128, :128]
INSIDE = np.hypot(x - 63.5, y - 63.5) < 60


def track(frame, center, transform):
    """Fit the visible coffee boundary, holding the last fit during occlusion."""
    h, s, v = cv2.split(cv2.cvtColor(frame, cv2.COLOR_BGR2HSV))
    nearby = np.hypot(X - center[0], Y - center[1]) < 175
    brown = (s > 94) & (h > 10) & (h < 36) & (v > 78) & nearby
    contours, _ = cv2.findContours(brown.astype('uint8'), cv2.RETR_EXTERNAL,
                                   cv2.CHAIN_APPROX_NONE)
    if not contours:
        return center, transform
    pts = max(contours, key=cv2.contourArea)[:, 0, :]
    pts = pts[(np.linalg.norm(pts - center, axis=1) > 107) & (pts[:, 0] > center[0] - 115)]
    if len(pts) <= 150:
        return center, transform
    (cx, cy), (a, b), angle = cv2.fitEllipse(pts)
    if not (abs(cx-center[0]) < 25 and abs(cy-center[1]) < 29
            and 210 < a < 345 and 214 < b < 345):
        return center, transform
    theta = np.deg2rad(angle)
    c, s = np.cos(theta), np.sin(theta)
    rotation = np.array([[c, -s], [s, c]])
    return np.array([cx, cy]), rotation @ np.diag([a/128, b/128]) @ rotation.T


def foam(frame, center, transform, mirror):
    affine = np.c_[transform, center - transform @ [63.5, 63.5]]
    patch = cv2.warpAffine(frame, affine, (128, 128),
                           flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP)
    cup = np.rot90(patch, -1)
    b, g, red = cv2.split(cup[:, ::-1] if mirror else cup)
    return INSIDE & (b > 128) & (g > 176) & (red > 171) & (g.astype(int) - b < 60)


def overlap(first, second):
    a, b = [cv2.GaussianBlur(mask.astype('float32'), (0, 0), 2.25)
            for mask in (first, second)]
    return np.minimum(a, b).sum() / np.maximum(a, b).sum()


def compare(name, video, trace):
    landmarks, steps, reveal, reset, seed = POURS[name]
    game = np.fromfile(trace, np.uint8).reshape(-1, 128, 128) > 127
    if len(game) != {'rosetta': 146, 'swan': 169}[name]:
        raise ValueError("Use the 30 Hz trace for this pour")
    cap = cv2.VideoCapture(str(video))
    center, transform = np.array([465, 268]), None
    spread, finish = [], []
    for i in range(reveal + 6):
        ok, frame = cap.read()
        if not ok or frame.shape[:2] != (540, 960):
            raise ValueError(f"Expected the 960x540 preview at frame {i}")
        if i == reset:
            center = np.array(seed)
        center, transform = track(frame, center, transform)
        if transform is None:
            raise ValueError("Could not locate the coffee boundary")
        if landmarks[0] <= i <= landmarks[-1]:
            step = round(np.interp(i, landmarks, steps))
            mask = foam(frame, center, transform, name == "swan")
            spread.append(overlap(mask & (y >= 68), game[step] & (y >= 68)))
        if abs(i - reveal) <= 5:
            finish.append(overlap(foam(frame, center, transform, name == "swan"), game[-1]))
    cap.release()
    print(f"{name}  base {np.median(spread):.2%}  final {np.median(finish):.2%}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("name", choices=POURS)
    parser.add_argument("video", type=Path)
    parser.add_argument("trace", type=Path)
    compare(**vars(parser.parse_args()))
