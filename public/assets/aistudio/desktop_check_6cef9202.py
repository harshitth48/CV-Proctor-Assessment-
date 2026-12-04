



import time
from datetime import datetime

import win32gui
from screeninfo import get_monitors
from pyvda import VirtualDesktop, get_virtual_desktops


def timestamp():
    return datetime.now().strftime("%H:%M:%S")

#Detecting the foreground window
def get_foreground_window():
    hwnd = win32gui.GetForegroundWindow()
    title = win32gui.GetWindowText(hwnd)
    return title or "(No window title)"

# Detecting connected displays
def get_connected_displays():
    return [
        {
            "width": monitor.width,
            "height": monitor.height,
            "x": monitor.x,
            "y": monitor.y,
            "is_primary": monitor.is_primary,
        }
        for monitor in get_monitors()
    ]

#Getting the active virtual desktop
def get_current_desktop_number():
    return VirtualDesktop.current().number


def get_desktop_count():
    return len(get_virtual_desktops())

#Starting the monitoring loop
def monitor_desktop():
    print("Desktop monitoring started.")
    print("Press Ctrl+C to stop.\n")

    previous_window = None
    previous_displays = None
    previous_desktop = None
    previous_desktop_count = None

    while True:
        try:
            # 1. Detect foreground-window changes
            current_window = get_foreground_window()

            if current_window != previous_window:
                print(
                    f"{timestamp()} FOREGROUND_WINDOW_CHANGED: "
                    f"{current_window}"
                )
                previous_window = current_window

            # 2. Detect monitor/display configuration changes
            current_displays = get_connected_displays()

            if current_displays != previous_displays:
                print(
                    f"{timestamp()} DISPLAY_CONFIGURATION_CHANGED: "
                    f"{current_displays}"
                )
                previous_displays = current_displays

            # 3. Detect Windows virtual-desktop switches
            try:
                current_desktop = get_current_desktop_number()

                if previous_desktop is None:
                    previous_desktop = current_desktop
                    print(
                        f"{timestamp()} VIRTUAL_DESKTOP_INITIALIZED: "
                        f"Desktop {current_desktop}"
                    )

                elif current_desktop != previous_desktop:
                    print(
                        f"{timestamp()} VIRTUAL_DESKTOP_SWITCHED: "
                        f"Desktop {previous_desktop} -> "
                        f"Desktop {current_desktop}"
                    )
                    previous_desktop = current_desktop

            except Exception as error:
                print(
                    f"{timestamp()} VIRTUAL_DESKTOP_CHECK_ERROR: "
                    f"{error}"
                )

            # 4. Detect changes in the number of virtual desktops
            try:
                current_count = get_desktop_count()

                if previous_desktop_count is None:
                    previous_desktop_count = current_count
                    print(
                        f"{timestamp()} VIRTUAL_DESKTOP_COUNT_INITIALIZED: "
                        f"{current_count}"
                    )

                elif current_count != previous_desktop_count:
                    print(
                        f"{timestamp()} VIRTUAL_DESKTOP_COUNT_CHANGED: "
                        f"{previous_desktop_count} -> {current_count}"
                    )
                    previous_desktop_count = current_count

            except Exception as error:
                print(
                    f"{timestamp()} VIRTUAL_DESKTOP_COUNT_ERROR: "
                    f"{error}"
                )

        except Exception as error:
            print(f"{timestamp()} MONITORING_ERROR: {error}")

        time.sleep(0.5)


if __name__ == "__main__":
    try:
        monitor_desktop()
    except KeyboardInterrupt:
        print(f"\n{timestamp()} Monitoring stopped.")
