// Pins and peripherals. Nothing here decides anything about alarms.
#pragma once
#include <cstdint>

namespace board {
void init();
// True and sets grams when the HX711 has a new conversion.
bool read_grams(float& grams);
void zero();  // take the current load as zero and store it
bool button_down();
int battery_percent();
void outputs(bool buzzer, bool led_ok, bool led_alarm);
void show(const char* line1, const char* line2, const char* line3, const char* line4);
}  // namespace board
