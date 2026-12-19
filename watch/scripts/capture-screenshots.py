"""Capture the current app on a round Wear OS emulator using adb."""
from pathlib import Path
import re
import subprocess
import time
import xml.etree.ElementTree as ET


def adb(*args):
    return subprocess.check_output(["adb", *args])


def screenshot(name):
    (output / name).write_bytes(adb("exec-out", "screencap", "-p"))


def find_text(label):
    adb("shell", "uiautomator", "dump", "/sdcard/window.xml")
    root = ET.fromstring(adb("shell", "cat", "/sdcard/window.xml"))
    for node in root.iter("node"):
        if node.get("text") == label:
            bounds = list(map(int, re.findall(r"\d+", node.get("bounds", ""))))
            if len(bounds) == 4:
                return ((bounds[0] + bounds[2]) // 2, (bounds[1] + bounds[3]) // 2)
    return None


output = Path("watch/media/captures")
output.mkdir(parents=True, exist_ok=True)
adb("install", "-r", "watch/app/build/outputs/apk/debug/app-debug.apk")
adb("shell", "am", "start", "-n", "com.noor.watch/.MainActivity")
time.sleep(8)
screenshot("home.png")
size = re.findall(rb"(\d+)x(\d+)", adb("shell", "wm", "size"))[-1]
width, height = map(int, size)
for _ in range(12):
    position = find_text("Play demo")
    if position:
        adb("shell", "input", "tap", *map(str, position))
        break
    adb("shell", "input", "swipe", str(width // 2), str(height * 3 // 4),
        str(width // 2), str(height // 4), "450")
    time.sleep(1)
else:
    raise RuntimeError("Could not find Play demo")
time.sleep(3)
for index in range(8):
    screenshot(f"demo-{index}.png")
    time.sleep(1.1)
