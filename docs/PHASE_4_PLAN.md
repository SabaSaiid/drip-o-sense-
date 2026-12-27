# Phase 4: licensing, production and sales

Phase 4 starts only after the phase 3 pilot report is signed off. Regulatory statements below are a working outline,
**not advice**. Confirm each with a consultant and the current Medical Device Rules 2017 before spending money.
Durations and costs are planning guesses; the repo's total estimate is ₹15 to 40 lakh over 12 months or more.

## Entry gate
- Pilot missed and false alarm rates meet the agreed targets.
- At least one hospital states in writing that it would pay, and at what price.
- Funding covers the whole phase.

## Workstreams

### 1. Company and ownership (month 0 to 2)
- Register the company; DPIIT startup recognition.
- Assign all design and code ownership to the company. Choose the repository licence.
- Product liability insurance. Trademark search on the name.
- Done when: the company can sign contracts and hold a licence.

### 2. Classification and route (month 0 to 2)
- Confirm the device class on the CDSCO list (secondary sources say Class C) and the intended-use wording.
- Find whether a predicate device exists and whether a clinical investigation (MD-22/MD-23) is needed.
- Get a test licence before building units for testing.
- Done when: a written regulatory strategy exists.

### 3. Quality system, ISO 13485 (month 1 to 8)
- Document control, design controls, supplier control, training, complaints, corrective actions.
- Design history file: the requirements, risk file, verification and validation in this repo are only a start.
- Done when: an internal audit and a certification audit pass.

### 4. Engineering files (month 2 to 8)
- Risk management (ISO 14971), software lifecycle (IEC 62304), usability (IEC 62366-1).
- Production PCB, certified cell and charger, overload stop, serial numbers, calibration fixture.
- Signed updates, secure boot, flash encryption, per-device credentials.
- Done when: design is frozen and traceable from requirement to test.

### 5. Accredited testing (month 6 to 10)
- Electrical safety (IEC 60601-1), EMC (IEC 60601-1-2), radio approval (WPC) with a certified module.
- Mechanical proof load and drop, battery safety, cleaning agent resistance.
- Budget at least one failed round and a retest.
- Done when: reports are issued on the frozen design.

### 6. Licence (month 8 to 14 or later)
- Manufacturing licence application for Class C (MD-7, granted as MD-9) with the device master file and plant master file.
- Audit of the manufacturing site; answer queries.
- Done when: licence granted. Timing is outside your control.

### 7. Manufacturing (month 6 to 14)
- Choose own site or a licensed contract manufacturer.
- Incoming inspection, assembly instructions, end-of-line test and calibration for every unit.
- Pilot batch, then first production batch.

### 8. Sales and service (month 10 onward)
- Price list, contract, installation and training kit.
- Charging, calibration and replacement service; spare units per ward.
- Complaint intake, adverse event reporting, recall procedure.
- Direct sales to local private hospitals first; distributors after that.
- Done when: first paid installation, with traceability and a working complaints process.

## Stop or rethink if
- The route needs a clinical investigation that cannot be funded.
- Hospitals will not pay above the cost of making and supporting a unit.
- Pilot alarm rates do not hold on production units.
