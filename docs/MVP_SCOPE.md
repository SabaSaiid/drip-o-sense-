# MVP scope

## In
- Weight sensing, tare by container profile, volume, rate, time to empty
- Alarms on the device: nearly empty, no flow, fast flow, low battery, disturbed reading
- OLED, LEDs, buzzer, one button (acknowledge, hold to start)
- Local hub: MQTT, SQLite, dashboard for 5 to 10 beds, nurse login, event log
- Battery backup

## Out
| Item | Why |
|---|---|
| Automatic clamp | Can cause harm and changes the regulatory class of work |
| Drop counter | Add only if weight alone misses the accuracy targets |
| Cloud, mobile app | Not needed to prove value |
| AI or ML | No data, and rules are testable |
| Patient data, record integration | Privacy and integration cost |

## Proposed accuracy targets (agree with clinicians before testing)
| Measure | Target |
|---|---|
| Remaining volume | within 20 mL |
| Flow rate at 50 mL/h or more, after 10 minutes | within 10 % |
| Nearly empty alarm on the bench | no misses in 100 runs |
| False alarms | under 1 per bed per day |

## Exit test
Five units run 72 hours each with water and pass the targets, including knocks, bag changes and Wi-Fi loss.
