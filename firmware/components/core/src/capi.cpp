// C interface so Python simulations drive the same code the device runs.
#include "ds/monitor.h"

extern "C" {
ds::Monitor* ds_new() { return new ds::Monitor(); }
void ds_free(ds::Monitor* m) { delete m; }
void ds_start(ds::Monitor* m, int profile, float expected, float low, double now) {
    m->start({profile, expected, low}, now);
}
void ds_sample(ds::Monitor* m, float grams, double now) { m->sample(grams, now); }
void ds_tick(ds::Monitor* m, double now) { m->tick(now); }
void ds_battery(ds::Monitor* m, int pct) { m->set_battery(pct); }
void ds_ack(ds::Monitor* m, double now) { m->acknowledge(now); }
int ds_buzzer(ds::Monitor* m, double now) { return m->buzzer_due(now); }
void ds_read(ds::Monitor* m, float* out) {
    const ds::Reading& r = m->reading();
    out[0] = r.volume_ml, out[1] = r.rate_ml_h, out[2] = r.minutes_left, out[3] = r.rate_valid, out[4] = r.alarms;
}
}
