#include <cmath>
#include <cstdio>
#include <functional>

#include "ds/monitor.h"

static int failures = 0;
#define CHECK(x) do { if (!(x)) { std::printf("FAIL %s:%d %s\n", __FILE__, __LINE__, #x); ++failures; } } while (0)

// Feed a noiseless load curve (grams as a function of time) at 10 Hz.
static void run(ds::Monitor& m, double from, double to, const std::function<float(double)>& grams) {
    for (long i = std::lround(from * 10); i < std::lround(to * 10); ++i) {
        const double t = i / 10.0;
        m.sample(grams(t), t);
        m.tick(t);
    }
}

static float bag(double t, float ml0, float ml_h) {
    const auto& p = ds::params::PROFILES[0];
    return p.empty_g + std::fmax(0.0f, ml0 - ml_h * static_cast<float>(t) / 3600.0f) * p.density;
}

int main() {
    using namespace ds;
    static Monitor m;

    m.start({0, 100, 50}, 0);
    run(m, 0, 600, [](double t) { return bag(t, 500, 100); });
    CHECK(m.reading().rate_valid);
    CHECK(std::fabs(m.reading().rate_ml_h - 100) < 2);
    CHECK(std::fabs(m.reading().volume_ml - 483.3f) < 2);
    CHECK(std::fabs(m.reading().minutes_left - 290) < 8);
    CHECK(m.reading().alarms == 0);

    m.start({0, 100, 50}, 0);
    run(m, 0, 1200, [](double t) { return bag(t, 70, 100); });
    CHECK(m.reading().alarms & NEARLY_EMPTY);
    CHECK(!(m.reading().alarms & CRITICAL_EMPTY));
    CHECK(m.buzzer_due(1200));
    m.acknowledge(1200);
    CHECK(!m.buzzer_due(1201));
    run(m, 1200, 2000, [](double t) { return bag(t, 70, 100); });
    CHECK(m.reading().alarms & CRITICAL_EMPTY);
    CHECK(m.buzzer_due(2000));

    // Line blocks after 10 minutes.
    m.start({0, 100, 50}, 0);
    run(m, 0, 900, [](double t) { return bag(std::fmin(t, 600.0), 500, 100); });
    CHECK(m.reading().alarms & NO_FLOW);
    run(m, 900, 1100, [](double t) { return bag(t - 300, 500, 100); });
    CHECK(!(m.reading().alarms & NO_FLOW));

    m.start({0, 100, 50}, 0);
    run(m, 0, 600, [](double t) { return bag(t, 500, 250); });
    CHECK(m.reading().alarms & FAST_FLOW);

    // A knock is flagged and does not become a rate or a fast-flow alarm.
    m.start({0, 100, 50}, 0);
    run(m, 0, 601, [](double t) { return bag(t, 500, 100) + (t > 600 ? 40.0f : 0.0f); });
    run(m, 601, 603, [](double t) { return bag(t, 500, 100); });
    CHECK(m.reading().alarms & DISTURBED);
    run(m, 603, 900, [](double t) { return bag(t, 500, 100); });
    CHECK(!(m.reading().alarms & (DISTURBED | FAST_FLOW | NO_FLOW)));

    // Silent sensor and out-of-range value.
    m.start({0, 100, 50}, 0);
    run(m, 0, 10, [](double t) { return bag(t, 500, 100); });
    m.tick(13);
    CHECK(m.reading().alarms & SENSOR_FAULT);
    m.sample(9000, 13.1);
    CHECK(m.reading().alarms & SENSOR_FAULT);

    // The low threshold cannot be configured below the floor.
    m.start({0, 100, 1}, 0);
    CHECK(m.config().low_ml == params::LOW_ML_FLOOR);
    m.set_battery(5);
    m.tick(0.1);
    CHECK(m.reading().alarms & LOW_BATTERY);

    // Noise around the threshold raises the alarm once, and an acknowledgement holds.
    m.start({0, 100, 50}, 0);
    int raised = 0;
    bool was = false;
    for (int s = 0; s < 120; ++s) {
        run(m, s, s + 1, [s](double) { return bag(0, 50 + (s % 2 ? 0.5f : -0.5f), 0); });
        const bool on = m.reading().alarms & NEARLY_EMPTY;
        if (on && !was) ++raised, m.acknowledge(s + 1);
        was = on;
    }
    CHECK(raised == 1);
    CHECK(!(m.reading().alarms & ~(NEARLY_EMPTY | NO_FLOW | DISTURBED)));

    m.start({0, 100, 50}, 0);
    for (int pct : {14, 16, 19}) {
        m.set_battery(pct);
        m.tick(1);
        CHECK(m.reading().alarms & LOW_BATTERY);
    }
    m.set_battery(21);
    m.tick(1);
    CHECK(!(m.reading().alarms & LOW_BATTERY));

    // Hanging a new bag (> NEW_BAG_G) clears latched NO_FLOW and FAST_FLOW alarms immediately.
    m.start({0, 100, 50}, 0);
    run(m, 0, 900, [](double t) { return bag(std::fmin(t, 600.0), 200, 100); });
    CHECK(m.reading().alarms & NO_FLOW);
    run(m, 900, 902, [](double t) { return bag(t - 900, 500, 100); });
    CHECK(!(m.reading().alarms & NO_FLOW));

    m.start({0, 100, 50}, 0);
    run(m, 0, 600, [](double t) { return bag(t, 200, 250); });
    CHECK(m.reading().alarms & FAST_FLOW);
    run(m, 600, 602, [](double t) { return bag(t - 600, 500, 100); });
    CHECK(!(m.reading().alarms & FAST_FLOW));

    // Out-of-range and non-finite config values are safely clamped.
    m.configure({99, NAN, NAN});
    CHECK(m.config().profile == params::PROFILE_COUNT - 1);
    CHECK(m.config().expected_ml_h == 0.0f);
    CHECK(m.config().low_ml == params::LOW_ML);
    m.configure({-5, -10, 1});
    CHECK(m.config().profile == 0);
    CHECK(m.config().expected_ml_h == 0.0f);
    CHECK(m.config().low_ml == params::LOW_ML_FLOOR);

    std::printf(failures ? "%d failure(s)\n" : "all monitor tests passed\n", failures);
    return failures ? 1 : 0;
}
