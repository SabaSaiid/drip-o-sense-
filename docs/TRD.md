# Technical requirements

## Stack
| Layer | Choice | Reason |
|---|---|---|
| Firmware | ESP-IDF, C++ | Vendor framework, watchdog, secure boot, OTA |
| Core logic | Plain C++ with no hardware calls | Unit tests run on a laptop |
| Transport | MQTT over TLS, Mosquitto | Small, reconnects, last-will for offline |
| Hub | Node 24, TypeScript, Fastify, Zod | One process |
| Database | SQLite | One ward, one file, easy backup |
| Dashboard | React, Vite, Astryx, three.js; updates by server-sent events | Static files served by the hub |
| Hub hardware | Raspberry Pi or ward PC | Works offline |
| Tests | Plain C++ asserts, Node test runner | No extra dependency |

## Measurement
1. Sample the HX711 at 10 samples per second; median filter, then average to 1 Hz.
2. Fluid grams = load minus container tare from the selected profile. Volume = grams / fluid density.
3. Rate = slope of a least-squares fit over a sliding window, about 5 minutes, longer at low rates.
4. A sudden step (knock, bag change) marks the reading disturbed and restarts the window.
5. Time to empty = remaining volume / rate, shown only when the fit is stable.

## Alarm rules
| Alarm | Default rule |
|---|---|
| Nearly empty | under 50 mL, repeated under 20 mL |
| No flow | no measurable loss for a period that scales with the expected rate |
| Fast flow | rate over 1.5 times the set rate for 2 minutes |
| Sensor fault | no HX711 data for 2 seconds, or value out of range |

## Known limits
Glass and plastic bottle weights vary between brands, so tare needs per-product profiles or a weighed empty. Tubing
drag, creep and temperature shift the reading. At 20 mL/h the change is about 0.33 g per minute.
