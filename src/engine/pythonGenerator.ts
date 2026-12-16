import type { ScannerSettings, TargetTemplate } from './types';

function stripDataUrlPrefix(dataUrl: string): string {
  const idx = dataUrl.indexOf('base64,');
  return idx >= 0 ? dataUrl.slice(idx + 7) : dataUrl;
}

function escapePyString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/**
 * Generates a self-contained single-file Python script using mss, opencv-python,
 * numpy, and pyautogui that embeds all enabled target PNGs as base64 strings so
 * the user can run real OS-level desktop auto-clicking immediately.
 */
export function generateDesktopPythonScript(
  targets: TargetTemplate[],
  settings: ScannerSettings
): string {
  const enabledTargets = [...targets]
    .filter((t) => t.enabled)
    .sort((a, b) => a.priority - b.priority);

  const targetsPyBlock =
    enabledTargets.length === 0
      ? '    # Chưa có ảnh mẫu nào được bật. Hãy bật ít nhất 1 ảnh mẫu trong VisionClick Studio.\n'
      : enabledTargets
          .map(
            (t) => `    {
        "id": "${escapePyString(t.id)}",
        "name": "${escapePyString(t.name)}",
        "threshold": ${t.threshold.toFixed(2)},
        "click_type": "${t.clickType}",
        "offset_x": ${Math.round(t.offsetX)},
        "offset_y": ${Math.round(t.offsetY)},
        "cooldown_sec": ${(t.cooldownMs / 1000).toFixed(2)},
        "image_b64": "${stripDataUrlPrefix(t.dataUrl)}",
    },`
          )
          .join('\n');

  const roiBlock = settings.roi
    ? `ROI_NORMALIZED = {
    "x": ${settings.roi.x.toFixed(4)},
    "y": ${settings.roi.y.toFixed(4)},
    "width": ${settings.roi.width.toFixed(4)},
    "height": ${settings.roi.height.toFixed(4)},
}`
    : 'ROI_NORMALIZED = None  # Quét toàn bộ màn hình chính';

  return `#!/usr/bin/env python3
"""
VisionClick Studio — Desktop Auto-Clicker Runner
Tự động phát hiện hình ảnh trên màn hình desktop và thực hiện click chuột thật.

Cài đặt thư viện (chạy 1 lần):
    pip install opencv-python mss numpy pyautogui

Chạy ứng dụng:
    python visionclick_runner.py

Dừng khẩn cấp:
    - Nhấn Ctrl + C trong cửa sổ dòng lệnh
    - Hoặc di chuyển nhanh con trỏ chuột lên góc trên bên trái màn hình (Failsafe)
"""

import base64
import time
from datetime import datetime

import cv2
import mss
import numpy as np
import pyautogui

# Cấu hình an toàn & quét
pyautogui.FAILSAFE = ${settings.failsafeCorner ? 'True' : 'False'}
pyautogui.PAUSE = 0.05

SCAN_INTERVAL_SEC = ${(settings.scanIntervalMs / 1000).toFixed(3)}
MAX_CLICKS = ${Math.max(0, Math.round(settings.stopAfterClicks))}  # 0 = chạy liên tục không giới hạn
MONITOR_INDEX = 1  # 1 = màn hình chính

${roiBlock}

TARGETS = [
${targetsPyBlock}
]


def decode_template(b64_data: str) -> np.ndarray:
    raw = base64.b64decode(b64_data)
    arr = np.frombuffer(raw, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Không thể giải mã ảnh mẫu PNG/JPG.")
    return img


def perform_click(x: int, y: int, click_type: str) -> None:
    if click_type == "double":
        pyautogui.doubleClick(x, y)
    elif click_type == "right":
        pyautogui.rightClick(x, y)
    else:
        pyautogui.click(x, y)


def main() -> None:
    if not TARGETS:
        print("[VisionClick] Không có ảnh mẫu nào được bật. Thoát.")
        return

    loaded_targets = []
    for t in TARGETS:
        tpl_bgr = decode_template(t["image_b64"])
        h, w = tpl_bgr.shape[:2]
        loaded_targets.append({**t, "img": tpl_bgr, "w": w, "h": h, "last_click": 0.0})

    print("=" * 60)
    print(f"VisionClick Runner đang hoạt động với {len(loaded_targets)} ảnh mẫu")
    print(f"Chu kỳ quét: {int(SCAN_INTERVAL_SEC * 1000)}ms | Failsafe góc trái-trên: {pyautogui.FAILSAFE}")
    print("Nhấn Ctrl + C để dừng.")
    print("=" * 60)

    total_clicks = 0

    with mss.mss() as sct:
        monitor = sct.monitors[MONITOR_INDEX]
        if ROI_NORMALIZED:
            capture_region = {
                "left": monitor["left"] + int(monitor["width"] * ROI_NORMALIZED["x"]),
                "top": monitor["top"] + int(monitor["height"] * ROI_NORMALIZED["y"]),
                "width": max(16, int(monitor["width"] * ROI_NORMALIZED["width"])),
                "height": max(16, int(monitor["height"] * ROI_NORMALIZED["height"])),
            }
        else:
            capture_region = monitor

        try:
            while True:
                loop_start = time.perf_counter()
                shot = np.array(sct.grab(capture_region))
                frame_bgr = cv2.cvtColor(shot, cv2.COLOR_BGRA2BGR)
                fh, fw = frame_bgr.shape[:2]

                now = time.time()
                for target in loaded_targets:
                    if target["w"] > fw or target["h"] > fh:
                        continue

                    if (now - target["last_click"]) < target["cooldown_sec"]:
                        continue

                    res = cv2.matchTemplate(frame_bgr, target["img"], cv2.TM_CCOEFF_NORMED)
                    _, max_val, _, max_loc = cv2.minMaxLoc(res)

                    if max_val >= target["threshold"]:
                        click_x = capture_region["left"] + max_loc[0] + target["w"] // 2 + target["offset_x"]
                        click_y = capture_region["top"] + max_loc[1] + target["h"] // 2 + target["offset_y"]

                        perform_click(click_x, click_y, target["click_type"])
                        target["last_click"] = now
                        total_clicks += 1

                        ts = datetime.now().strftime("%H:%M:%S")
                        print(
                            f"[{ts}] Phát hiện '{target['name']}' "
                            f"({max_val * 100:.1f}%) -> {target['click_type']} tại ({click_x}, {click_y})"
                        )
                        break

                if MAX_CLICKS > 0 and total_clicks >= MAX_CLICKS:
                    print(f"[VisionClick] Đã đạt giới hạn {MAX_CLICKS} lượt click. Tự động dừng.")
                    break

                elapsed = time.perf_counter() - loop_start
                sleep_time = max(0.01, SCAN_INTERVAL_SEC - elapsed)
                time.sleep(sleep_time)
        except KeyboardInterrupt:
            print("\\n[VisionClick] Đã dừng theo yêu cầu người dùng.")
        except pyautogui.FailSafeException:
            print("\\n[VisionClick] Đã kích hoạt Failsafe (chuột ở góc màn hình). Dừng an toàn.")


if __name__ == "__main__":
    main()
`;
}

export function generateLauncherScript(os: 'windows' | 'mac_linux'): string {
  if (os === 'windows') {
    return `@echo off
chcp 65001 >nul
echo === VisionClick Desktop Auto-Clicker ===
echo Dang kiem tra thu vien Python...
python -m pip install --quiet opencv-python mss numpy pyautogui
echo Dang khoi chay VisionClick Runner...
python visionclick_runner.py
pause
`;
  }
  return `#!/usr/bin/env bash
set -e
echo "=== VisionClick Desktop Auto-Clicker ==="
echo "Đang kiểm tra thư viện Python..."
python3 -m pip install --quiet opencv-python mss numpy pyautogui
echo "Đang khởi chạy VisionClick Runner..."
python3 visionclick_runner.py
`;
}
