# System architecture

```mermaid
flowchart LR
  subgraph Bed
    L[Load cell + HX711] --> E[ESP32]
    E --> A[OLED, LEDs, buzzer]
  end
  subgraph Ward
    M[Mosquitto] --> S[Hub service]
    S --> DB[(SQLite)]
    S --> W[Dashboard]
  end
  E -- MQTT/TLS --> M
```

## Principles
- The device is the safety layer: it decides and sounds alarms without the hub.
- The hub only displays and records. No command from it can silence a future alarm or change flow.
- Loss of link is visible on both sides: offline on the dashboard, an icon on the device.

## Repository layout
```text
firmware/    ESP-IDF project; components/core holds testable logic
hub/         Fastify service, migrations
dashboard/   React app
hardware/    CAD, schematics, bill of materials
docs/
```
Also `design/` (shared parameters), `sim/`, `blender/` and `tools/`.

## Deployment
Hub runs as a system service on the ward network, with no inbound internet. Updates are installed by an engineer.
Firmware updates are signed, over the air, with rollback. Nightly copy of the database file to a second disk.

## Later
A cloud view for several wards, fed by the hub. Added only when a customer needs it.
