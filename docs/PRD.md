# Product requirements

## Product
A clip-on monitor for gravity IV drips that shows remaining volume, flow rate and time to empty, alarms locally, and
lists every monitored bed on a nursing station screen. It does not control the flow.

## Problem
Drips are checked by eye. Bags can run dry or stop unnoticed, and checking takes nursing time. Frequency, harm and
cost in target hospitals are **unmeasured**; phase 1 measures them.

## Users
| User | Job |
|---|---|
| Ward nurse | Know which bed needs attention next, without walking round |
| Nurse in charge | See the ward at a glance and review missed alarms |
| Hospital buyer | Justify cost per bed |
| Biomedical engineer | Charge, calibrate and replace devices |

## Use cases
1. Hang a bag, pick its type and size, start monitoring.
2. Get warned before the bag is empty.
3. Get warned when flow stops or runs much faster than expected.
4. See all monitored beds, ordered by urgency.
5. Acknowledge an alarm and see it in the log.

## Value and difference
Fewer unnoticed empty bags and fewer checking rounds, on the hospital's existing drip sets. Intended differences:
lower price, weight sensing with any set, and a ward view that works without internet. All three are hypotheses.

## Requirements
| ID | Requirement |
|---|---|
| F1 | Setup takes under 30 seconds |
| F2 | Show volume, rate and time to empty on the device |
| F3 | Alarms: nearly empty, no flow, fast flow, low battery, disturbed reading |
| F4 | Alarms sound on the device with no network |
| F5 | Dashboard shows state within 5 seconds and marks a silent device as offline |
| F6 | Every alarm and acknowledgement is logged |
| N1 | No patient names or identifiers are stored; beds are labelled by number |
| N2 | 12 hours on battery |

## Not goals
Flow control, dose calculation, drug libraries, diagnosis, record-system integration.

## Success measures for the pilot
Missed empty-bag alarms, false alarms per bed per day, setup time, and whether nurses still use it after two weeks.
