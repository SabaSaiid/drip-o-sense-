# Drip-Sense

**A clip-on monitor that tells the ward when an IV bag is about to run out.**

![Concept: a load cell weighs the IV bag, an ESP32 sends the reading, and an actuator can clamp the line](docs/assets/concept.jpg)

> [!WARNING]
> **Early concept. Not a medical device.** Nothing here has been built, tested, certified or approved.
> Do not use it on a patient.

The images are AI-generated concept art (NotebookLM), not product photos. The slide above also shows a cloud link and an
automatic clamp; the [first version](#first-version-mvp) deliberately does neither.

## The problem

Gravity IV drips are checked by eye. On a busy ward a bag can run dry unnoticed, the line can stop flowing, and staff
spend time walking round to look. How often this happens in our target hospitals, and what they would pay to fix it,
is **not yet known**. Finding out is the first task.

## Who it is for

- **First:** private hospitals and nursing homes in India with general wards that run gravity drips.
- **Later:** day-care infusion centres, home-care providers and veterinary clinics.

## How it works

The bag hangs from a load cell. The device turns weight change into remaining volume, flow rate and time to empty,
shows it locally, sounds a buzzer, and reports to a screen at the nursing station.

```mermaid
flowchart LR
  B[IV bag] --> L[Load cell + HX711] --> E[ESP32]
  E --> O[OLED, LEDs, buzzer]
  E -- ward Wi-Fi, MQTT --> H[Local hub]
  H --> D[Nursing station dashboard]
```

The device alarms on its own. The network only adds a central view, so losing Wi-Fi or internet never silences it.

## First version (MVP)

| In | Out, for now |
|---|---|
| Remaining volume, flow rate, time to empty | Automatic tube clamp |
| Alerts: nearly empty, flow stopped, flow too fast, device offline | Cloud service and mobile app |
| Local buzzer and display, battery backup | AI or machine learning |
| Nursing station dashboard for 5 to 10 beds, event log | Hospital record integration, patient data |

**Why no clamp yet?** Stopping a drip can harm a patient: some drugs must not be interrupted, and a still line can block.
A hobby servo also does nothing useful when power fails. The clamp turns a monitor into a controller, with a much heavier
safety and approval burden. It comes back only with a fail-safe design and clinical input.

## Hardware

![Exploded view: hook, load cell, circuit board, clamp mechanism](docs/assets/exploded-view.jpg)

![Block diagram: load cell and HX711 into ESP32, driving servo, OLED and buzzer](docs/assets/hardware-blocks.jpg)

| Part | Choice | Pin |
|---|---|---|
| Controller | ESP32-WROOM-32 | |
| Weight sensing | 5 kg load cell, HX711 | DT 19, SCK 18 |
| Display | I2C OLED | SDA 21, SCL 22 |
| Alerts | Active buzzer, LEDs | 25, 26, 27 |
| Clamp (not in MVP) | Servo | 23 |

### Fix these before wiring anything

The original concept deck has errors. Do not build from its schematics.

| Problem | Effect | Fix |
|---|---|---|
| Buzzer transistor collector is tied to VCC, buzzer sits across the supply | Buzzer always on; transistor shorts the supply when switched | Buzzer between VCC and collector; emitter to ground |
| Servo capacitors connect to the PWM signal line | Signal is destroyed | Capacitors between servo VCC and ground only |
| MP1584 is a step-down converter fed from 5 V through a diode | It cannot produce a 5 V rail | Use a higher input voltage, or a boost or charger/power-path design |
| AMS1117 has little headroom from about 4.6 V | Resets when Wi-Fi draws current | Low-dropout regulator |
| Bill of materials says about ₹2,800 | Listed items add to ₹1,850 and omit the display | Reprice from supplier quotes |

## Competition

This market already has products. Listed prices are old or seller-quoted and need checking.

| Product | Method | Price seen |
|---|---|---|
| [Dripo](https://www.indiamart.com/proddetail/dripo-smart-infusion-monitor-23397459973.html) (Evelabs, Kerala) | Drop counter | ₹11,000 to ₹20,000 |
| [Accuflow](https://www.indiamart.com/proddetail/accuflow-drip-monitor-2851226703012.html) | Wi-Fi monitor | ₹25,000 |
| [DipDop](https://dipdopsmartcare.com/pages/buy-now) | Wi-Fi and Bluetooth monitor | ₹15,000 plus tax |
| [DripAssist](https://www.shiftlabs.com/dripassist-for-global-health) (Shift Labs, US) | Drip rate monitor, maker states FDA cleared | not checked |

Weight-and-ESP32 drip monitors are also a common student project, so the idea alone is not a moat. A possible edge is
a much cheaper device that works with any drip set, plus a ward-level view that works offline. That is a hypothesis.

## Business model (unvalidated)

- Sell the device, then charge a yearly fee per bed for the dashboard, calibration and replacement.
- Price to be set after hospital interviews. It has to sit clearly below the listings above.
- Sell directly to a few local hospitals first; use distributors only once the product is licensed.

## Roadmap

Times are planning guesses for one developer working full time. Regulatory and hospital timelines are outside their control.

| Phase | Build | Done when | Time |
|---|---|---|---|
| 1. Prove it | 10+ nurse and buyer interviews; breadboard; calibration and flow-rate tests with water | Error measured across flow rates, bumps and temperature, against targets written down beforehand; at least 2 hospitals want a pilot | 4 to 6 weeks |
| 2. Ward prototype | Corrected PCB, enclosure, battery, firmware, hub, dashboard | 5 units run 72 hours each with no missed empty-bag alarm on water | 8 to 10 weeks |
| 3. Supervised pilot | Fault injection, device security, over-the-air updates, pilot under ethics approval beside normal nursing checks | Pilot report with missed and false alarm rates | 3 to 6 months |
| 4. Licensing and sales | Quality system (ISO 13485), electrical safety and EMC testing, CDSCO licence, manufacturing partner | Licence granted, first paid installation | 12 months or more |

## Regulation

- India: secondary sources list an electronic monitor for gravity flow infusion as **Class C** under the Medical Device
  Rules 2017. Confirm against the official CDSCO list and with a consultant.
- US: the same category is [21 CFR 880.2420](https://www.law.cornell.edu/cfr/text/21/880.2420), Class II.
- A clamping version is an infusion controller, covered by IEC 60601-2-24.

## 3D design

![3D concept: assembled monitor](docs/assets/render-assembled.png)

![3D concept: exploded view](docs/assets/render-exploded.png)

Rotate the [3D model](hardware/cad/assembly.stl) on GitHub, or see the [hardware notes](hardware/README.md).

## Documents

[Product](docs/PRD.md) · [MVP scope](docs/MVP_SCOPE.md) · [Technical](docs/TRD.md) ·
[Architecture](docs/SYSTEM_ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [API](docs/API.md) ·
[AI](docs/AI_ARCHITECTURE.md) · [Coding models](docs/AI_MODEL_STRATEGY.md) · [Security](docs/SECURITY.md) ·
[Plan](docs/DEVELOPMENT_PLAN.md) · [Business](docs/BUSINESS_MODEL.md) · [Competitors](docs/COMPETITOR_ANALYSIS.md) ·
[Migration](docs/MIGRATION.md)

## Team

**Team Square** · Team Lead: Saba Saeed

| Name | Email |
|---|---|
| Saba Saeed | sabasaid726@gmail.com |
| Aditya | kraditya9241@gmail.com |
| Pritam Singh | pritamsingh.unstoppable@gmail.com |
| Salman Khurshid | salmanksd1@gmail.com |

## Status

Concept stage. No product code, firmware or built hardware yet. No licence chosen, so all rights are reserved.
