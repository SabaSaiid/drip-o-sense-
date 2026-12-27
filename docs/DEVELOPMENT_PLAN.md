# Development plan

One developer. Times are planning guesses; hospital and regulatory timelines are not controllable.

**Progress:** the phase 1 and 2 software, CAD and simulations exist and pass in simulation. No hardware has been bought,
built or tested, and no interviews are recorded, so no phase gate is passed. See [results](RESULTS.md) and the detailed
[phase 4 plan](PHASE_4_PLAN.md).

## Phase 1: Foundation and proof (4 to 6 weeks)
- **Features:** breadboard that reports volume and rate and sounds a low alarm.
- **Tasks:** 10+ interviews; buy parts; fix the schematic; calibration; rate filter in plain C++; bench test rig.
- **Dependencies:** hospital contacts, parts.
- **Technology:** ESP32 dev board, load cell, HX711, ESP-IDF.
- **Acceptance:** accuracy measured across rates, knocks and temperature; two hospitals want a pilot.
- **Testing:** host unit tests; runs with water and a reference scale.
- **Done:** results written up and a go or stop decision made.

## Phase 2: Main product (8 to 10 weeks)
- **Features:** all device alarms, OLED, battery, hub, dashboard, event log.
- **Tasks:** PCB, enclosure, firmware state machine, MQTT, database, login, dashboard.
- **Dependencies:** phase 1 go; PCB supplier.
- **Technology:** custom PCB, Mosquitto, Fastify, SQLite, React.
- **Acceptance:** the exit test in `MVP_SCOPE.md`.
- **Testing:** unit, API and browser tests; 72-hour soak; Wi-Fi and power loss.
- **Done:** five units pass and results are recorded.

## Phase 3: Advanced features and pilot (3 to 6 months)
- **Features:** signed updates, secure boot, calibration tool, reports, tuned alarms; drop sensor only if accuracy needs it.
- **Tasks:** risk file, ethics approval, training material, pilot beside normal nursing checks.
- **Dependencies:** pilot hospital, ethics committee, regulatory advice on whether CDSCO permission (MD-22/23) is needed.
- **Acceptance:** agreed missed and false alarm rates met in the ward.
- **Testing:** fault injection, security review, usability sessions.
- **AI:** none, unless data justifies `AI_ARCHITECTURE.md`.
- **Done:** pilot report signed off with the hospital.

## Phase 4: Production and commercialisation (12 months or more)
- **Features:** production hardware, serial tracking, service process.
- **Tasks:** ISO 13485 quality system, electrical safety and EMC testing, CDSCO licence, manufacturer, sales.
- **Dependencies:** funding, consultant, test lab, manufacturing partner.
- **Acceptance:** licence granted; first paid installation.
- **Testing:** accredited lab tests; production test for every unit.
- **Done:** units shipped with traceability and a complaint process.
