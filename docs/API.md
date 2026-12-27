# API

## MQTT (device and hub)
| Topic | Direction | Payload | QoS |
|---|---|---|---|
| `ds/{serial}/state` | device to hub, every 5 s | `{v, at, volumeMl, rateMlH, minutesLeft, state, battery}` | 0 |
| `ds/{serial}/alarm` | device to hub | `{v, seq, type, at, active}` | 1 |
| `ds/{serial}/status` | retained, last will | `{online}` | 1 |
| `ds/{serial}/config` | hub to device | `{v, profile, expectedMlH, lowMl}` | 1 |

The broker limits each device to its own topics. The hub validates every payload. `lowMl` has a floor in firmware.

## HTTP (dashboard)
| Method and path | Role | Purpose |
|---|---|---|
| `POST /api/login`, `POST /api/logout` | all | Session cookie |
| `GET /api/beds` | nurse | Current state of all beds |
| `GET /api/events` | nurse | Server-sent events |
| `POST /api/beds/:id/infusions` | nurse | Start an infusion |
| `DELETE /api/infusions/:id` | nurse | End it |
| `POST /api/alarms/:id/ack` | nurse | Acknowledge |
| `GET /api/alarms?from&to` | nurse | History |
| `/api/admin/{devices,beds,profiles,users}` | admin | Management |

Errors: `{error: {code, message}}` with 400, 401, 403, 404 or 409.
