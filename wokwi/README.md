# Wokwi simulation

The ESP32 firmware from `firmware/`, running on a virtual board with an HX711 load cell, SSD1306 OLED, buzzer, two LEDs, a start button and a potentiometer standing in for the battery.

Wokwi's part library is open source, but its ESP32 simulator is not. The open-source checks of the same firmware are in `sim/` (Espressif QEMU among them).

## Run it in the browser

No account is needed.

1. Open <https://wokwi.com/projects/new/esp32>.
2. Replace the contents of the `diagram.json` tab with [`diagram.json`](diagram.json).
3. Click in the code editor, press `F1`, choose **Upload Firmware and Start Simulation** and pick [`drip_sense_wokwi.bin`](drip_sense_wokwi.bin).
4. Click the load cell and set the weight. 0.53 kg is a full 500 mL bag plus its 30 g empty weight.
5. Hold the blue button for 2 s to start. Ctrl-click (Cmd-click on macOS) keeps it pressed; click again to release.

To restart, stop the simulation and upload the file again. The restart button did not boot the uploaded image again in our run.

## Run it from VS Code

Build with `make wokwi`, open this folder with the Wokwi extension and start the simulator. `wokwi.toml` points at the build output. The extension needs a Wokwi licence. This route has not been tried.

## What we saw

Run by hand on 27 December 2026.

| Weight set | OLED | Outputs |
|---|---|---|
| 0.53 kg | 496 mL left, measuring | green LED |
| 0.53 kg, unchanged for about 3 min | 0 mL/h, NO FLOW | red LED, buzzer |
| 0.07 kg | 39 mL left, NEARLY EMPTY | red LED, buzzer |
| 0.04 kg | 8 mL left, BAG EMPTY | red LED, buzzer |

The red LED and buzzer pulse, so a single screenshot can catch them off.

Serial log from the first run:

```
I (176467) ds: t=177 alarm no_flow raised
I (184767) ds: t=185 alarm disturbed raised
I (185837) ds: t=186 alarm nearly_empty raised
I (206247) ds: t=206 alarm disturbed cleared
```

`disturbed` appeared because the weight jumped from 0.53 kg to 0.07 kg in one step. `no_flow` stayed on the display after the jump, so the nearly-empty and bag-empty shots come from a second run.

![Monitoring](../docs/assets/wokwi/monitoring.jpg)
![No flow, with serial log](../docs/assets/wokwi/no_flow.jpg)
![Nearly empty](../docs/assets/wokwi/nearly_empty.jpg)
![Bag empty](../docs/assets/wokwi/bag_empty.jpg)

## Limits

- The load is a slider. There is no noise, swing, drift or falling weight, so no flow rate or accuracy figure comes from this.
- Wokwi's 5 kg HX711 gives 0.42 counts per gram, so one step is about 2.4 g. A real module resolves far finer; `firmware/sdkconfig.wokwi` sets the scale factor for the virtual one.
- Wi-Fi and MQTT are left empty, so the display says OFFLINE.
- A simulation is not a test of hardware. This is an unvalidated prototype, not a medical device.
