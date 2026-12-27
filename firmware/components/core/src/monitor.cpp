#include "ds/monitor.h"

#include <algorithm>
#include <cmath>

namespace ds {
using namespace params;

void Monitor::start(const Config& config, double now_s) {
    // Reset field by field: a temporary Monitor is about 7 KB and overflows the ESP32 main task stack.
    // head_ and count_ empty the history, so the arrays need no clearing.
    reading_ = Reading();
    median_n_ = bucket_n_ = head_ = count_ = 0;
    bucket_sum_ = last_g_ = flow_ref_ml_ = stable_rate_ = 0;
    have_last_ = false;
    disturbed_until_ = snooze_until_ = 0;
    flow_ref_at_ = fast_since_ = -1;
    acked_ = 0;
    battery_ = 100;
    configure(config);
    running_ = true;
    epoch_ = now_s;
    last_sample_ = now_s;
    bucket_start_ = now_s;
}

void Monitor::stop() {
    running_ = false;
    reading_ = Reading();
}

void Monitor::configure(const Config& config) {
    config_ = config;
    config_.profile = std::clamp(config.profile, 0, PROFILE_COUNT - 1);
    const float low = std::isfinite(config.low_ml) ? config.low_ml : static_cast<float>(LOW_ML);
    const float expected = std::isfinite(config.expected_ml_h) ? config.expected_ml_h : 0.0f;
    config_.low_ml = std::max(low, static_cast<float>(LOW_ML_FLOOR));
    config_.expected_ml_h = std::max(expected, 0.0f);
}

void Monitor::set(uint8_t bit, bool on) {
    if (on) {
        reading_.alarms |= bit;
    } else {
        reading_.alarms &= static_cast<uint8_t>(~bit);
        acked_ &= static_cast<uint8_t>(~bit);
    }
}

void Monitor::sample(float grams, double now_s) {
    if (!running_) return;
    if (!std::isfinite(grams) || grams < RANGE_MIN_G || grams > RANGE_MAX_G) {
        set(SENSOR_FAULT, true);
        bucket_sum_ = 0;
        bucket_n_ = 0;
        bucket_start_ = now_s;
        return;
    }
    last_sample_ = now_s;
    set(SENSOR_FAULT, false);

    median_[median_n_ % 5] = grams;
    ++median_n_;
    float sorted[5];
    const int n = std::min(median_n_, 5);
    for (int i = 0; i < n; ++i) {  // insertion sort of at most five values
        int k = i;
        for (; k > 0 && sorted[k - 1] > median_[i]; --k) sorted[k] = sorted[k - 1];
        sorted[k] = median_[i];
    }
    bucket_sum_ += sorted[n / 2];
    ++bucket_n_;

    if (now_s - bucket_start_ >= 1.0) {
        second(bucket_sum_ / bucket_n_, now_s);
        bucket_sum_ = 0;
        bucket_n_ = 0;
        bucket_start_ = now_s;
    }
}

void Monitor::tick(double now_s) {
    if (!running_) return;
    if (now_s - last_sample_ > SENSOR_TIMEOUT_S) set(SENSOR_FAULT, true);
    // Cell voltage sags during Wi-Fi bursts, so clear only after a real recovery.
    set(LOW_BATTERY, battery_ < ((reading_.alarms & LOW_BATTERY) ? BATTERY_CLEAR_PCT : BATTERY_LOW_PCT));
}

void Monitor::set_battery(int percent) { battery_ = percent; }

void Monitor::restart_window(double now_s) {
    head_ = 0;
    count_ = 0;
    flow_ref_at_ = -1;
    fast_since_ = -1;
    disturbed_until_ = now_s + SETTLE_S;
    reading_.rate_valid = false;
    reading_.rate_ml_h = 0;
    reading_.minutes_left = -1;
}

float Monitor::recent_mean(int n) const {
    n = std::min(n, count_);
    float sum = 0;
    for (int i = 1; i <= n; ++i) sum += v_[(head_ - i + HISTORY) % HISTORY];
    return n ? sum / n : 0;
}

// Least-squares slope of volume against time over the last window_s seconds, as mL/h of loss.
bool Monitor::fit(double window_s, double now_s, float& ml_h) const {
    const float since = static_cast<float>(now_s - epoch_ - window_s);
    double st = 0, sv = 0, stt = 0, stv = 0;
    int n = 0;
    float oldest = 0;
    for (int i = 1; i <= count_; ++i) {
        const int k = (head_ - i + HISTORY) % HISTORY;
        if (t_[k] < since) break;
        const double t = t_[k] - since, v = v_[k];
        st += t, sv += v, stt += t * t, stv += t * v;
        oldest = t_[k];
        ++n;
    }
    if (n < 30 || (now_s - epoch_ - oldest) < std::min<double>(window_s, RATE_MIN_S) - 2) return false;
    const double den = n * stt - st * st;
    if (den <= 0) return false;
    ml_h = static_cast<float>(-(n * stv - st * sv) / den * 3600.0);
    return true;
}

float Monitor::no_flow_period_s() const {
    float rate = config_.expected_ml_h;
    if (rate <= 0) rate = stable_rate_ > 5 ? stable_rate_ : DEFAULT_EXPECTED_ML_H;
    const float period = NO_FLOW_DROP_ML / rate * 3600.0f * 1.5f;  // 1.5x margin over the expected time
    return std::clamp(period, static_cast<float>(NO_FLOW_MIN_S), static_cast<float>(NO_FLOW_MAX_S));
}

void Monitor::second(float grams, double now_s) {
    const Profile& p = PROFILES[config_.profile];
    reading_.volume_ml = std::max(0.0f, (grams - p.empty_g) / p.density);

    // A sudden step is a knock or a bag change, not flow.
    // Only a new bag clears active NO_FLOW / FAST_FLOW immediately; a small knock keeps NO_FLOW until real flow resumes.
    if (have_last_ && std::fabs(grams - last_g_) > STEP_G) {
        if (grams - last_g_ > NEW_BAG_G) {
            stable_rate_ = 0;
            set(NO_FLOW, false);
            set(FAST_FLOW, false);
        }
        restart_window(now_s);
    }
    last_g_ = grams;
    have_last_ = true;

    const bool disturbed = now_s < disturbed_until_;
    set(DISTURBED, disturbed);
    // Empty-bag alarms stay live while disturbed: missing one is worse than a false one.
    // Hysteresis: without it, sensor noise at the threshold re-raises the alarm and undoes the acknowledgement.
    const auto empty = [this](uint8_t bit, float limit) {
        set(bit, reading_.volume_ml <= ((reading_.alarms & bit) ? limit + EMPTY_CLEAR_ML : limit));
    };
    empty(NEARLY_EMPTY, config_.low_ml);
    empty(CRITICAL_EMPTY, CRITICAL_ML);
    if (disturbed) return;

    t_[head_] = static_cast<float>(now_s - epoch_);
    v_[head_] = (grams - p.empty_g) / p.density;
    head_ = (head_ + 1) % HISTORY;
    count_ = std::min(count_ + 1, static_cast<int>(HISTORY));

    float rate = 0;
    bool valid = fit(RATE_WINDOW_S, now_s, rate);
    // Slow drips lose little weight, so use a longer window for them.
    if (valid && rate < 40) valid = fit(RATE_WINDOW_MAX_S, now_s, rate);
    reading_.rate_valid = valid;
    reading_.rate_ml_h = valid ? std::max(rate, 0.0f) : 0;
    reading_.minutes_left = valid && rate >= 5 ? reading_.volume_ml / rate * 60.0f : -1;

    if (count_ >= 30) {
        const float level = recent_mean(30);
        if (flow_ref_at_ < 0 || flow_ref_ml_ - level >= NO_FLOW_DROP_ML) {
            if (flow_ref_at_ >= 0) set(NO_FLOW, false);
            flow_ref_ml_ = level;
            flow_ref_at_ = now_s;
        }
        // An empty bag is already covered by the empty alarms.
        if (now_s - flow_ref_at_ >= no_flow_period_s() && !(reading_.alarms & CRITICAL_EMPTY)) set(NO_FLOW, true);
    }
    if (valid && !(reading_.alarms & NO_FLOW) && rate > 5) stable_rate_ = rate;

    float quick = 0;
    if (config_.expected_ml_h > 0 && fit(RATE_MIN_S + 30, now_s, quick) && quick > FAST_FACTOR * config_.expected_ml_h) {
        if (fast_since_ < 0) fast_since_ = now_s;
        if (now_s - fast_since_ >= FAST_HOLD_S) set(FAST_FLOW, true);
    } else {
        fast_since_ = -1;
        set(FAST_FLOW, false);
    }
}

void Monitor::acknowledge(double now_s) {
    acked_ = reading_.alarms;
    snooze_until_ = now_s + ACK_SNOOZE_S;
}

bool Monitor::buzzer_due(double now_s) const {
    const uint8_t audible = reading_.alarms & static_cast<uint8_t>(~DISTURBED);
    if (!audible) return false;
    // A new alarm type always sounds, even during a snooze.
    return (audible & static_cast<uint8_t>(~acked_)) || now_s >= snooze_until_;
}

}  // namespace ds
