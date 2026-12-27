# Security and safety

## Threats and controls
| Threat | Control |
|---|---|
| Fake or altered device messages | Per-device credentials, TLS, topic permissions |
| Stolen device | Flash encryption; revoke its credential |
| Malicious firmware | Secure boot, signed updates, rollback |
| Dashboard access | Named users, argon2 password hashes, HttpOnly cookies, rate limit, lockout |
| Hub exposure | No inbound internet, firewall, only MQTT TLS and HTTPS open |
| Data privacy | No patient identifiers; bed labels only |

Secrets never go in git.

## Safety hazards to manage
| Hazard | Mitigation |
|---|---|
| Missed alarm | Local alarm, watchdog, sensor fault alarm, start-up self-test |
| Staff stop checking drips | Label and train: an aid, not a replacement for checks |
| Alarm fatigue | Tune thresholds from pilot data; measure false alarms |
| Device or bag falls | Metal load-bearing hooks, mechanical overload stop, proof load test |
| Battery fire | Protected cell, certified charger circuit |
| Electric shock | Battery operation, certified isolated adapter |

Keep a risk file from phase 1 (ISO 14971 method). India's data protection rules phase in mainly in 2027; get advice if
personal data is ever collected.
